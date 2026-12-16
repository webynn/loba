import {randomUUID} from 'node:crypto';
import seed from '../data/shop.json' with {type:'json'};
import {fail} from './security.js';

// Runs inside Store.initialize's locked transaction. Never reseed after edits.
export async function installProducts(db) {
  const seeded=await db.query("INSERT INTO studio_migrations(name) VALUES('shop-products-v1') ON CONFLICT DO NOTHING RETURNING name");
  if (!seeded.rows.length) return;
  for (const [position,p] of seed.entries()) {
    const {id, ...content}=p;
    content.featured=['book','cards','gift'].includes(id);
    await db.query('INSERT INTO shop_products(id,content,published,position) VALUES($1,$2,true,$3)',
      [id,JSON.stringify(content),position+1]);
  }
}

export function canManageShop(email, env=process.env) {
  return Boolean(email) && [env.ADMIN_EMAIL, ...(env.SHOP_MANAGERS||'').split(',')]
    .some(s => s?.trim().toLowerCase()===email.toLowerCase());
}

const columns='id, content, position, version, published, deleted_at IS NOT NULL AS deleted, photo IS NOT NULL AS uploaded';
function product(row, studio) {
  const {id,content,position,version,published,deleted,uploaded}=row;
  const image=uploaded ? (studio?'/api/admin/products/':'/api/shop/products/')+id+'/image?v='+version : null;
  return {id,...content,image,...(studio?{position,version,published,deleted}:{})};
}
export async function listProducts(pool, studio=false) {
  const {rows}=await pool.query(`SELECT ${columns} FROM shop_products
    ${studio ? '' : 'WHERE published AND deleted_at IS NULL'} ORDER BY position, created_at, id`);
  return rows.map(row=>product(row,studio));
}
export async function productImage(pool,id,studio=false) {
  const {rows}=await pool.query(`SELECT photo FROM shop_products WHERE id=$1
    ${studio ? '' : 'AND published AND deleted_at IS NULL'}`,[id]);
  if (!rows[0]?.photo) throw fail(404,'Photo not found.');
  return rows[0].photo;
}

// Only baseline or progressive JPEGs of bounded dimensions, served as images.
function boundedJpeg(data) {
  if (data.length<100 || data.length>2097152 || data.readUInt16BE(0)!==0xffd8 ||
      data.readUInt16BE(data.length-2)!==0xffd9) return false;
  let frame=false;
  for(let offset=2;offset+4<data.length;) {
    if(data[offset]!==0xff) return false;
    const marker=data[offset+1], size=data.readUInt16BE(offset+2);
    if(size<2 || offset+size+2>data.length) return false;
    if(marker===0xda) return frame;
    if(marker===0xc0 || marker===0xc2) {
      if(size<11 || frame) return false;
      const h=data.readUInt16BE(offset+5), w=data.readUInt16BE(offset+7);
      if(!w || !h || Math.max(h,w)>4096) return false;
      frame=true;
    }
    offset+=size+2;
  }
  return false;
}

export function productInput(input, previous) {
  const invalid=()=>{ throw fail(400,'Check the product details.'); };
  const text=(s,max)=>{
    if (typeof s!=='string' || !s.trim() || s.length>max || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s)) invalid();
    return s.trim();
  };
  const translation=fields=>{
    if (!Array.isArray(fields) || fields.length!==3) invalid();
    return [text(fields[0],100),text(fields[1],80),text(fields[2],1200)];
  };
  const {price,category,audience,featured,position,published,tile,photo}=input ?? {};
  if (!Number.isInteger(price) || price<1 || price>9999999 ||
      !Number.isInteger(position) || position<1 || position>9999 ||
      !['play','read','home','gifts'].includes(category) || !['kids','adults','family'].includes(audience) ||
      typeof featured!=='boolean' || typeof published!=='boolean') invalid();
  // The editor re-encodes local images as JPEG to strip metadata and shrink uploads.
  let jpeg=null;
  if (photo!==undefined) {
    if (typeof photo!=='string'||photo.length>2800000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo)) invalid();
    jpeg=Buffer.from(photo,'base64');
    if (!boundedJpeg(jpeg)) invalid();
  }
  const keepPhoto=tile===null && !jpeg && previous?.uploaded===true;
  if (tile===null ? !jpeg&&!keepPhoto : jpeg||!Number.isInteger(tile)||tile<0||tile>7)
    throw fail(400,'Choose a product photo.');
  const content={price,category,audience,featured,tile,en:translation(input.en),fr:translation(input.fr)};
  return {content,position,published,jpeg,keepPhoto};
}

export async function changeProduct(pool, email, action, id, input) {
  if (!['create','edit','delete','restore'].includes(action)) throw fail(405,'Method not allowed.');
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    let old, result;
    if (action!=='create') {
      old=(await db.query(`SELECT ${columns} FROM shop_products WHERE id=$1 FOR UPDATE`,[id])).rows[0];
      if (!old) throw fail(404,'Product not found.');
      if (old.version!==input?.version || old.deleted!==(action==='restore'))
        throw fail(409,'Product changed. Reload the list and try again.');
    }
    if (action==='delete' || action==='restore') {
      result=await db.query(`UPDATE shop_products SET deleted_at=CASE WHEN $2 THEN now() ELSE NULL END,
        published=false,version=version+1,updated_at=now() WHERE id=$1 RETURNING ${columns}`,[id,action==='delete']);
    } else {
      const {content,position,published,jpeg,keepPhoto}=productInput(input,old);
      const params=[old?.id ?? randomUUID(), JSON.stringify(content), position, published, jpeg];
      result=old
        ? await db.query(`UPDATE shop_products SET content=$2,position=$3,published=$4,
            photo=CASE WHEN $6 THEN photo ELSE $5 END,version=version+1,updated_at=now()
            WHERE id=$1 RETURNING ${columns}`,[...params,keepPhoto])
        : await db.query(`INSERT INTO shop_products(id,content,position,published,photo)
            VALUES($1,$2,$3,$4,$5) RETURNING ${columns}`,params);
    }
    const saved=product(result.rows[0],true);
    const verb={create:'product created',edit:'product updated',delete:'product removed',restore:'product restored'}[action];
    await db.query('INSERT INTO studio_activity(admin_email,action,lesson_title) VALUES($1,$2,$3)',[email,verb,saved.fr[0]]);
    await db.query('COMMIT');
    return saved;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally { db.release(); }
}
