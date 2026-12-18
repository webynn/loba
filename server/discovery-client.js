const french = document.documentElement.lang === 'fr';
const filter = document.querySelector('#filter');
if (filter) {
  const normalize = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('ɛ','e').replaceAll('ɔ','o').replace(/[’']/g,'');
  const rows = [...document.querySelectorAll('article')].map(el=>[el,normalize(el.textContent),normalize(el.querySelector("h3").textContent)]);
  const input = filter.querySelector('input');
  filter.hidden = false;
  function search() {
    const q = normalize(input.value.trim());
    let n = 0;
    for (const [el,text,term] of rows) {
      el.hidden = !text.includes(q);
      if (!el.hidden) {
        n++;
        el.style.order = !q || term === q ? 0 : term.startsWith(q) ? 1 : term.includes(q) ? 2 : 3;
      }
    }
    filter.querySelector('output').textContent = n ? n+' / '+rows.length : french ? 'Aucun résultat. Essayez un autre mot.' : 'No matches. Try another word.';
  }
  input.addEventListener('input',search);
  search();
}
const player = new Audio();
const notice = document.querySelector('#notice');
let active;
function stop() {
  active?.classList.remove('playing');
  active = null;
  player.pause();
}
player.onended = stop;
document.addEventListener('click',async event=>{
  const a = event.target.closest('.sound');
  if (!a || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const replay = a === active;
  stop();
  notice.textContent = '';
  if (replay) return;
  active = a;
  player.src = a.href;
  a.classList.add('playing');
  try { await player.play(); }
  catch {
    if (active !== a) return;
    stop();
    notice.textContent = french ? 'Audio indisponible. Réessayez.' : 'Audio unavailable. Try again.';
  }
});
