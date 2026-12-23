// Parse only the standard HAR fields required for navigation. Never return raw
// strings, query values or untrusted names, including in error messages.
const fields = [
  'utm_source','utm_medium','utm_campaign','utm_term','utm_content','utm_id',
  'utm_source_platform','utm_creative_format','utm_marketing_tactic',
  'gclid','gbraid','wbraid','dclid','gad_source','gad_campaignid','gclsrc',
  'msclkid','fbclid','ttclid','li_fat_id','twclid','srsltid','rdt_cid',
  'mc_cid','mc_eid','yclid','epik','ScCid','_gl'
]
const redirects = new Set([301,302,303,307,308])
const documents = new Set(['document','main_frame','mainframe','navigation','html','other',''])
function http(s, base) {
  if (typeof s !== 'string' || !s.trim()) return null
  try {
    const u = new URL(s,base)
    if (!['http:','https:'].includes(u.protocol)) return null
    u.hash = ''
    return u
  } catch { return null }
}
function destination(response, source) {
  const values = [response.redirectURL]
  if (Array.isArray(response.headers)) {
    for (const header of response.headers) {
      if (typeof header?.name === 'string' && header.name.toLowerCase() === 'location') values.push(header.value)
    }
  }
  const targets = new Set()
  for (const value of values) {
    if (value == null || (typeof value === 'string' && !value.trim())) continue
    const parsed = http(value,source)
    if (!parsed) return {reason:'invalid'}
    targets.add(parsed.href)
  }
  if (targets.size > 1) return {reason:'ambiguous'}
  if (!targets.size) return {reason:'missing'}
  return {target:new URL(targets.values().next().value)}
}
function changes(source, target) {
  const lost = [], changed = []
  if (target) for (const field of fields) {
    const before = source.searchParams.getAll(field)
    if (!before.length) continue
    const after = target.searchParams.getAll(field)
    if (!after.length) lost.push(field)
    else if (before.length !== after.length || before.some((v,i)=>v !== after[i])) changed.push(field)
  }
  return {lost,changed}
}
function row(entry,index) {
  const type = entry?._resourceType ?? entry?.request?._resourceType
  if (typeof type === 'string' && !documents.has(type.toLowerCase())) return null
  const source = http(entry?.request?.url)
  if (!source) return null
  const response = entry.response
  const code = response?.status
  const status = Number.isInteger(code) && code >= 100 && code <= 599 ? code : null
  const start = typeof entry.startedDateTime === 'string' ? Date.parse(entry.startedDateTime) : NaN
  const durationMs = Number.isFinite(entry.time) && entry.time >= 0 ? entry.time : null
  return {source,index,start,status,durationMs,page:entry.pageref,method:entry.request.method,
    redirect:redirects.has(status),...(redirects.has(status) ? destination(response,source) : {})}
}
function compatible(a,b) {
  if (a.page && b.page && a.page !== b.page) return false
  if (Number.isFinite(a.start) && Number.isFinite(b.start) && a.start !== b.start) {
    if (a.start > b.start) return false
  } else if (b.index <= a.index) return false
  if (!a.method || !b.method) return true
  if (a.status === 303) return b.method === 'GET' || b.method === 'HEAD'
  if ((a.status === 301 || a.status === 302) && a.method === 'POST' && b.method === 'GET') return true
  return a.method === b.method
}
function trace(root,seen) {
  const hops = [], urls = new Set()
  let cur = root, reason = null, finalStatus = null, durationMs = 0, timingIncomplete = false
  while (cur.redirect) {
    if (seen.has(cur)) { reason = 'loop'; break }
    seen.add(cur)
    urls.add(cur.source.href)
    const time = cur.durationMs
    if (time == null || !Number.isFinite(durationMs + time)) timingIncomplete = true
    else durationMs += time
    hops.push({status:cur.status,durationMs:time,...changes(cur.source,cur.target)})
    if (cur.reason) { reason = cur.reason; break }
    if (!cur.next) { reason = urls.has(cur.target.href) ? 'loop' : 'missing'; break }
    cur = cur.next
  }
  if (!cur.redirect) {
    finalStatus = cur.status
    if (!(finalStatus >= 200 && finalStatus < 300 || finalStatus === 304)) reason = 'failed'
  }
  return {complete:reason === null,reason,durationMs,timingIncomplete,finalStatus,hops}
}
export function analyze(har) {
  const entries = har?.log?.entries
  if (!Array.isArray(entries)) throw new TypeError('Expected a HAR file with log.entries.')
  const rows = entries.map(row).filter(Boolean)
  const redirectsOnly = rows.filter(r=>r.redirect)
  const byURL = new Map()
  for (const r of rows) {
    if (!byURL.has(r.source.href)) byURL.set(r.source.href,[])
    byURL.get(r.source.href).push(r)
  }
  // Reject multiple plausible destinations and competing claims on the same
  // request. Guessing either way could assign one campaign to another visit.
  const claims = new Map()
  for (const r of redirectsOnly) {
    if (!r.target) continue
    for (const candidate of byURL.get(r.target.href) ?? []) {
      if (!compatible(r,candidate)) continue
      if (r.next) { r.reason = 'ambiguous'; r.next = null; break }
      r.next = candidate
    }
    if (r.next) claims.set(r.next,(claims.get(r.next) ?? 0)+1)
  }
  const children = new Set()
  for (const r of redirectsOnly) {
    if (!r.next) continue
    if (claims.get(r.next) > 1) {r.next = null; r.reason = 'ambiguous'}
    else children.add(r.next)
  }
  const seen = new Set(), chains = []
  for (const r of redirectsOnly) if (!children.has(r)) chains.push(trace(r,seen))
  // Mixed missing timestamps and out-of-order rows can form a closed cycle.
  for (const r of redirectsOnly) if (!seen.has(r)) chains.push(trace(r,seen))
  chains.sort((a,b)=>Number(b.complete)-Number(a.complete))
  return {entries:entries.length, chains}
}
