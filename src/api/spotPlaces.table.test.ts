import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyOps } from './ops'
import { SPOT_DRAWINGS, placesOf } from './testing/spotDrawings'

/** The place of every shape of each made drawing, as the search for the next free spot gave it when the table was written. */
const KEPT: Record<string, string[]> = JSON.parse(readFileSync(new URL('./spotPlaces.kept.json', import.meta.url), 'utf8'))

describe('where a shape with no place stands, to the number', () => {
  it('the table names every made drawing', () => {
    expect(Object.keys(KEPT)).toEqual(Object.keys(SPOT_DRAWINGS))
  })

  it.each(Object.keys(SPOT_DRAWINGS))('%s', (name) => {
    const { doc, ops } = SPOT_DRAWINGS[name]()
    expect(placesOf(applyOps(doc, ops).doc)).toEqual(KEPT[name])
  })
})
