import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {growth} from '../server/growth.js';
import {listProducts,productImage,changeProduct} from '../server/products.js';
import {cartLines} from '../server/shop.js';

export async function checkShopAndGrowth(store) {
  const {pool}=store, email='test@example.com';
  const publicList=()=>listProducts(pool);
  const change=(action,p)=>changeProduct(pool,email,action,p.id,p);
  const initial=await listProducts(pool,true);
  assert.equal(initial.length,8);
  assert.deepEqual(initial.filter(p=>p.featured).map(p=>p.id),['book','cards','gift']);
  const book=initial.find(p=>p.id==='book');
  const photo=await readFile(new URL('../learn/src/shop/goods.jpg',import.meta.url));
  const draft=await change('create',{...book,tile:null,photo:photo.toString('base64'),published:false,price:500,fr:['Test','Livre','Essai']});
  assert.notEqual(draft.id,book.id);
  assert.equal((await publicList()).length,8);
  await assert.rejects(productImage(pool,draft.id),{status:404});
  assert.ok(photo.equals(await productImage(pool,draft.id,true)));
  const live=await change('edit',{...draft,published:true});
  assert.ok(photo.equals(await productImage(pool,live.id)));
  assert.equal(live.version,2);
  await assert.rejects(change('edit',draft),{status:409});
  const bag=[{id:live.id,quantity:2,price:500}];
  assert.equal(cartLines(bag,await publicList())[0].fr[0],'Test');
  const updated=await change('edit',{...live,price:650});
  const changedList=await publicList();
  assert.throws(()=>cartLines(bag,changedList),{status:409});
  const deleted=await change('delete',updated);
  assert.equal(deleted.deleted,true);
  await assert.rejects(productImage(pool,deleted.id),{status:404});
  const after=await publicList();
  assert.throws(()=>cartLines(bag,after),{status:400});
  const restored=await change('restore',deleted);
  assert.equal(restored.published,false);
  assert.equal(restored.price,650);
  assert.equal(restored.deleted,false);
  await change('delete',book);
  await store.initialize({});
  assert.equal((await publicList()).length,7);
  assert.equal((await listProducts(pool,true)).length,9);
  await assert.rejects(productImage(pool,book.id),{status:404});
  assert.equal((await store.activity())[0].action,'product removed');

  const empty=await growth(pool,30);
  assert.equal(empty.days.length,30);
  assert.equal(empty.active,0);
  const first=await store.createLearner({name:'First',email:'first@example.org',password:'practice-test-121'});
  const second=await store.createLearner({name:'Second',email:'second@example.org',password:'practice-test-122'});
  await pool.query("UPDATE learners SET created_at=now()-interval '2 days' WHERE id=$1",[first.id]);
  const [yesterday,today]=empty.days.slice(-2).map(d=>d.day);
  await store.saveProgress(first.id,{activeDays:[yesterday,yesterday,today,'bad','2099-01-01'],lastActiveDay:today});
  await store.saveProgress(second.id,{activeDays:'malformed'});
  const r=await growth(pool,7);
  assert.equal(r.active,1);
  assert.equal(r.days.length,7);
  assert.deepEqual(r.days.slice(-2),[
    {day:yesterday,created:0,total:1,active:1},
    {day:today,created:1,total:2,active:1}
  ]);
  await store.saveProgress(second.id,{activeDays:[yesterday],lastActiveDay:today});
  const more=await growth(pool,14);
  assert.equal(more.active,2);
  assert.equal(more.days.at(-2).active,1);
  assert.equal(more.days.at(-1).active,2);
  await store.deleteLearner(first.id);
  assert.equal((await growth(pool,7)).active,1);
  await store.deleteLearner(second.id);
}
