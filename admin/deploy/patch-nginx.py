"""Patch the one known homepage redirect, preserving all existing service locations."""
import pathlib
import re
import sys

config = pathlib.Path(sys.argv[1])
destination = pathlib.Path(sys.argv[2])
text = config.read_text(encoding="utf-8")
include = "include /etc/nginx/snippets/awa-site-platform.conf;"
if include in text:
    result = text
else:
    pattern = r"location\s*=\s*/\s*\{\s*return\s+301\s+/heartbeat/;\s*\}"
    if len(re.findall(pattern, text)) != 1:
        raise SystemExit("Expected exactly one root-to-Heartbeat redirect; refused to change nginx.")
    result = re.sub(pattern, include, text, count=1)
for route in ["location /heartbeat/", "location /note/", "location /api/", "location /_next/"]:
    if route not in text or route not in result:
        raise SystemExit("An existing service route is missing: " + route)
destination.write_text(result, encoding="utf-8")
