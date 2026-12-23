# Find the redirect that lost an ad tag with Apache JMeter

A visitor can reach the right demo page even if a redirect drops the tag that identifies the ad. This JMeter plan checks each response before following it. The results show which redirect changed the URL and which field failed.

## Run two visits

Install [Apache JMeter](https://jmeter.apache.org/download_jmeter.cgi) and put its `bin` directory on your `PATH`. This example was tested on macOS with JMeter 5.6.3, Java 17, and Node.js 22. Run these commands from this directory in a macOS or Linux terminal.

```sh
node run.mjs keep
node run.mjs drop
```

The first run should end with three passes.

```text
/offer 302 PASS
/region 307 PASS
/demo 200 PASS
```

The second run stops on the 307 and exits with code 1.

```text
/offer 302 PASS
/region 307 FAIL /region to /demo lost utm_content
```

The first hop preserved the tag. The second left it out of the `Location` header. In a real campaign, check the redirect rule on `/region` before changing the landing page.

## Read the JMeter plan

Open [redirects.jmx](redirects.jmx) in JMeter to inspect the three HTTP Request samplers and the shared JSR223 Assertion. Use the Node runner to execute the plan. It starts a server on a random port on `127.0.0.1`, passes the port to JMeter, and stops the server afterward. One thread makes at most three local requests in one iteration.

1. **Inspect each hop.** Both redirect options are off. The first sampler sends the tagged URL. The Groovy assertion checks the status, requires one local destination on the expected path, and reads its query string.
2. **Compare decoded values.** The first redirect sorts the fields and rewrites spaces as `+`. A literal plus stays encoded as `%2B`. Both URLs must decode to `demo + guide` for `utm_content`. The assertion also requires one copy each of `utm_source` and `utm_campaign`.
3. **Use the returned URL.** The assertion saves the verified path and query in `nextPath`. The next sampler uses that value. Rebuilding the URL from the original tags would hide the failure. The thread stops at the first failed assertion.

## Try each failure

Replace `drop` in the second command with any of these arguments.

| Argument | JMeter result |
| --- | --- |
| `drop` | The second redirect loses `utm_content`. |
| `change` | The second redirect changes the value to `banner`. |
| `duplicate` | The same value appears twice on the second redirect. |
| `wrong-page` | The second redirect points to `/other`. The test stops before requesting it. |
| `error` | Both redirects pass, then the demo page returns 500. |

Each run prints a temporary directory containing `samples.jtl` and `jmeter.log`. Open the tab-separated JTL and compare `label`, `responseCode`, `success`, and `failureMessage`. JMeter can finish with exit code 0 when a sample fails. The Node runner checks the results and the requests received by the fixture. Use `node run.mjs keep` in CI and expect exit code 0.

## Check a real campaign

Export a sanitized HAR from your browser and open it in [Maestro Redirect Timing](https://maestrogtm.com/redirect-timing/). The tool reads the file locally. Find the first hop where a tag disappears. To reproduce it, substitute synthetic values in the first sampler and the assertion's `expected` map, then model that hop in [run.mjs](run.mjs). Keep customer data and production URLs out of the fixture.
