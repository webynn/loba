import { describe, expect, it } from 'vitest'
import bundled from '../../../data/lessons.json'
import type { Unit, Word } from '../content/types'
import { seeded } from './random'
import { accuracy, average, cellsOf, fits, hintKey, isClean, keyOf, layoutFrom, letterAt, newRound, nextKey, nudge, paceOf, ROWS, speedNow, starsOf, typeKey, typingLevels, type Round } from './typing'

const word = (term: string, en = 'meaning ' + term, fr = 'sens ' + term): Word => ({ term, en, fr })
const words = [word('Mbote'), word('Malɛmbɛ'), word('Sango nini?'), word('Mai')]
const play = (r: Round, text: string, t = 1) => [...text].reduce((x, c) => typeKey(x, c, t)[0], r)

describe('Quick Fingers', () => {
  it('types Lingala letters, accents and punctuation with ordinary keys', () => {
    expect(['ɛ', 'Ɔ', 'é', 'Ç', ' ', '?', '4'].map(keyOf)).toEqual(['e', 'o', 'e', 'c', ' ', null, null])
    expect(cellsOf('tɔ́').map((c) => c.key)).toEqual(['t', 'o'])
    expect(fits('Mbote', 'Hello')).toBe(true)
    expect(fits('Taxi', 'taxi')).toBe(false)
    expect(fits('4 mai', 'x')).toBe(false)
    expect(fits('Mbote', '')).toBe(false)
  })
  it('copies the words, then asks for them from memory, and is won at the last letter', () => {
    let r = newRound(words, 1, false, seeded(3))
    expect(r.items.map((i) => i.hidden)).toEqual([false, false, false, false, true, true, true, true])
    expect(r.items[4]!.word).not.toBe(words[3])
    let out = '', keys = 0
    while (r.index < r.items.length) {
      const [next, o] = typeKey(r, nextKey(r)!, (keys += 1) * 0.2)
      r = next
      out = o
    }
    expect(out).toBe('won')
    expect(accuracy(r)).toBe(100)
    expect(starsOf(r, keys * 0.2)).toBe(3)
    expect(r.items.every(isClean)).toBe(true)
    expect(typeKey(r, 'a', 9)[1]).toBe('ignored')
  })
  it('counts slips, opens the missed letter, and forgives a space after a word', () => {
    let r = play(newRound(words, 1), 'mbote')
    expect(typeKey(r, ' ', 1)[1]).toBe('ignored')
    r = play(r, 'malembesango ninimai')
    expect(r.index).toBe(4)
    expect(hintKey(r)).toBeNull()
    const [missed, o] = typeKey(r, nextKey(r) === 'z' ? 'x' : 'z', 2)
    expect(o).toBe('wrong')
    expect(hintKey(missed)).toBe(nextKey(r))
    expect(missed.row).toBe(0)
    expect(isClean(missed.items[4]!)).toBe(false)
    expect(nudge(r, 2)).toBe(r)
    expect(nudge(r, 5).items[4]!.opened).toEqual([r.at])
  })
  it('measures speed in words of five letters a minute', () => {
    const r = play(newRound(words, 1), 'mbote', 3)
    expect(average(r, 6)).toBe(10)
    expect(speedNow(r, 4)).toBeCloseTo(15)
    expect(speedNow(r, 20)).toBe(0)
  })
  it('gets faster, rests every fifth level and gives thumbs longer', () => {
    expect(paceOf(4)).toBeGreaterThan(paceOf(1))
    expect(paceOf(5)).toBeLessThan(paceOf(4))
    expect(paceOf(200)).toBeLessThanOrEqual(42)
    expect(newRound(words, 3, true).limit).toBeGreaterThan(newRound(words, 3).limit)
  })
  it('cuts every bundled course into levels that can be finished', () => {
    const byLang = new Map<string, Unit[]>()
    for (const u of (Array.isArray(bundled) ? bundled : Object.values(bundled).flat()) as Unit[]) byLang.set(u.language, [...(byLang.get(u.language) ?? []), u])
    expect(byLang.size).toBeGreaterThan(0)
    for (const units of byLang.values()) {
      const levels = typingLevels(units, (w) => w.fr)
      expect(levels.length).toBeGreaterThan(5)
      const all = levels.flat().map((w) => w.term.toLowerCase())
      expect(new Set(all).size).toBe(all.length)
      levels.forEach((l, i) => {
        expect(l.length).toBeGreaterThanOrEqual(4)
        expect(l.length).toBeLessThanOrEqual(6)
        let r = newRound(l, i + 1), n = 0
        while (r.index < r.items.length && n++ < 500) r = typeKey(r, nextKey(r)!, n)[0]
        expect(r.index).toBe(r.items.length)
      })
    }
  })
  it('follows the real keyboard', () => {
    const alphabet = (l: 'qwerty' | 'azerty' | 'qwertz') => ROWS.flat().map((c) => letterAt(l, c)).filter(Boolean).sort().join('')
    for (const l of ['qwerty', 'azerty', 'qwertz'] as const) expect(alphabet(l)).toBe('abcdefghijklmnopqrstuvwxyz')
    expect(layoutFrom('KeyQ', 'a', 'qwerty')).toBe('azerty')
    expect(layoutFrom('KeyY', 'z', 'qwerty')).toBe('qwertz')
    expect(layoutFrom('KeyE', 'e', 'azerty')).toBe('azerty')
    expect(layoutFrom('Digit2', 'é', 'azerty')).toBe('azerty')
  })
})
