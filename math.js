(() => {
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

  const base = new URL('assets/math/', document.currentScript.src);
  const runtime = document.createElement('script');
  runtime.src = new URL('render.js', base);
  if (delimited) runtime.setAttribute('data-delimited', '');
  const css = new URL('math.css', base).href;
  if (Array.from(document.styleSheets).some(sheet => sheet.href === css)) {
    document.head.append(runtime);
  } else {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = css;
    style.onload = style.onerror = () => document.head.append(runtime);
    document.head.append(style);
  }
})();
