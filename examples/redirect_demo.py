"""Trace a campaign click through two local redirects. Use --fixed to keep all tags."""
import argparse
import json
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit

from playwright.sync_api import sync_playwright

TAGS = {"utm_source": "linkedin", "utm_medium": "paid_social", "utm_content": "video"}


class Demo(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/demo":
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b"<title>Demo</title><link rel=icon href=data:,>Book a demo")
            return

        target = {"/offer": "/region", "/region": "/demo"}.get(url.path)
        if not target:
            return self.send_error(404)

        tags = dict(parse_qsl(url.query))
        if url.path == "/region" and not self.server.fixed:
            tags.pop("utm_content", None)  # The bug
        self.send_response(302)
        self.send_header("Location", target + "?" + urlencode(tags))
        self.end_headers()

    def log_message(self, *args):
        pass


def capture(start, path, chrome):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome" if chrome else None)
        context = browser.new_context(record_har_path=path, record_har_content="omit")
        try:
            response = context.new_page().goto(start)
            request = response.request
            urls = []
            while request:
                urls.append(request.url)
                request = request.redirected_from
            return urls[::-1]
        finally:
            context.close()  # Playwright writes the HAR here.
            browser.close()


def check(urls, path):
    entries = json.loads(path.read_text(encoding="utf-8"))["log"]["entries"]
    if [e["request"]["url"] for e in entries] != urls:
        raise SystemExit("The HAR and Playwright recorded different requests.")
    if [urlsplit(u).path for u in urls] != ["/offer", "/region", "/demo"]:
        raise SystemExit("Expected /offer -> /region -> /demo.")
    if [e["response"]["status"] for e in entries] != [302, 302, 200]:
        raise SystemExit("Expected two redirects and a final HTTP 200.")

    for i, entry in enumerate(entries[:2]):
        location = entry["response"]["redirectURL"]
        if urljoin(urls[i], location) != urls[i + 1]:
            raise SystemExit(f"Redirect {i + 1} points to an unexpected URL.")
        tags = dict(parse_qsl(urlsplit(urls[i + 1]).query))
        for key, value in TAGS.items():
            if tags.get(key) != value:
                step = urlsplit(urls[i]).path + " -> " + urlsplit(urls[i + 1]).path
                raise SystemExit(f"FAIL  {step} lost {key}={value}. The page still returned 200.")
    print("PASS  All three tags reached /demo unchanged.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixed", action="store_true", help="Keep utm_content on redirect 2")
    parser.add_argument("--chrome", action="store_true", help="Use installed Google Chrome")
    args = parser.parse_args()
    folder = Path(tempfile.mkdtemp(prefix="redirect-", dir="."))
    path = folder / ("fixed.har" if args.fixed else "broken.har")
    with HTTPServer(("127.0.0.1", 0), Demo) as server:
        server.fixed = args.fixed
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            start = f"http://127.0.0.1:{server.server_port}/offer?" + urlencode(TAGS)
            urls = capture(start, path, args.chrome)
        finally:
            server.shutdown()
    print(f"Open {path} in a HAR viewer.", flush=True)
    check(urls, path)


if __name__ == "__main__":
    main()
