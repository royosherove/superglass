import { nameInMarksWhole } from '../api/labelSaid'
import { labelWords } from '../model/noteDocPlain'
import { kindName } from '../model/shapeWords'
import type { ArchDocument, DiagramContent, EdgeItem, NodeItem } from '../model/types'
import { sameWay } from './history'
import type { By, Place, Standing, Step } from './history'
import { diagramAt, inTheDrawing, itemsLeft, openWay } from './standing'

/**
 * Every word "Go back" and "Go forward" say: on the two arrows, in the list of commands, in the menu and in a
 * message of the app. Pure, so that a test holds each sentence and nothing else of the seat writes one.
 */

export const TITLE: Record<By, string> = { back: 'Go back', forward: 'Go forward' }

/** What the two arrows are together, for a screen reader and the sheet of keys. */
export const PAIR = 'Places you visited'
export const FAMILY_TITLE = 'Go back or forward between the places you visited'

export const KEYWORDS: Record<By, string> = {
  back: 'previous place visited where was I return last navigate history',
  forward: 'next place visited navigate history',
}

export const DURING_TUTORIAL = `${TITLE.back} and ${TITLE.forward} rest during a tutorial`

const onOneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** A shape by its text, else by the name of its kind. */
function shapeSaid(node: NodeItem): string {
  return nameInMarksWhole(onOneLine(labelWords(node)) || kindName(node))
}

/** A connector by its text, else by the two shapes it joins. */
function connectorSaid(edge: EdgeItem, nodes: DiagramContent['nodes']): string {
  const text = onOneLine(edge.label)
  if (text) return nameInMarksWhole(text)
  const end = (id: string): string => (nodes[id] ? shapeSaid(nodes[id]) : 'a shape that is gone')
  return `the connector from ${end(edge.source.nodeId)} to ${end(edge.target.nodeId)}`
}

/** What is highlighted, as a person would call it: "“Webhook”", "the connector from “A” to “B”", "“Lint” and 2 more". */
export function saidOf(content: Pick<DiagramContent, 'nodes' | 'edges'>, items: Pick<Place, 'nodeIds' | 'edgeIds'>): string {
  const names = [...items.nodeIds.map((id) => shapeSaid(content.nodes[id])), ...items.edgeIds.map((id) => connectorSaid(content.edges[id], content.nodes))]
  return names.length > 1 ? `${names[0]} and ${names.length - 1} more` : (names[0] ?? '')
}

const howMany = (items: Pick<Place, 'nodeIds' | 'edgeIds'>): number => items.nodeIds.length + items.edgeIds.length

/**
 * A place by what its items are called NOW (as it was called when visited where they can no longer be read),
 * and whether that names several items: "“Lint” and 2 more are …".
 */
function named(place: Place, doc: ArchDocument): { name: string; many: boolean } {
  const diagram = place.drawing === doc.id ? diagramAt(doc, place.way) : null
  const left = diagram && itemsLeft(place, diagram.content)
  if (!diagram || !left || howMany(left) === 0) return { name: place.said, many: howMany(place) > 1 }
  return { name: saidOf(diagram.content, left), many: howMany(left) > 1 }
}

/** A drawing that is not open, by the name it had when a place in it was visited; undefined where none was noted. */
type DrawingName = (place: Place) => string | undefined

const inNamed = (name: string | undefined): string => (name ? ` in ${nameInMarksWhole(name)}` : '')

/**
 * Where a place is, after its name: the diagram it is in where that is not the open one; the drawing where THAT
 * is not the open one. Only a name stands in quotation marks.
 */
function whereOf(place: Place, doc: ArchDocument, drawingName: DrawingName): string {
  if (place.drawing !== doc.id) return inNamed(drawingName(place)) || ' in another drawing'
  return sameWay(openWay(doc), place.way) ? '' : inNamed(diagramAt(doc, place.way)?.name)
}

/**
 * What a lit arrow says: "Go back to “Webhook”"; in another diagram "… in “Inside an agent”"; in another
 * drawing, which a press opens again, "… in “Agent platform 2027”".
 */
export function goesTo(by: By, place: Place, doc: ArchDocument, drawingName: DrawingName): string {
  return `${TITLE[by]} to ${named(place, doc).name}${whereOf(place, doc, drawingName)}`
}

/** How a place stands that a press passes over. */
type PassedOver = Exclude<Standing, 'there' | 'elsewhere'>

/** `'cut off'`: gone from where it was visited, while "this drawing" lost nothing: another diagram of it holds the place still, or the place is another drawing's. */
type Cause = PassedOver | 'cut off'

/** What is said of one item, and of several. */
interface Said {
  one: string
  many: string
}

const are = (what: string): Said => ({ one: `is ${what}`, many: `are ${what}` })

/**
 * Why a place cannot be gone to, after its name. Each holds of EVERY place of its cause, whatever else holds of
 * it: so one sentence may say it of several places at once.
 */
const CAUSE: Record<Cause, Said> = {
  gone: are('no longer in this drawing'),
  'cut off': { one: 'is no longer where you visited it', many: 'are no longer where you visited them' },
  hidden: are('on a hidden layer'),
  dimmed: are('on a dimmed layer'),
  'out of reach': are('not shown or cannot be selected right now'),
  lost: are('in a drawing that can no longer be opened from File, Recent diagrams'),
}

/**
 * Why a place that is passed over is not there. A place is `'gone'` also where a shape of its way opens its
 * diagram no longer while another shape still does: nothing left the drawing then, and no sentence says it did.
 * Nor is "this drawing" said of a place that is gone from a drawing that is not the open one.
 */
function causeOf(place: Place, doc: ArchDocument, stands: Standing): Cause {
  return stands === 'gone' && (place.drawing !== doc.id || inTheDrawing(place, doc)) ? 'cut off' : (stands as PassedOver)
}

/** The one cause that holds of every one of the places, or null where no one cause does. */
function sharedCause(places: readonly Place[], doc: ArchDocument, standing: (place: Place) => Standing): Cause | null {
  const causes = new Set(places.map((place) => causeOf(place, doc, standing(place))))
  return causes.size === 1 ? [...causes][0] : null
}

/** One place and why it cannot be gone to, the two joined by `between`: "“Client” is no longer in this drawing". */
function oneCannot(place: Place, doc: ArchDocument, cause: Cause, between: Said = { one: ' ', many: ' ' }): string {
  const { name, many } = named(place, doc)
  const number = many ? 'many' : 'one'
  return `${name}${between[number]}${CAUSE[cause][number]}`
}

/** After "Passed over" the place is the sentence's object: its cause follows as a clause of its own. */
const AS_A_CLAUSE: Said = { one: ': it ', many: ': they ' }

/**
 * The message of a press that passed places over, once for that press. `standing` says why each is not there:
 * one place is named with its cause; several are counted, with the cause where they share one and with none
 * where they do not, so that the sentence is true of every one of them.
 */
export function passedOver(passed: readonly Place[], doc: ArchDocument, standing: (place: Place) => Standing): string {
  const cause = sharedCause(passed, doc, standing)
  if (!cause) return `Passed over ${passed.length} places you cannot go to now.`
  if (passed.length > 1) return `Passed over ${passed.length} places that ${CAUSE[cause].many}.`
  return `Passed over ${oneCannot(passed[0], doc, cause, AS_A_CLAUSE)}.`
}

/** What is said of a place the stage went to and where nothing can be highlighted on arrival: `stands` says why. */
export function cannotHighlight(place: Place, doc: ArchDocument, stands: Standing): string {
  return `${oneCannot(place, doc, causeOf(place, doc, stands))}.`
}

const NOWHERE_YET: Record<By, string> = { back: 'Nowhere to go back to yet', forward: 'Nothing to go forward to until you go back' }
const AT_THE_END: Record<By, string> = { back: 'This is the first place you visited', forward: NOWHERE_YET.forward }

/** Why an arrow is greyed: a press that way lands nowhere. No full stop: it follows the arrow's name. */
export function landsNowhere(by: By, step: Step, visitedAny: boolean, doc: ArchDocument, standing: (place: Place) => Standing): string {
  const { passed } = step
  if (passed.length === 0) return visitedAny ? AT_THE_END[by] : NOWHERE_YET[by]
  const cause = sharedCause(passed, doc, standing)
  const places = `${passed.length} places ${by === 'back' ? 'before' : 'after'}`
  if (!cause) return `Right now you cannot go to the ${places}`
  return passed.length > 1 ? `The ${places} ${CAUSE[cause].many}` : oneCannot(passed[0], doc, cause)
}
