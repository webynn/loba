import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createApp} from '../server/app.js';
import {canManageShop,productInput} from '../server/products.js';
import {shopCheckout} from '../server/shop.js';
import {growth} from '../server/growth.js';
import seed from '../data/shop.json' with {type:'json'};

const origin='https://studio.example.org';
async function call(app,url,method='GET',headers={}) {
  const req=Object.assign(Readable.from([Buffer.from('{}')]),{url,method,
    headers:{origin,'content-type':'application/json',...headers},socket:{remoteAddress:'127.0.0.1'}});
  const result={};
  await app(req,{setHeader(){},writeHead(status,headers){Object.assign(result,{status,headers});},end(body){result.body=body;}});
  return result;
}

test('Only shop managers can change merchandise, with a Studio session and approved origin',async()=>{
  const env={ADMIN_EMAIL:'owner@example.org',SHOP_MANAGERS:'Mary@shop.example.org, josie@example.org'};
  assert.equal(canManageShop('owner@example.org',env),true);
  assert.equal(canManageShop('mary@shop.example.org',env),true);
  assert.equal(canManageShop('josie@example.org',env),true);
  assert.equal(canManageShop('guest@example.org',env),false);
  const app=createApp({session:async()=>({email:'editor@unlisted.invalid'})},{origin});
  for (const url of ['/api/admin/growth','/api/admin/products','/api/admin/products/book/image'])
    assert.equal((await call(app,url)).status,401);
  for (const [method,url] of [['POST',''],['DELETE','/book'],['PUT','/book'],['POST','/book/restore']]){
    const path='/api/admin/products'+url;
    assert.equal((await call(app,path,method)).status,401);
    assert.equal((await call(app,path,method,{cookie:'loba_session=demo'})).status,403);
    assert.equal((await call(app,path,method,{origin:'https://other.example.org'})).status,403);
  }
  await assert.rejects(growth({},999),{status:400});
});
test('Catalog validation enforces USD cents, both languages, image type and visibility',()=>{
  const value={...seed[0],published:false,featured:false,position:1};
  const clean=productInput(value);
  assert.equal(clean.content.price,1499);
  assert.equal(clean.content.id,undefined);
  for (const fields of [{price:1.1},{price:'2'},{price:0},{position:0},{position:1.5},{featured:0},
    {published:'true'},{en:['Name']},{fr:[' ','a','b']},{audience:'any'},{category:'fake'},
    {tile:-1},{tile:null},{tile:null,photo:Buffer.from('<svg></svg>').toString('base64')}])
    assert.throws(()=>productInput({...value,...fields}),{status:400});
  assert.equal(productInput({...value,tile:null},{uploaded:true}).keepPhoto,true);
});
test('Live shop API uses only published rows and never exposes editor data or credentials',async()=>{
  const app=createApp({pool:{query:async sql=>{
    assert.match(sql,/WHERE published AND deleted_at IS NULL/);
    return {rows:[{id:'book',content:{price:455},version:3,position:2,published:true,deleted:false,uploaded:true}]};
  }}},{origin});
  const r=await call(app,'/api/shop');
  assert.equal(r.status,200);
  const payload=JSON.parse(r.body);
  assert.deepEqual(payload.products,[{id:'book',price:455,image:'/api/shop/products/book/image?v=3'}]);
  assert.ok(!('key' in payload));
});
test('Checkout rejects retired products and stale prices before requesting a payment',async()=>{
  const input={mode:'test',items:[{id:'book',price:749,quantity:1}]};
  const run=products=>shopCheckout(input,origin,{mode:'test'},()=>assert.fail('Unexpected checkout'),products);
  await assert.rejects(run([]),{status:400});
  await assert.rejects(run([{id:'book',price:500}]),{status:409});
});
test('Studio serves growth, product editor and original merchandise images',async()=>{
  const app=createApp({}, {origin});
  for(const file of ['growth.js','products.js','goods.webp','play.webp']){
    const result=await call(app,'/admin/'+file);
    assert.equal(result.status,200);
    assert.ok(result.body.length>100);
  }
});
