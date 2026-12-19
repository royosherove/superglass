import type { ArchDocument } from '../model/types'
import { chanceFrom } from './largeDrawings'
import { made } from './testing'

/**
 * A small drawing made from a number: one to four layers, a trust boundary on three layers in four, twelve
 * shapes in the boundaries and beside them, and flows between them by chance. The same number makes the same
 * drawing.
 */
export function seededInLayers(seed: number): ArchDocument {
  // Spread first: the first numbers of two seeds that are near each other are near each other.
  const chance = chanceFrom(Math.imul(seed, 2654435761))
  const below = (count: number): number => Math.floor(chance() * count)
  const layers = ['first', 'second', 'third', 'fourth'].slice(0, 1 + below(4))
  const d = made(layers)
  layers.forEach((layer, at) => {
    if (below(4) > 0) d.zone(`zone ${at}`, layer, [at * 1000, 0, 600, 600])
  })
  for (let at = 0; at < 12; at++) {
    const on = below(layers.length)
    d.shape(`shape ${at}`, layers[on], on * 1000 + (below(3) === 0 ? 450 : below(500) - 250), below(500) - 250)
  }
  for (let at = 0; at < 16; at++) d.flow(`shape ${below(12)}`, `shape ${below(12)}`)
  return d.doc
}
