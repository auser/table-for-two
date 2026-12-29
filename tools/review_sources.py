"""Recheck public menu excerpts separately from the ranked catalog."""
import concurrent.futures
import datetime
import json
import subprocess
import http.client
from tools import refresh, menu_sources, webmenu


def recheck(row):
    # A listing may be an order page on a different host. Refuse redirects
    # across hosts, changed dishes and contradictory or ambiguous branches.
    try:
        url, mime, body = refresh.fetch(row['url'])
    except (OSError, ValueError, subprocess.SubprocessError, http.client.HTTPException):
        age = refresh.TODAY - datetime.date.fromisoformat(row['checked'])
        return dict(row, fresh=False) if age.days <= 60 else None
    if 'html' not in mime or webmenu.host(url) != webmenu.host(row['url']):
        return None
    text, items, _ = menu_sources.parse(url, body, row['city'])
    number, street = row['address'].split(' ', 1)
    tags = {'name': row['name'], 'phone': row['phone'], 'addr:city': row['city'],
            'addr:housenumber': number, 'addr:street': street}
    if not webmenu.branch(tags, text):
        return None
    lines = text.splitlines()
    target = webmenu.words(row['dish'])
    evidence = {dish + ' · ' + desc for dish, desc in items if webmenu.words(dish) == target and desc}
    for i, line in enumerate(lines):
        if (' ' + webmenu.words(line) + ' ').startswith(' ' + target + ' '):
            sample = refresh.excerpt(lines, i)
            if len(line) > 160 or len(sample) >= 200 or len(sample.split()) >= 22:
                return None
            evidence.add(sample.lstrip('# '))
    if not evidence:
        return None
    # Don't retain an old snippet if a readable replacement differs.
    expected = webmenu.words(row['evidence'])
    if any(webmenu.words(s) not in (expected, target) for s in evidence):
        return None
    if not any(webmenu.words(s) == expected for s in evidence):
        return None
    return dict(row, checked=str(refresh.TODAY), fresh=True)


def collect():
    rows = json.loads((refresh.ROOT/'tools/review_sources.json').read_text())
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        return [r for r in pool.map(recheck, rows) if r]
