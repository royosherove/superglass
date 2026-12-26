import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { harbour, shapeOf } from './testing/harbourPoints'

/**
 * The start point and the end point of a shape in the outline: the word of the file is said back on the line of
 * the shape (true: the point; false: none; absent: nothing), not what the drawing reads by itself.
 */

const lineOf = (doc: ArchDocument, label: string): string => describeDocument(doc).split('\n').find((line) => line.includes(`"${label}"`)) ?? 'no line'
const updated = (...ops: object[]): ArchDocument => applyOps(harbour(), ops).doc
const plain = lineOf(harbour(), 'Deck')

describe('the line of a shape in the outline', () => {
  it.each([
    ['start point', { startPoint: true }],
    ['no start point', { startPoint: false }],
    ['end point', { endPoint: true }],
    ['no end point', { endPoint: false }],
    ['start point, no end point', { startPoint: true, endPoint: false }],
  ])('says "%s" behind its other words', (said, words) => {
    expect(lineOf(updated({ op: 'updateShape', shape: 'deck', ...words }), 'Deck')).toBe(`${plain}, ${said}`)
  })

  it('says nothing of a shape whose file has neither word, and nothing again once null took them off', () => {
    expect(plain).not.toContain('point')
    expect(lineOf(updated({ op: 'updateShape', shape: 'deck', startPoint: true, endPoint: true }, { op: 'updateShape', shape: 'deck', startPoint: null, endPoint: null }), 'Deck')).toBe(plain)
  })

  it('says the words beside locked and the state, before what stands inside the shape', () => {
    expect(lineOf(updated({ op: 'updateShape', shape: 'deck', locked: true, state: 'moored', startPoint: true }), 'Deck')).toBe(`${plain}, locked, state "moored", start point`)
    expect(lineOf(updated({ op: 'updateShape', shape: 'pier', endPoint: false }), 'Pier')).toMatch(/, no end point, explodes into /)
  })

  it('says nothing of a text and a note that store a word', () => {
    const doc = harbour()
    for (const id of ['bell', 'log']) Object.assign(shapeOf(doc, id), { startPoint: true, endPoint: false })
    expect([lineOf(doc, 'Bell'), lineOf(doc, 'Log')]).toEqual([lineOf(harbour(), 'Bell'), lineOf(harbour(), 'Log')])
  })

  it('says the word of a shape inside another on its own line', () => {
    expect(lineOf(updated({ op: 'updateWhere', shapes: { label: 'Winch' }, everywhere: true, set: { startPoint: true } }), 'Winch')).toBe(`${lineOf(harbour(), 'Winch')}, start point`)
  })
})
