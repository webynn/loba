const StudioProducts = (() => {
  const path='/api/admin/products';
  const tr=(en,fr)=>StudioI18n.locale==='fr'?fr:en;
  const groups=()=>({kids:tr('Kids','Enfants'),adults:tr('Adults','Adultes'),family:tr('Family','Famille')});
  const categories=()=>({play:tr('Toys & games','Jeux et jouets'),read:tr('Books & journals','Livres et carnets'),home:tr('Everyday','Au quotidien'),gifts:tr('Gift sets','Coffrets')});
  const status=p=>p.deleted?'trash':p.published?'published':'draft';
  const money=cents=>new Intl.NumberFormat(StudioI18n.locale,{style:'currency',currency:'USD'}).format(cents/100);
  const thumbnail=p=>p.image?`<img class="product-thumb" src="${esc(p.image)}" alt="">`:
    `<span class="product-thumb tile-${p.tile}" aria-hidden="true"></span>`;
  const options=(map,selected)=>Object.entries(map).map(([k,v])=>`<option value="${k}" ${k===selected?'selected':''}>${esc(v)}</option>`).join('');
  let items=[], filter='all', term='', writable=false, generation=0, busy=false;
  const root=()=>document.getElementById('products-view');
  const editor=()=>document.getElementById('product-editor');
  function clear() {
    generation++; items=[]; term=''; filter='all'; writable=false;
    if(editor().open)editor().close();
    editor().replaceChildren(); root().replaceChildren();
  }
  async function load() {
    const request=++generation;
    root().textContent=tr('Loading products…','Chargement des produits…');
    try {
      const data=await api(path);
      if(request!==generation)return;
      writable=data.canEdit; items=data.products;
      const mode={preview:tr('Preview · Payments off','Aperçu · Paiements désactivés'),test:tr('Test payments','Paiements de test'),live:tr('Live payments','Paiements activés')}[data.mode];
      const filters={all:t('All'),published:t('Published'),draft:tr('Drafts','Brouillons'),trash:tr('Trash','Corbeille')};
      root().innerHTML=`<section class="panel">
        <header class="panel-head"><div><h2>${tr('Kapi shop','Boutique Kapi')}</h2><p class="muted">${mode} · USD</p></div>
        <div class="product-actions"><a class="link-btn" href="/learn/store" rel="noopener" target="_blank">${tr('View shop','Voir la boutique')}${icon('external')}</a>
        ${writable?`<button id="add-product" class="btn primary">${icon('plus')}${tr('New product','Nouveau produit')}</button>`:''}</div></header>
        ${writable?'':`<p class="product-info">${tr('Only the owner and shop managers can edit the catalog.','Seuls le propriétaire et les responsables de la boutique peuvent modifier le catalogue.')}</p>`}
        <div class="product-filters">
          <input id="find-product" type="search" value="${esc(term)}" placeholder="${tr('Search products','Rechercher un produit')}" aria-label="${tr('Search products','Rechercher un produit')}">
          <select id="product-status" aria-label="${tr('Visibility','Visibilité')}">${options(filters,filter)}</select>
        </div><div id="product-count" role="status"></div><div id="product-rows"></div></section>`;
      if(writable)$('add-product').onclick=()=>edit(null);
      $('find-product').oninput=e=>{term=e.target.value; draw();};
      $('product-status').onchange=e=>{filter=e.target.value; draw();};
      $('product-rows').onclick=e=>{
        if(busy||!writable)return;
        const button=e.target.closest('button[data-product-id]');
        const item=button && items.find(p=>p.id===button.dataset.productId);
        if(!item)return;
        if(button.dataset.action==='edit')edit(item);
        else changeVisibility(item);
      };
      draw();
    } catch(error) {
      if(request!==generation)return;
      root().innerHTML=`<p role="alert">${esc(error.message)} <button class="link-btn">${t('Try again')}</button></p>`;
      root().querySelector('button').onclick=load;
    }
  }

  function draw() {
    const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
    const rows=items.filter(p=>(filter==='all'?!p.deleted:status(p)===filter)
      && norm([...p.en,...p.fr,categories()[p.category],p.id].join(' ')).includes(norm(term.trim())));
    const trash=items.filter(p=>p.deleted).length, live=items.filter(p=>p.published).length;
    $('product-count').textContent=tr(`${rows.length} shown · ${live} published · ${trash} in trash`,`${rows.length} affichés · ${live} publiés · ${trash} dans la corbeille`);
    $('product-rows').innerHTML=rows.map(p=>{
      const [name,kind]=p[StudioI18n.locale];
      const button=(label,action,cls='')=>`<button class="btn sm ${cls}" data-product-id="${esc(p.id)}" data-action="${action}" aria-label="${label} · ${esc(name)}">${label}</button>`;
      return `<article class="product-line">
        ${thumbnail(p)}
        <div><h3>${esc(name)}</h3><p class="byline">${esc(kind)} · ${groups()[p.audience]}</p>
          <span class="byline">${categories()[p.category]}${p.featured&&!p.deleted?tr(' · Featured',' · En vedette'):''}</span></div>
        <b>${money(p.price)}</b>
        <span class="badge ${p.published?'published':'draft'}">${p.deleted?tr('Removed','Supprimé'):p.published?t('Published'):t('Draft')}</span>
        <div class="product-actions">
          ${p.published?`<a class="icon-btn" target="_blank" rel="noopener" href="/learn/store?item=${esc(p.id)}" aria-label="${tr('View','Voir')} · ${esc(name)}">${icon('external')}</a>`:''}
          ${!writable?'':p.deleted?button(tr('Restore draft','Restaurer le brouillon'),'restore'):
            button(tr('Edit','Modifier'),'edit')+button(t('Delete'),'delete','danger-ghost')}
        </div></article>`;
    }).join('')||`<div class="empty">${tr('No products here.','Aucun produit ici.')}</div>`;
  }
  async function changeVisibility(p) {
    const name=p[StudioI18n.locale][0];
    if(!p.deleted&&!confirm(tr(`Move “${name}” to trash? It will disappear from the shop. You can restore it as a draft.`,
      `Mettre « ${name} » à la corbeille ? Le produit disparaîtra de la boutique. Vous pourrez le restaurer en brouillon.`)))return;
    busy=true;
    try {
      await api(path+'/'+p.id+(p.deleted?'/restore':''),{method:p.deleted?'POST':'DELETE',body:JSON.stringify({version:p.version})});
      toast(p.deleted?tr('Restored as draft','Brouillon restauré'):tr('Moved to trash','Produit mis à la corbeille'));
      if(p.deleted)filter='draft';
      await load(); refresh();
    } catch(e) {toast(e.message);}
    finally {busy=false;}
  }

  async function resize(file) {
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)throw Error();
    const bitmap=await createImageBitmap(file);
    try {
      const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext('2d');
      context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const jpeg=canvas.toDataURL('image/jpeg',.87);
      if(jpeg.length>2796200 || !jpeg.startsWith('data:image/jpeg;base64,'))throw Error();
      return jpeg;
    } finally {bitmap.close();}
  }

  function edit(p) {
    const dialog=editor(), label=p?tr('Edit product','Modifier le produit'):tr('New product','Nouveau produit');
    const field=(name,label,value,max)=>`<label class="field">${label}<input name="${name}" required maxlength="${max}" value="${esc(value)}"></label>`;
    const copy=lang=>`<div class="form-section" lang="${lang}">
      <h3>${lang==='fr'?'Français':'English'}</h3>
      ${field(lang+'Name',lang==='fr'?'Nom':'Name',p?.[lang][0],100)}
      ${field(lang+'Kind',lang==='fr'?'Type de produit':'Product type',p?.[lang][1],80)}
      <label class="field">Description<textarea name="${lang}Description" required rows="4" maxlength="1200">${esc(p?.[lang][2])}</textarea></label></div>`;
    const next=Math.min(9999,Math.max(0,...items.filter(v=>!v.deleted).map(v=>v.position))+1);
    dialog.innerHTML=`<form>
      <header class="sheet-head"><div><h2 id="product-title">${label}</h2></div><button class="icon-btn" type="button" data-cancel aria-label="${t('Close')}">${icon('x')}</button></header>
      <div class="sheet-body">
        <div class="product-upload"><div id="product-preview">${p?thumbnail(p):icon('bag')}</div>
          <label class="field">${tr('Product photo','Photo du produit')}
          <input type="file" name="picture" accept="image/jpeg,image/png,image/webp">
          <small>${tr('JPEG, PNG or WebP up to 10 MB. Square photos work best.','JPEG, PNG ou WebP de 10 Mo maximum. Privilégiez le format carré.')}</small></label>
        </div>
        <details><summary>${tr('Choose an existing illustration','Choisir une illustration existante')}</summary>
          <div class="product-tiles">${Array.from({length:8},(_,tile)=>`<button type="button" data-tile="${tile}" aria-pressed="${p?.tile===tile}" aria-label="${tr('Illustration','Illustration')} ${tile+1}">${thumbnail({tile})}</button>`).join('')}</div>
        </details>
        <div class="product-grid">
          <label class="field">${tr('Price in USD','Prix en USD')}<input name="price" type="number" required step="0.01" min="0.01" max="99999.99" value="${p?(p.price/100).toFixed(2):''}" placeholder="0.00"></label>
          <label class="field">${tr('Display order','Ordre d’affichage')}<input name="position" type="number" required min="1" max="9999" value="${p?.position??next}"></label>
          <label class="field">${tr('Category','Catégorie')}<select name="category">${options(categories(),p?.category)}</select></label>
          <label class="field">${tr('Audience','Public')}<select name="audience">${options(groups(),p?.audience)}</select></label>
        </div>
        <div class="product-grid">${copy('en')}${copy('fr')}</div>
        <div class="product-options">
          <label><input name="published" type="checkbox" ${p?.published?'checked':''}> ${tr('Publish in the shop','Publier dans la boutique')}</label>
          <label><input name="featured" type="checkbox" ${p?.featured?'checked':''}> ${tr('Feature on the homepage when published','Afficher en page d’accueil après publication')}</label>
        </div>
      </div>
      <footer class="sheet-foot"><p role="alert" class="form-error" id="product-error"></p>
       <div><button type="button" class="btn" data-cancel>${t('Cancel')}</button><button class="btn primary" type="submit"></button></div>
      </footer></form>`;
    const form=dialog.querySelector('form'), el=form.elements, submit=form.querySelector('[type=submit]');
    let tile=p?.tile??null, photo, dirty=false, preparing=false;
    const error=$('product-error');
    const buttonLabel=()=>submit.textContent=el.published.checked?tr('Save & publish','Enregistrer et publier'):tr('Save draft','Enregistrer le brouillon');
    el.published.onchange=buttonLabel; buttonLabel();
    form.oninput=()=>{ dirty=true; };
    const discard=()=>!busy&&!preparing&&(!dirty||confirm(tr('Discard your changes?','Abandonner vos modifications ?')));
    dialog.oncancel=e=>{if(!discard())e.preventDefault();};
    form.querySelectorAll('[data-cancel]').forEach(b=>b.onclick=()=>{if(discard())dialog.close();});
    const tiles=[...form.querySelectorAll('[data-tile]')];
    const preview=()=>{
      $('product-preview').innerHTML=thumbnail({tile,image:photo});
      tiles.forEach(b=>b.setAttribute('aria-pressed',String(tile===Number(b.dataset.tile))));
    };
    tiles.forEach(b=>b.onclick=()=>{
      if(preparing||busy)return;
      dirty=true; tile=Number(b.dataset.tile); photo=undefined; el.picture.value=''; error.textContent=''; preview();
    });
    el.picture.onchange=async()=>{
      const file=el.picture.files[0]; if(!file)return;
      submit.disabled=preparing=el.picture.disabled=true;error.textContent='';
      try {photo=await resize(file);tile=null;preview();}
      catch {el.picture.value='';error.textContent=tr('Choose a valid image up to 10 MB.','Choisissez une image valide de 10 Mo maximum.');}
      finally {submit.disabled=preparing=el.picture.disabled=false;}
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(preparing||busy)return;
      if(tile===null&&!photo&&!p?.image){error.textContent=t('Choose a product photo.');el.picture.focus();return;}
      const copy=lang=>['Name','Kind','Description'].map(k=>el[lang+k].value.trim());
      const input={en:copy('en'),fr:copy('fr'),price:Math.round(el.price.valueAsNumber*100),position:el.position.valueAsNumber,
        category:el.category.value,audience:el.audience.value,featured:el.featured.checked,published:el.published.checked,
        tile,photo:photo?.split(',')[1],version:p?.version};
      busy=true; submit.disabled=true;error.textContent='';
      form.querySelector('.sheet-body').inert=true;
      try {
        await api(p?path+'/'+p.id:path,{method:p?'PUT':'POST',body:JSON.stringify(input)});
        dialog.close();term='';filter='all';
        toast(input.published?tr('Product published','Produit publié'):tr('Draft saved','Brouillon enregistré'));
        await load();refresh();
      } catch(ex){error.textContent=ex.message;}
      finally {busy=false;submit.disabled=false;form.querySelector('.sheet-body').inert=false;}
    };
    dialog.showModal();
  }
  return {load,clear};
})();
