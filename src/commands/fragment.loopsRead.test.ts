// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { homeLoopsOf } from '../model/homeLoop'
import type { HomeLoop } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { copySelection } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'
import { parseFragment } from './fragment'

/**
 * The text of a clipboard is typed by a stranger: what it says of loops is read by the reader of whole
 * documents, so a clipboard keeps of a loop exactly what a file keeps of it, between shapes of the copy alone.
 */

/** The shapes that every row copies: the three of the kit and `SPARE` more, so that more pairs stand than a diagram keeps loops. */
const SPARE = 46
const spare = (at: number): string => `v${at}`

/** A word from its code points: never typed. */
const word = (...points: number[]): string => String.fromCodePoint(...points)
const PROTO = word(95, 95, 112, 114, 111, 116, 111, 95, 95)
const CONSTRUCTOR = word(99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114)
const TO_STRING = word(116, 111, 83, 116, 114, 105, 110, 103)

let copied = ''
let ids: string[] = []

beforeEach(() => {
  resetApp()
  useDoc.getState().apply((draft) => {
    for (let at = 0; at < SPARE; at++) draft.nodes[spare(at)] = createNode({ id: spare(at), layerId: draft.nodes.a.layerId, x: at * 150, z: 900, label: spare(at) })
  })
  ids = Object.keys(doc().nodes)
  select(ids)
  copied = copySelection()!
})

/** The text of the copy with this in the place of its loops. */
const textWith = (homeLoops: unknown): string => JSON.stringify({ ...JSON.parse(copied), homeLoops })
/** What the clipboard keeps of it. */
const read = (homeLoops: unknown): HomeLoop[] => Object.values(parseFragment(textWith(homeLoops))?.homeLoops ?? {})
/** What a file keeps of it: the loops of a drawing of plain boxes under the ids of the copied shapes. */
function kept(loops: unknown): HomeLoop[] {
  const drawing = createDocument('As a file')
  for (const id of ids) drawing.nodes[id] = createNode({ id, layerId: drawing.layers[0].id })
  return homeLoopsOf(parseDocument({ ...JSON.parse(serializeDocument(drawing)), loops }).doc)
}
const record = (entries: Array<[string, unknown]>): Record<string, unknown> => Object.fromEntries(entries)
const plain = (id: string, home: unknown, end: unknown, more: object = {}) => [id, { id, home, end, color: '#41e0ff', ...more }] as [string, unknown]
/** `count` loops, each of a pair of its own among the copied shapes. */
function many(count: number): Record<string, unknown> {
  const pairs = ids.flatMap((home) => ids.filter((end) => end !== home).map((end) => [home, end]))
  return record(pairs.slice(0, count).map(([home, end], at) => plain(`y${at}`, home, end)))
}

describe('the loops in the text of a clipboard', () => {
  it('come as a file keeps them: a loop with everything that it can hold', () => {
    const loop = { id: 'y1', home: 'a', end: 'b', color: '#ff8fb1', out: [spare(0)], back: [spare(1)], wide: 0.25, outBends: [{ at: 0.4, by: 12 }], backBends: [{ at: 0.6, by: 9 }], outLabel: 'there', backLabel: 'back again', hidden: 'back' }
    expect(read({ y1: loop })).toEqual([loop])
    expect(kept({ y1: loop })).toEqual([loop])
  })

  const HOSTILE: Array<[string, () => unknown]> = [
    ['under the words that every object answers', () => record([plain(PROTO, 'a', 'b'), plain(CONSTRUCTOR, 'b', 'c'), plain(TO_STRING, 'c', 'a')])],
    ['with a home or an end that names no shape of the text', () => record([plain('y1', 'a', 'nowhere'), plain('y2', PROTO, 'b'), plain('y3', 'a', 'b')])],
    ['from a shape to itself', () => record([plain('y1', 'a', 'a')])],
    ['with a number or a list in the place of a shape', () => record([plain('y1', 7, 'b'), plain('y2', 'a', ['b']), plain('y3', null, undefined)])],
    ['two of one pair', () => record([plain('y1', 'a', 'b'), plain('y2', 'a', 'b', { color: '#3ddc97' }), plain('y3', 'b', 'a')])],
    ['with nothing, a number or a text in the place of a loop', () => record([['y1', null], ['y2', 4], ['y3', 'a'], plain('y4', 'a', 'b')])],
    ['with a colour that is none', () => record([plain('y1', 'a', 'b', { color: 'javascript:1' }), plain('y2', 'b', 'c', { color: 12 })])],
    ['with a width beyond every bound, of minus nought, or a text', () => record([plain('y1', 'a', 'b', { wide: 1e308 }), plain('y2', 'b', 'c', { wide: -0 }), plain('y3', 'c', 'a', { wide: 'wide' })])],
    ['with ten thousand bend points', () => record([plain('y1', 'a', 'b', { outBends: Array.from({ length: 10_000 }, (_, at) => ({ at: (at + 1) / 10_001, by: 5 })) })])],
    ['that passes ten thousand shapes', () => record([plain('y1', 'a', 'b', { out: Array.from({ length: 10_000 }, (_, at) => spare(at % SPARE)) })])],
    ['with a text of a hundred thousand letters on a trip', () => record([plain('y1', 'a', 'b', { outLabel: 'w'.repeat(100_000) })])],
    ['with a property that no build knows', () => record([plain('y1', 'a', 'b', { shimmer: { deep: [1, 2, 3] } })])],
    ['more than a diagram keeps', () => many(LIMITS.loops + 100)],
    ['twenty thousand of one pair', () => record(Array.from({ length: 20_000 }, (_, at) => plain(`y${at}`, 'a', 'b')))],
  ]

  it.each(HOSTILE)('come as a file keeps them: loops %s', (_what, loops) => {
    const came = read(loops())
    expect(came).toEqual(kept(loops()))
    expect(came.length).toBeLessThanOrEqual(LIMITS.loops)
    expect(({} as Record<string, unknown>).home).toBeUndefined()
  })

  it('keep as many as a diagram keeps of more, and one of twenty thousand of one pair', () => {
    expect(read(many(LIMITS.loops + 100))).toHaveLength(LIMITS.loops)
    expect(read(record(Array.from({ length: 20_000 }, (_, at) => plain(`y${at}`, 'a', 'b'))))).toHaveLength(1)
  })

  it('stand in a record of its own that no prototype answers for, also under the words that every object answers', () => {
    const fragment = parseFragment(textWith(record([plain(PROTO, 'a', 'b'), plain('y2', 'b', 'c')])))
    expect(Object.getPrototypeOf(fragment?.homeLoops)).toBe(Object.prototype)
    for (const id of Object.keys(fragment?.homeLoops ?? {})) expect(Object.hasOwn(fragment!.homeLoops!, id)).toBe(true)
  })

  it.each([
    ['a list', [{ id: 'y1', home: 'a', end: 'b', color: '#41e0ff' }]],
    ['a text', 'y1'],
    ['a number', 3],
    ['nothing', null],
    ['an empty record', {}],
  ])('are none where %s stands in their place, and the shapes are pasted all the same', (_what, said) => {
    const fragment = parseFragment(textWith(said))
    expect(fragment?.nodes).toHaveLength(ids.length)
    expect(fragment?.homeLoops).toBeUndefined()
  })
})
