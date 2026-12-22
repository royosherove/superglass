import { rowName } from '../../drop/words'
import { joinedBy } from '../../model/neighbours'
import { labelWords } from '../../model/noteDocPlain'
import { fromLibrary, kindName, kindSentence, namesItsKind } from '../../model/shapeWords'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { firstLine } from '../inspector/summary'
import { shapeName } from '../wrap/words'

/*
 * How a shape is headed and what a connector is called, from the drawing alone: for the card of a shape, and for
 * whatever else says a shape or a connector as the card does. It loads no store and draws nothing; ./facts.ts
 * hands both on.
 */

/**
 * How the card of a shape is headed, in both interfaces: by the shape's own name as a row says a name (on one
 * line, cut where it is long: ../../drop/words.ts), or by the name of its kind where it has no name. A shape made
 * from a shape of the Library says the name of its kind under its own, unless its name says that kind already,
 * and then the kind's one sentence. A plain outline says its name alone: neither the word of an outline nor what
 * an outline is for tells what a person drew. '' for a part that the head does not have. A named product says
 * its two sentences in the place of that one sentence (./ProductSays.tsx).
 */
export function headOf(shape: NodeItem): { name: string; kind: string; sentence: string } {
  const kind = kindName(shape)
  const name = rowName(labelWords(shape), kind)
  const made = fromLibrary(shape)
  return { name, kind: made && !namesItsKind(name, shape) ? kind : '', sentence: made ? kindSentence(shape) : '' }
}

/**
 * What a connector is called: the first line of its own text, else the two shapes it joins, each by its name
 * WHOLE as a tile of the card says it ("Wait for documents to Classify documents": a name of two lines on one);
 * '' where a shape at one of its ends is gone.
 */
export function connectorName(doc: ArchDocument, edge: EdgeItem): string {
  const joins = joinedBy(doc, edge.id)
  return firstLine(edge.label) ?? (joins ? `${shapeName(joins.from)} to ${shapeName(joins.to)}` : '')
}
