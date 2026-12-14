import { layerById, layerIndex } from '../../model/layers'
import { ROOM_FULL_FROM, roomShownAs } from '../../model/layerRoom'
import { GAP_MAX } from '../../model/stageGaps'
import type { ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { downAgainSays, raisedLabel, raisedOf } from '../../ui/chrome/statusText'
import { currentDoc, untoast } from '../context'
import { announce, named } from '../layerSend'
import type { CommandDef } from '../meta'
import { shortcutLabel } from '../registry'
import { ONE_LAYER, SWITCH_TO_3D } from './reasons'

/**
 * "Raise layer" and "Let layer down": in the 3D view the active layer goes up by one step, with every layer
 * above it, and comes down again, never lower than where the drawing puts it. It is a way of looking: the
 * commands lay room under the layer on the stage through the document store, which keeps it out of the drawing,
 * of Undo and of every file. They hold no bound of their own: the model keeps the room between none and its most.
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
const SPREAD_FIRST = 'Spread the layers apart first'
const AS_HIGH_AS_IT_GOES = 'This layer is as high as it goes'
const NOT_RAISED = 'This layer is not raised'
const NOTHING_TO_PUT_BACK = 'No layer is raised or hidden here'
/** Said once for a page where a name is dragged while the camera looks down the stack: no travel on the screen is a height there. */
export function fromAboveStaysSays(): string {
  const keys = shortcutLabel(RAISE_LAYER)
  return `From above a drag cannot raise a layer. Tilt the view${keys ? `, or press ${keys}` : ''}.`
}
/** Said at the letting go of a drag that began where the layers lay together and spread them apart by itself. */
export const spreadOpenedSays = (spread: number): string => `Spread is now ${spread} so that the layer has room to rise. Undo puts it back.`
const restsOn = (layer: Layer, beneath: Layer): string => `${named(layer)} rests on ${named(beneath)}. Let that layer down`

function activeLayer(): Layer | undefined {
  return layerById(currentDoc(), useUI.getState().activeLayerId)
}

/** The room under a layer on the stage; 0 where it has none of its own. */
function roomUnder(layer: Layer | undefined): number {
  return (layer && useDoc.getState().layerGaps()[layer.id]) || 0
}

/** Why that layer of the drawing on the stage never rises, by a key or by a drag of its name; null where it can. */
export function staysDown(layerId: ID): string | null {
  const doc = currentDoc()
  if (doc.layers.length === 1) return ONE_LAYER
  // The lowest layer of the stack, whichever layer is the ground.
  return layerIndex(doc, layerId) <= 0 ? BOTTOM_STAYS : null
}

/** Why the active layer cannot be raised now; null where it can. */
function raiseRefusal(): string | null {
  const doc = currentDoc()
  if (useUI.getState().viewMode !== '3d') return SWITCH_TO_3D
  const stays = staysDown(useUI.getState().activeLayerId)
  if (stays !== null) return stays
  if (doc.settings.layerSpacing <= 0) return SPREAD_FIRST
  return roomUnder(activeLayer()) >= GAP_MAX ? AS_HIGH_AS_IT_GOES : null
}

/** Why the active layer cannot be let down now; null where it can. */
function letDownRefusal(): string | null {
  const doc = currentDoc()
  if (useUI.getState().viewMode !== '3d') return SWITCH_TO_3D
  const layer = activeLayer()
  if (roomUnder(layer) === 0) {
    // A layer with no room of its own stands higher only by a raised layer beneath it: the nearest one holds it up.
    const beneath = doc.layers.slice(0, Math.max(0, layerIndex(doc, layer?.id ?? ''))).findLast((one) => roomUnder(one) > 0)
    return layer && beneath ? restsOn(layer, beneath) : NOT_RAISED
  }
  return doc.settings.layerSpacing <= 0 ? SPREAD_FIRST : null
}

/** What the last press said: taken back at the next, so that a held key leaves one message. */
let said: string | null = null

/** Says where the layer stands after a press, when nothing in sight would. */
function say(layer: Layer): void {
  const raised = raisedOf([layer], useDoc.getState().layerGaps())
  if (said !== null) untoast(said)
  said = raised.length > 0 ? raisedLabel(raised) : downAgainSays(layer)
  announce(said)
}

/** One step up or down for the active layer. The model holds the room to its bounds: a last step is what is left. */
function step(direction: 1 | -1): void {
  const layer = activeLayer()
  if (!layer) return
  useDoc.getState().setLayerGap(layer.id, roomUnder(layer) + direction * raiseStep(currentDoc().settings.layerSpacing))
  say(layer)
}

/** Whether a layer of the drawing on the stage is raised, or hidden in this window. */
function layersToPutBack(): boolean {
  const { layers } = currentDoc()
  const hiddenHere = useUI.getState().asideLayerIds
  return raisedOf(layers, useDoc.getState().layerGaps()).length > 0 || layers.some((layer) => hiddenHere.includes(layer.id))
}

/** Every raised layer comes down and every layer hidden here comes back. It says nothing: the stage shows it. */
function putAllBack(): void {
  if (said !== null) untoast(said)
  said = null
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
      run: () => step(1),
      enabled: () => raiseRefusal() === null,
      meta: { family: FAMILY, hint: 'With the layers above it, to look under it. Nothing is saved', unavailable: () => raiseRefusal() ?? undefined },
    },
    {
      id: LET_LAYER_DOWN,
      title: LET_LAYER_DOWN_TITLE,
      group: 'Layers',
      keys: ['Alt+Shift+['],
      keywords: 'lower rest raised',
      repeat: true,
      run: () => step(-1),
      enabled: () => letDownRefusal() === null,
      meta: { family: FAMILY, hint: 'A step back toward where it stood', unavailable: () => letDownRefusal() ?? undefined },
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
