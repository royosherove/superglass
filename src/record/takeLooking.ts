import type { UIState } from '../store/uiStore'

/**
 * The rest of looking in a take: beside flat or 3D, a take notes the phase in hand, show only and the layers in
 * focus with their times, and once, at the press, the theme and whether names are readable. A replay shows them
 * and puts each back, but for the theme: the canvas keeps the theme of the person.
 *
 * `LOOKING` is the closed list: it says of every field of the store of looking what a take and its replay do
 * with it. A field that the store gains is in no row, and this file does not compile until somebody has decided.
 *
 * Pure: the store is read and written by the recorder and the player.
 */

/** A field of the store of looking that holds a value: not one of its actions. */
export type LookField = { [Field in keyof UIState]-?: UIState[Field] extends (...args: never[]) => unknown ? never : Field }[keyof UIState]

/**
 * What a take and its replay do with a field.
 * - `view`: flat or 3D with its projection, in the event look of a take as `flat` and `projection`.
 * - `recorded`: in the event look with its time. The replay shows it and puts it back.
 * - `head`: noted once, at the press. The replay shows it and puts it back.
 * - `noted`: noted once, at the press, for a film of the take. The replay on the canvas does not lay it.
 * - `back`: not in a take. The store's own keepers turn it while a state of a take stands on the stage, so it
 *   is put back.
 * - `left`: a way of looking that is not in a take. The replay shows the take under what the person has now.
 * - `no`: not of looking.
 */
export type TakeDoes = 'view' | 'recorded' | 'head' | 'noted' | 'back' | 'left' | 'no'

export const LOOKING = {
  viewMode: ['view', 'flat or 3D'],
  projection: ['view', 'the projection of 3D'],

  phaseAt: ['recorded', 'the phase in hand'],
  phaseHolds: ['recorded', 'what of the drawing the phase in hand holds: laid with it, so their keeper finds nothing to turn'],
  shownNodeIds: ['recorded', 'show only'],
  shownBy: ['recorded', 'who holds show only: it goes with the set'],
  focusLayerIds: ['recorded', 'the layers in focus'],

  theme: ['noted', 'three parts of the scene draw by it; laid, it would turn the bars of the page too'],
  names: ['head', 'readable names are drawn on the stage'],

  selection: ['back', 'let go of where a state does not hold what is selected'],
  pickedHomeLoopId: ['back', 'let go of where a state does not hold what is picked; a track of its own notes it for a film'],
  activeLayerId: ['back', 'follows the layers in focus; a track of its own notes it for a film'],
  pinnedLayerId: ['back', 'let go of where a state does not hold the layer'],
  soloRestore: ['back', 'let go of where a state does not hold its layers'],
  scenarioId: ['back', 'a phase in hand takes the story that fits it'],
  standOut: ['back', 'ends when a state stands in another diagram'],

  asideLayerIds: ['left', 'layers set aside on this page'],
  asidePerson: ['left', 'goes with the layers set aside'],
  dive: ['left', 'a switch of the person for every drawing'],
  reveal: ['left', 'a switch of the person for every drawing'],
  layerCutId: ['left', 'the cut of layers'],
  layerCutHeldId: ['left', 'the cut while a layer is held'],
  lens: ['left', 'of the views of AI factory: a take is of Basic'],
  waits: ['left', 'the signs of a run: a take is of Basic'],
  roomLight: ['left', 'of presenting: a take ends when presenting starts'],
  gizmo: ['left', 'a tool of the stage: out while a replay runs; a film draws the move arrows of what was selected whatever it says'],

  tool: ['no', 'the tool in hand'],
  placing: ['no', 'the shape about to be placed'],
  findingsListedOf: ['no', 'a list of a panel'],
  hoveredNodeId: ['no', 'under the pointer now; a track of its own notes it for a film'],
  hoveredEdgeId: ['no', 'under the pointer now; a track of its own notes it for a film'],
  ghostLayerIds: ['no', 'said by the stage every frame'],
  sidePanel: ['no', 'a panel'],
  appMode: ['no', 'the interface: a take is of Basic and ends when it is left'],
  factoryView: ['no', 'a view of AI factory'],
  presenting: ['no', 'a take ends when presenting starts'],
  buildOnly: ['no', 'which panels stand'],
  record: ['no', 'the tab of the take itself'],
  dock: ['no', 'a panel'],
  waitCard: ['no', 'a card under the pointer'],
  diagramTransition: ['no', 'a move between diagrams: a replay ends when one begins'],
  editing: ['no', 'a field that is typed in'],
  renamingLayerId: ['no', 'a field that is typed in'],
  renamingDocument: ['no', 'a field that is typed in'],
  renamingDiagram: ['no', 'a field that is typed in'],
  gesture: ['no', 'a drag in progress'],
  zoomPercent: ['no', 'said by the camera, whose pose a take holds'],
  showUI: ['no', 'which panels stand'],
  panels: ['no', 'which panels stand'],
  dialog: ['no', 'a window over the page'],
  exporting: ['no', 'the flag of a capture: the replay sets it and takes it off'],
  filmShowsTools: ['no', 'the film of a take sets it for its pictures and takes it off'],
  filmShowsHover: ['no', 'the film of a take that shows what the pointer did sets it for its pictures and takes it off'],
  filmSelection: ['no', 'what the film of a take shows as selected: the film lays it for its pictures and takes it off'],
  filmHover: ['no', 'what the film of a take shows as under the pointer and as picked: the film lays it for its pictures and takes it off'],
  filmLayerId: ['no', 'the layer that the film of a take shows as in hand: the film lays it for its pictures and takes it off'],
  filmCard: ['no', 'the card that the film of a take shows: the film lays it for its pictures and takes it off'],
  toasts: ['no', 'what the app says'],
} as const satisfies Record<LookField, readonly [TakeDoes, string]>

type FieldsThat<Does extends TakeDoes> = { [Field in LookField]: (typeof LOOKING)[Field][0] extends Does ? Field : never }[LookField]

/** The rest of looking at one moment of a take, as the store held it. */
export type LookRest = Pick<UIState, FieldsThat<'recorded'>>
/** What a take notes of looking once, at the press. */
export type TakeHead = Pick<UIState, FieldsThat<'head' | 'noted'>>
/** What of the head a replay lays on the canvas. */
export type ShownOfHead = Pick<UIState, FieldsThat<'head'>>
/** Everything of a person's looking that is other after a replay unless it is put back. */
export type Looking = Pick<UIState, FieldsThat<'recorded' | 'head' | 'back'>>

function fieldsThat<Does extends TakeDoes>(...does: Does[]): Array<FieldsThat<Does>> {
  const asked: readonly TakeDoes[] = does
  return (Object.keys(LOOKING) as LookField[]).filter((field): field is FieldsThat<Does> => asked.includes(LOOKING[field][0]))
}

function read<Field extends LookField>(from: Pick<UIState, Field>, fields: readonly Field[]): Pick<UIState, Field> {
  return Object.fromEntries(fields.map((field) => [field, from[field]])) as Pick<UIState, Field>
}

const REST = fieldsThat('recorded')
const HEAD = fieldsThat('head', 'noted')
const SHOWN_OF_HEAD = fieldsThat('head')
const TURNED = fieldsThat('recorded', 'head', 'back')

export const restOf = (ui: LookRest): LookRest => read(ui, REST)
export const headOf = (ui: TakeHead): TakeHead => read(ui, HEAD)
export const shownOfHead = (head: ShownOfHead): ShownOfHead => read(head, SHOWN_OF_HEAD)
export const lookingOf = (ui: Looking): Looking => read(ui, TURNED)

/** Whether two values of a field say the same: a list and a record by what they hold. */
function alike(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  const [mine, theirs] = [a as Record<string, unknown>, b as Record<string, unknown>]
  const keys = Object.keys(mine)
  return keys.length === Object.keys(theirs).length && keys.every((key) => alike(mine[key], theirs[key]))
}

/** Whether two moments of a take look alike in the rest of looking. A take made before it was noted has none. */
export function sameRest(a: LookRest | undefined, b: LookRest | undefined): boolean {
  return alike(a, b)
}

/** What of `to` the store does not hold yet, as the very values of `to`; null where it holds them all. */
export function notYet<Fields extends Partial<Looking>>(ui: Looking, to: Fields): Partial<Looking> | null {
  const rest = (Object.keys(to) as Array<keyof Looking>).filter((field) => ui[field] !== to[field])
  return rest.length === 0 ? null : (Object.fromEntries(rest.map((field) => [field, to[field]])) as Partial<Looking>)
}
