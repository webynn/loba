const base = 'https://congolingo.com';
// Each pair shares a learning activity and links back to its translation.
export const guides = [
  {paths:['/learn-lingala','/fr/apprendre-le-lingala'], lessons:[1,2],
    title:['Learn Lingala for free','Apprendre le lingala gratuitement'],
    intro:['Start with a greeting. Ask how someone is, answer, then say goodbye. Play both parts of the conversation before your next call.',
      'Commencez par saluer un proche. Demandez de ses nouvelles, répondez puis prenez congé. Jouez les deux rôles avant votre prochain appel.']},
  {paths:['/learn-swahili','/fr/apprendre-le-swahili'], lessons:[1,3], code:'sw',
    title:['Learn Swahili for free','Apprendre le swahili gratuitement'],
    intro:['Greet a relative in Swahili. Pick a family photo and introduce the people in it using the words below.',
      'Saluez un proche en swahili. Choisissez une photo de famille et présentez les personnes qui y figurent avec les mots ci-dessous.']},
  {paths:['/lingala-for-kids','/fr/lingala-pour-enfants'], lessons:[1,3,7],
    title:['Lingala for kids','Le lingala pour les enfants'],
    intro:['Play a listening game at home. Play one word without showing the screen. Can your child point to the right person or object? Now swap roles.',
      'Jouez en famille. Faites écouter un mot sans montrer l’écran. Votre enfant peut-il désigner la bonne personne ou le bon objet ? Inversez les rôles.'],art:1},
  {paths:['/kinshasa-lingala','/fr/lingala-de-kinshasa'], lessons:[62,63,64],
    title:['Kinshasa Lingala','Le lingala de Kinshasa'],
    intro:['Practise a family call with the Kin 24 lessons. Listen to a word, then hear it in a sentence. Try repeating the sentence from memory.',
      'Préparez un appel en famille avec les leçons Kin 24. Écoutez un mot, puis une phrase qui l’emploie. Essayez de la répéter de mémoire.'],art:2},
  {paths:['/lingala-phrases','/fr/phrases-en-lingala'], lessons:[1,4,8,11], phrases:true,
    title:['Everyday Lingala phrases','Phrases du quotidien en lingala'],
    intro:['Practise short sentences for greetings, meals, travel and shopping. Cover the translation and say what each sentence means.',
      'Entraînez-vous à saluer quelqu’un, à parler des repas, à vous déplacer et à faire les courses. Cachez la traduction et retrouvez le sens de chaque phrase.']},
  {paths:['/lingala-dictionary','/fr/dictionnaire-lingala'], dictionary:true,art:1,
    title:['Lingala dictionary','Dictionnaire lingala'],
    intro:['Look up a word in Lingala, English or French. Listen to the pronunciation and explore examples from CongoLingo lessons.',
      'Cherchez un mot en lingala, en français ou en anglais. Écoutez sa prononciation et découvrez des exemples tirés des leçons CongoLingo.']}
];
const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const url = path => base + path;
const lessonName = (c,i) => esc(i ? c.title : c.titleEn || c.title);
const key = term => term.trim().normalize('NFC').toLowerCase();
function groupWords(course) {
  const groups = new Map();
  for (const c of course) for (const raw of c.words || []) {
    // Older counting lessons store a shared numeral in the French field.
    const w = !raw.en && /^\d+$/.test(raw.fr) ? {...raw,en:raw.fr} : raw;
    if (!w.term?.trim() || !w.en || !w.fr) continue;
    const k = key(w.term);
    if (!groups.has(k)) groups.set(k, []);
    const senses = groups.get(k);
    const same = senses.find(s => key(s.en) === key(w.en) && key(s.fr) === key(w.fr) && s.example === w.example);
    if (!same) senses.push({...w});
    else same.audio ||= w.audio;
  }
  return [...groups].sort(([a],[b]) => a.localeCompare(b,'ln'));
}
function render(page,i,course) {
  const t = (en,fr) => i ? fr : en;
  const lang = t('en','fr'), other = t('fr','en'), code = page.code || 'ln';
  const link = page.paths[i], title = page.title[i], intro = page.intro[i];
  const play = (id,term) => /^[a-f0-9-]{36}$/.test(id) ?
    `<a class="sound" href="/api/v1/audio/${id}" aria-label="${t('Listen to','Écouter')} ${esc(term)}"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 9h4l5-5v16l-5-5H3z"/><path d="M15 8q4 4 0 8m3-11q7 7 0 14" stroke="currentColor" stroke-width="2" fill="none"/></svg></a>` : '';
  const card = senses => {
    const w = senses[0];
    return `<article><div class="row"><h3 lang="${code}">${esc(w.term)}</h3>${play(senses.find(s=>s.audio)?.audio,w.term)}</div>
    ${senses.map((s,k) => `${senses.slice(0,k).some(prev=>key(prev.en)===key(s.en)&&key(prev.fr)===key(s.fr)) ? '' : `<p>${esc(s[lang])}${s[other] && s[other] !== s[lang] ? ` <span lang="${other}">· ${esc(s[other])}</span>` : ''}</p>`}
    ${s.example ? `<div class="example"><div class="row"><b lang="${code}">${esc(s.example)}</b>${play(s.exampleAudio,s.example)}</div>${esc(i?s.exampleFr:s.exampleEn)}</div>` : ''}`).join('')}</article>`;
  };
  let body;
  if (page.dictionary) {
    const groups = groupWords(course);
    if (!groups.length) return null;
    body = `<section><h2>${groups.length} ${t('words and expressions','mots et expressions')}</h2>
    <div id="filter" hidden><input type="search" aria-label="${t('Search the dictionary','Chercher dans le dictionnaire')}" placeholder="${t('Search','Rechercher')} · mbote, hello, bonjour"><output aria-live="polite"></output></div>
    <div class="grid">${groups.map(([,s])=>card(s)).join('')}</div></section>`;
  } else {
    body = course.filter(c=>page.lessons.includes(c.position)).map(c=>{
      const words = page.phrases ? (c.sentences || []).map(s=>({...s,term:s.answer})) : c.words;
      const entries = (words || []).filter(w=>w.term && w[lang]);
      return entries.length ? `<section><h2>${lessonName(c,i)}</h2><div class="grid">${entries.map(w=>card([w])).join('')}</div></section>` : '';
    }).join('');
    if (!body) return null;
  }
  const lesson = `/learn/home?course=${code}&amp;ui=${lang}#play`;
  const cta = `<a class="cta" href="${lesson}">${t('Try a free lesson','Essayer une leçon gratuite')} →</a>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} | CongoLingo</title><meta name="description" content="${esc(intro)}">
  <link rel="canonical" href="${url(link)}">
  ${['en','fr','x-default'].map((l,j)=>`<link rel="alternate" hreflang="${l}" href="${url(page.paths[j%2])}">`).join('')}
  <link rel="stylesheet" href="/discovery.css"><script defer src="/learning-counts.js"></script><script defer src="/discovery.js"></script></head>
  <body><header><a class="brand" href="/learn/home?ui=${lang}"><img src="/community/wave.webp" alt="">CongoLingo</a>
  <a href="${page.paths[1-i]}" lang="${other}" hreflang="${other}">${t('Français','English')}</a></header>
  <main><div class="hero"><div><h1>${title}</h1><p>${intro}</p>
  ${page.dictionary ? '<a class="cta" href="#words">'+t('Browse words','Parcourir les mots')+' ↓</a>' : cta}</div>
  <img src="/community/kapi-${page.art || 0}.webp" alt=""></div>
  <div id="words"><div id="notice" role="status"></div>${body}</div>
  <section class="next"><h2>${t('Keep learning with Kapi','Continuez avec Kapi')}</h2>${cta}
  <p><a href="https://apps.apple.com/app/congolingo/id6836552772">App Store · iOS</a> · <a href="https://play.google.com/store/apps/details?id=com.congolingo.loba">Google Play · Android</a></p></section></main>
  <footer>${guides.filter(p=>p!==page).map(p=>`<a href="${p.paths[i]}">${p.title[i]}</a>`).join('')}</footer></body></html>`;
}

export async function discovery(path,res,store,method) {
  function send(type,data,status=200) {
    res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':status===200?'public, max-age=60':'no-store',
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
    res.end(method==='HEAD'?undefined:data);
    return true;
  }
  if (path==='/googlec952a5e5c0f26324.html') return send('text/html', 'google-site-verification: googlec952a5e5c0f26324.html');
  if (path==='/robots.txt') return send('text/plain', 'User-agent: *\nAllow: /\nSitemap: '+base+'/sitemap.xml\n');
  if (path==='/sitemap.xml') {
    const paths = ['/learn/home', ...guides.flatMap(p=>p.paths)];
    return send('application/xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(p=>'<url><loc>'+url(p)+'</loc></url>').join('')+'</urlset>');
  }
  const page = guides.find(p=>p.paths.includes(path));
  if (!page) return false;
  const course = (await store.published()).map(l=>l.content).filter(c=>c.language===(page.code || 'ln'));
  const html = render(page,page.paths.indexOf(path),course);
  return html ? send('text/html',html) : send('text/plain','Course temporarily unavailable',503);
}
