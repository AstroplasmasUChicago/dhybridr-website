# dHybridR website

This repository contains the static website for dHybridR, a relativistic hybrid particle-in-cell code. The homepage links to the build and first-run guides, publications, and developers.

## Run locally

From the repository root, start a local server and open [the homepage](http://localhost:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

The HTML, CSS, JavaScript, and media are served directly. The site uses bundled Inter Regular and Medium. The homepage uses the posters, video segments, and fallback movies in `assets/home-film/`.

## Add a page

Pages that use the shared site head automatically get the crossfade, including nested HTML pages and directory indexes. The page-head check discovers new HTML files on every push and pull request and reports missing or outdated transition assets. Run it locally with `python3 tools/check_page_heads.py`.

## Edit the guides

- `documentation.html`, `install.html`, and `first-run.html` contain the guide text.
- `guides.js` maps machine and build target selections to recipes. `cluster-guides.js` generates the matching batch scripts.
- `downloads/` contains the Midway2 compatibility patch. Bundled font and math-renderer license notices are in `assets/inter/` and `assets/math/`.

## Create the private GitHub repository

With the GitHub CLI signed in, replace `OWNER` with the intended GitHub account or organization and run this once from the repository root. It creates a private repository, adds the `origin` remote, and pushes the local commit. [GitHub CLI reference](https://cli.github.com/manual/gh_repo_create)

```sh
gh repo create OWNER/dhybridr-website --private --source=. --remote=origin --push
```
