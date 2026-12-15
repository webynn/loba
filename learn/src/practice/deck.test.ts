import { expect, it } from 'vitest'
import { freshState } from '../game/state'
import { makeDeck, marketWords, numberName } from './deck'
import type { Unit } from '../content/types'

it('builds the whole market deck with course recordings', () => {
  expect([1, 10, 11, 20, 100].map(numberName)).toEqual([
    'moko',
    'zomi',
    'zomi na moko',
    'ntuku mibale',
    'nkama',
  ])
  const words = marketWords([{ term: 'Moko', fr: 'un', en: 'one', audio: 'clip' }], false)
  expect(words[0]?.audio).toBe('clip')
  expect(new Set(words.slice(0, 100).map((w) => w.word)).size).toBe(100)
  expect(words.length).toBeGreaterThan(100)
})
it('keeps the active language, checkpoint, and original recording IDs', () => {
  const unit: Unit = {
    language: 'sw',
    id: 'a',
    position: 1,
    title: '',
    titleEn: '',
    icon: '',
    tip: '',
    sentences: [],
    words: [{ term: 'Maji', en: 'Water', fr: 'Eau', audio: 'clip' }],
  }
  const { deck, cards } = makeDeck(
    'gems',
    { ...freshState('fr'), lang: 'sw' },
    { languages: [], curriculum: { sw: [unit, { ...unit, id: 'b', position: 2 }] } },
    { level: 3 },
    true,
  )
  expect(deck.words).toHaveLength(1)
  expect(deck.words[0]).toMatchObject({ prompt: 'Eau', answer: 'Maji', audio: true })
  expect(deck.state).toEqual({ level: 3 })
  expect(cards[0]?.audio).toBe('clip')
})
