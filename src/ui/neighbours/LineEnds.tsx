import { useCallback, useLayoutEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { resolveEdgeFactory } from '../../model/factory'
import { layerById } from '../../model/layers'
import { joinedBy } from '../../model/neighbours'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { keptFromHand } from '../connectTo/reach'
import { holdsWords, readEnd } from '../inside/ends'
import { shapeThere } from '../inside/shapeThere'
import type { WhatIsAt } from '../whatIs/when'
import { useDrawnForConnector } from './drawnFor'
import { goToEnd } from './hop'
import type { Pressed } from './hop'
import { notShown, offStage } from './map'
import type { Tile } from './map'
import { Stroke, TileOf } from './NeighbourMap'
import type { Said } from './says'
import { useNoSecondPress } from './secondPress'
import { wouldShow } from './shows'
import { ENDS_LABEL } from './words'
import './neighbours.css'

/** An end of a connector, and the end across from it. */
type End = 'source' | 'target'
const ACROSS: Record<End, End> = { source: 'target', target: 'source' }

/**
 * The shape at one `end` of a connector as a tile of the map: seen from the shape across, with the connector as
 * what joins them, and with what keeps it from the hand now (`barred`: the dialogs' one rule).
 */
function tileAt(doc: ArchDocument, edge: EdgeItem, end: End, shape: NodeItem, barred: Tile['barred']): Tile {
  return { other: shape, joined: [{ connector: edge, end: ACROSS[end], other: shape, says: resolveEdgeFactory(doc, edge) }], barred }
}

/**
 * What is seen under the name of the shape at one `end`: where the connector names a shape inside that shape's
 * diagram, which ("Goes in at PR event"); else, where the two ends stand on two layers, its layer's name; else
 * nothing. The card's head has said the connector itself.
 */
function seenUnder(doc: ArchDocument, edge: EdgeItem, end: End, shape: NodeItem, across: NodeItem): Said[] {
  const inside = readEnd(doc, edge.id, end, { factory: true, as: shapeThere })
  const words = inside?.said ? holdsWords(inside) : shape.layerId !== across.layerId ? (layerById(doc, shape.layerId)?.name.trim() ?? '') : ''
  return words === '' ? [] : [{ words, tone: 'plain' }]
}

/** A connector that joins no two shapes has no ends to ask about. */
const NO_ENDS: readonly NodeItem[] = []

/**
 * What keeps each of `shapes` from the hand as the drawing and the interface stand now (`keptFromHand`: the
 * dialogs' one rule), reckoned in one place. What can be taken in hand, and what a press will show, is the
 * interface's to say too: the part is drawn anew whenever it says something else of one of them.
 */
function useKeptFromHand(doc: ArchDocument, shapes: readonly NodeItem[]): Tile['barred'][] {
  const kept = useUI(useShallow(() => shapes.map(keptFromHand(doc))))
  // A tile that is not on the stage says in its name what a press will do.
  useUI(useShallow(() => shapes.map((shape, at) => offStage(kept[at]) && wouldShow(shape.id))))
  return kept
}

function EndsOf({ connector, by }: { connector: ID; by: WhatIsAt['by'] }) {
  const doc = useDrawnForConnector(connector)
  // A shape inside an end's diagram is named too, and the phase alone gives that one another name.
  useUI((s) => s.phaseHolds?.phase)
  const presenting = useUI((s) => s.presenting)
  const joins = joinedBy(doc, connector)
  const [fromBarred, toBarred] = useKeptFromHand(doc, joins ? [joins.from, joins.to] : NO_ENDS)
  const part = useRef<HTMLDivElement | null>(null)
  useNoSecondPress()
  const pressed = useCallback((): Pressed => {
    // The part is a direct child of its card's face, as the map is of its card's.
    const card = part.current?.parentElement?.getBoundingClientRect()
    return { by, corner: card ? { left: card.left, top: card.top } : null }
  }, [by])
  // In a card that keys opened the keyboard starts WHERE THE CONNECTOR LEADS, so that Enter walks with the work;
  // the kit's panel leaves the keyboard where it finds it inside the card.
  useLayoutEffect(() => {
    if (by === 'keys') [...(part.current?.querySelectorAll<HTMLElement>('button[data-shape]') ?? [])].at(-1)?.focus()
  }, [by, connector])
  if (!joins) return null
  const { edge, from, to } = joins
  const tile = (end: End, shape: NodeItem, across: NodeItem, barred: Tile['barred']) => {
    const at = tileAt(doc, edge, end, shape, barred)
    // In front of a room no press changes the drawing: an end that is not shown is to read there.
    const press = presenting && notShown(at) ? null : () => goToEnd(shape.id, pressed())
    return <TileOf tile={at} doc={doc} home={across.layerId} press={press} says={seenUnder(doc, edge, end, shape, across)} />
  }
  return (
    <div ref={part} className="line-ends" role="group" aria-label={ENDS_LABEL}>
      {from !== to && tile('source', from, to, fromBarred)}
      <Stroke drawn={edge.style} />
      {tile('target', to, from, toBarred)}
    </div>
  )
}

/**
 * The two ends of a connector, the last part of its card as the small map is a shape's (a line's card shows
 * the shapes the line joins, as a shape's card shows its neighbours): the shape it
 * LEAVES, a stroke drawn as the connector is, the shape it ARRIVES AT, whatever heads a person drew. Each is a
 * tile of the map, with the map's picture, name, words and press, and as the stage draws the shape: a press goes
 * to that shape and its own card comes where this one stood (`goToEnd` of ./hop.ts). A connector from a shape to
 * itself shows its shape once. `by`: the hand that brought the card. AI factory's alone, as the map is.
 */
export function LineEnds({ connector, by }: { connector: ID; by: WhatIsAt['by'] }) {
  const factory = useUI((s) => s.appMode === 'factory')
  return factory ? <EndsOf connector={connector} by={by} /> : null
}
