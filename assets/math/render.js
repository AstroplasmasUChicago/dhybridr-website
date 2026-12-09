(() => {
  const script = document.currentScript;
  if (script.hasAttribute('data-page') || script.hasAttribute('data-stage')) {
    // Static equations only need sizing, including after an in-site navigation.
    dhybridrPage.mount(signal => fitMath(document.body, signal));
    return;
  }
  const signal = script.pageSignal;
  if (signal?.aborted) return;
  const content = document.body;
  const delimited = script.hasAttribute('data-delimited');
  const equations = Array.from(content.querySelectorAll('[data-tex]')).filter(element => {
    const saved = element.querySelector('math annotation[encoding="application/x-tex"]');
    return !element.querySelector('.katex-html') || saved?.textContent !== element.dataset.tex;
  });
  if (!delimited && !equations.length) {
    fitMath(content, signal);
    return;
  }

  function render() {
    const options = { output: 'htmlAndMathml', throwOnError: false };
    for (const equation of equations) {
      katex.render(equation.dataset.tex, equation, {
        ...options, displayMode: equation.tagName !== 'SPAN'
      });
    }
    if (delimited) {
      renderMathInElement(content, {
        ...options,
        ignoredClasses: ['katex'],
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option', 'math'],
        delimiters: [
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true },
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false }
        ]
      });
    }
    fitMath(content, signal);
  }

  if (window.katex && window.renderMathInElement) {
    render();
  } else {
    const engine = document.createElement('script');
    engine.dataset.pageStyle = '';
    engine.src = new URL('katex-autorender-0.16.47.min.js', script.src);
    engine.addEventListener('load', render, { once: true, signal });
    document.head.append(engine);
  }

  function fitMath(content, signal) {
    const groups = new Map();
    for (const formula of content.querySelectorAll('.katex-display, .katex, math')) {
      // Size the entire visual formula. The nested MathML is for screen readers.
      if (formula.parentElement.closest('.katex-display, .katex')) continue;
      let frame = formula.parentElement;
      if (!frame.classList.contains('math-frame')) {
        frame = document.createElement('span');
        frame.className = 'math-frame';
        if (formula.matches('.katex-display, math[display="block"]')) frame.classList.add('display-math');
        formula.replaceWith(frame);
        frame.append(formula);
      }
      let column = frame.parentElement;
      if (frame.classList.contains('display-math') && !column.classList.contains('equation-row')) {
        const row = document.createElement('span');
        row.className = 'equation-row';
        frame.replaceWith(row);
        row.append(frame);
        column = row;
      }
      while (['inline', 'contents'].includes(getComputedStyle(column).display)) {
        column = column.parentElement;
      }
      if (!groups.has(column)) groups.set(column, []);
      groups.get(column).push(frame);
    }

    function fit(column, width) {
      if (width <= 4) return;
      for (const frame of groups.get(column)) {
        frame.classList.remove('fit');
        const formula = frame.firstElementChild;
        if (formula.getBoundingClientRect().width <= width) continue;

        // Measure in the fitted context, where the equation occupies one line.
        frame.style.setProperty('--math-width', width + 'px');
        frame.style.setProperty('--math-scale', 1);
        frame.classList.add('fit');
        const natural = formula.getBoundingClientRect();
        const scale = (width - 4) / natural.width;
        frame.style.setProperty('--math-scale', scale);
        frame.style.setProperty('--math-height', Math.ceil(natural.height * scale + 4) + 'px');
      }
    }

    const widths = new Map();
    const observer = new ResizeObserver(entries => {
      for (const { target, contentRect } of entries) {
        if (widths.get(target) === contentRect.width) continue;
        widths.set(target, contentRect.width);
        fit(target, contentRect.width);
      }
    });
    signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
    for (const column of groups.keys()) observer.observe(column);
    document.fonts.addEventListener('loadingdone', () => {
      for (const [column, width] of widths) fit(column, width);
    }, { signal });
  }
})();
