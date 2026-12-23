import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'

const mode = process.argv[2] ?? 'keep'
if (!['keep', 'drop', 'change', 'duplicate', 'wrong-page', 'error'].includes(mode)) {
  console.error('Use keep, drop, change, duplicate, wrong-page, or error.')
  process.exit(2)
}
const app = createServer((req, res) => {
  const { pathname, searchParams: params } = new URL(req.url, 'http://127.0.0.1')
  if (pathname === '/offer' || pathname === '/region') {
    const last = pathname === '/region'
    if (last && mode === 'drop') params.delete('utm_content')
    if (last && mode === 'change') params.set('utm_content', 'banner')
    if (last && mode === 'duplicate') params.append('utm_content', 'demo + guide')
    const path = last ? (mode === 'wrong-page' ? '/other' : '/demo') : '/region'
    params.sort()
    res.writeHead(last ? 307 : 302, { Location: path + '?' + params })
  } else {
    res.writeHead(mode === 'error' ? 500 : pathname === '/demo' ? 200 : 404)
  }
  res.end()
})
app.listen(0, '127.0.0.1')
await once(app, 'listening')
try {
  const script = fileURLToPath(new URL('./redirects.js', import.meta.url))
  const args = ['run', '--no-usage-report', '--no-color', '--quiet',
    '--no-thresholds=false', '-e', 'FIXTURE_PORT=' + app.address().port, script]
  const child = spawn('k6', args, { stdio: 'inherit',
    env: { PATH: process.env.PATH, HOME: process.env.HOME, K6_NO_UPDATE_CHECK: 'true' } })
  const [code] = await once(child, 'exit')
  process.exitCode = code ?? 1
} catch (err) {
  console.error(err.code === 'ENOENT' ? 'Install k6 and put it on your PATH.' : err.message)
  process.exitCode = 1
} finally {
  app.close()
}
