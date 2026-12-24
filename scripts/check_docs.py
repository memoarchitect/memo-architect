"""Check the rendered output, including links introduced by Markdown extensions."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
import sys


class Links(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = set()
        self.links = set()
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.ids.update(v for v in (a.get("id"), a.get("name")) if v)
        if tag in ("a", "img", "script", "source", "video", "link"):
            self.links.update(v for v in (a.get("href"), a.get("src")) if v)


def check(root, prefix):
    pages = {p.relative_to(root).as_posix(): Links(p) for p in root.rglob("*.html")}
    if "index.html" not in pages:
        raise SystemExit("Missing home page")
    failures = set()
    for name, page in pages.items():
        for link in page.links:
            target = urlsplit(urljoin("https://local.invalid/" + prefix + name, link))
            if target.netloc != "local.invalid":
                continue
            path = unquote(target.path).lstrip("/")
            if not path.startswith(prefix):
                failures.add((name, link))
                continue
            path = path[len(prefix):]
            if (root / path).is_dir():
                path = path.rstrip("/") + "/index.html" if path else "index.html"
            if not (root / path).is_file() or (
                path in pages and target.fragment and unquote(target.fragment) not in pages[path].ids
            ):
                failures.add((name, link))
    print(f"{len(pages)} pages, {len(failures)} broken references")
    for name, link in sorted(failures)[:30]:
        print(name, link)
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    check(Path(sys.argv[1]), sys.argv[2].strip("/") + "/")
