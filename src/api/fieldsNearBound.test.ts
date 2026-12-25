import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { closest, MOST_PAIRS_MEASURED } from './fields'
import { dealerBySeed, pairsMeasured, wordDealt } from './testing/pairsCounted'
import { resolveUiActions } from './view'

/**
 * One suggestion of near names compares so many pairs of letters at the most: the letters of the text times the
 * letters of every candidate about as long as the text. Over that it measures nothing and suggests nothing, so
 * the refusal reads as it does where nothing is near. Held by the pairs that the measure compares and by what
 * is answered, not by the time it takes.
 */

/** So many words of so many letters each, dealt by a seed: no two of them are near each other. */
function wordsOf(count: number, letters: number, seed: number): string[] {
  const deal = dealerBySeed(seed)
  return Array.from({ length: count }, () => wordDealt(deal, letters))
}

/** A word with its last letter changed: one slip from it. */
const slipOf = (word: string): string => `${word.slice(0, -1)}${word.endsWith('q') ? 'r' : 'q'}`

/** A label of 2,000 letters for the bollard of a number. */
const bollard = (at: number): string => `${`Bollard ${at} ${'on the long pier '.repeat(125)}`.slice(0, 1999)}d`

/** A pier of so many bollards, each with its label of 2,000 letters. */
function pier(count: number): ArchDocument {
  const doc = createDocument('Pier')
  for (let at = 0; at < count; at++) doc.nodes[`b${at}`] = createNode({ id: `b${at}`, layerId: doc.groundLayerId, x: at * 200, z: 0, label: bollard(at) })
  return doc
}

/** The sentence that the reader of view commands refuses one action with. */
function refusal(doc: ArchDocument, action: unknown): string {
  try {
    resolveUiActions(doc, action)
  } catch (error) {
    return (error as Error).message
  }
  return 'taken'
}

describe('the work of one suggestion of near names', () => {
  it('is 32,000,000 pairs of letters at the most', () => {
    expect(MOST_PAIRS_MEASURED).toBe(32_000_000)
  })

  it('measures nothing and names none just over the bound: nine candidates of 2,000 letters and a text one slip from one', () => {
    const candidates = wordsOf(9, 2000, 0x5ea1)
    const text = slipOf(candidates[5])
    let near: string[] | undefined
    expect(pairsMeasured(() => void (near = closest(text, candidates)))).toBe(0)
    expect(near).toEqual([])
  })

  it('measures every candidate at the bound: eight candidates of 2,000 letters, and the near one is named', () => {
    const candidates = wordsOf(8, 2000, 0x5ea1)
    expect(closest(slipOf(candidates[5]), candidates)).toEqual([candidates[5]])
  })

  it('counts a candidate by its letters in lower case, as the measure compares it', () => {
    // Capital I with a dot above: two letters in lower case.
    const dotted = String.fromCodePoint(0x130)
    const candidates = [dotted.repeat(2000), ...wordsOf(7, 4000, 0x5ea2)]
    // 4,000 letters in lower case times eight candidates of 4,000: four times the bound.
    expect(pairsMeasured(() => expect(closest(dotted.repeat(2000), candidates)).toEqual([]))).toBe(0)
    // One candidate of 2,000 letters as written and 4,000 in lower case: 16,000,000 pairs, measured.
    expect(closest(dotted.repeat(2000), [dotted.repeat(2000)])).toEqual([dotted.repeat(2000)])
  })

  it('measures nothing for 20 labels of 10,000 letters and a name of 10,000', () => {
    const labels = wordsOf(20, 10_000, 0x5ea3)
    expect(pairsMeasured(() => expect(closest(slipOf(labels[7]), labels)).toEqual([]))).toBe(0)
  })

  it('measures nothing for 20,000 labels of 200 letters and a name of 200', () => {
    const labels = wordsOf(20_000, 200, 0x5ea4)
    expect(pairsMeasured(() => expect(closest(slipOf(labels[7]), labels)).toEqual([]))).toBe(0)
  })

  it('leaves the candidates that are not about as long as the text out of the count', () => {
    const long = wordsOf(20, 10_000, 0x5ea5)
    expect(pairsMeasured(() => expect(closest('lighter', [...long, 'lighthouse', 'lightship', 'lighten'])).toEqual(['lighten']))).toBe(7 * 9 + 7 * 7)
  })

  it('still names the near label among 20,000 labels of 40 letters, which is at the bound', () => {
    const labels = wordsOf(20_000, 40, 0x5ea6)
    expect(closest(slipOf(labels[12_345]), labels)).toEqual([labels[12_345]])
  })

  it('still names the near label of a drawing of 2,000 shapes with labels of up to 60 letters', () => {
    const deal = dealerBySeed(0x5ea7)
    const doc = createDocument('Yard')
    for (let at = 0; at < 2000; at++) doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId: doc.groundLayerId, x: at * 200, z: 0, label: wordDealt(deal, at === 1500 ? 60 : 20 + deal(41)) })
    const label = doc.nodes.s1500.label
    expect(refusal(doc, { type: 'select', shapes: [slipOf(label)] })).toBe(
      `actions[0] (select): "shapes[0]" "${slipOf(label)}" is not the id or the label of a shape in the diagram. Did you mean "${label}"?`,
    )
  })
})

describe('a name over the bound of one suggestion, through the reader of view commands', () => {
  const doc = pier(9)
  const name = slipOf(bollard(4))

  it('is refused in a list of select and of showOnly as a name that nothing is near', () => {
    expect(refusal(doc, { type: 'select', shapes: ['b0', name] })).toBe(
      'actions[0] (select): "shapes[1]" "Bollard 4 on the long pier on the long pier on the long pier…" is not the id or the label of a shape in the diagram.',
    )
    expect(refusal(doc, { type: 'showOnly', shapes: [name] })).toBe(
      'actions[0] (showOnly): "shapes[0]" "Bollard 4 on the long pier on the long pier on the long pier…" is not the id or the label of a shape in the diagram.',
    )
  })

  it('is refused by pick with the shapes that are there', () => {
    expect(refusal(doc, { type: 'playback', do: 'pause', pick: name })).toBe(
      'actions[0] (playback): "pick" "Bollard 4 on the long pier on the long pier on the long pier…" is not the id or the label of a shape in the diagram. Shapes there: "Bollard 0 on the long pier on the long pier on the long pier…", "Bollard 1 on the long pier on the long pier on the long pier…", "Bollard 2 on the long pier on the long pier on the long pier…", "Bollard 3 on the long pier on the long pier on the long pier…", "Bollard 4 on the long pier on the long pier on the long pier…", "Bollard 5 on the long pier on the long pier on the long pier…", "Bollard 6 on the long pier on the long pier on the long pier…", "Bollard 7 on the long pier on the long pier on the long pier…", "Bollard 8 on the long pier on the long pier on the long pier…".',
    )
  })

  it('is refused with the near label where the pier has eight bollards', () => {
    expect(refusal(pier(8), { type: 'select', shapes: [name] })).toBe(
      'actions[0] (select): "shapes[0]" "Bollard 4 on the long pier on the long pier on the long pier…" is not the id or the label of a shape in the diagram. Did you mean "Bollard 4 on the long pier on the long pier on the long pier…" or "Bollard 0 on the long pier on the long pier on the long pier…" or "Bollard 1 on the long pier on the long pier on the long pier…"?',
    )
  })
})
