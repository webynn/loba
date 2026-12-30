import type { Unit, Word } from '../content/types'
import { normalize } from './grading'
import { shuffle, type Rng } from './random'

/**
 * Quick Fingers: type each word while its meaning is in view, then type the same words again from the
 * meaning alone. The same rules as the Mac app's `TypeRound`. Nothing here touches the page.
 */

/** One written character and the key that makes it. Punctuation has no key: it fills itself in. */
export interface Cell {
  shown: string
  key: string | null
}
export interface Item {
  word: Word
  cells: Cell[]
  /** From memory: only the meaning shows, and letters open when the learner is stuck. */
  hidden: boolean
  opened: number[]
  misses: number
}
export interface Round {
  items: Item[]
  index: number
  at: number
  hits: number
  misses: number
  row: number
  /** When recent right keys came, in seconds of play. */
  times: number[]
  last: number
  limit: number
  /** Words of five letters a minute that earn the speed star. */
  star: number
}
export type Outcome = 'ignored' | 'right' | 'wrong' | 'word' | 'won'

/** ɛ and ɔ are typed with e and o, é with e. */
export function keyOf(c: string): string | null {
  if (c === ' ' || c === '\u00a0') return ' '
  const f = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace('ɛ', 'e').replace('ɔ', 'o')
  return /^[a-z]$/.test(f) ? f : null
}
/** A letter and the accents written over it stay together. */
export const cellsOf = (term: string): Cell[] =>
  (term.normalize('NFC').match(/\P{M}\p{M}*/gu) ?? []).map((shown) => ({ shown, key: keyOf(shown) }))
const count = (cells: Cell[]) => cells.filter((c) => c.key).length

/** Words that can be typed as they are written, and whose meaning does not give them away. */
export function fits(term: string, meaning: string) {
  const cells = cellsOf(term), n = count(cells)
  return n >= 2 && n <= 22 && !!meaning && !cells.some((c) => !c.key && /[\p{L}\p{N}]/u.test(c.shown)) && normalize(term) !== normalize(meaning)
}

/** The slowest speed that finishes in time. Every fifth level is a rest. Thumbs on glass are given longer. */
export const paceOf = (level: number, touch = false) =>
  Math.min(42, 13.2 + level * 0.8) * (level % 5 === 0 ? 0.88 : 1) * (touch ? 0.8 : 1)

const start = (item?: Item) => Math.max(0, item?.cells.findIndex((c) => c.key) ?? 0)

export function newRound(words: Word[], level: number, touch = false, rng: Rng = Math.random): Round {
  const item = (word: Word, hidden: boolean): Item => ({ word, cells: cellsOf(word.term), hidden, opened: [], misses: 0 })
  const again = shuffle(words, rng)
  // Never the word that was typed a moment ago.
  if (again.length > 1 && again[0] === words.at(-1)) [again[0], again[1]] = [again[1]!, again[0]!]
  const items = [...words.map((w) => item(w, false)), ...again.map((w) => item(w, true))]
  const pace = paceOf(level, touch)
  // Remembering takes longer than copying, so those letters count for more.
  const letters = items.reduce((n, i) => n + count(i.cells) * (i.hidden ? 1.6 : 1), 0)
  return { items, index: 0, at: start(items[0]), hits: 0, misses: 0, row: 0, times: [], last: 0, limit: Math.ceil((letters / 5 / pace) * 60), star: Math.round(pace * 1.5) }
}

export const isClean = (i: Item) => !i.misses && !i.opened.length
export const nextKey = (r: Round) => r.items[r.index]?.cells[r.at]?.key ?? null
/** The next key may be shown: always when copying, and from memory only once the letter has opened. */
export function hintKey(r: Round) {
  const item = r.items[r.index]
  return item && (!item.hidden || item.opened.includes(r.at)) ? nextKey(r) : null
}
export const lettersIn = (r: Round) => r.items.reduce((n, i) => n + count(i.cells), 0)
export const accuracy = (r: Round) => (r.hits + r.misses ? Math.floor((r.hits * 100) / (r.hits + r.misses)) : 100)
/** The whole round so far. */
export const average = (r: Round, t: number) => (t < 0.5 ? 0 : Math.round((r.hits / 5 / t) * 60))
/** The last few seconds, for the dial. */
export function speedNow(r: Round, t: number) {
  const span = Math.min(6, Math.max(1.5, t))
  return (r.times.filter((x) => x > t - span).length / 5 / span) * 60
}
export const starsOf = (r: Round, t: number) => 1 + (accuracy(r) >= 92 ? 1 : 0) + (average(r, t) >= r.star ? 1 : 0)

const change = (r: Round, item: Partial<Item>) => r.items.map((x, i) => (i === r.index ? { ...x, ...item } : x))

export function typeKey(r: Round, char: string, t: number): [Round, Outcome] {
  const item = r.items[r.index], k = keyOf(char)
  if (!item || !k) return [r, 'ignored']
  if (k !== nextKey(r)) {
    // Many people press space after a word. The game has already moved on, so it means nothing here.
    if (k === ' ' && r.at === start(item)) return [r, 'ignored']
    const opened = item.hidden && !item.opened.includes(r.at) ? [...item.opened, r.at] : item.opened
    return [{ ...r, misses: r.misses + 1, row: 0, last: t, items: change(r, { misses: item.misses + 1, opened }) }, 'wrong']
  }
  const hit = { ...r, hits: r.hits + 1, row: r.row + 1, last: t, times: [...r.times.slice(-120), t] }
  const n = item.cells.findIndex((c, i) => i > r.at && c.key)
  if (n > 0) return [{ ...hit, at: n }, 'right']
  const index = r.index + 1
  return [{ ...hit, index, at: start(r.items[index]) }, index >= r.items.length ? 'won' : 'word']
}

/** Opens a letter for someone who has stopped. */
export function nudge(r: Round, t: number): Round {
  const item = r.items[r.index]
  if (!item?.hidden || !r.hits || t - r.last <= 2.4 || item.opened.includes(r.at)) return r
  return { ...r, items: change(r, { opened: [...item.opened, r.at] }) }
}

/** The levels follow the course, four to six words at a time. */
export function typingLevels(units: Unit[], meaning: (w: Word) => string): Word[][] {
  const seen = new Set<string>(), out: Word[][] = []
  let bag: Word[] = []
  for (const u of units) {
    for (const w of u.words) {
      const id = normalize(w.term)
      if (seen.has(id) || !fits(w.term, meaning(w))) continue
      seen.add(id)
      bag.push(w)
    }
    while (bag.length >= 4) {
      const n = bag.length >= 10 ? 6 : bag.length >= 8 ? 4 : Math.min(6, bag.length)
      out.push(bag.slice(0, n))
      bag = bag.slice(n)
    }
  }
  return out
}

/** The keyboard on the screen, by place. Letters come from the learner's own layout. */
export const ROWS = [
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM'],
]
const LAYOUTS = {
  qwerty: ['qwertyuiop', 'asdfghjkl;', 'zxcvbnm'],
  azerty: ['azertyuiop', 'qsdfghjklm', 'wxcvbn,'],
  qwertz: ['qwertzuiop', 'asdfghjkl;', 'yxcvbnm'],
}
export type Layout = keyof typeof LAYOUTS
export const letterAt = (layout: Layout, code: string) => {
  for (const [i, row] of ROWS.entries()) {
    const n = row.indexOf(code)
    if (n >= 0) return keyOf([...LAYOUTS[layout][i]!][n]!)?.trim() || null
  }
  return null
}
/** One real key press is enough to tell the three apart, when it falls where they differ. */
export function layoutFrom(code: string, key: string, now: Layout): Layout {
  const k = key.toLowerCase()
  if (!/^[a-z]$/.test(k) || letterAt(now, code) === k) return now
  return (Object.keys(LAYOUTS) as Layout[]).find((l) => letterAt(l, code) === k) ?? now
}
