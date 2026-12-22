import { describe, expect, it } from 'vitest'
import { CUBE_CORNER } from '../../scene/stage/constants'
import { COLUMN, COLUMN_GAP, columnTop, cornerTaken, STAGE_CORNER } from './topRightColumn'
import type { ColumnHeights } from './topRightColumn'

/** The reckoning of the stage's top right, without a page: who stands under whom, and when the cube's room is kept. */

const NONE: ColumnHeights = { record: 0, layers: 0, update: 0 }
const ALL: ColumnHeights = { record: 36, layers: 90, update: 130 }
const stage = { viewMode: '2d', exporting: false, presenting: false, showUI: true, buildOnly: false } as const
const bottom = (thing: (typeof COLUMN)[number], heights: ColumnHeights, taken: boolean) => (columnTop(thing, heights, taken) ?? STAGE_CORNER) + heights[thing]

describe('the column at the top right of the stage', () => {
  it('is the corner of Record, the list of hidden layers and the card of an update, from the top down', () => {
    expect(COLUMN).toEqual(['record', 'layers', 'update'])
  })

  it('leaves a thing that has the stage’s own corner to itself where its sheet puts it', () => {
    for (const thing of COLUMN) expect(columnTop(thing, { ...NONE, [thing]: 50 }, false), thing).toBeUndefined()
  })

  it('stands each thing under the room of the cube where the corner is taken, by the height that the cube keeps', () => {
    for (const thing of COLUMN) expect(columnTop(thing, { ...NONE, [thing]: 50 }, true), thing).toBe(CUBE_CORNER.height)
  })

  it('stands each thing under those before it that are drawn, with the room between two: no two share a pixel', () => {
    for (const taken of [false, true]) {
      expect(columnTop('layers', ALL, taken)).toBe(bottom('record', ALL, taken) + COLUMN_GAP)
      expect(columnTop('update', ALL, taken)).toBe(bottom('layers', ALL, taken) + COLUMN_GAP)
      expect(columnTop('update', { ...ALL, layers: 0 }, taken)).toBe(bottom('record', ALL, taken) + COLUMN_GAP)
    }
  })

  it('without the corner of Record the card of an update stands under the list of hidden layers, in the flat view and under the cube', () => {
    const two: ColumnHeights = { ...ALL, record: 0 }
    for (const taken of [false, true]) {
      expect(columnTop('layers', two, taken)).toBe(taken ? CUBE_CORNER.height : undefined)
      expect(columnTop('update', two, taken)).toBe(bottom('layers', two, taken) + COLUMN_GAP)
    }
  })

  it('never moves a thing for one that comes after it', () => {
    for (const taken of [false, true]) {
      expect(columnTop('record', ALL, taken)).toBe(columnTop('record', NONE, taken))
      expect(columnTop('layers', ALL, taken)).toBe(columnTop('layers', { ...ALL, update: 0 }, taken))
    }
  })
})

describe('whether the column stands under the room of the cube', () => {
  it('does in the 3D view and, in the flat view, while the button that shows the side panel stands; not in the flat view with the panel open', () => {
    expect(cornerTaken({ ...stage, viewMode: '3d' }, true, false)).toBe(true)
    expect(cornerTaken(stage, false, false)).toBe(true)
    expect(cornerTaken(stage, true, false)).toBe(false)
  })

  it('does not while a picture is made without the corner of Record: the cube and the button are out of it', () => {
    expect(cornerTaken({ ...stage, viewMode: '3d', exporting: true }, true, false)).toBe(false)
    expect(cornerTaken({ ...stage, exporting: true }, false, false)).toBe(false)
  })

  it('keeps the room through a replay while the corner of Record stands, in both views', () => {
    expect(cornerTaken({ ...stage, viewMode: '3d', exporting: true }, true, true)).toBe(true)
    expect(cornerTaken({ ...stage, exporting: true }, false, true)).toBe(true)
    expect(cornerTaken({ ...stage, exporting: true }, true, true)).toBe(false)
  })
})
