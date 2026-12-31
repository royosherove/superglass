import { floorSheets, layerTaking } from '../model/layerAcross'
import { islandBox } from '../model/layerIsland'
import type { Island } from '../model/layerIsland'
import { gapAbove } from '../model/layerRoom'
import { layerById, layerElevation, layerIndex } from '../model/layers'
import { storeyPlaces, storeyRuns } from '../model/storey'
import type { ArchDocument, ID, Layer, Vec2 } from '../model/types'
import { movableIds } from '../scene/interaction/zones'
import { sheetsFitOwnShapes } from '../scene/stage/sheets/sheetFit'
import { useDoc } from '../store/docStore'
import { stands } from '../store/stands'
import { useUI } from '../store/uiStore'
import { NAME_ROOM, NAME_ROOM_ALONE } from '../ui/phases/words'
import { currentDoc, goToLayer, keyHint, pruneSelection, toast, transact } from './context'
import { shortcutLabel } from './registry'
import { shortNameInMarks } from './shortNameInMarks'
import { isSoloed, showOnlyLayer } from './solo'

/**
 * Landing shapes on another floor of the stack: ONE rule for the two keys (Shift+] and Shift+[, defs/layers.ts)
 * and for the carry with the pointer in the 3D view (scene/layerCarry). `planSend` says what would happen,
 * `sendShapes` does exactly that, and every sentence either of them says is written here: before the move
 * (`layerCarrySays`, for the plate beside the carried shape and for the status bar) and after it (`sendSays`).
 * So is what a drag over a floor says of the layer beside (scene/layerAcross): while it is held and as it lands.
 *
 * A step is a FLOOR (model/storey.ts): layers that stand side by side share one, so up is above and down is below
 * in every drawing, and no step of these goes to the layer beside (a drag over the floor does that). On a floor of
 * several layers the one whose sheet holds the middle of the thing takes it, as it does for that drag
 * (model/layerAcross.ts answers both). Where no layer stands beside another a floor is a layer.
 *
 * On a floor where every layer keeps a box of its sheet, shapes whose leading shape has its middle on none of the
 * sheets get a layer of their own there, beside the others: an island (model/layerIsland.ts says where).
 *
 * The other doors to a layer keep rules of their own and are named here for the clean-up list: `moveToLayer`
 * (ui/inspector/edits.ts), `moveSelectionTo` (ui/layers/layerOps.ts), `moveToLayerItems`
 * (scene/overlay/contextMenu.ts), `neighbourLayerFor` (commands/connectedShape.ts) and `addLayers`
 * (commands/clipboard.ts). So are two rules that stand more than once: what a zone takes with it
 * (scene/interaction/zones.ts, scene/handles/moveSet.ts, commands/move.ts) and the words "Unnamed layer".
 */

/* ------------------------------------------------------------ said of layers */

/** A layer by its name in a sentence; `room`: the letters it has there, fewer where the sentence holds two names. */
export function named(layer: Pick<Layer, 'name'>, room = NAME_ROOM_ALONE): string {
  return shortNameInMarks(layer.name.trim() || 'Unnamed layer', room)
}

export function plural(count: number, one: string): string {
  return `${count} ${count === 1 ? one : `${one}s`}`
}

/**
 * Says what happened to the layer stack when nothing on screen would: the layers panel shows it when it
 * is open, so a toast is only needed while the panel (or the whole interface) is hidden.
 */
export function announce(message: string): void {
  const { showUI, panels } = useUI.getState()
  if (!showUI || !panels.layers) toast(message)
}

/**
 * Makes a layer the active one. While a layer is soloed, solo follows: stepping through the stack with
 * [ and ] then shows one storey at a time, instead of leaving you working on a layer you cannot see.
 * Focus follows in the same way: it moves to a layer that was dimmed.
 *
 * @param soloed whether a layer was soloed. Pass the answer from before a change that adds or shows a
 *   layer, because such a change makes the stack stop looking soloed.
 */
export function activate(layerId: ID, soloed = isSoloed()): void {
  goToLayer(layerId)
  if (soloed) {
    showOnlyLayer(layerId)
    pruneSelection()
  }
}

/* ----------------------------------------------------------------- the plan */

/** Where a shape lands: on a layer of the diagram, or on the ONE layer the move makes (`SendPlan.makes` says where). */
export type Landing = Layer | 'new'

/** Where a layer that a move makes stands: beyond that end of the stack, or on a floor beside its layers. */
export type MadeAt = 'above' | 'below' | Island

export interface SendPlan {
  /** How many floors every shape goes from its own: up the stack above 0, down it below 0; 0 stays. */
  steps: number
  /** The shapes that go, a group for each landing, in the order the shapes were named. */
  groups: Array<{ on: Landing; ids: ID[] }>
  /** Where the new layer stands; null where no shape passes an end of the stack and none lands on an island. */
  makes: MadeAt | null
  /** A locked layer takes no shapes: the last one that was asked to, and how many shapes stay where they are for it. */
  locked: Layer | null
  kept: number
  /** The hidden layers the move shows again because shapes land on them; none while one layer is shown alone. */
  shows: Layer[]
  /** The leading shape, which the layer in hand follows: the layer it stands on, where it is bound, and whether it stays after all. */
  lead: { id: ID; from: Layer; to: Landing; stays: boolean }
}

/** Where the shapes of one layer land, with the island that the move makes for them where the landing is one. */
interface LandsOn {
  to: Landing
  island: Island | null
}

/** The floor of the stack that each layer stands on, the lowest 0, in the order of the list. */
export function floorOfLayers(doc: ArchDocument): Map<ID, number> {
  return new Map(storeyPlaces(doc.layers).map(({ storey }, at) => [doc.layers[at].id, storey]))
}

/** The height of every floor of the stack, the lowest first. */
export function floorHeights(doc: ArchDocument): number[] {
  return storeyRuns(doc.layers).map(([first]) => layerElevation(doc, first.id))
}

/**
 * The layer of a floor of several layers that takes a thing sent there with its middle at `place`. Of the layers
 * that show and are not locked: the one whose sheet holds the place, else the first of them; the sheets lie as
 * they do without the shapes `inHand`. Where none shows unlocked the floor answers as a floor of one layer does:
 * its first layer that is not locked (hidden, and shown again by the send), else its first layer, which says that
 * it is locked.
 */
function takerOnFloor(doc: ArchDocument, floor: readonly Layer[], place: Vec2, inHand: ReadonlySet<ID>, ownSheets: boolean): Layer {
  const first = floor.find((layer) => layer.visible && !layer.locked)
  if (!first) return floor.find((layer) => !layer.locked) ?? floor[0]
  const taking = layerTaking(floorSheets(doc, first.id, inHand, ownSheets), first.id, place)
  return floor.find((layer) => layer.id === taking) ?? first
}

/**
 * What sending these shapes `steps` floors along the stack would do, each from the floor it stands on, so shapes
 * of several floors keep their storeys. A floor whose layers are hidden or locked counts as a step like any other.
 * Shapes that would pass an end of the stack share one new layer there, however far past it they are bound. The
 * shapes of one layer land together, on the layer that takes the middle of the one that leads them (`takerOnFloor`):
 * a zone stays with what stands in it and a group stays one. Where the shapes that go stand on one layer and the
 * layer that would take them is not locked, an island takes them instead wherever one is made (`islandBox`): so
 * one send makes one layer at the most. Pure.
 *
 * @param leads the shapes that may lead, the most wanted last: a carry names the shape in hand, the keys the
 *   selection in its order. The last of them that goes leads, so the layer in hand follows what moved and never
 *   a shape that a locked layer kept; where none of them goes, the last of them. Where none is named, or none
 *   of the named may move, every shape of the move may lead.
 * @param soloed whether one layer is shown alone. The solo then follows the leading shape (`activate`): the layer
 *   it lands on is shown alone and the one it left is hidden in the same moment, so no layer is "shown again".
 * @param ownSheets whether each sheet lies around the shapes of its own layer, the person's choice
 *   (scene/stage/sheets/sheetFit.ts): asked where a floor of several layers is landed on.
 * @returns null when none of the shapes may move.
 */
export function planSend(doc: ArchDocument, ids: readonly ID[], steps: number, leads: readonly ID[] = [], soloed = false, ownSheets = true): SendPlan | null {
  const movable = movableIds(doc, ids)
  if (movable.length === 0) return null
  const groups: SendPlan['groups'] = []
  const wanted = leads.filter((id) => movable.includes(id))
  const mayLead = wanted.length > 0 ? wanted : movable
  const floors = storeyRuns(doc.layers)
  const floorOf = floorOfLayers(doc)
  const inHand = new Set(movable)
  /** Where the shapes of the layer `from` land, and the island that is made for them where they land on one. */
  const landingFrom = (from: Layer): LandsOn => {
    const on = (to: Landing): LandsOn => ({ to, island: null })
    if (steps === 0) return on(from)
    const at = (floorOf.get(from.id) ?? 0) + steps
    const floor = floors[at]
    if (!floor) return on('new')
    const block = movable.filter((id) => doc.nodes[id].layerId === from.id)
    const asked = mayLead.findLast((id) => block.includes(id)) ?? block[0]
    const place = doc.nodes[asked].position
    const to = floor.length === 1 ? floor[0] : takerOnFloor(doc, floor, place, inHand, ownSheets)
    const box = block.length === movable.length && !to.locked ? islandBox(doc, floor, inHand, place) : null
    return box ? { to: 'new', island: { floor: at, box } } : on(to)
  }
  /** Asked once a layer: the shapes of a layer land together. */
  const landings = new Map<ID, LandsOn>()
  const landsOn = (from: Layer): LandsOn => {
    const on = landings.get(from.id) ?? landingFrom(from)
    landings.set(from.id, on)
    return on
  }
  const bound = (id: ID): { from: Layer; to: Landing } => {
    const from = doc.layers[layerIndex(doc, doc.nodes[id].layerId)]
    return { from, to: landsOn(from).to }
  }
  const lockedOf = (to: Landing): Layer | null => (to !== 'new' && to.locked ? to : null)
  const goes = (id: ID): boolean => steps !== 0 && lockedOf(bound(id).to) === null
  const leadId = mayLead.findLast(goes) ?? mayLead[mayLead.length - 1]
  const plan: SendPlan = {
    steps,
    groups,
    makes: null,
    locked: null,
    kept: 0,
    shows: [],
    lead: { id: leadId, ...bound(leadId), stays: !goes(leadId) },
  }
  if (steps === 0) return plan
  for (const id of movable) {
    const { from, to } = bound(id)
    const locked = lockedOf(to)
    if (locked) {
      plan.locked = locked
      plan.kept += 1
      continue
    }
    if (to === 'new') plan.makes = landsOn(from).island ?? (steps > 0 ? 'above' : 'below')
    const group = groups.find((g) => g.on === to)
    if (group) group.ids.push(id)
    else groups.push({ on: to, ids: [id] })
  }
  if (!soloed) plan.shows = groups.map((group) => group.on).filter((on): on is Layer => on !== 'new' && !on.visible)
  return plan
}

/** The shapes the plan moves, landing by landing. */
function movedIds(plan: SendPlan): ID[] {
  return plan.groups.flatMap((group) => group.ids)
}

function movedBy(plan: SendPlan): number {
  return movedIds(plan).length
}

/** The shapes that land on the layer the move makes. */
function boundForNew(plan: SendPlan): ID[] {
  return plan.groups.find((group) => group.on === 'new')?.ids ?? []
}

/** The end layer of the stack on that side: the one a layer made there stands beyond. */
function endLayer(doc: ArchDocument, where: 'above' | 'below'): Layer {
  return where === 'above' ? doc.layers[doc.layers.length - 1] : doc.layers[0]
}

/**
 * The height at which the layer a move makes will stand, which is where `makeLayer` puts it: above the stack,
 * over the top layer by that layer's own gap (the spacing, or more where a tall shape on it needs the space);
 * below it, one spacing under the lowest. What a carry shows before the button is let go reads it here
 * (scene/layerCarry: the last rungs of the ladder, the dashed plate and the outlines on it), so the place a
 * person aims at is the place the layer is made. An island stands at the height of its floor.
 */
export function heightToBe(doc: ArchDocument, where: MadeAt): number {
  if (typeof where !== 'string') return floorHeights(doc)[where.floor]
  const end = endLayer(doc, where).id
  return layerElevation(doc, end) + (where === 'above' ? gapAbove(doc, end) : -doc.settings.layerSpacing)
}

/* ----------------------------------------------------------------- the deed */

/**
 * Adds the one layer that a move makes, with the shapes `ids` on it: beyond an end of the stack, where no sheet
 * that is there moves for it, or as an island. Null where the drawing took no layer more: no shape is moved then.
 */
function makeLayer(where: MadeAt, ids: readonly ID[]): ID | null {
  const store = useDoc.getState()
  if (typeof where !== 'string') return store.addIsland(where, ids)
  const made = store.addLayer({ relativeTo: endLayer(store.doc, where).id, where })
  if (!stands(made)) return null
  store.moveNodesToLayer(ids, made)
  return made
}

/**
 * Writes the plan into the document, inside the undo step its caller holds. Returns the layer it made, if any;
 * null where the layer it was to make was not made: no shape is moved then.
 */
function carryOut(plan: SendPlan): { made: ID | null } | null {
  const store = useDoc.getState()
  const made = plan.makes ? makeLayer(plan.makes, boundForNew(plan)) : null
  if (plan.makes && !made) return null
  for (const { on, ids } of plan.groups) {
    if (on === 'new') continue
    // Shapes moved onto a hidden layer would vanish from under the selection: show it.
    if (!on.visible) store.updateLayer(on.id, { visible: true })
    store.moveNodesToLayer(ids, on.id)
  }
  return { made }
}

/**
 * Sends shapes `steps` floors up or down the stack (`planSend` is the rule) as one undo step, makes the layer
 * the leading shape stands on the one in hand, and says what it did. A layer that was made or shown again is
 * always said: no pane shows why a layer appeared. The camera is not asked here: in the AI factory interface the
 * view follows shapes that were sent out of it where every door's send is heard (scene/layerMotion/follow.ts).
 *
 * @param leads the shapes that may lead, as `planSend` chooses among them.
 */
export function sendShapes(ids: readonly ID[], steps: number, leads: readonly ID[] = []): void {
  const soloed = isSoloed()
  const plan = planSend(currentDoc(), ids, steps, leads, soloed, sheetsFitOwnShapes())
  if (!plan) {
    toast(`Locked shapes stay on their layer. Unlock them${keyHint('edit.lock')} to move them.`)
    return
  }
  const moved = movedBy(plan) > 0
  const done = moved ? transact(() => carryOut(plan)) : null
  if (plan.locked) toast(`${named(plan.locked)} is locked. Unlock it to move shapes onto it.`, 'error')
  if (!done) return
  const doc = currentDoc()
  activate(doc.nodes[plan.lead.id].layerId, soloed)
  const made = done.made ? (layerById(doc, done.made) ?? null) : null
  const message = sendSays(plan, made)
  if (made || plan.shows.length > 0) toast(message)
  else announce(message)
}

/**
 * The layer that one of the two keys would land these shapes on now (`direction`: 1 up, -1 down), for the row of
 * a menu that shows the key beside that layer. Null where the key would make a layer and where no shape may move.
 */
export function keyLandsOn(ids: readonly ID[], direction: 1 | -1): ID | null {
  const to = planSend(currentDoc(), ids, direction, ids, isSoloed(), sheetsFitOwnShapes())?.lead.to
  return to && to !== 'new' ? to.id : null
}

/* ---------------------------------------------------------------- the words */

/** "one layer up", "2 layers down": how far every shape of the move goes. */
function howFar(steps: number): string {
  const count = Math.abs(steps)
  return `${count === 1 ? 'one layer' : `${count} layers`} ${steps > 0 ? 'up' : 'down'}`
}

/** The hidden layers a move that is done has shown: "it" where the shapes went to one layer, by name where to several. */
function shownAgainSays({ groups, shows }: SendPlan): string {
  if (shows.length === 0) return ''
  if (groups.length === 1) return ' It was hidden, so it is shown again.'
  return shows.length === 1 ? ` ${named(shows[0])} was hidden, so it is shown again.` : ` ${shows.length} hidden layers are shown again.`
}

/**
 * What a move that is done says, keys and carry alike.
 *
 * @param made the layer the move made, read from the document after it.
 */
function sendSays(plan: SendPlan, made: Pick<Layer, 'name'> | null): string {
  const shapes = plural(movedBy(plan), 'shape')
  if (plan.groups.length > 1) {
    const forSome = made ? ` Made the layer ${named(made)} for ${boundForNew(plan).length} of them.` : ''
    return `Moved ${shapes} ${howFar(plan.steps)}.${forSome}${shownAgainSays(plan)}`
  }
  if (made) return `Made the layer ${named(made)} and moved ${shapes} to it.`
  const on = plan.groups[0]?.on
  return on && on !== 'new' ? `${movedToSays(movedBy(plan), on)}${shownAgainSays(plan)}` : ''
}

/** "Moved 3 shapes to “Data”.": so many shapes are on that layer now. */
function movedToSays(count: number, layer: Pick<Layer, 'name'>): string {
  return `Moved ${plural(count, 'shape')} to ${named(layer)}.`
}

/**
 * A drag over a floor was let go with so many of its shapes on another layer of that floor (scene/layerAcross):
 * that layer is the one in hand, as after every send, and the Layers pane shows what went or one sentence says it.
 * Where the shapes are copies that the drag made (`copies`) nothing is said, as nothing is said of copies that a
 * drag leaves on their own layer.
 */
export function landedOn(layerId: ID, count: number, copies: boolean): void {
  const layer = layerById(currentDoc(), layerId)
  if (!layer) return
  activate(layerId)
  if (!copies) announce(movedToSays(count, layer))
}

/**
 * What a carry says before the button is let go. Its first sentence in three parts, as the layer sign has two
 * (ui/layerSign): the words before the layer, the layer, the words after. The plate beside the carried shape
 * writes the layer on a plate of its colour and each sentence on a line of its own, so that the words stay
 * narrow enough to stand beside the shape; the status bar writes one line (`carryBarSays`).
 */
interface CarryWords {
  before: string
  layer: Layer | null
  after: string
  /** The sentences that follow the first, where a move does more than one thing. */
  also: string[]
}

/** A carry's first sentence, before it is known whether more follow. */
type FirstWords = Omit<CarryWords, 'also'>

/** The first sentence of a carry's words, and what it leads with: the layer, where one layer is spoken of. */
function firstSays(plan: SendPlan): FirstWords {
  const moved = movedBy(plan)
  if (moved === 0) {
    if (!plan.locked) return { before: 'Stays on ', layer: plan.lead.from, after: '' }
    const who = plan.kept === 1 ? `it stays on ${named(plan.lead.from)}` : `${plan.kept} shapes stay where they are`
    return { before: '', layer: plan.locked, after: ` is locked: ${who}` }
  }
  const several = moved > 1
  if (plan.groups.length > 1) return { before: `Moves ${plural(moved, 'shape')} ${howFar(plan.steps)}`, layer: null, after: '' }
  const { on } = plan.groups[0]
  if (on === 'new') return { before: `A new layer will be created here${several ? ` for ${moved} shapes` : ''}`, layer: null, after: '' }
  return {
    before: several ? `Moves ${plural(moved, 'shape')} to ` : 'Moves to ',
    layer: on,
    after: plan.shows.includes(on) ? ', which is hidden: it will be shown' : '',
  }
}

/** The sentences that follow the first where a move does more than one thing. */
function alsoSays(plan: SendPlan): string[] {
  const also: string[] = []
  if (movedBy(plan) === 0) return also
  if (plan.groups.length > 1 && plan.makes) also.push(`A new layer will be created for ${boundForNew(plan).length} of them`)
  if (plan.locked) also.push(`${named(plan.locked)} is locked: ${plural(plan.kept, 'shape')} ${plan.kept === 1 ? 'stays' : 'stay'}`)
  return also
}

/** One sentence stands without a full stop, as a label does; two or more are written as sentences. */
export function layerCarrySays(plan: SendPlan): CarryWords {
  const first = firstSays(plan)
  const also = alsoSays(plan)
  return also.length === 0 ? { ...first, also } : { ...first, after: `${first.after}.`, also: also.map((sentence) => `${sentence}.`) }
}

/** The carry's words for the status bar: the same sentence in one line, then what letting go and Escape do. */
export function carryBarSays(plan: SendPlan): string {
  const { before, layer, after, also } = layerCarrySays(plan)
  const line = [`${before}${layer ? named(layer) : ''}${after}`, ...also].join(' ')
  const letGo = movedBy(plan) > 0 ? 'Let go to do it. ' : ''
  return `${line}${line.endsWith('.') ? '' : '.'} ${letGo}Esc puts it back.`
}

/** The two keys of the same move as this keyboard prints them; null where either answers nothing (single keys switched off). */
function sendKeys(): { up: string; down: string } | null {
  const up = shortcutLabel('layer.sendUp')
  const down = shortcutLabel('layer.sendDown')
  return up && down ? { up, down } : null
}

/** The line under a carry's words: the way that needs no pointer. Null where the keys answer nothing. */
export function carryKeysSay(): string | null {
  const keys = sendKeys()
  return keys && `From the keyboard: ${keys.up} and ${keys.down}`
}

/** Said where the camera looks down the stack, so that a drag up the screen cannot mean "another layer". */
export function fromAboveSays(): string {
  const keys = sendKeys()
  return `From above a drag cannot change the layer. Tilt the view${keys ? `, or press ${keys.up} or ${keys.down}` : ''}.`
}

/* ------------------------------------------------------------ said while a drag is held over the layer beside */

/*
 * What the status bar says while a drag over a floor is held (scene/layerAcross). `key` is the word of the key that
 * keeps the thing on the layer it was pressed on, as the keyboard in front of the person prints it. Each is shorter
 * than what a dragged zone is told, whatever the names.
 */

/** The thing has joined the layer `on`: where it is now, the key that keeps it on the layer it came `from`, and the way back. */
export function acrossJoinedSays(on: Pick<Layer, 'name'>, from: Pick<Layer, 'name'>, key: string): string {
  return `On ${named(on, NAME_ROOM)} now. Hold ${key} to keep it on ${named(from, NAME_ROOM)}. Esc puts it back.`
}

/** That key is held where the layer beside would take the thing: it stays on the layer it came `from`. */
export function acrossKeptSays(from: Pick<Layer, 'name'>, key: string): string {
  return `Stays on ${named(from)} while ${key} is held.`
}

/** The thing is over the sheet of a layer beside that is locked: why it stays on the layer it is `on`. */
export function acrossLockedSays(locked: Pick<Layer, 'name'>, on: Pick<Layer, 'name'>): string {
  return `${named(locked, NAME_ROOM)} is locked: it stays on ${named(on, NAME_ROOM)}.`
}
