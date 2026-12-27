import { createDocument } from '../../model/defaults'
import { bandsOf } from '../../model/sankey'
import type { ArchDocument } from '../../model/types'
import { applyOps } from '../ops'
import { refusal } from './refusal'

/**
 * One small drawing and what the operation itself says of it, for the rows that set the font of the label of a
 * connector through each door (the command line, the MCP tools, the route of the server): every door is held to
 * the words of the operation, so the three say the same.
 */

/** The operations that make a ferry: two landings with a cable between them that says its name, and beside them a Sankey of one band. */
export const FERRY = [
  { op: 'addShape', id: 'north', label: 'North landing' },
  { op: 'addShape', id: 'south', label: 'South landing', position: { x: 400, z: 0 } },
  { op: 'connect', id: 'cable', from: 'north', to: 'south', label: 'Cable' },
  { op: 'setSankey', links: [{ from: 'Fares', to: 'Upkeep', value: 5 }] },
]

const ferry = (): ArchDocument => applyOps(createDocument('Ferry'), FERRY).doc

/** The id of the one band of the ferry. */
export const FERRY_BAND: string = bandsOf(ferry(), 'sk1')[0].id

/** The operation that writes the font of the label of the cable, and the one that writes it on the band. */
export const cabled = (font: unknown) => ({ op: 'updateConnector', connector: 'cable', style: { font } })
export const BAND_IN_MONO = { op: 'updateConnector', connector: FERRY_BAND, style: { font: 'mono' } }

/** What stands between the brackets of the line of the cable in the outline: while it says the font, and while it says none. */
export const CABLE_IN_MONO = '(cable "Cable", font mono)'
export const CABLE_AS_USUAL = '(cable "Cable")'

/** A sentence of a refusal without the place of the operation in its batch. */
const bare = (sentence: string): string => sentence.replace(/^ops\[\d+\] \(\w+\): /, '')

/** The sentence with which the operation refuses this value on the cable. */
export const cableRefusal = (font: unknown): string => bare(refusal(ferry(), cabled(font)))

/** The sentence with which the operation refuses a font on the band. */
export const bandRefusal = (): string => bare(refusal(ferry(), BAND_IN_MONO))
