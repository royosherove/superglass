import { layerById, layerIndex } from '../../model/layers'
import { ROOM_FULL_FROM, roomShownAs, roomThatShows } from '../../model/layerRoom'
import { GAP_MAX } from '../../model/stageGaps'
import type { ArchDocument, ID, Layer } from '../../model/types'
import { historyStep, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { downAgainSays, raisedLabel, raisedOf } from '../../ui/chrome/statusText'
import { beginSpread, endSpread, setSpread } from '../../ui/layers/layerOps'
import { currentDoc, toast, untoast } from '../context'
import { announce, named } from '../layerSend'
import type { CommandDef } from '../meta'
import { shortcutLabel } from '../registry'
import { ONE_LAYER, SWITCH_TO_3D } from './reasons'

/**
 * "Raise layer" and "Let layer down": in the 3D view the active layer goes up by one step, with every layer
 * above it, and comes down again, never lower than where the drawing puts it. It is a way of looking: the
 * commands lay room under the layer on the stage through the document store, which keeps it out of the drawing,
 * of Undo and of every file. They hold no bound of their own: the model keeps the room between none and its most.
 * Only where the layers lie together does a raise change the drawing: it spreads them apart first (`openSpreadForRaise`).
 *
 * "Put all layers back" ends every such look at once: it lets every raised layer down and brings back every
 * layer that is hidden in this window.
 */

export const RAISE_LAYER = 'layer.raise'
export const LET_LAYER_DOWN = 'layer.letDown'
export const LET_LAYER_DOWN_TITLE = 'Let layer down'
export const PUT_ALL_LAYERS_BACK = 'layer.putAllBack'
/** The title of that command and its second line: the button on the stage that runs it says them too. */
export const PUT_ALL_LAYERS_BACK_TITLE = 'Put all layers back'
export const PUT_ALL_LAYERS_BACK_HINT = 'Raised layers go back to their places and layers hidden here show again'

/** The two fold into one row of the sheet of keys. */
const FAMILY = { id: 'layer.raised', title: 'Raise the active layer, or let it down' }

/**
 * One step: the room that shows as one Spread, as the model answers it. Where the layers lie together no room
 * shows: the step there is the room that shows as one Spread from the first Spread that shows room in full.
 */
export function raiseStep(spread: number): number {
  return spread > 0 ? roomShownAs(spread, spread) : ROOM_FULL_FROM
}

const BOTTOM_STAYS = 'The bottom layer stays where it is. Raise a layer above it'
const AS_HIGH_AS_IT_GOES = 'This layer is as high as it goes'
const NOT_RAISED = 'This layer is not raised'
const NOTHING_TO_PUT_BACK = 'No layer is raised or hidden here'
/** Said once for a page where a name is dragged while the camera looks down the stack: no travel on the screen is a height there. */
export function fromAboveStaysSays(): string {
  const keys = shortcutLabel(RAISE_LAYER)
  return `From above a drag cannot raise a layer. Tilt the view${keys ? `, or press ${keys}` : ''}.`
}
/** Said once a raise that began where the layers lay together has spread them apart by itself. */
const spreadOpenedSays = (spread: number): string => `Spread is now ${spread} so that the layer has room to rise. Undo puts it back.`

/**
 * Undo of the step by which a raise spread the layers apart puts the whole raise back: the layer comes down to the
 * room it had before, and the sentence of the opened Spread is taken down with what a later press said. Redo of
 * that step spreads the layers apart again and raises nothing. Heard until that step is undone or is gone from the history.
 */
function undoPutsBack(layerId: ID, room: number, sentence: string): void {
  const step = useDoc.getState().past.at(-1)
  if (!step) return
  const forget = useDoc.subscribe((state, before) => {
    if (state.past === before.past) return
    const undone = historyStep() === 'undo' && before.past.at(-1) === step
    if (!undone && state.past.includes(step)) return
    forget()
    if (!undone) return
    state.setLayerGap(layerId, room)
    untoast(sentence)
    unsay()
  })
}

/** A Spread that a raise opened: the raise ends it one way or the other. */
export interface SpreadOpening {
  /** The raise stands: the opening is one step of Undo, the sentence says so, and Undo of that step puts the raise back. */
  stands(): void
  /** The raise is given up: the drawing is as it was before the opening. */
  putBack(): void
}

/**
 * Where the layers lie together (a Spread of 0) no room would show, so a raise first spreads them apart as the
 * Spread slider would: a change of the drawing. This is the one place that does it, for the key and for a drag
 * of a name: it knows the Spread that is opened to, the sentence, and what Undo of the step puts back.
 * Null where the layers stand apart already: nothing is opened there.
 */
export function openSpreadForRaise(layerId: ID): SpreadOpening | null {
  if (currentDoc().settings.layerSpacing > 0) return null
  const room = useDoc.getState().layerGaps()[layerId] ?? 0
  beginSpread()
  setSpread(ROOM_FULL_FROM)
  return {
    stands() {
      const steps = useDoc.getState().past
      endSpread()
      const sentence = spreadOpenedSays(ROOM_FULL_FROM)
      toast(sentence)
      if (useDoc.getState().past !== steps) undoPutsBack(layerId, room, sentence)
    },
    putBack: () => useDoc.getState().cancel(),
  }
}
/** A layer that a raised layer beneath it holds up: the one clause of it, for the reason of "Let layer down" and for the card of a dragged name. */
const restsOnClause = (layer: Layer, beneath: Layer): string => `${named(layer)} rests on ${named(beneath)}`
const restsOn = (layer: Layer, beneath: Layer): string => `${restsOnClause(layer, beneath)}. Let that layer down`

/** The layer in hand, which the two keys step. */
const inHand = (): ID => useUI.getState().activeLayerId

/** The room under a layer on the stage that shows; 0 where it has none of its own, and where the layers lie together. */
function roomUnder(layer: Layer | undefined, doc = currentDoc()): number {
  return (layer && roomThatShows(doc)[layer.id]) || 0
}

/** The raised layer that holds a layer up: the nearest one beneath it with room that shows. A layer with no room of its own stands higher only by it. */
function heldUpBy(doc: ArchDocument, layer: Layer): Layer | undefined {
  return doc.layers.slice(0, Math.max(0, layerIndex(doc, layer.id))).findLast((one) => roomUnder(one, doc) > 0)
}

/**
 * What the card beside the pointer says while a layer is dragged by its name (scene/layerRaise/DragCard.tsx), of
 * the drawing on the stage: the layer and how far it is raised, in the word and the whole number of the status
 * bar; which raised layer it rests on where it has no room of its own; its name alone where it stands at its place.
 */
export function dragCardSays(doc: ArchDocument, layerId: ID): string {
  const layer = layerById(doc, layerId)
  if (!layer) return ''
  const room = roomUnder(layer, doc)
  if (room > 0) return `${named(layer)} raised ${Math.round(room)}`
  const beneath = heldUpBy(doc, layer)
  return beneath ? restsOnClause(layer, beneath) : named(layer)
}

/**
 * What that card says in place of it while the name is held at the top of the stage (scene/layerRaise/atTheTop.ts):
 * what a letting go hides in this window, the layer by its name and how many layers above it go with it.
 */
export function letGoHidesSays(doc: ArchDocument, layerId: ID, above: number): string {
  const layer = layerById(doc, layerId)
  if (!layer) return ''
  const withIt = above === 0 ? '' : above === 1 ? ' and the layer above it' : ` and the ${above} above it`
  return `Let go to hide ${named(layer)}${withIt}`
}

/** Why that layer of the drawing on the stage never rises, by a key or by a drag of its name; null where it can. */
export function staysDown(layerId: ID): string | null {
  const doc = currentDoc()
  if (doc.layers.length === 1) return ONE_LAYER
  // The lowest layer of the stack, whichever layer is the ground.
  return layerIndex(doc, layerId) <= 0 ? BOTTOM_STAYS : null
}

/** Why that layer of the drawing on the stage cannot be raised now; null where it can. */
function raiseRefusal(layerId: ID): string | null {
  if (useUI.getState().viewMode !== '3d') return SWITCH_TO_3D
  const stays = staysDown(layerId)
  if (stays !== null) return stays
  return roomUnder(layerById(currentDoc(), layerId)) >= GAP_MAX ? AS_HIGH_AS_IT_GOES : null
}

/** Why that layer of the drawing on the stage cannot be let down now; null where it can. */
function letDownRefusal(layerId: ID): string | null {
  const doc = currentDoc()
  if (useUI.getState().viewMode !== '3d') return SWITCH_TO_3D
  const layer = layerById(doc, layerId)
  if (roomUnder(layer) > 0) return null
  const beneath = layer && heldUpBy(doc, layer)
  return layer && beneath ? restsOn(layer, beneath) : NOT_RAISED
}

/** What the last press said: taken back at the next, so that a held key leaves one message. */
let said: string | null = null

/** Takes back what the last press said. */
function unsay(): void {
  if (said !== null) untoast(said)
  said = null
}

/** Where a layer stands, in the words of the status bar: raised and how far, or down again. */
function standsSays(layer: Layer): string {
  const raised = raisedOf([layer], roomThatShows(currentDoc()))
  return raised.length > 0 ? raisedLabel(raised) : downAgainSays(layer)
}

/** Says where the layer stands after a step, when nothing in sight would. */
function say(layer: Layer): void {
  unsay()
  said = standsSays(layer)
  announce(said)
}

/**
 * What a step of a layer came to: it was taken, and `says` where the layer stands then; the layer stays, for the
 * reason of the greyed command; it stands at its place already, so there was nothing to let down; or the layers
 * lie together and the step was not to spread them.
 */
export type LayerStepped = { came: 'stepped'; says: string } | { came: 'stays' | 'atItsPlace'; why: string } | { came: 'lieTogether' }

/**
 * One step up or down for a layer of the drawing on the stage, by its id: the one road to the room under a
 * layer, for the two keys, which step the layer in hand, and for a program, which names its layer and leaves the
 * layer in hand alone. The model holds the room to its bounds: a last step is what is left. A step up where the
 * layers lie together spreads them apart first, and the sentence of that opening is all it says; with `spreads`
 * false nothing of the drawing is changed there and the layer stays. Null for an id that is no layer of that drawing.
 */
export function stepLayer(layerId: ID, direction: 1 | -1, spreads = true): LayerStepped | null {
  const layer = layerById(currentDoc(), layerId)
  if (!layer) return null
  const why = direction > 0 ? raiseRefusal(layerId) : letDownRefusal(layerId)
  if (why !== null) return { came: why === NOT_RAISED ? 'atItsPlace' : 'stays', why }
  if (direction > 0 && !spreads && currentDoc().settings.layerSpacing <= 0) return { came: 'lieTogether' }
  const opening = direction > 0 ? openSpreadForRaise(layer.id) : null
  useDoc.getState().setLayerGap(layer.id, roomUnder(layer) + direction * raiseStep(currentDoc().settings.layerSpacing))
  if (opening) {
    unsay()
    opening.stands()
  } else say(layer)
  return { came: 'stepped', says: standsSays(layer) }
}

/** Whether a layer of the drawing on the stage is raised where that shows, or hidden in this window. */
function layersToPutBack(): boolean {
  const doc = currentDoc()
  const hiddenHere = useUI.getState().asideLayerIds
  return raisedOf(doc.layers, roomThatShows(doc)).length > 0 || doc.layers.some((layer) => hiddenHere.includes(layer.id))
}

/** Every raised layer comes down and every layer hidden here comes back. It says nothing: the stage shows it. */
function putAllBack(): void {
  unsay()
  // The raise goes first: a layer that comes back glides to where the stage has it at that moment.
  useDoc.getState().lowerAllLayers()
  useUI.getState().setLayersAside([])
}

export function layerRaiseCommands(): CommandDef[] {
  return [
    {
      id: RAISE_LAYER,
      title: 'Raise layer',
      group: 'Layers',
      keys: ['Alt+Shift+]'],
      keywords: 'higher look under peek room air stack',
      repeat: true,
      run: () => void stepLayer(inHand(), 1),
      enabled: () => raiseRefusal(inHand()) === null,
      meta: { family: FAMILY, hint: 'With the layers above it, to look under it. Nothing is saved', unavailable: () => raiseRefusal(inHand()) ?? undefined },
    },
    {
      id: LET_LAYER_DOWN,
      title: LET_LAYER_DOWN_TITLE,
      group: 'Layers',
      keys: ['Alt+Shift+['],
      keywords: 'lower rest raised',
      repeat: true,
      run: () => void stepLayer(inHand(), -1),
      enabled: () => letDownRefusal(inHand()) === null,
      meta: { family: FAMILY, hint: 'A step back toward where it stood', unavailable: () => letDownRefusal(inHand()) ?? undefined },
    },
    {
      id: PUT_ALL_LAYERS_BACK,
      title: PUT_ALL_LAYERS_BACK_TITLE,
      group: 'Layers',
      keywords: 'raised hidden restore',
      run: putAllBack,
      enabled: layersToPutBack,
      meta: { hint: PUT_ALL_LAYERS_BACK_HINT, unavailable: () => (layersToPutBack() ? undefined : NOTHING_TO_PUT_BACK) },
    },
  ]
}
