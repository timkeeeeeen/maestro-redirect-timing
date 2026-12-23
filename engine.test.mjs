import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze} from './engine.mjs'
const make = (path,status=200,location='',time=100,extra={}) => ({
  request:{url:new URL(path,'https://private.invalid/').href,method:'GET'},
  response:{status,redirectURL:location,headers:[]},time,...extra
})
const run = (...entries)=>analyze({log:{entries}})
const chain = (...entries)=>run(...entries).chains[0]
const at = i=>({startedDateTime:new Date(i*1000).toISOString()})
test('relative path and Location header, hash excluded, no terminal duration',()=>{
 const first=make('/folder/initial?utm_source=hello&utm_campaign=example&gclid=1',301,'../next?utm_source=hello&utm_campaign=other#one',1.25)
 const second=make('/next?utm_source=hello&utm_campaign=other',302,'',2.5)
 second.response.headers=[{name:'lOcAtIoN',value:'//private.invalid/end?utm_source=hello'}]
 assert.deepEqual(run(first,second,make('/end?utm_source=hello#two',200,'',999)),{entries:3,chains:[
  {complete:true,reason:null,finalStatus:200,durationMs:3.75,timingIncomplete:false,hops:[
   {status:301,durationMs:1.25,lost:['gclid'],changed:['utm_campaign']},
   {status:302,durationMs:2.5,lost:['utm_campaign'],changed:[]}
  ]}
 ]})
})
test('decoded equal values, repeated keys, empty values and query-only redirects',()=>{
 const result=chain(make('/a?utm_term=red+blue&fbclid=a&fbclid=b&msclkid=',307,'?utm_term=red%20blue&fbclid=a'),make('/a?utm_term=red%20blue&fbclid=a'))
 assert.deepEqual(result.hops[0],{status:307,durationMs:100,changed:['fbclid'],lost:['msclkid']})
})
test('timestamps override input order and earlier matches do not count',()=>{
 const result=chain(make('/b',200,'',0,at(1)),make('/c',200,'',0,at(4)),make('/b',308,'/c',3,at(3)),make('/a',303,'/b',2,at(2)))
 assert.equal(result.complete,true)
 assert.equal(result.durationMs,5)
 assert.deepEqual(result.hops.map(h=>h.status),[303,308])
})
test('unknown timing is reported without discarding observed zero or positive times',()=>{
 const r=chain(make('/a',302,'/b',-1),make('/b',302,'/c',0),make('/c',307,'/d',8),make('/d'))
 assert.equal(r.complete,true)
 assert.equal(r.timingIncomplete,true)
 assert.equal(r.durationMs,8)
 assert.deepEqual(r.hops.map(h=>h.durationMs),[null,0,8])
})
test('missing next response does not mask known losses, absent Location does not imply loss',()=>{
 const a=chain(make('/?gclid=a',302,'/b'))
 assert.equal(a.reason,'missing')
 assert.deepEqual(a.hops[0].lost,['gclid'])
 const b=chain(make('/?gclid=a',301))
 assert.equal(b.reason,'missing')
 assert.deepEqual(b.hops[0].lost,[])
})
test('competing destinations, pages and conflicting headers',()=>{
 const r=make('/a',302,'/b',1,{pageref:'pageA'})
 assert.equal(chain(r,make('/b'),make('/b')).reason,'ambiguous')
 assert.equal(chain(r,make('/b',200,'',1,{pageref:'pageB'})).reason,'missing')
 r.response.headers=[{name:'Location',value:'/c'}]
 assert.equal(chain(r,make('/b')).reason,'ambiguous')
})
test('converging requests cannot double-count a shared redirect',()=>{
 const {chains}=run(make('/a',302,'/c',2),make('/b',301,'/c',4),make('/c',308,'/d',8),make('/d'))
 assert.deepEqual(chains.map(c=>c.reason),[null,'ambiguous','ambiguous'])
 assert.equal(chains.reduce((sum,c)=>sum+c.durationMs,0),14)
})
test('loops terminate but a repeated URL with a real final request succeeds',()=>{
 const loop=[make('/a',301,'/b'),make('/b',302,'/a')]
 assert.equal(chain(...loop).reason,'loop')
 assert.equal(chain(...loop,make('/a')).complete,true)
})
test('ignore assets and spurious redirects on successful responses',()=>{
 assert.deepEqual(run(make('/a',200,'/b'),make('/b',301,'/c',10,{_resourceType:'script'}),make('/c'),null).chains,[])
})
test('failure status, incompatible method, invalid target',()=>{
 const a=make('/a',307,'/b')
 assert.equal(chain(a,make('/b',503)).reason,'failed')
 assert.equal(chain(a,make('/b',503)).finalStatus,503)
 const b=make('/b')
 b.request.method='POST'
 assert.equal(chain(a,b).reason,'missing')
 assert.equal(chain(make('/a',302,'data:text/plain,secret')).reason,'invalid')
})
test('output and validation errors exclude all input text other than recognized field names',()=>{
 const r=run(make('/secret?utm_source=secret&secret=foo&utm_secret=123',302,'https://secret.invalid/?utm_source=bar'))
 assert.doesNotMatch(JSON.stringify(r),/secret|private|invalid|https|foo|bar|123/)
 for(const v of [null,{},'secret',{log:{entries:'secret'}}]) assert.throws(()=>analyze(v),{name:'TypeError',message:'Expected a HAR file with log.entries.'})
 assert.deepEqual(run(),{entries:0,chains:[]})
})
