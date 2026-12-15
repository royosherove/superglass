import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { LIMITS, writtenCounts } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { applyOps, createFromOps } from './ops'
import { alsoTooLongToSave, batchTooLong, drawingTooLong, fileTooLong } from './tooLongSaid'

/** What is said of a drawing that would be written longer than a drawing file may be, and that no drawing that comes with the app is said so. */

describe('what is said of a drawing that would be written longer than a drawing file may be', () => {
  it('says to a batch how long the drawing would be, how long a drawing file may be and what to do', () => {
    expect(batchTooLong({ characters: 106_485_905, moreThan: false })).toBe(
      'this batch would leave the drawing 106,485,905 characters long as its file is written, and a drawing file holds 104,857,600 at the most, so nothing was changed. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.',
    )
  })

  it('says of a whole drawing the same two lengths and the same advice', () => {
    expect(drawingTooLong({ characters: 106_485_905, moreThan: false })).toBe(
      'This drawing would be 106,485,905 characters long as its file is written, and a drawing file holds 104,857,600 at the most, so it was not saved. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.',
    )
  })

  it('says "more than" where the drawing was counted and not written out', () => {
    expect(batchTooLong({ characters: 200_000_000, moreThan: true })).toContain('would leave the drawing more than 200,000,000 characters long as its file is written,')
    expect(drawingTooLong({ characters: 200_000_000, moreThan: true })).toContain('would be more than 200,000,000 characters long as its file is written,')
  })

  it('says in the app of a drawing that is not saved or not exported how long its file would be, and the same advice', () => {
    expect(fileTooLong({ characters: 106_485_905, moreThan: false }, 'saved')).toBe(
      'This drawing is too long to be saved as one file: its file would be 106,485,905 characters long, and a drawing file holds 104,857,600 at the most, so nothing was saved. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.',
    )
    expect(fileTooLong({ characters: 200_000_000, moreThan: true }, 'exported')).toBe(
      'This drawing is too long to be exported as one file: its file would be more than 200,000,000 characters long, and a drawing file holds 104,857,600 at the most, so nothing was exported. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.',
    )
  })

  it('says of a starter repository that is not made how long the file of its drawing would be, and the same advice', () => {
    expect(fileTooLong({ characters: 106_485_905, moreThan: false }, 'written')).toBe(
      'This drawing is too long to be written as one file: its file would be 106,485,905 characters long, and a drawing file holds 104,857,600 at the most, so nothing was written. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.',
    )
    expect(fileTooLong({ characters: Number.MAX_SAFE_INTEGER, moreThan: true }, 'written').length).toBeLessThanOrEqual(300)
  })

  it('says after a trouble of the browser, in the place of an advice to save, what Save would say of the drawing', () => {
    expect(alsoTooLongToSave({ characters: 106_485_905, moreThan: false })).toBe(
      'It is also too long to be saved as one file: its file would be 106,485,905 characters long, and a drawing file holds 104,857,600 at the most. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing.',
    )
    expect(alsoTooLongToSave({ characters: Number.MAX_SAFE_INTEGER, moreThan: true }).length).toBeLessThanOrEqual(300)
  })

  it('keeps each sentence to 300 letters at the largest figure', () => {
    const largest = { characters: Number.MAX_SAFE_INTEGER, moreThan: true }
    expect(batchTooLong(largest).length).toBeLessThanOrEqual(300)
    expect(drawingTooLong(largest).length).toBeLessThanOrEqual(300)
    expect(fileTooLong(largest, 'saved').length).toBeLessThanOrEqual(300)
    expect(fileTooLong(largest, 'exported').length).toBeLessThanOrEqual(300)
  })
})

/** The drawings that the operations files of the agent skill make. */
const SKILL = new URL('../../skills/superglass/examples/', import.meta.url)
const OF_THE_SKILL = readdirSync(SKILL)
  .filter((file) => file.endsWith('.ops.json'))
  .sort()
  .map((file): [string, () => ArchDocument] => [file, () => createFromOps(file, JSON.parse(readFileSync(new URL(file, SKILL), 'utf8')) as unknown[]).doc])

const DRAWINGS: Array<[string, () => ArchDocument]> = [...SAMPLES.map(({ id }): [string, () => ArchDocument] => [id, () => loadSample(id) as ArchDocument]), ...OF_THE_SKILL]

describe('a batch on a drawing that comes with the app', () => {
  it('walks the examples of the app and the operations files of the skill', () => {
    expect(DRAWINGS.length).toBeGreaterThan(SAMPLES.length)
  })

  it.each(DRAWINGS)('is taken on %s, whose length a count answers: the drawing is not written out to be measured', (_name, drawing) => {
    const { doc } = applyOps(drawing(), [{ op: 'addShape', label: 'One more' }])
    expect(writtenCounts(doc).most).toBeLessThanOrEqual(LIMITS.text)
  })
})
