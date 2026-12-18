// A keyboard-accessible chart with an exact daily table for every range.
const StudioGrowth = (() => {
  let range=30, mode='daily', generation=0, report;
  const fr=(en,fr)=>StudioI18n.locale==='fr'?fr:en;
  const number=v=>v.toLocaleString(StudioI18n.locale);
  const percent=(n,d)=>d?(n/d).toLocaleString(StudioI18n.locale,{style:'percent',maximumFractionDigits:1}):'—';
  const label=day=>new Date(day+'T12:00:00Z').toLocaleDateString(StudioI18n.locale,{month:'short',day:'numeric',timeZone:'UTC'});
  const panel=()=>document.getElementById('growth');
  async function load() {
    const root=panel(), request=++generation;
    root.setAttribute('aria-busy','true');
    if (!report) root.textContent=fr('Loading growth…','Chargement de la croissance…');
    try {
      const data=await api('/api/admin/growth?days='+range);
      if(request!==generation)return;
      report=data;
      draw();
    } catch {
      if(request!==generation)return;
      root.innerHTML='<p role="alert">'+fr('Growth could not load.','Impossible de charger les statistiques.')+' <button class="link-btn">'+t('Try again')+'</button></p>';
      root.querySelector('button').onclick=load;
    } finally { if(request===generation)root.removeAttribute('aria-busy'); }
  }
  function draw(focus) {
    const root=panel(), {days,active}=report, n=days.length, last=days[n-1];
    const joined=days.reduce((a,d)=>a+d.created,0);
    const title=fr('Learner growth','Croissance des apprenants');
    const created=fr('New accounts','Nouveaux comptes'), used=fr('Active learners','Apprenants actifs');
    const total=fr('Total accounts','Comptes au total'), rate=fr('Utilization','Utilisation');
    const metrics=[[created,number(joined)],[used,number(active)],
      [rate,percent(active,last.total)],[total,number(last.total)]];
    const daily=mode==='daily', ratios=mode==='rate';
    const values=days.map(d=>daily?d.active:ratios?(d.total?100*d.active/d.total:0):d.total);
    const max=Math.max(4,...values,...(daily?days.map(d=>d.created):[]));
    const step=[1,2,3,5,10,15,20,25,50,100,250,500,1000].find(x=>x*4>=max)||Math.ceil(max/4000)*1000;
    const top=step*4, x=i=>1000*(i+.5)/n, y=v=>192*(1-v/top);
    const points=values.map((v,i)=>x(i)+','+y(v)).join(' ');
    const lineColor=daily?'#007562':'#1442bc';
    const controls=(key,choices,value)=>'<div class="segments">'+choices.map(([id,name])=>
      '<button data-'+key+'="'+id+'" aria-pressed="'+(value===id)+'">'+name+'</button>').join('')+'</div>';
    const labels=[...new Set([0, Math.round((n-1)/3),Math.round(2*(n-1)/3),n-1])];
    root.innerHTML=`
      <header class="panel-head"><div><h2>${title}</h2><p class="muted">${label(days[0].day)} – ${label(last.day)} · ${fr('Today is partial','Journée en cours')}</p></div>
        ${controls('period',[7,14,30].map(v=>[v,v+' '+t('days')]),range)}</header>
      <div class="growth-metrics">${metrics.map(([name,v])=>`<div><span>${name}</span><strong>${v}</strong></div>`).join('')}</div>
      <details><summary>${fr('Web activity by referral source','Activité Web par source')}</summary>
        <p>${fr('Event counts, not unique visitors. Other includes unknown sources. Store clicks do not confirm installs.', 'Nombre d’actions, sans décompte des visiteurs uniques. Other inclut les sources inconnues. Un clic ne confirme pas une installation.')}</p>
        <div style="overflow:auto"><table><thead><tr><th>Source</th><th>${fr('Entries','Entrées')}</th><th>${fr('Quiz starts','Débuts')}</th><th>${fr('Finished','Terminés')}</th><th>iOS</th><th>Android</th></tr></thead>
        <tbody>${(report.referrals||[]).map(r=>`<tr><th>${r.source}</th>${['visit','start','finish','ios','android'].map(key=>`<td>${number(r[key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>
      <div class="growth-toolbar">
        ${controls('series',[['daily',fr('Daily','Par jour')],['total',fr('Cumulative','Cumul')],['rate',rate]],mode)}
        <div class="growth-key">${daily?`<span class="g-bars">${created}</span><span class="g-line">${used}</span>`:ratios?fr('Daily active share','Part active du jour'):total}</div>
      </div>
      <div class="growth-plot" role="slider" tabindex="0" aria-label="${fr('Explore by day','Explorer par jour')}" aria-valuemin="1" aria-valuemax="${n}">
        ${[0,1,2,3,4].map(i=>`<div class="g-grid"><span>${number((4-i)*step)}${ratios?'%':''}</span></div>`).join('')}
        <svg viewBox="0 0 1000 192" preserveAspectRatio="none" aria-hidden="true">
          ${daily?days.map((d,i)=>`<rect x="${x(i)-260/n}" y="${y(d.created)}" width="${520/n}" height="${192-y(d.created)}" rx="3" fill="#83cdff" stroke="none"/>`).join('')
            :`<polygon points="${x(0)},192 ${points} ${x(n-1)},192" fill="#edf5ff" stroke="none"/>`}
          <polyline points="${points}" vector-effect="non-scaling-stroke" stroke="${lineColor}" stroke-width="3" fill="none"/>
        </svg>
        <span class="g-cursor"><b></b></span>
      </div>
      <div class="g-axis">${labels.map(i=>'<span>'+label(days[i].day)+'</span>').join('')}</div>
      <div class="g-readout"></div>
      <p class="g-note">${fr('Utilization is the share of current accounts that practiced at least once in this period. Signups use UTC. Practice uses synced local dates and excludes guests.','L’utilisation correspond à la part des comptes actuels ayant pratiqué au moins une fois sur la période. Inscriptions en UTC, pratique selon les dates locales synchronisées, hors invités.')}</p>
      <details><summary>${t('View daily counts')}</summary><div class="g-table"><table><thead><tr>
        ${[fr('Date','Date'),created,used,rate,total].map(v=>'<th scope="col">'+v+'</th>').join('')}</tr></thead>
        <tbody>${[...days].reverse().map(d=>`<tr><th scope="row">${label(d.day)}</th><td>${d.created}</td><td>${d.active}</td><td>${percent(d.active,d.total)}</td><td>${d.total}</td></tr>`).join('')}</tbody>
      </table></div></details>`;
    const plot=root.querySelector('.growth-plot');
    let index=n-1;
    function inspect(i) {
      index=Math.min(n-1,Math.max(0,i));
      const d=days[index];
      const readout=[label(d.day),created+' '+number(d.created),used+' '+number(d.active),rate+' '+percent(d.active,d.total),total+' '+number(d.total)].join('  ·  ');
      root.querySelector('.g-readout').textContent=readout;
      plot.setAttribute('aria-valuenow',String(index+1));
      plot.setAttribute('aria-valuetext',readout);
      plot.style.setProperty('--x',x(index)/10+'%');
      plot.style.setProperty('--y',y(values[index])/192*100+'%');
    }
    inspect(index);
    plot.onpointermove=plot.onpointerdown=e=>{
      const rect=plot.getBoundingClientRect();
      if(rect.width)inspect(Math.floor(n*(e.clientX-rect.left)/rect.width));
    };
    plot.onkeydown=e=>{
      const i=({ArrowLeft:index-1,ArrowDown:index-1,ArrowUp:index+1,ArrowRight:index+1,Home:0,End:n-1})[e.key];
      if(typeof i==='number'){e.preventDefault();inspect(i);}
    };
    root.querySelectorAll('[data-period]').forEach(b=>b.onclick=async()=>{
      range=Number(b.dataset.period);
      await load();
      root.querySelector('[data-period][aria-pressed=true]')?.focus({preventScroll:true});
    });
    root.querySelectorAll('[data-series]').forEach(b=>b.onclick=()=>{
      mode=b.dataset.series; draw('[data-series][aria-pressed=true]');
    });
    if(focus)root.querySelector(focus)?.focus({preventScroll:true});
  }
  function clear(){++generation;report=null;panel().replaceChildren();}
  return {load,clear};
})();
