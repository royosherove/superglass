import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { background, layerTint } from '../palette'
import { withSankeyOf } from './kit'

/**
 * "A heat plant's year, with its losses": an energy balance as a Sankey. Gas and biomass go into a plant that
 * makes heat and electricity; the heat goes through a network of pipes to homes and offices. A loss is a bar
 * like any other, so what the plant loses by its exhaust and what the pipes leak is seen beside what they
 * deliver, and every bar passes on what it takes in.
 *
 * What leaves the plant stands in one column, the exhaust with the network and the electricity: a loss stands
 * where it happens, not at the far end with what is delivered.
 */

/** The year in rows of from, to and amount: a table made up for this example. */
export const ENERGY_TABLE = `From, To, Amount
Gas, Plant, 60 GWh
Biomass, Plant, 40 GWh
Plant, Network, 55 GWh
Plant, Electricity, 25 GWh
Plant, Exhaust, 20 GWh
Network, Homes, 35 GWh
Network, Offices, 12 GWh
Network, Leakage, 8 GWh`

/** The column after the plant: what leaves it and goes no further stands here, beside the network. */
const AFTER_THE_PLANT = 2

/** Four columns in this length: the drawing opens large enough for the amount beside each bar. */
const ALONG = 700

const EXPLAINED: readonly Explained[] = [
  { shapes: ['plant'], says: ['Burns gas and biomass and makes heat for the network and electricity. What it takes in and what leaves it are the same amount, once its exhaust is counted.'] },
  {
    shapes: ['exhaust', 'leakage'],
    as: 'losses',
    says: ['A loss is a bar like any other. The heat that leaves the plant by its exhaust and the heat that the pipes leak on the way are counted here, so nothing of the year is missing from the drawing.'],
  },
]

/** A year of a heat plant: what goes in, what it delivers and what is lost on the way. */
export function energyBalance(theme?: string): ArchDocument {
  const d = startDiagram("A heat plant's year, with its losses", { background: background('blueprint'), shapeTheme: theme })
  d.layer('year', { name: 'The year', color: layerTint('orange') })
  const columns = { electricity: AFTER_THE_PLANT, exhaust: AFTER_THE_PLANT }
  return explain(withSankeyOf(d.build(), { table: ENERGY_TABLE, layer: 'year', middle: [0, 0], along: ALONG, columns }), EXPLAINED)
}
