import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { DiagramContent, EdgeItem, ID, NodeItem } from '../model/types'
import type { CheckNote, Finding } from './check'
import { show, showWhole } from './fields'
import { roomsOf } from './pictureNames'

/** What the findings of a check (./check.ts) and its notes on reading (./readingNotes.ts) both ask: the body of a shape, and how a sentence names things. */

/** Shapes closer than this are not "overlapping": touching outlines are fine. */
export const SLACK = 2

/** Connectors that have nothing to do with each other must share at least this much of a line to be reported. */
export const SHARED_MIN = 24

/**
 * The part of the picture a shape takes up: its footprint, and for a shape whose name is written underneath it
 * (artwork, a person) that name too, as wide and as high as its lines are drawn. A connector through the name
 * makes it unreadable.
 */
export function bodyOf(node: NodeItem): Rect2 {
  const shape = footprintBounds(node)
  const [, name] = roomsOf(node)
  if (!name) return shape
  return { minX: Math.min(shape.minX, name.minX), maxX: Math.max(shape.maxX, name.maxX), minZ: Math.min(shape.minZ, name.minZ), maxZ: Math.max(shape.maxZ, name.maxZ) }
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

/** How many a sentence on several of one kind names, where it says no other number. */
const FIRST_NAMED = 3
export const firstOf = (all: readonly string[], most = FIRST_NAMED): string => `${all.slice(0, most).join(', ')}${all.length > most ? ` and ${all.length - most} more` : ''}`
