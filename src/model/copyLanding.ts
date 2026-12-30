import { namesModel } from '../solid/body'
import { createNode } from './defaults'
import { pictureRoomLeft, takeRoom } from './drawingPictureRoom'
import { homeLoopsOf } from './homeLoop'
import { readsAsMarkdown } from './noteDoc'
import { PICTURE_GONE } from './noteDocPictures'
import { SANKEY_LIMITS, sankeysHeld } from './sankey'
import type { ArchDocument, DiagramContent, Explanation, NodeItem } from './types'
import { count, FACTORY_LIMITS, LIMITS } from './validate'

/*
 * What every copy that brings whole diagrams into a document asks before and while it lands, whichever way it came:
 * a paste (src/commands/fragment.ts) and a drawing laid inside a shape (./insideCopy.ts). The bounds of a document
 * that it would break, the room that its pictures find, and what a shape is whose artwork did not come along.
 */

/* ------------------------------------------------------------------ the bounds */

/** A bound of a document that a copy would break: what it is of, how many there would be, and the most there may be. */
export interface PastBound {
  of: string
  would: number
  limit: number
}

/** What is counted over every diagram of a document. */
export interface Tally {
  shapes: number
  connectors: number
  loops: number
  sankeyRecords: number
  /** Characters of the artwork that shapes hold as text. */
  artwork: number
}

/** What is counted once for a whole document. */
export interface Brought {
  diagrams: number
  explanations: number
  kinds: number
}

export function tallyOf(contents: ReadonlyArray<Pick<DiagramContent, 'nodes' | 'edges' | 'loops' | 'sankeys'>>): Tally {
  const tally: Tally = { shapes: 0, connectors: 0, loops: 0, sankeyRecords: 0, artwork: 0 }
  for (const content of contents) {
    const shapes = Object.values(content.nodes)
    tally.shapes += shapes.length
    tally.connectors += Object.keys(content.edges).length
    tally.loops += homeLoopsOf(content).length
    tally.sankeyRecords += sankeysHeld(content)
    for (const shape of shapes) tally.artwork += shape.artSvg?.length ?? 0
  }
  return tally
}

/** The first bound of a document that a copy would break. What a copy brings nothing of is not asked. */
export function pastBound(stays: Tally & Brought, comes: Tally & Brought): PastBound | undefined {
  const bounds: Array<[thing: keyof (Tally & Brought), of: string, limit: number]> = [
    ['shapes', 'shapes', LIMITS.nodes],
    ['connectors', 'connectors', LIMITS.edges],
    ['diagrams', 'diagrams inside shapes', LIMITS.diagrams],
    ['loops', 'loops', LIMITS.loopsInAll],
    ['sankeyRecords', 'Sankeys', SANKEY_LIMITS.sankeysOfDocument],
    ['explanations', 'explanations', LIMITS.explanations],
    ['kinds', 'kinds of work of its own', FACTORY_LIMITS.kinds],
    ['artwork', 'characters of artwork', LIMITS.text],
  ]
  for (const [thing, of, limit] of bounds) {
    const would = stays[thing] + comes[thing]
    if (comes[thing] > 0 && would > limit) return { of, would, limit }
  }
  return undefined
}

/** The clause that says which bound a copy would break. It ends without a full stop: a sentence goes round it. */
export function pastBoundSays({ of, would, limit }: PastBound): string {
  return `that would make ${count(would)} ${of} in the document, and a document keeps ${count(limit)} at the most`
}

/* ------------------------------------------------------------------ pictures and artwork */

/** How many pictures found no room among those of the document, by what they are of. */
export interface PicturesPast {
  explanations: number
  notes: number
}

/** Lays the pictures of these explanations and then of these notes into the room that the document has left for pictures, in place. */
export function picturesPast(doc: ArchDocument, explanations: readonly Explanation[], shapes: readonly NodeItem[]): PicturesPast {
  const shown = explanations.flatMap(({ blocks }) => blocks.flatMap((block) => (block.block === 'picture' && block.src !== undefined ? [block] : [])))
  const notes = shapes.flatMap((shape) => (shape.pictures && readsAsMarkdown(shape) ? [shape.pictures] : []))
  if (shown.length === 0 && notes.length === 0) return { explanations: 0, notes: 0 }
  const room = { characters: pictureRoomLeft(doc) }
  const sources = shown.map((block) => block.src as string)
  const past: PicturesPast = { explanations: takeRoom(sources, room), notes: 0 }
  shown.forEach((block, at) => {
    if (sources[at] === PICTURE_GONE) delete block.src
  })
  for (const pictures of notes) past.notes += takeRoom(pictures, room)
  return past
}

/**
 * Whether an artwork shape has nothing left to be drawn from: no parts, no picture of its own or by name, and no
 * stored 3D model.
 */
export function lostArtwork(shape: Pick<NodeItem, 'kind' | 'parts' | 'artSvg' | 'art' | 'file'>): boolean {
  return shape.kind === 'art' && !shape.parts && !shape.artSvg && !shape.art && !namesModel(shape)
}

/**
 * A copy whose artwork or stored 3D model did not arrive: drawn the way its concept is drawn in this shape theme,
 * or as a plain box. The size and style it had were the artwork's and go with it; its name, its place and whatever
 * else travels with a shape stay.
 */
export function withoutArtwork(copy: NodeItem, theme: string): NodeItem {
  const { kind, size, style, art } = createNode({ layerId: copy.layerId, concept: copy.concept, theme })
  return { ...copy, kind, size, style, ...(art && { art }) }
}
