import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { harbour, shapeOf } from './testing/harbourPoints'

/**
 * The start point and the end point of a shape in the list of what changed between two drawings: a line where
 * the word of the file was set, said to be none or taken off, and none where it stayed.
 */

const plain = harbour()
const updated = (from: ArchDocument, ...ops: object[]): ArchDocument => applyOps(from, ops).doc
const started = updated(plain, { op: 'updateShape', shape: 'deck', startPoint: true })

describe('the two points of a shape in the list of what changed', () => {
  it.each([
    ['a start point was set', plain, started, ['set the start point at deck "Deck"']],
    ['a start point was said to be none', plain, updated(plain, { op: 'updateShape', shape: 'deck', startPoint: false }), ['set no start point at deck "Deck"']],
    ['a start point turned to none', started, updated(started, { op: 'updateShape', shape: 'deck', startPoint: false }), ['set no start point at deck "Deck"']],
    ['the word was taken off', started, updated(started, { op: 'updateShape', shape: 'deck', startPoint: null }), ['took the word of the start point off deck "Deck"']],
    ['an end point was set', plain, updated(plain, { op: 'updateShape', shape: 'deck', endPoint: true }), ['set the end point at deck "Deck"']],
    ['both words came', plain, updated(plain, { op: 'updateShape', shape: 'deck', startPoint: true, endPoint: false }), ['set the start point at deck "Deck"', 'set no end point at deck "Deck"']],
    ['the same word again', started, updated(plain, { op: 'updateShape', shape: 'deck', startPoint: true }), []],
  ])('%s', (_what, before, now, lines) => {
    expect(describeChanges(before, now)).toEqual(lines)
  })

  it('many shapes with one word are one counted line, and with unlike words a line that says no word', () => {
    const crates = Array.from({ length: 6 }, (_, at) => ({ op: 'addShape', id: `crate${at}`, label: `Crate ${at}` }))
    const quay = updated(plain, ...crates)
    const ids = crates.map((crate) => crate.id)
    const all = updated(quay, { op: 'updateShape', shapes: ids, endPoint: true })
    expect(describeChanges(quay, all)).toEqual(['set the end point at 6 shapes'])
    expect(describeChanges(quay, updated(quay, { op: 'updateShape', shapes: ids, endPoint: false }))).toEqual(['set no end point at 6 shapes'])
    expect(describeChanges(all, quay)).toEqual(['took the word of the end point off 6 shapes'])
    expect(describeChanges(quay, updated(all, { op: 'updateShape', shape: 'crate0', endPoint: false }))).toEqual(['changed the end point of 6 shapes'])
  })

  it('says no line of a text whose file keeps a word', () => {
    const kept = structuredClone(plain)
    shapeOf(kept, 'bell').startPoint = true
    expect(describeChanges(plain, kept)).toEqual([])
  })
})
