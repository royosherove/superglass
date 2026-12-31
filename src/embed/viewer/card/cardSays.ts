import { cutName, nameOnOneLine, rowName } from '../../../drop/words'
import { isHexColor } from '../../../model/colors'
import { isInsideSubDiagram, openDiagramName } from '../../../model/diagrams'
import { explanationOf, wordsOf } from '../../../model/explanation'
import { layerById } from '../../../model/layers'
import { neighboursOf, shapeIn } from '../../../model/neighbours'
import type { ArchDocument, ID, NodeItem } from '../../../model/types'
import { plural } from '../../../ui/chrome/statusText'
import { outOfReach } from '../../../ui/connectTo/outOfReach'
import type { Obstacle } from '../../../ui/connectTo/words'
import { diagramInside } from '../../../ui/inspector/diagramLinks'
import { listed, rowsWorthTrying, sidesOf } from '../../../ui/neighbours/map'
import type { Side, Tile } from '../../../ui/neighbours/map'
import { lineSays } from '../../../ui/neighbours/says'
import { moreWords, sideHead } from '../../../ui/neighbours/words'
import { headOf } from '../../../ui/whatIs/called'
import { stateSaid } from '../../../ui/whatIs/stateWords'

/*
 * What the card of an embedded diagram says of a shape, as plain text: the head and the state as the card of
 * the app says them, the words that a person wrote about the shape (a link by its words, a picture by what it
 * shows), the row of the diagram inside the shape, and the two sides of the small map of its neighbours. It reads a drawing and writes nothing: no store, no component, no clock. Every word is the app's
 * (src/ui/whatIs, src/ui/neighbours); what a stranger wrote is handed on as its letters, on one line and cut,
 * for whoever shows it to write as text.
 */

/** A neighbour on a side of the map. */
export interface TileSays {
  /** Which shape of the drawing the neighbour is: for whoever asks where it stands. It is not text to show. */
  id: ID
  name: string
  /** The colour of the neighbour as the drawing says it, "#" and three or six hex digits; '' where it says anything else. */
  colour: string
  /** What its connectors say, at most two things; where it is not shown, where it is instead. */
  says: string[]
  /** False for a neighbour on a layer whose eye is closed: the drawing does not show it. */
  shown: boolean
}

/** One side of the map. */
export interface SideSays {
  /** What stands over the side: "Comes in · 4", "Nothing goes out". */
  head: string
  tiles: TileSays[]
  /** The row behind which the other neighbours stand: "and 9 more"; '' where each has a tile. */
  more: string
}

/** What the card says of a shape; '' for a part that the shape does not have. */
export interface CardSays {
  name: string
  kind: string
  sentence: string
  /** "State: planned". */
  state: string
  /** The words of a person about the shape, a link by its words. */
  words: string
  /** The diagram inside the shape: its name and "7 shapes"; null where it holds none. */
  inside: { name: string; shapes: string } | null
  map: Record<Side, SideSays>
}

/** The most letters of a person's words that the card says. */
export const WORDS_AT_MOST = 160

/** A stranger's text as a row says a name: on one line, without marks that turn or show nothing, cut where it is long. */
const plain = (text: string): string => rowName(text, '')

/** What keeps a shape of a still drawing out of sight: its layer's eye is closed. */
const notDrawn =
  (doc: ArchDocument) =>
  (shape: NodeItem): Obstacle | null =>
    layerById(doc, shape.layerId)?.visible === false ? 'hidden' : null

function tileSays(doc: ArchDocument, { other, joined, barred }: Tile): TileSays {
  const tile = { id: other.id, name: headOf(other).name, colour: isHexColor(other.style.fill) ? other.style.fill.trim() : '' }
  if (barred !== null) return { ...tile, says: [outOfReach(barred, '', '').row], shown: false }
  const says = lineSays(doc, joined).map(({ words }) => plain(words))
  return { ...tile, says: says.filter((words) => words !== ''), shown: true }
}

/** The two sides of the map, each with as many rows as the map of the app lists at the most. */
function mapSays(doc: ArchDocument, shape: NodeItem): Record<Side, SideSays> {
  const sides = sidesOf(doc, neighboursOf(doc, shape.id), notDrawn(doc))
  const rows = rowsWorthTrying(sides)
  const within = isInsideSubDiagram(doc) ? plain(openDiagramName(doc)) : null
  const sideSays = (side: Side): SideSays => {
    const { tiles, more, moreNotShown } = listed(sides[side], rows)
    return { head: sideHead(side, sides[side].length, within), tiles: tiles.map((tile) => tileSays(doc, tile)), more: more > 0 ? moreWords(more, moreNotShown) : '' }
  }
  return { in: sideSays('in'), out: sideSays('out') }
}

/** What the card says of a shape of the open diagram of a drawing; undefined where the diagram has no such shape. */
export function cardSays(doc: ArchDocument, id: ID): CardSays | undefined {
  const shape = shapeIn(doc.nodes, id)
  if (!shape) return undefined
  const diagram = diagramInside(doc, shape)
  const explanation = explanationOf(doc, shape.explainedBy)
  return {
    ...headOf(shape),
    state: stateSaid(shape),
    words: explanation ? cutName(nameOnOneLine(wordsOf(explanation.blocks)), WORDS_AT_MOST) : '',
    inside: diagram ? { name: plain(diagram.name), shapes: plural(Object.keys(diagram.nodes).length, 'shape') } : null,
    map: mapSays(doc, shape),
  }
}
