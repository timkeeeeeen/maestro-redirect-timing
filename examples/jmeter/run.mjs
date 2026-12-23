import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { mkdtemp, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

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

// JMeter can exit successfully even when one of its assertions failed.
// Read the tab-separated results and fail closed if any sample is missing.
async function checkResults(file, visits) {
  const [header, ...lines] = (await readFile(file, 'utf8')).trimEnd().split(/\r?\n/)
  const keys = header.split('\t')
  for (const field of ['label', 'responseCode', 'success', 'failureMessage']) {
    if (!keys.includes(field)) throw Error('Missing JTL field ' + field)
  }
  const expected = ['/offer', '/region', '/demo']
  let ok = lines.length === expected.length && visits.length === expected.length
  for (const [i, line] of lines.entries()) {
    const fields = line.split('\t')
    const get = key => fields[keys.indexOf(key)]
    const passed = get('success') === 'true'
    console.log(get('label'), get('responseCode'), passed ? 'PASS' : 'FAIL', get('failureMessage') || '')
    if (!passed || get('label') !== expected[i] || visits[i] !== expected[i]) ok = false
  }
  if (!ok) console.error('Stopped after ' + visits.length + ' local requests.')
  return ok
}

const visits = []
app.on('request', req => visits.push(req.url.split('?')[0]))
const out = await mkdtemp(join(tmpdir(), 'redirect-test-'))
console.log('Results:', out)
app.listen(0, '127.0.0.1')
await once(app, 'listening')
try {
  const plan = fileURLToPath(new URL('./redirects.jmx', import.meta.url))
  const results = join(out, 'samples.jtl')
  const args = ['-n', '-t', plan, '-l', results, '-j', join(out, 'jmeter.log'),
    '-Jfixture.port=' + app.address().port, '-Jjmeterengine.nongui.port=0',
    '-Jjmeter.save.saveservice.output_format=csv', '-Jjmeter.save.saveservice.default_delimiter=\\t',
    '-Jjmeter.save.saveservice.print_field_names=true',
    '-Jjmeter.save.saveservice.assertion_results_failure_message=true']
  const child = spawn('jmeter', args, { stdio: 'inherit', cwd: out,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, JAVA_HOME: process.env.JAVA_HOME,
      HEAP: '-Xms128m -Xmx384m', JVM_ARGS: '-Djava.awt.headless=true' } })
  const [code] = await once(child, 'close')
  if (code !== 0) throw Error('JMeter exited with ' + code)
  if (!await checkResults(results, visits)) process.exitCode = 1
} catch (err) {
  console.error(err.code === 'ENOENT' ? 'Install JMeter and put jmeter on your PATH.' : err.message)
  process.exitCode = 2
} finally {
  app.close()
}
