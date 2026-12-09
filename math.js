(() => {
  const base = new URL('assets/math/', document.currentScript.src);
  dhybridrPage.mount(signal => {
    const body = document.body;
    const paired = /\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$[\s\S]+?\$/;
    function hasDelimitedTex() {
      if (!/[\\$]/.test(body.textContent)) return false;
      const text = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      while (text.nextNode()) {
        const node = text.currentNode;
        if (!node.parentElement.closest('script,noscript,style,textarea,pre,code,option,math,.katex')
            && paired.test(node.wholeText)) return true;
      }
      return false;
    }
    const delimited = hasDelimitedTex();
    if (!delimited && !body.querySelector('math,[data-tex]')) return;

    const runtime = document.createElement('script');
    runtime.pageSignal = signal;
    runtime.dataset.pageStyle = '';
    runtime.src = new URL('render.js?v=5', base);
    if (delimited) runtime.setAttribute('data-delimited', '');
    const css = new URL('math.css?v=5', base).href;
    if (Array.from(document.styleSheets).some(sheet => sheet.href === css && !sheet.disabled &&
        (!sheet.media.length || matchMedia(sheet.media.mediaText).matches))) {
      document.head.append(runtime);
    } else {
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.dataset.pageStyle = '';
      style.href = css;
      const loadRuntime = () => document.head.append(runtime);
      style.addEventListener('load', loadRuntime, { once: true, signal });
      style.addEventListener('error', loadRuntime, { once: true, signal });
      document.head.append(style);
    }
  });
})();
