import type { QueryClient } from '@tanstack/react-query'
import { meQuery } from '../account/api'
import { game } from '../game/store'

let client: QueryClient
export function connectLeague(qc: QueryClient) {
  client = qc
}
export async function digest(s: string) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(s.trim().toLowerCase().normalize()),
  )
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}
export function weekOf(date: Date) {
  const d = new Date(date)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}
type Entry = { kind: string; id: string; day: string; term?: string }
export type Board = {
  board: { alias: string; points: number; words: number; games: number; rank: number; mine: boolean }[]
  ticket?: string
  duel?: { alias: string; mine: number; theirs: number; outcome: string }
  left?: boolean
}
export async function identity() {
  const email = client?.getQueryData(meQuery.queryKey)?.learner?.email
  const lang = game.get().lang
  if (!email || !['ln', 'sw'].includes(lang)) return
  const owner = await digest(email),
    week = weekOf(new Date())
  return { owner, week, lang, key: 'cl.league.' + owner + '.' + lang + '.' + week }
}
function entries(key: string): Entry[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}
export async function syncLeague(action = 'sync', code = ''): Promise<Board> {
  const who = await identity()
  if (!who) throw Error()
  const { owner, week, lang, key } = who
  const res = await fetch('/api/learn/league', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      code: code.trim().toUpperCase(),
      lang,
      week,
      owner,
      events: action === 'leave' ? [] : entries(key),
    }),
  })
  if (!res.ok) throw Error(String(res.status))
  const data = await res.json()
  if (data.left) localStorage.removeItem(key + '.joined')
  else localStorage.setItem(key + '.joined', 'yes')
  return data
}
let timer: number
export function activity(kind: string, term?: string) {
  void (async () => {
    const who = await identity()
    if (!who) return
    const hash = term ? await digest(term) : undefined
    const { key } = who,
      data = entries(key),
      day = new Date().toISOString().slice(0, 10)
    if (data.length >= 600 || (hash && data.some((e) => e.term === hash))) return
    const group = (k: string) =>
      ['lesson', 'word'].includes(k)
        ? k
        : ['review', 'radio', 'book', 'voice', 'phrase', 'story'].includes(k)
          ? 'practice'
          : 'game'
    if (
      data.filter((e) => e.day === day && group(e.kind) === group(kind)).length >=
      ({ word: 50, lesson: 10, game: 15, practice: 10 } as Record<string, number>)[group(kind)]!
    )
      return
    data.push({ kind, term: hash, day, id: crypto.randomUUID() })
    localStorage.setItem(key, JSON.stringify(data))
    if (localStorage.getItem(key + '.joined')) {
      clearTimeout(timer)
      timer = window.setTimeout(async () => {
        try {
          if ((await identity())?.key === key) await syncLeague()
        } catch {
          /* Retry next time the board opens. */
        }
      }, 1600)
    }
  })().catch(() => {})
}
