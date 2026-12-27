import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { keepSheet, keepSheetBox, keepSheetGlow, keepSheetShape } from '../model/layerSheet'
import type { ArchDocument, Layer } from '../model/types'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { sheetKeptChanges, sheetKeptSaid } from './sheetSaid'

/*
 * The glowing edge of the sheet of a layer, as the outline of a drawing and the comparison of two drawings say
 * it. The drawing is a kiln of two floors, hearth and flue, with a shape on each; the rows change the flue.
 */
function kiln(change: (flue: Layer) => void = () => {}): ArchDocument {
  const doc = { ...createDocument('Kiln'), id: 'd_kiln0001' }
  doc.layers = [createLayer('Hearth', 0, 'hearth'), createLayer('Flue', 1, 'flue')]
  doc.groundLayerId = 'hearth'
  doc.nodes = { brick0: createNode({ id: 'brick0', layerId: 'hearth', x: 0, z: 0 }), brick1: createNode({ id: 'brick1', layerId: 'flue', x: 200, z: 0 }) }
  change(doc.layers[1])
  return doc
}

const glowing = (glow: number, more: (flue: Layer) => void = () => {}): ArchDocument => kiln((flue) => (more(flue), keepSheetGlow(flue, glow)))

/** What the outline says of the sheet that the flue keeps. */
const said = (doc: ArchDocument): string | null => sheetKeptSaid(doc.layers[1], doc)

/** The line of the flue in the outline of the drawing. */
const lineOf = (doc: ArchDocument): string => describeDocument(doc).split('\n').find((line) => line.includes('(flue)')) ?? ''

const BOX = { x: 200, z: 0, width: 900, depth: 700 }

describe('the glowing edge of a sheet, in the outline of a drawing', () => {
  it('a layer without the word says what it said, to the letter', () => {
    expect(said(kiln())).toBeNull()
    expect(lineOf(kiln())).not.toContain('glowing')
    expect(describeDocument(glowing(0))).toBe(describeDocument(kiln()))
  })

  it('says the word alone, for a layer that keeps neither a box nor an outline', () => {
    expect(said(glowing(0.6))).toBe('sheet with a glowing edge of 0.6')
    expect(lineOf(glowing(0.6))).toContain('top, sheet with a glowing edge of 0.6, 1 shape')
  })

  it('says it behind the outline and behind the box', () => {
    expect(said(glowing(0.6, (flue) => keepSheetShape(flue, 'circle')))).toBe('circle sheet with a glowing edge of 0.6')
    expect(said(glowing(1, (flue) => keepSheetBox(flue, BOX)))).toMatch(/^sheet of [0-9.]+ x [0-9.]+ around [-0-9.]+,[-0-9.]+ with a glowing edge of 1$/)
    expect(said(glowing(1, (flue) => (keepSheetShape(flue, 'hexagon'), keepSheetBox(flue, BOX))))).toMatch(/^hexagon sheet of .* with a glowing edge of 1$/)
  })

  it('says it beside an outline that this version does not draw, never by the letters of that word', () => {
    expect(said(glowing(0.35, (flue) => keepSheetShape(flue, 'trefoil')))).toBe('sheet with an outline this version does not draw and a glowing edge of 0.35')
  })

  it('says it after how solid the sheet is, and after outline only', () => {
    expect(lineOf(glowing(0.6, (flue) => keepSheet(flue, { solid: 1 })))).toContain('top solid, sheet with a glowing edge of 0.6, 1 shape')
    expect(lineOf(glowing(0.6, (flue) => keepSheet(flue, { outlineOnly: true })))).toContain('top outline only, sheet with a glowing edge of 0.6, 1 shape')
  })

  it('says the number in three decimals at the most, as the sheet is drawn', () => {
    expect(said(glowing(0.123456))).toBe('sheet with a glowing edge of 0.123')
    expect(said(kiln((flue) => (flue.sheetGlow = 7)))).toBe('sheet with a glowing edge of 1')
  })

  it('says a number that updateLayer takes: one just over the least is said with the digits that keep it over the least', () => {
    expect(said(glowing(0.0041))).toBe('sheet with a glowing edge of 0.0041')
    expect(said(glowing(0.00449))).toBe('sheet with a glowing edge of 0.0045')
    expect(said(glowing(0.0046))).toBe('sheet with a glowing edge of 0.005')
    expect(describeChanges(kiln(), glowing(0.0041)).join('\n')).toContain('a glowing edge of 0.0041')
    expect(describeChanges(glowing(0.6), glowing(0.0041)).join('\n')).toContain('to 0.0041')
    for (const kept of [0.0041, 0.00449, 0.004000000000000001, 0.0045, 0.123456, 0.6, 1]) {
      const number = Number(said(glowing(kept))?.replace('sheet with a glowing edge of ', ''))
      const sentBack = applyOps(kiln(), [{ op: 'updateLayer', layer: 'Flue', sheetGlow: number }]).doc
      expect(sentBack.layers[1].sheetGlow, String(kept)).toBe(number)
    }
  })

  it('says nothing of a layer that holds, in memory, what is no glow that shows', () => {
    for (const held of [0.004, 5e-324, -3, Number.NaN, Number.POSITIVE_INFINITY, 'bright', null, {}, []]) {
      expect(said(kiln((flue) => (flue.sheetGlow = held as number))), String(held)).toBeNull()
    }
  })
})

describe('the glowing edge of a sheet, in the comparison of two drawings', () => {
  const changes = (before: ArchDocument, after: ArchDocument): string[] => sheetKeptChanges(before.layers[1], after.layers[1], '"Flue"', after)

  it('says in one line that the edge came, changed or went', () => {
    expect(changes(kiln(), glowing(0.6))).toEqual(['gave the sheet of layer "Flue" a glowing edge of 0.6'])
    expect(changes(glowing(0.6), glowing(0.4))).toEqual(['changed the glowing edge of the sheet of layer "Flue" to 0.4'])
    expect(changes(glowing(0.4), kiln())).toEqual(['took the glowing edge off the sheet of layer "Flue"'])
  })

  it('says nothing where the number stands', () => {
    expect(changes(glowing(0.6), glowing(0.6))).toEqual([])
    expect(changes(kiln(), kiln())).toEqual([])
    expect(changes(glowing(0.6), glowing(0.6, (flue) => keepSheetShape(flue, 'circle')))).toEqual(['changed the outline of the sheet of layer "Flue" to circle'])
  })

  it('the comparison of two whole drawings carries the line', () => {
    expect(describeChanges(kiln(), glowing(0.6)).join('\n')).toContain('gave the sheet of layer flue "Flue" a glowing edge of 0.6')
    expect(describeChanges(glowing(0.6), glowing(0.6))).toEqual([])
  })
})

describe('the glowing edge that an operation wrote', () => {
  it('is read back in the outline as it was sent, and is gone from it when it is taken off', () => {
    const lit = applyOps(kiln(), [{ op: 'updateLayer', layer: 'Flue', sheetGlow: 0.6 }]).doc
    expect(lineOf(lit)).toContain('sheet with a glowing edge of 0.6')
    const off = applyOps(lit, [{ op: 'updateLayer', layer: 'Flue', sheetGlow: null }]).doc
    expect(lineOf(off)).toBe(lineOf(kiln()))
    expect(describeChanges(lit, off).join('\n')).toContain('took the glowing edge off the sheet of layer flue "Flue"')
  })
})
