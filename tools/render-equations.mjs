import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const template = new URL('hybrid-equations.html.in', import.meta.url);
const output = new URL('../hybrid-equations.html', import.meta.url);
const bundle = new URL('../assets/math/katex-autorender-0.16.47.min.js', import.meta.url);

// Use the site's browser bundle so the markup matches the bundled CSS and fonts.
const context = {};
runInNewContext(readFileSync(bundle, 'utf8'), context);

const page = readFileSync(template, 'utf8').replace(
  /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g,
  (_, inline, display) => {
    const displayMode = display !== undefined;
    const tex = (display ?? inline).trim();
    const render = source => context.katex.renderToString(source, { displayMode });
    if (displayMode) {
      const math = render(tex.replaceAll('\\allowbreak', ''));
      let frames = '<span class="math-frame display-math">' + math + '</span>';
      if (tex.includes('\\allowbreak')) {
        // Keep one equation number and one TeX source for both line lengths.
        const lineBreak = tex.includes('\\begin{aligned}') ? '\\\\ &' : '\\\\';
        let wrapped = tex.replace(/\\allowbreak\b\s*(?:\\(?:qquad|quad)\b\s*)?/g, lineBreak + ' ');
        if (!tex.includes('\\begin{')) wrapped = '\\begin{gathered}' + wrapped + '\\end{gathered}';
        frames += '<span class="math-frame display-math wrapped-math" hidden>' + render(wrapped) + '</span>';
      }
      return '<span class="equation-row">' + frames + '</span>';
    }
    return '<span class="math-frame">' + render(tex) + '</span>';
  }
);
writeFileSync(output, page);
