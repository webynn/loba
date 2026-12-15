import type { Catalog, Word } from '../content/types'
import type { GameState } from '../game/state'
import { unitUnlocked } from '../game/rules'
import basics from './basics.json'

export const embedded = ['runner', 'gems', 'river', 'wires', 'academy', 'heritage', 'market']
export function numberName(n: number) {
  const { units, ten, tens, and, hundred } = basics.languages.ln.numbers
  if (n === 100) return hundred
  const t = Math.floor(n / 10),
    u = n % 10
  return [t === 1 ? ten : t > 1 ? tens + ' ' + units[t] : '', t && u ? and : '', units[u]]
    .filter(Boolean)
    .join(' ')
}
export function marketWords(pool: Word[], fr: boolean) {
  return [
    ...Array.from({ length: 100 }, (_, i) => {
      const word = numberName(i + 1)
      const found = pool.find(
        (w) => w.audio && (w.term.toLowerCase() === word || w.en === String(i + 1) || w.fr === String(i + 1)),
      )
      return { word: found?.term || word, audio: found?.audio }
    }),
    ...basics.languages.ln.colors.map((c) => {
      const found = pool.find((w) => w.audio && (w.en.toLowerCase() === c.en || w.fr.toLowerCase() === c.fr))
      return { word: found?.term || c.term, label: fr ? c.fr : c.en, hex: c.hex, audio: found?.audio }
    }),
  ]
}
export function makeDeck(id: string, s: GameState, catalog: Catalog, saved: object, still: boolean) {
  const { lang, ui } = s,
    fr = ui === 'fr' || lang === 'en'
  const entries = (code: string) => {
    const all = catalog.curriculum[code] || []
    return all.filter((_, i) => unitUnlocked(s, all, i))
  }
  const open = entries(lang)
  const cards = [...new Set(id === 'river' ? [lang, 'ln', 'sw'] : [lang])].flatMap((code) =>
    entries(code).flatMap((u) => [
      ...u.words.map((w) => ({ ...w, code, phrase: false })),
      ...(id === 'river' ? u.sentences.map((w) => ({ ...w, term: w.answer, code, phrase: true })) : []),
    ]),
  )
  const market =
    id === 'market'
      ? marketWords(
          (catalog.curriculum.ln || []).flatMap((u) => u.words),
          fr,
        )
      : []
  const deck = {
    code: lang,
    fr,
    still,
    quiet: !s.sound,
    language: catalog.languages.find((l) => l.code === lang)?.name[ui] || lang,
    externalSave: true,
    canClose: true,
    lockCourse: true,
    state: saved,
    log: JSON.stringify(saved),
    runnerProgress: JSON.stringify(saved),
    sentences: open.flatMap((u) =>
      u.sentences.map((w) => ({ prompt: fr ? w.fr : w.en, answer: w.answer, distractors: w.distractors })),
    ),
    words: cards.map((w, id) => ({
      id,
      code: w.code,
      answer: w.term,
      prompt: fr ? w.fr : w.en,
      phrase: w.phrase,
      audio: !!w.audio,
    })),
  }
  return { deck, cards, market }
}
