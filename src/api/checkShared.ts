import { KINDS } from '../model/defaults'
import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { DiagramContent, EdgeItem, ID, NodeItem } from '../model/types'
import type { CheckNote, Finding } from './check'
import { show, showWhole } from './fields'

/** What the findings of a check (./check.ts) and its notes on reading (./readingNotes.ts) both ask: the body of a shape, and how a sentence names things. */

/** Shapes closer than this are not "overlapping": touching outlines are fine. */
export const SLACK = 2

/**
 * The part of the picture a shape takes up: its footprint, and for a shape whose name is a caption underneath
 * it (artwork, a person) the caption too. A connector through the caption makes the name unreadable.
 */
export function bodyOf(node: NodeItem): Rect2 {
  const r = footprintBounds(node)
  const label = node.label.trim()
  if (label === '' || KINDS[node.kind].labelPlacement !== 'below') return r
  const longest = Math.max(...label.split('\n').map((line) => line.length))
  const half = Math.max((r.maxX - r.minX) / 2, (longest * node.style.fontSize * 0.5) / 2)
  const centre = (r.minX + r.maxX) / 2
  return { minX: centre - half, maxX: centre + half, minZ: r.minZ, maxZ: r.maxZ + node.style.fontSize * 1.6 + 4 }
}

export function shrink(r: Rect2, by: number): Rect2 {
  return { minX: r.minX + by, maxX: r.maxX - by, minZ: r.minZ + by, maxZ: r.maxZ - by }
}

export function name(node: NodeItem): string {
  const label = node.label.replace(/\s+/g, ' ').trim()
  return label ? `${show(label.length > 40 ? `${label.slice(0, 40)}…` : label)} (${node.id})` : node.id
}

export function nameConnector(content: DiagramContent, edge: EdgeItem): string {
  const from = content.nodes[edge.source.nodeId]
  const to = content.nodes[edge.target.nodeId]
  const label = edge.label.replace(/\s+/g, ' ').trim()
  return `${edge.id}${label ? ` ${showWhole(label)}` : ''} (${from ? name(from) : edge.source.nodeId} to ${to ? name(to) : edge.target.nodeId})`
}

/** A finding with the diagram it is in, where that is not the main one. */
export const inDiagram = <Found extends Finding | CheckNote>(finding: Found, diagram: ID | undefined): Found => (diagram === undefined ? finding : { ...finding, diagram })

/** How many a sentence on several of one kind names. */
const FIRST_NAMED = 3
export const firstOf = (all: readonly string[]): string => `${all.slice(0, FIRST_NAMED).join(', ')}${all.length > FIRST_NAMED ? ` and ${all.length - FIRST_NAMED} more` : ''}`
