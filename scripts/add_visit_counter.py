"""Add the visit counter to every page of the built documentation. Run it after the build.

    python scripts/add_visit_counter.py docs/dist
"""
from pathlib import Path
import sys

COUNTER = """<!-- Statcounter (invisible): page-view counts for memoarchitect.com -->
<script type="text/javascript">
var sc_project=13358161;
var sc_invisible=1;
var sc_security="22784a47";
</script>
<script type="text/javascript" src="https://www.statcounter.com/counter/counter.js" async></script>
<noscript><img src="https://c.statcounter.com/13358161/0/22784a47/1/" alt="" width="1" height="1" style="position:absolute;left:-9999px" referrerpolicy="no-referrer-when-downgrade"></noscript>
<!-- End of Statcounter -->
"""


def add_counter(site):
    pages = sorted(site.rglob("*.html"))
    if not pages:
        raise SystemExit(f"{site} has no pages; build the documentation first")
    for page in pages:
        text = page.read_text(encoding="utf-8")
        if COUNTER in text:
            continue
        before, end, after = text.rpartition("</body>")
        if not end:
            raise SystemExit(f"{page} has no </body>")
        page.write_text(before + COUNTER + end + after, encoding="utf-8")
    print(f"The visit counter is on {len(pages)} pages")


if __name__ == "__main__":
    add_counter(Path(sys.argv[1]))
