import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { applyOps } from '../ops'
import { refusal } from './refusal'

/**
 * One small drawing and what the operation itself says of it, for the rows that set how the line of a connector
 * moves through each door (the command line, the MCP tools, the route of the server): every door is held to the
 * words of the operation, so the three say the same.
 */

/** The operations that make a pier: two posts with a dashed rope between them. */
export const PIER = [
  { op: 'addShape', id: 'post', label: 'Post' },
  { op: 'addShape', id: 'buoy', label: 'Buoy', position: { x: 400, z: 0 } },
  { op: 'connect', id: 'rope', from: 'post', to: 'buoy', style: { dash: 'dashed' } },
]

const pier = (): ArchDocument => applyOps(createDocument('Pier'), PIER).doc

/** The operation that writes how the line of the rope moves. */
export const roped = (animate: unknown) => ({ op: 'updateConnector', connector: 'rope', style: { animate } })

/** What stands between the brackets of the line of the rope in the outline: while it says march, and while it says no word. */
export const ROPE_MARCHES = '(rope, dashed, movement march)'
export const ROPE_STANDS = '(rope, dashed)'

/** What the operation answers beside its result when it writes this word on the rope. */
export const ropeAnswer = (animate: unknown): string[] => applyOps(pier(), [roped(animate)]).warnings

/** The sentence with which the operation refuses this value on the rope, without the place of the operation in its batch. */
export const ropeRefusal = (animate: unknown): string => refusal(pier(), roped(animate)).replace(/^ops\[\d+\] \(\w+\): /, '')
