import { useRef } from 'react'
import { shallow } from 'zustand/shallow'
import { joinedBy, neighboursOf, shapeIn } from '../../model/neighbours'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { usePartOnStage } from '../../store/shapeOnStage'
import { withConnectorsThere } from './connectorsThere'

/*
 * The drawing for a part of a card that reads more of it than one shape: every shape in it is as the stage draws
 * it (src/store/shapeOnStage.ts), so a press on another phase and a step of a told story turn the words of a
 * card that stands. What such a part writes goes to the document of the store, by a shape's id.
 */

/** The drawing answered last: the document and the item it was answered for, the drawing it was asked of, and what the card reads there. */
interface Answered {
  file: ArchDocument
  item: ID
  of: ArchDocument
  reads: readonly unknown[]
  drawn: ArchDocument
}

/**
 * The drawing for the card of `item`. `from` makes it from the document and the document as the stage draws it;
 * `readsOf` answers the shapes and the connectors that the card says a word of. While the document is the same
 * and each of those is the object it was, the answer is the object answered before: a phase or a step that
 * changes other shapes alone draws no card anew.
 */
function useDrawnFor(item: ID, from: (file: ArchDocument, drawn: ArchDocument) => ArchDocument, readsOf: (doc: ArchDocument, item: ID) => readonly unknown[]): ArchDocument {
  const last = useRef<Answered | null>(null)
  return usePartOnStage((onStage) => {
    const { doc: file } = useDoc.getState()
    const before = last.current?.file === file && last.current.item === item ? last.current : null
    const of = from(file, onStage)
    if (before?.of === of) return before.drawn
    const reads = readsOf(of, item)
    const drawn = before && shallow(before.reads, reads) ? before.drawn : of
    last.current = { file, item, of, reads, drawn }
    return drawn
  })
}

const withNeighbours = (doc: ArchDocument, shape: ID): readonly unknown[] => [shapeIn(doc.nodes, shape), ...neighboursOf(doc, shape).flatMap(({ connector, other }) => [connector, other])]

const asDrawn = (_file: ArchDocument, drawn: ArchDocument): ArchDocument => drawn

/** The two shapes that a connector joins; none where it joins no two shapes. */
function endsOf(doc: ArchDocument, connector: ID): readonly unknown[] {
  const joins = joinedBy(doc, connector)
  return joins ? [joins.from, joins.to] : []
}

/** The drawing for the card of a shape, which names the shape and its neighbours: it has the connectors that the phase on the stage has. */
export const useDrawnForShape = (shape: ID): ArchDocument => useDrawnFor(shape, withConnectorsThere, withNeighbours)

/** The drawing for the card of a connector, which names the two shapes that the connector joins. */
export const useDrawnForConnector = (connector: ID): ArchDocument => useDrawnFor(connector, asDrawn, endsOf)
