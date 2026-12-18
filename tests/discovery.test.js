import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createApp} from '../server/app.js';
import {guides} from '../server/discovery.js';

const origin = 'https://congolingo.com';
const id = '12345678-1234-1234-1234-123456789012';
const words = [
  {term:'Mbote',fr:'Bonjour',en:'Hello',audio:id},
  {term:'mbote',fr:'Bonjour',en:'Hello',example:'<script>bad()</script>'},
  {term:'Moko',fr:'1',en:''}
];
const published = () => ['ln','sw'].flatMap(language=>[1,3,62].map(position=>({content:{
  language,position,title:'Saluer',titleEn:'Greetings',words,
  sentences:[{answer:'Mbote',fr:'Bonjour',en:'Hello'}]
}})));
async function start(t,source=published) {
  const server = createServer(createApp({published:source},{origin}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  return (path,method='GET')=>fetch('http://127.0.0.1:'+server.address().port+path,{method});
}
test('crawlable routes, reciprocal locale links, HEAD and assets',async t=>{
  const get = await start(t);
  assert.match(await (await get('/robots.txt')).text(),/Sitemap: https:\/\/congolingo.com\/sitemap.xml/);
  const xml = await (await get('/sitemap.xml')).text();
  assert.ok(!xml.includes('/studio') && !xml.includes('/account'));
  for(const p of guides) for(const [i,path] of p.paths.entries()){
    assert.ok(xml.includes('<loc>'+origin+path+'</loc>'));
    const res = await get(path);
    assert.equal(res.status,200);
    const html = await res.text();
    assert.ok(html.includes('<html lang="'+(i?'fr':'en')+'">'));
    assert.ok(html.includes('rel="canonical" href="'+origin+path+'"'));
    assert.ok(html.includes('rel="alternate" hreflang="'+(i?'en':'fr')+'" href="'+origin+p.paths[1-i]+'"'));
    assert.ok(html.includes('Mbote'));
    assert.equal((await get(path,'HEAD')).status,200);
  }
  for (const asset of ['/discovery.js','/discovery.css']) assert.equal((await get(asset)).status,200);
});
test('dictionary groups variants, handles numerals, escapes content and plays published audio',async t=>{
  const get = await start(t);
  const html = await (await get('/lingala-dictionary')).text();
  assert.equal(html.split('<article>').length-1,2);
  assert.ok(html.includes('/api/v1/audio/'+id));
  assert.ok(html.includes('Moko'));
  assert.ok(html.includes('&lt;script&gt;') && !html.includes('<script>bad'));
});
test('empty courses do not return indexable empty pages',async t=>{
  const get = await start(t,()=>[]);
  assert.equal((await get('/lingala-dictionary')).status,503);
  assert.equal((await get('/learn-lingala')).status,503);
});

test('public homepage supplies visible links and structured app data before React runs', async()=>{
  const {homeDiscovery}=await import('../server/home-discovery.js');
  const html=homeDiscovery('<html lang="fr"><head></head><body><div id="root"></div></body></html>');
  const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(data.name,'CongoLingo');
  assert.equal(data.offers.price,'0');
  assert.match(html,/href="\/fr\/dictionnaire-lingala"/);
  assert.match(html,/href="\/lingala-dictionary"/);
});

test('public counters accept only valid events from approved origins',async t=>{
  const writes=[];
  const server=createServer(createApp({pool:{query:async(sql,args)=>writes.push(args)}},{origin}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const post=(source,action,host=origin)=>fetch('http://127.0.0.1:'+server.address().port+'/api/public/learning-count',
    {method:'POST',headers:{'Content-Type':'application/json',Origin:host},body:JSON.stringify({source,action})});
  assert.equal((await post('ChatGPT','visit','https://example.org')).status,403);
  assert.equal((await post('visitor-123','visit')).status,400);
  assert.equal((await post('ChatGPT','purchase')).status,400);
  assert.equal((await post('ChatGPT','finish')).status,204);
  assert.deepEqual(writes,[['ChatGPT','finish']]);
});
