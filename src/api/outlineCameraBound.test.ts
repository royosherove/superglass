import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, SavedView } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { MOST_IDS_SHOWN, OBEYED, wellFormed } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/** The most letters of the line of one camera, without the blanks that it stands behind. */
const BOUND = 240
/** The mark that says a cut. */
const CUT = String.fromCodePoint(0x2026)
const QUOTE = String.fromCodePoint(0x22)

const of = (point: number, count: number): string => String.fromCodePoint(point).repeat(count)
/** Texts of marks, each made from the numbers of its marks. */
const MARKS: ReadonlyArray<[string, string]> = [
  ['marks that turn the line', of(0x202e, 60)],
  ['marks of a tag', of(0xe0041, 60)],
  ['quotation marks', of(0x22, 60)],
  ['backslashes', of(0x5c, 60)],
  ['line breaks', of(0x0a, 60)],
  ['pairs of surrogates', of(0x1f600, 30)],
  ['halves of pairs', of(0xd83d, 60)],
  ['a mixture', [0x41, 0x22, 0x202e, 0x0a, 0x1f600, 0x5c, 0xe0041, 0x200b].map((point) => String.fromCodePoint(point)).join('').repeat(6)],
]

const HOUSE = applyOps(createDocument('Greenhouse'), [{ op: 'addShape', id: 'pump', label: 'Pump' }, { op: 'saveView', name: 'Bench', look: 'iso' }]).doc

/** A drawing made here, read from no file, with `views` as they come. */
function drawingOf(views: unknown[]): ArchDocument {
  return { ...structuredClone(HOUSE), views: views as SavedView[] }
}

/** A view whose every part is `text`. */
const viewOf = (text: unknown, at: number): unknown => ({ id: text, name: `Bench ${at}`, pose: { position: [text, text, text], target: [text, text, text], projection: text, zoom: text } })

/**
 * The lines of the cameras of a drawing, without the blanks that they stand behind: the lines two blanks deep
 * that follow the line of the saved views (an id of line breaks parts that line, and none of its parts begins
 * with a blank).
 */
function cameraLines(doc: ArchDocument): string[] {
  const lines = describeDocument(doc).split('\n')
  const after = lines.slice(lines.findIndex((line) => line.startsWith('Saved views:')) + 1)
  const cameras = after.slice(after.findIndex((line) => line.startsWith('  ')))
  const end = cameras.findIndex((line) => !line.startsWith('  '))
  return cameras.slice(0, end === -1 ? cameras.length : end).map((line) => line.slice(2))
}

/** The texts in quotation marks of a line, and what stands outside them. */
function texts(line: string): { quoted: string[]; bare: string } {
  const quoted = line.match(/"(?:[^"\\]|\\.)*"/g) ?? []
  return { quoted, bare: line.replace(/"(?:[^"\\]|\\.)*"/g, '') }
}

/** Holds a camera line to what a reader is promised of it. */
function expectHeld(line: string): void {
  expect(line.length).toBeLessThanOrEqual(BOUND)
  expect(line).not.toMatch(/[\n\r]/)
  expect(line.match(OBEYED) ?? []).toEqual([])
  expect(wellFormed(line)).toBe(line)
  const { quoted, bare } = texts(line)
  // No quotation mark is left open, and no mark that is written out is parted: each text reads as JSON writes one.
  expect(bare).not.toContain(QUOTE)
  expect(bare).not.toContain(String.fromCodePoint(0x5c))
  for (const text of quoted) expect(() => JSON.parse(text) as unknown).not.toThrow()
}

describe('the bound of the line of a camera', () => {
  it.each(MARKS)('holds twelve views whose every part is a text of %s to the bound, one line a camera', (_what, text) => {
    const lines = cameraLines(drawingOf(Array.from({ length: MOST_IDS_SHOWN }, (_, at) => viewOf(text, at))))
    expect(lines).toHaveLength(MOST_IDS_SHOWN)
    for (const line of lines) expectHeld(line)
    expect(lines.join('').length).toBeLessThanOrEqual(MOST_IDS_SHOWN * BOUND)
  })

  it('holds a pose with a text of 100,000 letters in every part to the bound', () => {
    for (const [, text] of MARKS) {
      const long = text.repeat(Math.ceil(100_000 / text.length))
      const lines = cameraLines(drawingOf([viewOf(long, 0)]))
      expect(lines).toHaveLength(1)
      expectHeld(lines[0])
    }
  })

  it('says a cut by the one mark of a cut, inside the text that it falls in, and gives away six letters at the most', () => {
    for (const [, text] of MARKS) {
      const [line] = cameraLines(drawingOf([viewOf(text, 0)]))
      expect(line.endsWith(CUT) || line.endsWith(`${CUT}${QUOTE}`)).toBe(true)
      expect(line.length).toBeGreaterThanOrEqual(BOUND - 6)
    }
  })

  it('parts no written mark and no pair wherever the cut falls', () => {
    // Plain letters before the marks move the cut through every place of a mark that is written out.
    for (const [, text] of MARKS) {
      for (let lead = 0; lead < 14; lead += 1) {
        const id = `${'k'.repeat(lead)}${text}`.slice(0, 118)
        const [line] = cameraLines(drawingOf([{ id, name: 'Bench', pose: { position: [1, 2, 3], target: [0, 0, 0], projection: text, zoom: text } }]))
        expectHeld(line)
      }
    }
  })

  it.each([
    ['of the plain alphabet', 'l'.repeat(80), 202],
    ['that stands in quotation marks', 'L'.repeat(80), 204],
  ])('does not move the longest line that a file brings by a letter: an id %s', (_how, id, letters) => {
    const far = -9_999_999.99
    const near = -9_999_999.98
    const zoom = 999_999.99
    const file = { ...(JSON.parse(serializeDocument(HOUSE)) as Record<string, unknown>), views: [{ id, name: 'Bench', pose: { position: [far, far, far], target: [far, far, near], projection: 'orthographic', zoom } }] }
    const read = parseDocument(file)
    expect(read.warnings).toEqual([])
    const said = `${letters === 202 ? id : `"${id}"`} camera at ${[far, far, far].join(',')}, looks at ${[far, far, near].join(',')}, orthographic, zoom ${zoom}`
    expect(cameraLines(read.doc)).toEqual([said])
    expect(said).toHaveLength(letters)
  })

  it('says a part of a wrong sort as before', () => {
    const pose = { position: 7, target: [1, null, [2]], projection: null, zoom: 3 }
    expect(cameraLines(drawingOf([{ id: 12, name: 'Bench', pose }]))).toEqual(['12 camera at 7, looks at 1,null,a list, null'])
  })
})
