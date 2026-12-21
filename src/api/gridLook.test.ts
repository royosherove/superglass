import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, DocSettings } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

type Grid = Pick<DocSettings, 'gridColor' | 'gridStyle'>

const blank = (): ArchDocument => createDocument('Drawing')
const after = (doc: ArchDocument, ...settings: object[]): ArchDocument => applyOps(doc, settings.map((one) => ({ op: 'setSettings', ...one }))).doc
const gridOf = (doc: ArchDocument): Grid => ({ gridColor: doc.settings.gridColor, gridStyle: doc.settings.gridStyle })
const settingsLine = (doc: ArchDocument): string => describeDocument(doc).split('\n').find((line) => line.startsWith('Settings:')) ?? ''
const said = (doc: ArchDocument, ...settings: object[]): string[] => describeChanges(doc, after(doc, ...settings))

function refusal(settings: object, doc: ArchDocument = blank()): string {
  try {
    after(doc, settings)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

/** Marks that no answer may carry, each made from its number: ESC, a turn of direction, a letter of no width. */
const MARKS = [0x1b, 0x202e, 0x200b].map((code) => String.fromCodePoint(code))

describe('setSettings "gridColor" and "gridStyle": the colour of the grid and how it is drawn', () => {
  it('a colour of three or six hex digits and a style are written into the drawing', () => {
    expect(gridOf(after(blank(), { gridColor: '#3d6dff', gridStyle: 'dots' }))).toEqual({ gridColor: '#3d6dff', gridStyle: 'dots' })
    expect(gridOf(after(blank(), { gridColor: '#36f' }, { gridStyle: 'lines' }))).toEqual({ gridColor: '#36f' })
    expect(gridOf(after(blank(), { gridStyle: 'scanlines' }))).toEqual({ gridStyle: 'scanlines' })
    expect(gridOf(after(blank(), { gridStyle: 'scanlines' }, { gridStyle: 'dots' }, { gridStyle: 'scanlines' }, { gridSize: 40 }))).toEqual({ gridStyle: 'scanlines' })
  })

  it('lines is the usual grid: the operation leaves no key for it, as the row of the Design tab does', () => {
    const dots = after(blank(), { gridStyle: 'dots' })
    expect(Object.keys(after(dots, { gridStyle: 'lines' }).settings)).not.toContain('gridStyle')
    expect(Object.keys(after(after(blank(), { gridStyle: 'scanlines' }), { gridStyle: 'lines' }).settings)).not.toContain('gridStyle')
    expect(Object.keys(after(blank(), { gridStyle: 'lines' }).settings).sort()).toEqual(Object.keys(blank().settings).sort())
  })

  it('a colour is laid without the blanks around it and in small letters', () => {
    expect(after(blank(), { gridColor: ' #3D6DFF\t' }).settings.gridColor).toBe('#3d6dff')
  })

  it('null takes the setting off the drawing: no key is left, under either name and where there was none', () => {
    const set = after(blank(), { gridColor: '#3d6dff', gridStyle: 'dots' })
    const cleared = after(set, { gridColor: null, gridStyle: null })
    expect(Object.keys(cleared.settings).filter((key) => key.startsWith('grid'))).toEqual(['gridSize'])
    expect(Object.keys(after(set, { gridColor: null }).settings)).toContain('gridStyle')
    expect(Object.keys(after(blank(), { gridColor: null, gridStyle: null }).settings).sort()).toEqual(Object.keys(blank().settings).sort())
  })

  it('another setting leaves both as they were, also a style of a file that this operation would not take', () => {
    const set = after(blank(), { gridColor: '#3d6dff', gridStyle: 'dots' })
    expect(gridOf(after(set, { showGrid: false, gridSize: 40 }))).toEqual({ gridColor: '#3d6dff', gridStyle: 'dots' })
    const newer: ArchDocument = { ...blank(), settings: { ...blank().settings, gridStyle: 'herringbone' } }
    expect(after(newer, { background: 'paper' }).settings.gridStyle).toBe('herringbone')
  })

  it.each([
    ['the name of a colour', 'red'],
    ['auto', 'auto'],
    ['four digits', '#abcd'],
    ['eight digits', '#3d6dff80'],
    ['digits without their hash', '3d6dff'],
    ['an empty text', ''],
    ['a number', 7],
    ['true', true],
    ['a list', ['#3d6dff']],
    ['an object', { color: '#3d6dff' }],
    ['a colour with a mark in it', `#3d6${MARKS[0]}dff`],
  ])('a colour that is %s is refused in one sentence that says what is taken, and nothing is changed', (_, wrong) => {
    const set = after(blank(), { gridColor: '#102030' })
    const sentence = refusal({ gridSize: 40, gridColor: wrong }, set)
    expect(sentence).toBe('ops[0] (setSettings): "gridColor" must be a colour written as # and three or six hex digits, like "#3d6dff", or null for the usual colour.')
    expect(() => after(set, { gridSize: 40, gridColor: wrong })).toThrow(OpError)
  })

  it.each([
    ['another word', 'herringbone', ' not "herringbone".'],
    ['a word in capitals', 'DOTS', ' not "DOTS". Did you mean "dots"?'],
    ['a style with a capital', 'Scanlines', ' not "Scanlines". Did you mean "scanlines"?'],
    ['an empty text', '', ' not "".'],
    ['a number', 7, ' not 7.'],
    ['true', true, ' not true.'],
  ])('a style that is %s is refused in words that name the three styles', (_, wrong, tail) => {
    expect(refusal({ gridStyle: wrong })).toBe(`ops[0] (setSettings): "gridStyle" must be one of "lines", "dots", "scanlines",${tail}`)
  })

  it('a refusal carries no mark of what was sent', () => {
    for (const mark of MARKS) {
      for (const sentence of [refusal({ gridStyle: `do${mark}ts` }), refusal({ gridColor: `#36f${mark}` })]) {
        expect(sentence).not.toBe('')
        expect(sentence).not.toContain(mark)
      }
    }
  })

  it('"gridStyle" is a field of the operation: nobody is asked whether they meant "gridSize"', () => {
    expect(refusal({ gridStyle: 'dots' })).toBe('')
    expect(refusal({ gridStyle: 'dashes' })).not.toContain('gridSize')
    expect(refusal({ gridStyl: 'dots' })).toContain('Did you mean "gridStyle"?')
  })

  it('whatever the operation lays, the reader of a file keeps to the letter and says nothing of', () => {
    for (const grid of [{ gridColor: '#3D6DFF', gridStyle: 'dots' }, { gridColor: ' #abc ', gridStyle: 'lines' }, { gridColor: '#000' }, { gridStyle: 'dots' }, { gridStyle: 'scanlines' }]) {
      const set = after(blank(), grid)
      const read = parseDocument(serializeDocument(set))
      expect(read.warnings).toEqual([])
      expect(gridOf(read.doc)).toEqual(gridOf(set))
    }
  })

  it('the line "Settings:" of the outline says the two only where the drawing says them', () => {
    expect(settingsLine(blank())).not.toContain('grid colour')
    expect(settingsLine(blank())).not.toContain('grid style')
    const set = after(blank(), { gridColor: '#3d6dff', gridStyle: 'dots' })
    expect(settingsLine(set)).toContain(', grid colour #3d6dff, grid style dots')
    expect(settingsLine(after(set, { gridColor: null }))).not.toContain('grid colour')
    expect(settingsLine(after(set, { gridStyle: null }))).not.toContain('grid style')
    expect(settingsLine(after(blank(), { gridStyle: 'lines' }))).not.toContain('grid style')
    expect(settingsLine(after(blank(), { gridStyle: 'scanlines' }))).toMatch(/, grid style scanlines(,|$)/)
  })

  it('what changed says the colour and the style, and the way back to the usual grid', () => {
    expect(said(blank(), { gridColor: '#3d6dff', gridStyle: 'dots' })).toEqual(['the grid colour is now #3d6dff', 'the grid is now drawn as dots'])
    const set = after(blank(), { gridColor: '#3d6dff', gridStyle: 'dots' })
    expect(said(set, { gridColor: null })).toEqual(['the grid is in its usual colour again'])
    expect(said(set, { gridStyle: null })).toEqual(['the grid is now drawn as lines'])
    expect(said(set, { gridColor: '#3d6dff', gridStyle: 'dots' })).toEqual([])
  })

  it('what changed says that the grid is now drawn as scanlines, and nothing where the style did not change', () => {
    expect(said(blank(), { gridStyle: 'scanlines' })).toEqual(['the grid is now drawn as scanlines'])
    const rows = after(blank(), { gridStyle: 'scanlines' })
    expect(said(rows, { gridStyle: 'scanlines' })).toEqual([])
    expect(said(rows, { gridSize: 40 }).filter((line) => line.includes('drawn as'))).toEqual([])
    expect(said(rows, { gridStyle: 'dots' })).toEqual(['the grid is now drawn as dots'])
    expect(said(rows, { gridStyle: null })).toEqual(['the grid is now drawn as lines'])
  })

  it('what changed says how the grid is drawn only where that changed: a style that is drawn as lines is lines', () => {
    const plain = blank()
    const newer: ArchDocument = { ...plain, settings: { ...plain.settings, gridStyle: 'herringbone' as never } }
    expect(describeChanges(plain, newer)).toEqual([])
    expect(describeChanges(newer, plain)).toEqual([])
    expect(describeChanges(newer, after(newer, { gridStyle: 'dots' }))).toEqual(['the grid is now drawn as dots'])
    expect(describeChanges(after(newer, { gridStyle: 'dots' }), newer)).toEqual(['the grid is now drawn as lines'])
  })

  it('the answer says where a colour is kept and the usual grid is drawn: too close to the canvas colour to show', () => {
    const answer = (doc: ArchDocument, settings: object): string | undefined => applyOps(doc, [{ op: 'setSettings', ...settings }]).results[0].say
    const canvas = blank().settings.background
    const kept = `The grid colour ${canvas} is kept, but it is too close to the canvas colour to show, so the usual grid is drawn.`
    expect(answer(blank(), { gridColor: canvas })).toBe(kept)
    expect(after(blank(), { gridColor: canvas }).settings.gridColor).toBe(canvas)
    expect(answer(blank(), { gridColor: '#3d6dff' })).toBeUndefined()
    // The canvas colour of the same operation is the one that counts.
    expect(answer(blank(), { gridColor: canvas, background: '#ffffff' })).toBeUndefined()
    expect(answer(blank(), { gridColor: '#fefefe', background: '#ffffff' })).toBe(kept.replace(canvas, '#fefefe'))
    // A colour that stood before is not said again, and its way off says nothing.
    expect(answer(after(blank(), { gridColor: canvas }), { showGrid: false })).toBeUndefined()
    expect(answer(after(blank(), { gridColor: canvas }), { gridColor: null })).toBeUndefined()
  })
})
