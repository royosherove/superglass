import { productFacts } from '../../model/productFacts'
import type { ProductFacts } from '../../model/productFacts'
import { kindSentence } from '../../model/shapeWords'
import type { ID, NodeItem } from '../../model/types'
import type { Facts as ModelFacts } from '../../scene/miniature/when'
import { stateSaid } from './stateWords'

/**
 * When the card that says what a shape is shows, and for which shape. The card is there for showing a
 * drawing to an audience, where somebody in the room points and asks "what is that?"; a shape that holds a
 * diagram shows a row for it, with a small picture where `showsPicture` says so, and a click on the row goes
 * into it; and an explanation written for an item comes up beside it while the pointer rests on the item.
 * One answer over the facts of the moment. The card shows once the answer has rested
 * (./WhatIsCard.tsx).
 */

/** A shape or a connector of the drawing on the stage, as the card names it. */
export type WhatIsItem = { node: ID } | { connector: ID }

/** The facts of the moment the card is asked over. */
export interface WhatIsFacts {
  /** The AI factory interface is in use: there every connector that joins two shapes has a card. A shape's card asks no interface. */
  factory: boolean
  /** The shape the pointer is on. */
  pointedAt: ID | null
  /** The connector the pointer is on, where it is on no shape. */
  pointedAtConnector: ID | null
  /** The shape or the connector whose card the pointer has gone onto, or left a moment ago (./hands.ts): it counts as pointed at, and no other item's card comes meanwhile. */
  keptAt: WhatIsItem | null
  /** The shape or the connector under the pointer that the hand is not pointing at (./hands.ts): no card comes for it. */
  letGoAt: ID | null
  /** The shape a walk by keys arrived at, until the next key or a move of the pointer. */
  walkedTo: ID | null
  /** The one selected shape, when nothing else is selected. */
  selectedAlone: ID | null
  /** A tool other than the arrow is in hand. */
  armed: boolean
  /** A drag, or another gesture of the pointer, is going on. */
  dragging: boolean
  /** A name is being typed on the stage. A field of the page that merely holds the keyboard is no typing: a key typed there takes the card away as every key does. */
  typing: boolean
  /** A menu, a dialog or the list of commands is open. */
  layerOpen: boolean
  /** A picture or a clip is being made. */
  capturing: boolean
  /** One diagram is being swapped for another on the stage: the card goes as the move begins. */
  moving: boolean
  /** The mark of the breakpoint a run is stopped at holds the pointer (src/ui/runWatch): the hover at the mark says what the run has there, and no card comes for what lies under the mark. */
  inBreakMarkReach: boolean
  /** The small 3D model beside a shape (src/scene/miniature) is in hand: the pointer is on it, or has not yet left it grown. No card comes for the pointer or is kept. */
  onModel: boolean
  /** True for a shape that the card of a wait speaks for: one pointer has one card. */
  waitSpeaksFor: (node: ID) => boolean
  /** True for a shape that holds a diagram inside: the card shows a row that names and opens it, in both interfaces. */
  holdsDiagram: (node: ID) => boolean
  /** True for a shape or a connector that shows an explanation, a person's own words about it: the card shows them, in both interfaces. */
  explains: (item: WhatIsItem) => boolean
  /** True for a shape or a connector that a decision names (src/ui/decisions/card.ts): the card says the decision, in both interfaces. */
  decided: (item: WhatIsItem) => boolean
  /** True for a connector of the drawing on the stage whose two ends are shapes of it: in AI factory its card says what it is and shows the two shapes it joins. */
  joins: (connector: ID) => boolean
  /** True for a shape whose card ends in a map of its neighbours: one that a connector joins to another shape, or that the doorway of the open diagram leads to. */
  hasMap: (node: ID) => boolean
  /** A shape of the drawing on the stage, by its id. */
  shape: (id: ID) => Pick<NodeItem, 'concept' | 'kind' | 'state'> | undefined
}

/** The shape the card is for, and the hand that asked: the pointer that rests on it, or the keys that walked to it. */
export interface ShapeAt {
  node: ID
  by: 'pointer' | 'keys'
  /**
   * The card of a wait speaks for this shape (a run is on the stage and the shape wears a wait's sign). That
   * card says what the shape is, so this one says what the shape has of its own alone: it stands at the shape,
   * under it, without its head.
   */
  underWait?: true
}

/** The connector the card is for: the pointer that rests on it asked. */
export interface ConnectorAt {
  connector: ID
  by: 'pointer'
}

/** The item the card is for, and the hand that asked. */
export type WhatIsAt = ShapeAt | ConnectorAt

/** What the picture of the diagram inside is asked over, beside the hand: the view, and the two facts of the small 3D model that keep every model away while they last. */
export type PictureFacts = Pick<ModelFacts, 'viewMode' | 'presenting' | 'runPlays'>

/**
 * Whether a card shows the small flat picture of the diagram inside its shape. The card that keys brought always
 * does, and the pointer's card does in the 2D view. In the 3D view the small 3D model next to the shape shows
 * that diagram (src/scene/miniature), so the pointer's card shows the picture only while no model comes: while
 * someone presents and while a run plays.
 */
export function showsPicture(by: WhatIsAt['by'], facts: PictureFacts): boolean {
  return by === 'keys' || facts.viewMode !== '3d' || facts.presenting || facts.runPlays
}

/** True where the two are for the same item, asked for by the same hand. */
export function sameAt(a: WhatIsAt, b: WhatIsAt): boolean {
  if (a.by !== b.by) return false
  if ('node' in a) return 'node' in b && a.node === b.node && a.underWait === b.underWait
  return 'connector' in b && a.connector === b.connector
}

/** The shape the keys walked to, while it is still the one selected shape. */
function byKeys(facts: WhatIsFacts): WhatIsAt | null {
  return facts.walkedTo !== null && facts.walkedTo === facts.selectedAlone ? { node: facts.walkedTo, by: 'keys' } : null
}

/**
 * The item whose card the pointer has gone onto, else the shape the pointer is on, else the connector it is on:
 * unless the card of what it is on was let go.
 */
function byPointer(facts: WhatIsFacts): WhatIsAt | null {
  if (facts.keptAt !== null) return { ...facts.keptAt, by: 'pointer' }
  if (facts.pointedAt !== null) return facts.pointedAt !== facts.letGoAt ? { node: facts.pointedAt, by: 'pointer' } : null
  return facts.pointedAtConnector !== null && facts.pointedAtConnector !== facts.letGoAt ? { connector: facts.pointedAtConnector, by: 'pointer' } : null
}

/**
 * What the app says of the named product that a shape is (src/model/productFacts.ts), or undefined. Asked by the
 * shape's concept alone: nothing of its label, of a pack's file or of the drawing is read.
 */
export const productOf = (shape: Pick<NodeItem, 'concept'> | undefined): ProductFacts | undefined => (shape?.concept === undefined ? undefined : productFacts(shape.concept))

/** True for a shape that has something of its own to show: a diagram inside, a person's own words, what a named product is. */
function showsItsOwn(facts: Pick<WhatIsFacts, 'holdsDiagram' | 'explains' | 'shape'>, shape: { node: ID }): boolean {
  return facts.holdsDiagram(shape.node) || facts.explains(shape) || productOf(facts.shape(shape.node)) !== undefined
}

/** True for a shape whose card says a state (`stateSaid`). */
function saysState(facts: Pick<WhatIsFacts, 'shape'>, node: ID): boolean {
  const shape = facts.shape(node)
  return shape !== undefined && stateSaid(shape) !== ''
}

/**
 * True for an item that has something to say: a shape of a kind that has a sentence, in both interfaces (a
 * text, a sticky note and a picture have none), a shape that holds a diagram inside, a shape that
 * is a named product (its card says what the product is and links to its maker's page), a shape or a
 * connector that shows an explanation, and in AI factory every connector that joins two shapes of the drawing:
 * its card says what it is and shows the two shapes (src/ui/lineCard). Basic's connector has a card for an
 * explanation alone. The ONE answer to "has it a card": for the pointer, for the keys and
 * for the command that opens the card (./commands.ts).
 */
export function saysSomething(facts: Pick<WhatIsFacts, 'factory' | 'shape' | 'holdsDiagram' | 'explains' | 'joins' | 'decided'>, item: WhatIsItem): boolean {
  // An item that a decision names has a card wherever cards are, also where it has no other word.
  if (facts.decided(item)) return true
  if ('connector' in item) return facts.explains(item) || (facts.factory && facts.joins(item.connector))
  const shape = facts.shape(item.node)
  return shape !== undefined && (kindSentence(shape) !== '' || showsItsOwn(facts, item))
}

/**
 * The item the card says something about at this moment, or null. The keys come first: after a walk the last
 * thing a person did was to press a key, wherever the pointer was left. Nothing for an item that has nothing to
 * say (`saysSomething`), and nothing while the person is doing something else: a tool in hand, a drag, a name
 * being typed, a menu, a picture being made, a move into or out of a diagram. Where the card of a wait speaks
 * for a connector, the connector's own card comes all the same: it says what the connector is, shows the two
 * shapes it joins and holds a person's words, none of which a wait says;
 * where it speaks for a shape the kind's sentence is said once, by that card,
 * and this one comes for what the shape has of its own alone (`underWait`): a diagram inside, a person's own
 * words, what a named product is, a map of its neighbours, its state. A hover shows everything its item has.
 */
export function whatIsFor(facts: WhatIsFacts): WhatIsAt | null {
  if (facts.capturing || facts.moving || facts.layerOpen || facts.typing || facts.armed || facts.dragging) return null
  const at = byKeys(facts) ?? (facts.inBreakMarkReach || facts.onModel ? null : byPointer(facts))
  if (!at || !saysSomething(facts, at)) return null
  if ('connector' in at || !facts.waitSpeaksFor(at.node)) return at
  return showsItsOwn(facts, at) || facts.hasMap(at.node) || saysState(facts, at.node) ? { ...at, underWait: true } : null
}
