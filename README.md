# dHybridR website

This repository contains the static website for dHybridR, a relativistic hybrid particle-in-cell code. The homepage links to the build and first-run guides, publications, and contributors.

## Run locally

From the repository root, start the preview with Go and open [the homepage](http://localhost:8000/). On Midway, run `module load go/1.21` first. The preview supports seeking within the movies. To use a different port, append `-port 8001` to the command.

```sh
go run tools/preview.go
```

The HTML, CSS, JavaScript, and media are served directly. The site uses bundled Inter Regular and Medium. The homepage opens on a shear-flow poster from `assets/home-film/`, then cycles through three 45-second movies showing shear flow, driven turbulence, and the Bell instability. Each movie gets a random palette. The player chooses a rendition from `assets/home-film/playlist/` based on the film pane and connection speed, including a lower-bitrate Bell movie for slower connections.

## Add a page

Pages that use the shared site head automatically get the crossfade, including nested HTML pages and directory indexes. The page-head check discovers new HTML files on every push and pull request and reports missing or outdated transition assets. Run it locally with `python3 tools/check_page_heads.py`.

## Edit the guides

- `documentation.html`, `install.html`, and `first-run.html` contain the guide text.
- Edit the equations and units guide in `tools/hybrid-equations.html.in`. Write raw LaTeX inside `\(...\)` or `\[...\]`, then run `node tools/render-equations.mjs` to regenerate `hybrid-equations.html` with the bundled KaTeX.
- `guides.js` maps machine and build target selections to recipes. `cluster-guides.js` generates the matching batch scripts.
- `downloads/` contains the compatibility patch for dHybridR revisions predating the Midway2 fixes in `9195e073`. Bundled font and math-renderer license notices are in `assets/inter/` and `assets/math/`.

## Publish with GitHub Pages

In the repository’s [Pages settings](https://github.com/AstroplasmasUChicago/dhybridr-website/settings/pages), select **Deploy from a branch**, choose `main` and `/(root)`, and save. GitHub Pages serves the static files directly and publishes subsequent pushes to `main`. Use **Visit site** in the same settings to open the deployment.
