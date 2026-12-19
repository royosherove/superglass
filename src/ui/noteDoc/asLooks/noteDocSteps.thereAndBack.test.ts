import { describe, expect, it } from 'vitest'
import { marksOfBlocks } from '../../../model/explanationMarks'
import { CHANGES, TYPED_TEXTS, blocksOfNote, writtenAndRead } from './noteDocStepsTexts'

/**
 * What a person typed in the Markdown field, read as blocks and written back with no step between. Most texts
 * come back to the letter; each that does not is named with the one rule that changes it, so that the list of
 * what a person sees change is this table and nothing else.
 */

const EVERY = TYPED_TEXTS.map(([name, text]) => [name, text] as const)
const KEPT = TYPED_TEXTS.flatMap((typed) => (typed.length === 2 ? [[typed[0], typed[1]] as const] : []))
const CHANGED = TYPED_TEXTS.flatMap((typed) => (typed.length === 4 ? [[typed[0], typed[1], typed[2], typed[3]] as const] : []))

describe('Markdown read as the blocks of a note and written back', () => {
  it('is tried on sixty texts and more, and on each rule that changes a text', () => {
    expect(EVERY.length).toBeGreaterThanOrEqual(60)
    expect(KEPT.length).toBeGreaterThanOrEqual(40)
    expect(new Set(CHANGED.map(([, , , why]) => why))).toEqual(new Set(Object.keys(CHANGES)))
  })

  it.each(KEPT)('changes nothing of %s', (_name, text) => {
    expect(marksOfBlocks(blocksOfNote(text))).toBe(text)
  })

  it.each(CHANGED)('changes %s in the one way that is named', (_name, text, becomes, why) => {
    expect(becomes).not.toBe(text)
    expect(CHANGES[why]).not.toBe('')
    expect(marksOfBlocks(blocksOfNote(text))).toBe(becomes)
  })

  it.each(EVERY)('gives blocks of %s that the way back and forward gives again', (_name, text) => {
    const blocks = blocksOfNote(text)
    expect(writtenAndRead(blocks)).toEqual(blocks)
  })
})
