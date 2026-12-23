# Which redirect lost the campaign tag?

A video ad and an image ad both send visitors to the same demo page. You use `utm_content=video` to tell those visits apart. The page opens and your uptime check passes. Does the URL still say which ad someone clicked?

[This Playwright exercise](redirect_demo.py) runs a small server on your computer. It sends a browser through two redirects, records the requests in a HAR file and checks the tags after each redirect. All the URLs and campaign data are synthetic.

## Run the failing test

From this directory, use Python 3.10 or newer in a virtual environment. If you already have Chrome, you can skip the Chromium installation and add `--chrome` to both test commands.

```sh
python -m pip install playwright
python -m playwright install chromium
python redirect_demo.py
```

Expected output after the file path, with exit code 1

```text
FAIL  /region -> /demo lost utm_content=video. The page still returned 200.
```

Look for the first change in the chain.

| Request | HTTP status | utm_source | utm_medium | utm_content |
| --- | --- | --- | --- | --- |
| /offer | 302 | linkedin | paid_social | video |
| /region | 302 | linkedin | paid_social | video |
| /demo | 200 | linkedin | paid_social | missing |

The request to `/region` still has the tag. The response from `/region` tells the browser to open `/demo` without it. Check the code that builds that second Location header. In this example, the line that calls `tags.pop` removes the label.

## Keep the label and compare the logs

```sh
python redirect_demo.py --fixed
```

The corrected test prints `PASS  All three tags reached /demo unchanged.` and exits with code 0. Each run prints its own file path. Open `broken.har` and then `fixed.har` in [Maestro Redirect Timing](https://maestrogtm.com/redirect-timing/). Step 2 should flag the missing field only in the first capture. Timings vary with each run.

## Use the check in a browser test

Start at the final response and follow Playwright’s [redirected_from](https://playwright.dev/python/docs/api/class-request#request-redirected-from) chain backwards. Reverse those URLs to get the order of the requests. The example closes the browser context to finish writing the HAR, then compares the captured URLs with the chain before checking the values.

The test assumes one navigation, three unique query keys and a known route. Adjust those expectations for your application. If a redirect saves a tag before removing it, check the analytics event to see whether your report kept the value. A network log alone can’t answer that question.

Keep real HAR files private. Even a capture that omits response bodies can include sensitive headers and URLs.
