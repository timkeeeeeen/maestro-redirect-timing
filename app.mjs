import { analyze } from './engine.mjs'
const $ = id => document.getElementById(id)
const demo = () => {
  const tags = '?utm_source=linkedin&utm_medium=paid_social&utm_content=video'
  const a = 'https://example.org/start'+tags
  const b = 'https://example.org/en/'+tags
  const c = 'https://example.org/demo?utm_source=linkedin&utm_medium=paid_social'
  return {log:{entries:[[a,301,76,b],[b,302,164,c],[c,200,350,'']].map(([url,status,time,redirectURL])=>({request:{url,method:'GET'},response:{status,redirectURL},time}))}}
}
const ms = n => n==null ? 'Unknown' : (n>0 && n<0.1 ? '<0.1' : n.toLocaleString('en-US',{maximumFractionDigits:1}))+' ms'
const reasons = {missing:'The next request or redirect destination is missing.',ambiguous:'More than one destination or request could match this step.',invalid:'The redirect destination is invalid.',loop:'The path returns to an earlier address.',failed:'The final request did not succeed.'}
const item = (name,cls,text) => {
  const node = document.createElement(name)
  node.className = cls
  if(text!=null) node.textContent = text
  return node
}
let chains=[], revision=0
function checkBudget(){
  const c=chains[Number($('chain').value)]
  if(!c)return
  const field=$('limit'), result=$('margin')
  const input=field.value.trim()
  const report=(state,message)=>{
    field.setAttribute('aria-invalid',String(state==='invalid'))
    result.dataset.result=state
    result.textContent=message
  }
  if(!input)return report('empty','Enter a limit to check this chain.')
  if(!/^[0-9]+$/.test(input)||!Number.isSafeInteger(Number(input)))
    return report('invalid','Use a whole number of milliseconds, zero or more.')
  const incomplete=!c.complete||c.timingIncomplete
  if(!Number.isFinite(c.durationMs))return report('unknown','Unable to compare this total.')
  const diff=c.durationMs-Number(input)
  if(diff>0)return report('over',(incomplete?'At least ':'')+ms(diff)+' over budget')
  if(incomplete)return report('unknown','Incomplete data. Cannot confirm this chain is within budget.')
  report('within',diff===0?'Exactly at budget':ms(-diff)+' under budget')
}
function draw(){
  const c=chains[Number($('chain').value)]
  if(!c)return
  const report=$('report')
  report.replaceChildren()
  const length=c.hops.length
  const sum=c.hops.every(h=>h.durationMs===null)?'Unknown':ms(c.durationMs)
  checkBudget()
  $('summary').replaceChildren(item('h2','metric',sum),item('p','small',(c.timingIncomplete?'Known time across ':'Total time across ')+length+' observed redirect'+(length===1?'':'s')+(c.finalStatus?' · Final response '+c.finalStatus:'')))
  if(!c.complete)report.append(item('p','note','Partial chain. '+(reasons[c.reason]||'Review the log.')))
  if(c.timingIncomplete)report.append(item('p','note','The log lacks a usable time for at least one step.'))
  let offset=0
  for(const [i,h] of c.hops.entries()){
    const step=item('div','hop'), bar=item('div','bar'), track=item('div','track'), block=item('span','span')
    track.setAttribute('aria-hidden','true')
    const width=t=> (c.durationMs>0 ? Math.min(t/c.durationMs,1)*100 : 0)+'%'
    block.style.width=width(h.durationMs||0)
    block.style.marginLeft=width(offset)
    offset+=h.durationMs||0
    track.append(block)
    bar.append(item('span','', 'Step '+(i+1)+' · '+h.status),track,item('span','',ms(h.durationMs)))
    step.append(bar)
    if(h.lost.length)step.append(item('p','note','Dropped '+h.lost.join(', ')))
    if(h.changed.length)step.append(item('p','note','Changed '+h.changed.join(', ')))
    report.append(step)
  }
  const loss=c.hops.findIndex(h=>h.lost.length||h.changed.length)
  const slow=c.hops.reduce((a,h,i)=>(h.durationMs??-1)>(c.hops[a].durationMs??-1)?i:a,0)
  let advice=c.hops[slow].durationMs>0?'Start with step '+(slow+1)+'. Check whether the original link can go straight to its destination. ':''
  if(loss>=0)advice+='Check how step '+(loss+1)+' builds its destination URL. Compare the query parameters on both sides.'
  else if(c.complete)advice+='No changes detected in the campaign fields checked. The starting URL may have no tags.'
  report.append(item('p','tip',advice))
}
function clear(){
  revision++
  chains=[]
  $('file').value=''
  $('summary').replaceChildren()
  $('margin').textContent=''
  $('chain').replaceChildren()
  $('report').replaceChildren()
  $('results').hidden=$('reset').hidden=true
  $('message').textContent=''
}
let ownLimit=''
function show(har,sample){
  $('limit').value=sample?'200':ownLimit
  $('limit').oninput=()=>{
    if(!sample)ownLimit=$('limit').value
    checkBudget()
  }
  if(har?.log?.entries?.length>5000)throw Error()
  const result=analyze(har)
  chains=result.chains
  if(!chains.length){$('message').textContent='No HTTP redirects found. Check that the log includes the first request and that Preserve log was on.';return}
  $('source').textContent=(sample?'Example':'Your report')+' · '+result.entries+' log entries'
  chains.forEach((c,i)=>$('chain').append(new Option('Chain '+(i+1)+(c.complete?'':' · Partial'),String(i))))
  $('chain').hidden=chains.length<2
  $('reset').hidden=$('results').hidden=false
  draw()
}
$('chain').onchange=draw
$('reset').onclick=()=>{ownLimit='';$('limit').value='';clear();$('choose').focus()}
$('choose').onclick=()=>$('file').click()
$('demo').onclick=()=>{clear();show(demo(),true)}
$('file').onchange=async()=>{
  const file=$('file').files[0]
  if(!file)return
  clear()
  const id=revision
  try{
    if(file.size>10000000)throw Error()
    const text=await file.text()
    if(id===revision)show(JSON.parse(text),false)
  }catch{if(id===revision)$('message').textContent='Open a valid HAR file with up to 5,000 entries and a maximum size of 10 MB.'}
}
show(demo(),true)
