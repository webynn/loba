import { readFile, readdir } from 'node:fs/promises'
import { fail } from './security.js'

// These are the same self-contained WebView games shipped with Android.
// Keep game code and its inline-script policy isolated from learner accounts.
const games = {
  gems: 'GemQuest',
  runner: 'kapi-run',
  river: 'congo-river',
  wires: 'word-wires',
  market: 'market',
  heritage: 'heritage',
  academy: 'mandombe',
}
const root = new URL('./arcade/', import.meta.url)
const base64 = (name) => readFile(new URL(name, root), 'base64')
const bootstrap = `<script>
(() => {
  if(window===parent)return
  const tell = value => parent.postMessage({activity:value},location.origin)
  window.WiresAudio = window.GemQuestHost = {postMessage:tell}
  addEventListener('error',e=>{if(e.message && !e.message.startsWith('ResizeObserver loop'))tell('error')})
  let booted=false
  addEventListener('message',e=>{
    if(e.source!==parent || e.origin!==location.origin)return
    if(e.data.voice) return window.GemQuestVoiceDone?.(...e.data.voice)
    if(booted || !e.data.init)return
    booted=true
    const params=e.data.init
    for(const el of document.querySelectorAll('script[type="application/x-game"]')){
      const script=document.createElement('script')
      script.textContent=el.textContent.replace(/__(CONGOLINGO_GEM_QUEST_DECK|DECK|PROGRESS|SAVE|FR|STILL|QUIET|DATA)__/g,(_,key)=>params[key])
      el.replaceWith(script)
    }
  })
  tell('init')
})()
</script>`

export async function arcade(req, res, id) {
  if (!Object.hasOwn(games, id)) throw fail(404, 'Unknown game')
  let html = await readFile(new URL(games[id] + '.html', root), 'utf8')
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]
  if (html.includes('__FONT__')) html = html.replaceAll('__FONT__', await base64('game_fredoka.ttf'))
  if (html.includes('__ACTOR__')) html = html.replaceAll('__ACTOR__', await base64('wires-kapi.png'))
  if (id === 'heritage') {
    const art = await Promise.all(Array.from({ length: 10 }, (_, i) => base64('voyage' + i + '.jpg')))
    html = html
      .replace('__ART__', art.join(','))
      .replace('__DATA__', await base64('heritage.txt'))
      .replace('__MAP__', await base64('drc-map.json'))
  }
  if (id === 'academy') {
    const media = {}
    const books = new URL('../../learn/src/practice/books/', root)
    for (const dir of [root, books]) {
      const assets = (await readdir(dir)).filter((f) => /^(kc_\w+\.wav|book_\w+\.jpg)$/.test(f))
      await Promise.all(
        assets.map(async (f) => {
          media[f.slice(0, -4)] = await readFile(new URL(f, dir), 'base64')
        }),
      )
    }
    html = html.replace('__MEDIA__', JSON.stringify(media))
  }
  html = html
    .replaceAll('<script>', '<script type="application/x-game">')
    .replace('</body>', bootstrap + '</body>')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  res.setHeader(
    'Content-Security-Policy',
    policy + "; sandbox allow-scripts; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
  )
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, max-age=300' })
  res.end(req.method === 'HEAD' ? undefined : html)
}
