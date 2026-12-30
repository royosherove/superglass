import { judgeSentArtwork } from '../../api/sentArtwork'
import type { Brand } from '../brand'
import { BRAND_FORMAT, BRAND_VERSION, readBrand } from '../brandRead'

/** Two made-up brands, as their files say them, and one way to read a brand that must be right. */

export const file = (parts: object): Record<string, unknown> => ({ format: BRAND_FORMAT, version: BRAND_VERSION, name: 'Crumb & Kettle', ...parts })

/** A bakery: a light canvas, plum shapes, its stores in rust. */
export const CRUMB = file({
  colours: { plum: '#4a1d3f', oat: '#f7f1e5', Rust: '#b5482a' },
  settings: { background: 'oat' },
  shapes: [
    { where: {}, style: { fill: 'plum', textColor: 'white' } },
    { where: { concept: ['database', 'storage'] }, style: { fill: 'rust' } },
    { where: { kind: 'zone' }, style: { fill: null, stroke: 'plum' } },
  ],
  connectors: { color: 'plum' },
  layers: { color: 'plum', solid: 1, sheetTint: 0.4 },
  start: { look: 'iso' },
  font: { name: 'Kettle Sans', regular: 'KettleSans.ttf' },
})

/** A bicycle shop: a dark canvas, green shapes. */
export const SPOKE = file({
  name: 'Spoke & Wheel',
  settings: { background: '#10201a' },
  shapes: [{ where: {}, style: { fill: '#2e7d5b', textColor: 'white' } }],
  connectors: { color: '#9fe3c4', width: 4 },
})

export const read = (value: unknown): ReturnType<typeof readBrand> => readBrand(value, judgeSentArtwork)

/** The brand of a file in which nothing is wrong. */
export function brandOf(value: unknown): Brand {
  const { brand, faults } = read(value)
  if (!brand || faults.length > 0) throw new Error(`The brand of a row must be right: ${faults.join(' ')}`)
  return brand
}
