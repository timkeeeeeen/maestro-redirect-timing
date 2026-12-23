# Check campaign tags across two redirects with k6

A redirect can drop the label for an ad and still deliver the right page. Run this example to see which hop lost the label. For a browser trace from a real campaign, open [Maestro Redirect Timing](https://maestrogtm.com/redirect-timing/).

## Run it locally

Install [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) and Node.js 22 or later. From this directory, run these commands separately.

```sh
node run.mjs keep
node run.mjs drop
```

The first run passes all 11 checks. In the second run, the redirect from `/region` to `/demo` drops `utm_content`. The final page still returns 200. Look for the failed check named `/region to /demo preserves utm_content`. The threshold requires every check to pass, so k6 exits with code 99 and the Node runner passes that code back to the shell.

## Compare the failures

| Argument | What changes | Expected result |
| --- | --- | --- |
| keep | Reorders fields and encodes spaces as plus signs | Pass |
| drop | Removes the creative label | Fail on the second hop |
| change | Replaces the label with banner | Fail on the second hop |
| duplicate | Adds the same label twice | Fail on the second hop |
| wrong-page | Sends the visitor to a different path | Stop before following it |
| error | Returns 500 from the final page | Fail on the final response |

The fixture starts on a random loopback port and exits after the run. It uses synthetic values, one virtual user, and one iteration. The test makes at most three HTTP requests. No accounts, imports from remote modules, or live ad clicks are involved.

## Adapt the example

Keep one known-good route and one failing route in your test environment. Replace the sample tags in `expected` with the values you expect to survive each hop. Update the two paths and status codes together if your redirect rules differ. The example expects relative paths on the same origin. It stops when a redirect points elsewhere.

The label `demo + guide` includes both spaces and a literal plus. Form decoding distinguishes a space written as `+` from a plus written as `%2B`. Checking each value separately also catches duplicates. A string comparison of the entire query would incorrectly fail the passing example.

For continuous integration, run `node run.mjs keep` after installing the prerequisites. The other modes demonstrate failures on purpose. The test checks HTTP responses. Check browser navigation, consent, and analytics events separately.
