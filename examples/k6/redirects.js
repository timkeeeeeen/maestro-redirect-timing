import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: 1,
  iterations: 1,
  maxRedirects: 0,
  thresholds: { checks: ['rate==1'] },
}

const port = __ENV.FIXTURE_PORT
if (!/^\d{1,5}$/.test(port) || Number(port) > 65535 || Number(port) < 1) {
  throw new Error('Run node run.mjs to start the local fixture.')
}
const origin = 'http://127.0.0.1:' + port
const expected = { utm_source: 'linkedin', utm_content: 'demo + guide', utm_campaign: 'q1' }

// Decode form-style spaces and preserve duplicate values. Check tags by name,
// since the fixture sorts parameters and changes how it encodes spaces.
function values(query, name) {
  const decode = value => decodeURIComponent(value.replace(/\+/g, ' '))
  return query.split('&').flatMap(pair => {
    const i = pair.indexOf('=')
    const key = decode(i < 0 ? pair : pair.slice(0, i))
    return key === name ? [i < 0 ? '' : decode(pair.slice(i + 1))] : []
  })
}

export default function () {
  let next = '/offer?' + Object.entries(expected)
    .map(([key, value]) => key + '=' + encodeURIComponent(value)).join('&')
  for (const [from, code, to] of [['/offer', 302, '/region'], ['/region', 307, '/demo']]) {
    const response = http.get(origin + next, { redirects: 0 })
    const location = response.headers.Location || ''
    // Only follow the exact local paths that the fixture is meant to serve.
    if (!check(response, {
      [from + ' returns ' + code]: r => r.status === code,
      [from + ' points to ' + to]: () => location.startsWith(to + '?') && !location.includes('#'),
    })) return
    const query = location.slice(to.length + 1)
    for (const [name, expectedValue] of Object.entries(expected)) {
      check(query, {
        [from + ' to ' + to + ' preserves ' + name]: q => {
          const matches = values(q, name)
          return matches.length === 1 && matches[0] === expectedValue
        },
      })
    }
    next = location
  }
  check(http.get(origin + next, { redirects: 0 }), { '/demo returns 200': r => r.status === 200 })
}
