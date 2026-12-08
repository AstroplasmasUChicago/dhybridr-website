"""Check that every site page can start the shared transition on a direct visit."""

import os
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin


class PageHead(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.base = None
        self.assets = []
        self.redirect = False
        self.in_head = True
        self.feed(path.read_text(encoding="utf-8"))
        self.close()
        base = urljoin(path.as_uri(), self.base or "")
        self.references = [(kind, urljoin(base, asset)) for kind, asset in self.assets]

    def handle_starttag(self, tag, attrs):
        if tag == "body":
            self.in_head = False
        if not self.in_head:
            return
        attrs = dict(attrs)
        if tag == "base" and self.base is None and "href" in attrs:
            self.base = attrs["href"]
        elif tag == "script" and attrs.get("src"):
            self.assets.append(("script", attrs["src"]))
        elif tag == "link" and "stylesheet" in attrs.get("rel", "").lower().split() and attrs.get("href"):
            self.assets.append(("stylesheet", attrs["href"]))
        elif tag == "meta" and attrs.get("http-equiv", "").lower() == "refresh":
            delay, _, target = attrs.get("content", "").partition(";")
            self.redirect = delay.strip() == "0" and target.lstrip().lower().startswith("url=")

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False


def main():
    root = Path(__file__).resolve().parents[1]
    homepage = PageHead(root / "index.html")
    shared = []
    required = (("stylesheet", "section-shell.css"), ("script", "page-snapshot.js"), ("script", "page-transition.js"))
    for kind, asset in required:
        uri = (root / asset).as_uri()
        matches = [(tag, url) for tag, url in homepage.references if tag == kind and url.partition("?")[0] == uri]
        if len(matches) != 1 or not (root / asset).is_file():
            sys.exit(f"index.html must load the shared {asset} exactly once in its head.")
        shared.append(matches[0])

    paths = {url.partition("?")[0] for _, url in shared}
    files = subprocess.check_output([
        "git", "ls-files", "--cached", "--others", "--exclude-standard", "-z", "--",
        ":(icase)*.htm", ":(icase)*.html", ":(exclude)assets/**", ":(exclude)downloads/**",
    ], cwd=root)
    errors = []
    for name in os.fsdecode(files).split("\0"):
        path = root / name
        if not path.is_file():
            continue
        head = PageHead(path)
        found = [(tag, url) for tag, url in head.references if url.partition("?")[0] in paths]
        if not head.redirect and found != shared:
            errors.append(f"{name}: use the shared transition stylesheet and scripts from index.html, "
                          "in the same order, with paths relative to this page.")
    if errors:
        sys.exit("\n".join(errors))


if __name__ == "__main__":
    main()
