# Maestro Redirect Timing

[Open Redirect Timing](https://maestrogtm.com/redirect-timing/) to inspect a browser network log on your own device. The example follows a landing page through two redirects. It takes 76 ms to reach the regional URL and another 164 ms to reach the demo URL. The second redirect drops the creative label. The final page takes another 350 ms to respond. That last request is excluded from the 240 ms redirect total.

## Check a redirect budget

The example starts with a 200 ms limit and reports a 40 ms overrun. Enter a whole number of milliseconds to set a budget per chain. A zero budget flags any measured redirect time. The tool compares unrounded request times before formatting the result. A partial chain can already exceed the limit, but only a complete chain with known timings can pass.

Your first file starts with the limit blank. Compare two HAR files against the same budget by opening them one after the other. **Clear report** clears your limit as well.

## Test campaign links before launch

[Run the k6 example](examples/k6/) to catch a missing, changed, or repeated campaign tag. The local server demonstrates how the final page can return 200 even when the redirect has lost the creative label.

[Run the Apache JMeter example](examples/jmeter/) to find the failing redirect in the JTL results and return a failure code to your build when an assertion fails.

## Run locally

Use Node.js 22 or newer for the tests. The browser version uses plain ES modules with no build step. Run these commands inside the repository.

```sh
node --test
python3 -m http.server --bind 127.0.0.1 8080
```

Open http://127.0.0.1:8080/ and choose **Try example**. The public site supplies the logo and typeface. The local tool also works without those assets.

[Run the Playwright exercise](examples/) to capture two local HAR files and find the redirect that drops a campaign tag. Both visits return HTTP 200. Only one keeps the creative label.

## Read a report

1. Open Chrome DevTools. In Network, enable Preserve log, clear the list, and navigate to the tagged URL. Record one test at a time.
2. Export a sanitized HAR. Keep the file private, even if the browser removed cookies. It can contain account information, customer names, and access tokens. Store it outside this project.
3. Choose **Open HAR file**. The tool uses the browser File API. It sends no log data to a server. The page caps files at 10 MB and 5,000 entries.
4. Read the status and time at each step. Compare lost or changed campaign fields with your redirect rules. No field values or addresses appear in the report. Clear the report when you finish.

The parser follows 301, 302, 303, 307, and 308 responses using the HAR redirect URL or Location header. It excludes known subresources when the log supplies resource types. It compares recognized field names case-sensitively. Missing times produce a subtotal. Ambiguous or missing requests produce a partial chain. A redirect may intentionally strip a tag after recording it. Use your analytics events to confirm.

The sum of request times excludes the final response and gaps between requests. Compare repeated test visits before drawing conclusions about changes in page speed. This tool cannot see JavaScript navigation, meta refreshes, or redirects that the browser omitted from the capture.

## Reproduce a problem

Use [GitHub Discussions](https://github.com/timkeeeeeen/maestro-redirect-timing/discussions) for questions. Copy the structure of a test in engine.test.mjs and use invented values. Never post a real HAR or screenshots of customer data.

MIT license.
