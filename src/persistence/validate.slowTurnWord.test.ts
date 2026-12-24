import { describe, expect, it } from 'vitest'
import { opensTurning } from '../model/startView'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, full, handwritten, problems } from './testing/documents'
import type { Raw } from './testing/documents'

/** The word `slowTurn` in a file: on the saved view that is its start view, a drawing says that it opens turning slowly. */

const camera = { position: [40, 700, 500], target: [40, 0, 0], projection: 'perspective', zoom: 1 }
/** A saved view as a file writes it, with these words after its camera. */
const viewOf = (id: string, name: string, words: Raw = {}): Raw => ({ id, name, pose: camera, ...words })
/** A sound drawing as a file holds it, with these saved views laid in by hand. */
const drawing = (...views: Raw[]): Raw => ({ ...(JSON.parse(serializeDocument(parseDocument(handwritten()).doc)) as Raw), views })
/** Which of the mark and the word each saved view carries after a reading. */
const carried = (doc: ArchDocument) => doc.views.map((view) => [view.start, view.slowTurn])
/** The sentence for the word on a view that is not the start view. */
const offTheMark = (name: string, within = '') => `"slowTurn" is kept on the start view alone; left it out${within}, first on the saved view "${name}".`

/** The saved views of the complete fixture that say the word: those of the main diagram, then those of each diagram inside. */
function sayingTheWord(file: Raw): { diagram: string | null; view: Raw }[] {
  const lists: [string | null, Raw][] = [[null, file], ...Object.entries(file.diagrams as Record<string, Raw>)]
  return lists.flatMap(([diagram, content]) => (content.views as Raw[]).filter((view) => 'slowTurn' in view).map((view) => ({ diagram, view })))
}

describe('the word of a slow turn on the start view of a file', () => {
  it('is kept byte for byte on the start view of the main diagram and of a diagram inside, after the mark', () => {
    const read = expectSound(full())
    expect(read.warnings.filter((warning) => warning.includes('slowTurn') || warning.includes('saved view'))).toEqual([])
    const text = serializeDocument(read.doc)
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
    const saying = sayingTheWord(JSON.parse(text) as Raw)
    expect(saying.map(({ diagram }) => diagram === null)).toEqual([true, false])
    for (const { view } of saying) expect(Object.entries(view).slice(-2)).toEqual([['start', true], ['slowTurn', true]])
    expect(opensTurning(read.doc.views)).toBe(true)
  })

  it('is not written and nothing is said where no view says it', () => {
    const read = expectSound(drawing(viewOf('v_a', 'Whole floor', { start: true }), viewOf('v_b', 'Loading bay')))
    expect(read.warnings).toEqual([])
    expect(serializeDocument(read.doc)).not.toContain('slowTurn')
    expect(opensTurning(read.doc.views)).toBe(false)
  })

  it('is left out of a view without the mark, and one sentence says so', () => {
    const read = expectSound(drawing(viewOf('v_a', 'Whole floor', { slowTurn: true }), viewOf('v_b', 'Loading bay', { start: true })))
    expect(read.warnings).toEqual([offTheMark('Whole floor')])
    expect(carried(read.doc)).toEqual([[undefined, undefined], [true, undefined]])
  })

  it('is said in one sentence for 200 views without the mark that say it', () => {
    const read = expectSound(drawing(...Array.from({ length: 200 }, (_, index) => viewOf(`v_${index}`, `Bay ${index + 1}`, { slowTurn: true }))))
    expect(read.warnings).toEqual([offTheMark('Bay 1')])
    expect(read.repairs).toBe(1)
    expect(serializeDocument(read.doc)).not.toContain('slowTurn')
  })

  it('is said once for each diagram: the main one, and one inside a shape by its id', () => {
    const file = full()
    const saying = sayingTheWord(file)
    for (const { view } of saying) delete view.start
    const read = parseDocument(file)
    expect(read.warnings.filter((warning) => warning.includes('slowTurn'))).toEqual(
      saying.map(({ diagram, view }) => offTheMark(view.name as string, diagram === null ? '' : ` in diagram "${diagram}"`)),
    )
    expect(saying).toHaveLength(2)
    expect(serializeDocument(read.doc)).not.toContain('slowTurn')
  })

  it('takes false as not said, silently, with the mark and without it', () => {
    const read = expectSound(drawing(viewOf('v_a', 'Whole floor', { start: true, slowTurn: false }), viewOf('v_b', 'Loading bay', { slowTurn: false })))
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(serializeDocument(read.doc)).not.toContain('slowTurn')
  })

  it.each<[string, unknown]>([
    ['1', 1],
    ['0', 0],
    ['the text true', 'true'],
    ['the text false', 'false'],
    ['a text that is neither', 'slowly'],
    ['2', 2],
    ['null', null],
    ['a list of 10,000', Array.from({ length: 10_000 }, () => true)],
    ['an object', { turn: true }],
  ])('answers %s as the mark answers it, in the same sentence', (_what, value) => {
    const mark = expectSound(drawing(viewOf('v_a', 'Whole floor', { start: value })))
    const word = expectSound(drawing(viewOf('v_a', 'Whole floor', { start: true, slowTurn: value })))
    expect(word.warnings).toEqual(mark.warnings.map((warning) => warning.replace('"start"', '"slowTurn"')))
    expect(word.warnings.length).toBeLessThanOrEqual(1)
    expect(word.doc.views[0].slowTurn).toBe(mark.doc.views[0].start)
  })

  it('says what it read where the value is 1, and what it ignored where the value is no truth value', () => {
    expect(parseDocument(drawing(viewOf('v_a', 'Whole floor', { start: true, slowTurn: 1 }))).warnings).toEqual(['Saved view "v_a": "slowTurn" was 1, read as true.'])
    expect(parseDocument(drawing(viewOf('v_a', 'Whole floor', { start: true, slowTurn: 'slowly' }))).warnings).toEqual([
      'Saved view "v_a": "slowTurn" was "slowly", not true or false; ignored.',
    ])
  })

  it('is kept beside a short word that nobody knows, which is kept too with nothing said', () => {
    const read = expectSound(drawing(viewOf('v_a', 'Whole floor', { start: true, slowTurn: true, spin: 'fast' })))
    expect(read.warnings).toEqual([])
    expect([read.kept, (read.doc.views[0] as unknown as Raw).spin]).toEqual([['spin'], 'fast'])
    expect(carried(read.doc)).toEqual([[true, true]])
  })

  it('goes with the mark of the second of three marked views, in the one sentence of several marks', () => {
    const read = expectSound(drawing(viewOf('v_a', 'Whole floor', { start: true }), viewOf('v_b', 'Loading bay', { start: true, slowTurn: true }), viewOf('v_c', 'Packing line', { start: true })))
    expect(read.warnings).toEqual(['3 saved views were marked as the start view; kept the first, "Whole floor".'])
    expect(carried(read.doc)).toEqual([[true, undefined], [undefined, undefined], [undefined, undefined]])
  })

  it('stays with the first of three marked views that says it', () => {
    const read = expectSound(drawing(viewOf('v_a', 'Whole floor', { start: true, slowTurn: true }), viewOf('v_b', 'Loading bay', { start: true, slowTurn: true }), viewOf('v_c', 'Packing line', { start: true })))
    expect(read.warnings).toEqual(['3 saved views were marked as the start view; kept the first, "Whole floor".'])
    expect(carried(read.doc)).toEqual([[true, true], [undefined, undefined], [undefined, undefined]])
  })
})

describe('the word of a slow turn on a drawing in memory', () => {
  /** A drawing in memory whose first view is the start view and whose second is not. */
  const inMemory = (): ArchDocument => parseDocument(drawing(viewOf('v_a', 'Whole floor', { start: true }), viewOf('v_b', 'Loading bay'))).doc
  const writtenViews = (doc: ArchDocument) => (JSON.parse(serializeDocument(doc)) as { views: Raw[] }).views

  it('is saved on the start view', () => {
    const doc = inMemory()
    doc.views[0].slowTurn = true
    expect(writtenViews(doc).map((view) => view.slowTurn)).toEqual([true, undefined])
  })

  it('is not saved from a view without the mark', () => {
    const doc = inMemory()
    doc.views[1].slowTurn = true
    expect(serializeDocument(doc)).not.toContain('slowTurn')
  })

  it('is not saved where it is not true', () => {
    const doc = inMemory()
    Object.assign(doc.views[0], { slowTurn: 1 })
    expect(serializeDocument(doc)).not.toContain('slowTurn')
  })
})

describe('the judge of a kept drawing', () => {
  /** A kept drawing whose one saved view is the start view, with these words laid on it. */
  function kept(words: Raw): ArchDocument {
    const { doc } = parseDocument(drawing(viewOf('v_a', 'Whole floor', { start: true })))
    Object.assign(doc.views[0], words)
    return doc
  }

  it('passes the word as true on the start view', () => {
    expect(problems(kept({ slowTurn: true }))).toEqual([])
  })

  it.each<[string, unknown]>([
    ['false', false],
    ['1', 1],
  ])('refuses the word as %s', (_what, slowTurn) => {
    expect(problems(kept({ slowTurn }))).toEqual(['view v_a slow turn'])
  })

  it('refuses the word on a view without the mark', () => {
    const doc = kept({ slowTurn: true })
    delete doc.views[0].start
    expect(problems(doc)).toEqual(['view v_a slow turn'])
  })
})
