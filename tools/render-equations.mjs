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
    const math = context.katex.renderToString((display ?? inline).trim(), { displayMode });
    if (displayMode) {
      return '<span class="equation-row"><span class="math-frame display-math">' + math + '</span></span>';
    }
    return '<span class="math-frame">' + math + '</span>';
  }
);
writeFileSync(output, page);
