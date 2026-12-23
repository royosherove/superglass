import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { storeyPlaces } from '../../../model/storey'
import { loadSample, SAMPLES } from '../../../samples'
import { namesOfLayers, platesInWorld, platesSaid, CORNERS_OF_TURN } from './plateRows.testkit'

/** The Spreads that the plates of an example are said at: the layers on one plane, and three heights apart. */
const SPREADS = [0, 120, 240, 480]

/**
 * One line for an example: how many plates its names bring at the four Spreads from the four corners of a turn,
 * and a mark of the four corners of each of those plates, said to a thousandth.
 */
function lineOf(id: string): string {
  const doc = loadSample(id)!
  let plates = 0
  const mark = createHash('sha256')
  for (const spread of SPREADS) {
    doc.settings.layerSpacing = spread
    for (const side of CORNERS_OF_TURN) plates += platesInWorld(namesOfLayers(doc), side).length
    mark.update(`${spread}=${platesSaid(doc)}\n`)
  }
  return `${plates} ${mark.digest('hex').slice(0, 24)}`
}

/** The lines of the examples as they were kept, in the order of the list of examples: the text beside this file, written once by the rule as it stood before sheets that lie beside each other shared a column. */
const KEPT = readFileSync(new URL('./namesStandPut.kept.txt', import.meta.url), 'utf8').trimEnd().split('\n')

describe('the names of a drawing whose layers do not stand side by side', () => {
  it('are asked of every example, and no example has two layers on one storey: 0', () => {
    expect(SAMPLES.length).toBeGreaterThan(0)
    expect(KEPT).toHaveLength(SAMPLES.length)
    const sideBySide = SAMPLES.filter(({ id }) => storeyPlaces(loadSample(id)!.layers).some((place) => place.run.length > 1))
    expect(sideBySide.map(({ id }) => id)).toEqual([])
  })

  it('stand where they stood, to a thousandth: every plate of every example at four Spreads from the four corners of a turn, 0 examples with a plate elsewhere', () => {
    const elsewhere = SAMPLES.filter(({ id }, at) => lineOf(id) !== KEPT[at])
    expect(elsewhere.map(({ id }) => id)).toEqual([])
  })
})
