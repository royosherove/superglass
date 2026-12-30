import { shortcutLabel } from '../commands/registry'
import { saidName, shapeNameOf } from '../drop/words'
import { rgb, type Paint } from '../model/cssColour'
import type { NewNodeInput } from '../model/defaults'
import { snap } from '../model/geometry'
import { layerById, layerElevation } from '../model/layers'
import { wordsLaid } from '../api/sentArtwork'
import { stagePoint } from '../scene/bridge'
import { offerAsPicture } from '../scene/overlay/asPicture'
import { landingSpot } from '../scene/overlay/landing'
import { useDoc } from '../store/docStore'
import { takeLayerOfPlace } from '../store/partOfPage'
import { stands } from '../store/stands'
import { useUI } from '../store/uiStore'
import { notRead, notReadBecause } from './imageText'
import { cssColour, MAX_SOURCE, MOST_ATTRIBUTES, readSvg, wordsLeft } from './readSvg'
import type { SvgHands, WordsRead } from './readSvg'
import type { SvgTree } from './svgTree'

/**
 * Bring your own picture, in the page: an SVG file that a person drops, pastes or picks becomes a shape. The reader
 * is `readSvg.ts`; this file hands it the browser's XML parser and its canvas, and says what became of the file.
 */

export { parseTransform } from './readSvg'

/* ------------------------------------------------------------------ colour */

let canvasProbe: CanvasRenderingContext2D | null | undefined

/**
 * What the browser makes of a colour this file does not read itself (lab(), oklch(), color-mix()…): it is asked
 * to paint one pixel with it, and the pixel is read back. Null outside a browser, or when it is no colour at all.
 */
function browserColour(value: string): Paint | null {
  if (canvasProbe === undefined) {
    canvasProbe = null
    try {
      // jsdom has a canvas element that cannot draw, and says so loudly.
      if (typeof document !== 'undefined' && !/jsdom/i.test(globalThis.navigator?.userAgent ?? 'jsdom')) {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        canvasProbe = canvas.getContext('2d', { willReadFrequently: true })
      }
    } catch {
      canvasProbe = null
    }
  }
  const probe = canvasProbe
  if (!probe) return null
  try {
    // An invalid value leaves the previous one in place, so ask twice with different ones.
    probe.fillStyle = '#000000'
    probe.fillStyle = value
    const first = probe.fillStyle
    probe.fillStyle = '#ffffff'
    probe.fillStyle = value
    if (typeof first !== 'string' || probe.fillStyle !== first) return null
    probe.clearRect(0, 0, 1, 1)
    probe.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data
    return rgb(r, g, b, a / 255)
  } catch {
    return null
  }
}

/** A CSS colour as `#rrggbb` plus alpha, or null when it is not a colour this importer can read. */
export function parseCssColour(value: string, viaBrowser = true): Paint | null {
  return cssColour(value, viaBrowser ? browserColour : () => null)
}

/* ------------------------------------------------------------------ parser */

/** What the browser's XML parser makes of a text, in a document that is detached from the page; null where it refuses the text, or where the text's top element is no picture. */
function browserTree(text: string): SvgTree | null {
  try {
    const xml = new DOMParser().parseFromString(text, 'image/svg+xml')
    const root = xml.documentElement
    if (root.localName.toLowerCase() !== 'svg' || xml.getElementsByTagName('parsererror').length > 0) return null
    return { root, elements: [root, ...Array.from(root.querySelectorAll('*'))] }
  } catch {
    return null
  }
}

/** The page's hands; null where there is no parser to ask. */
const browserHands = (): SvgHands | null => (typeof DOMParser === 'undefined' ? null : { tree: browserTree, colour: browserColour })

/* --------------------------------------------------------------- importing */

/** A picture as artwork and what was said of it; null where it came to nothing or was refused. */
function artworkOf(svgText: string, wordsRead: (text: string) => WordsRead): { svg: string; problems: string[] } | null {
  const imported = readSvg(svgText, wordsRead, browserHands())
  return typeof imported === 'string' ? null : { svg: imported.svg, problems: imported.problems }
}

/**
 * Turns any SVG picture into artwork a shape can be made of.
 *
 * A file that is already in the artwork format passes straight through. Anything else is redrawn in the
 * format: transforms applied, styles and colours resolved, <use> expanded, what a clip-path hides cut away
 * (when the clip is one outline without dents: a frame, a circle, a rounded box), text and embedded images
 * dropped, the picture fitted into a box about 120 units on its longer side, the largest filled mass marked as
 * the body.
 *
 * @returns canonical artwork text and what was left out or changed on the way (in plain words), or null when
 * the file has nothing a shape could be made of, or is refused. The text always passes `parseArtwork` without
 * problems.
 */
export async function importSvgArtwork(svgText: string): Promise<{ svg: string; problems: string[] } | null> {
  return artworkOf(svgText, wordsLeft)
}

/**
 * Turns the SVG picture of a file that a person hands in into artwork, as `importSvgArtwork` does but for its
 * words: its `<text>` elements become outlines of their letters in the app's monospace font. The problems say
 * so, and the fixed sentence of each element that was left out.
 */
export async function importSvgWithWords(svgText: string): Promise<{ svg: string; problems: string[] } | null> {
  return artworkOf(svgText, wordsLaid)
}

/* ------------------------------------------------------------ adding shapes */

function say(message: string, tone: 'info' | 'error'): void {
  const ui = useUI.getState()
  // The same sentence twice in a row (several files with the same trouble) is said once.
  if (!ui.toasts.some((t) => t.message === message)) ui.toast(message, tone)
}

function keyHint(commandId: string): string {
  const label = shortcutLabel(commandId)
  return label ? ` (${label})` : ''
}

/**
 * Adds a shape made of the given artwork (text in the artwork format) on the active layer and selects it.
 * It lands at `at` (default: under the pointer, else the middle of the stage) when that spot is free, and on
 * the nearest free spot otherwise.
 * Returns the new shape's id, or null when the active layer cannot take shapes or the drawing no more of them (a toast says why).
 */
export function addArtworkShape(artSvg: string, options: { label?: string; at?: { x: number; z: number } } = {}): string | null {
  const { doc } = useDoc.getState()
  const ui = useUI.getState()
  const asked = options.at ?? stagePoint(layerElevation(doc, ui.activeLayerId)) ?? { x: 0, z: 0 }
  const layer = layerById(doc, takeLayerOfPlace(asked))
  if (!layer) return null
  // A hidden or locked layer would swallow the shape without a trace. Same words as the insert commands use.
  const name = layer.name.trim() || 'This layer'
  if (!layer.visible) {
    say(`${name} is hidden. Show it${keyHint('layer.toggleVisible')} to add shapes to it.`, 'error')
    return null
  }
  if (layer.locked) {
    say(`${name} is locked. Unlock it${keyHint('layer.toggleLock')} to add shapes to it.`, 'error')
    return null
  }
  const grid = doc.settings.snapToGrid ? doc.settings.gridSize : 0
  const input: NewNodeInput = { layerId: layer.id, artSvg, label: options.label ?? '' }
  const spot = landingSpot(input, { x: snap(asked.x, grid), z: snap(asked.z, grid) })
  const id = useDoc.getState().addNode({ ...input, x: spot.x, z: spot.z })
  if (!stands(id)) return null
  if (ui.tool !== 'select') ui.setTool('select')
  ui.select({ nodeIds: [id] })
  return id
}

/** Why a file did not become a shape. */
export type ArtworkFailure =
  /** Too large to read. */
  | 'too-big'
  /** Its text asks a browser's parser for more than the reader hands one. A flat picture would hand it the same text. */
  | 'unparsed'
  /** Its text is not well-formed XML, and not for the everyday faults that the reader mends. A flat picture is read as XML too. */
  | 'not-xml'
  /** The file could not be read at all. */
  | 'unreadable'
  /** It is not an SVG picture. */
  | 'not-svg'
  /** An SVG with nothing a shape could be made of (only text or embedded photos, say). */
  | 'empty'
  /** The active layer cannot take shapes; that has been said in a toast already. */
  | 'layer'

export type ArtworkOutcome = { id: string } | { failure: ArtworkFailure; message: string }

/**
 * Reads an SVG file, turns it into artwork and adds a shape made of it on the active layer, selected.
 * The words of its `<text>` elements become outlines of their letters in the app's monospace font.
 * Says nothing when it fails: the outcome carries the words, for callers that have something better to do than
 * show them (a dropped SVG that cannot be a shape is still added as a flat picture). A picture that is not whole
 * in its shape is told what is missing, and offered as a flat picture instead (`asPicture.ts`).
 */
export async function artworkShapeFromFile(file: Blob, at?: { x: number; z: number }): Promise<ArtworkOutcome> {
  const name = typeof File !== 'undefined' && file instanceof File ? file.name : ''
  const what = saidName(name, 'That picture')
  const asImage = `add it as an image instead${keyHint('insert.image')}`
  const tooBig: ArtworkOutcome = { failure: 'too-big', message: `${what} is too big to turn into a shape. Simplify it in a drawing tool, or ${asImage}.` }
  if (file.size > MAX_SOURCE) return tooBig
  let text: string
  try {
    text = await file.text()
  } catch {
    return { failure: 'unreadable', message: `${what} could not be read. Try saving it again from the tool that made it.` }
  }
  if (!/<svg[\s>]/i.test(text)) {
    return { failure: 'not-svg', message: `${what} is not an SVG picture. Shapes are made from SVG files; for any other picture, ${asImage}.` }
  }
  const imported = readSvg(text, wordsLaid, browserHands())
  // More than is read of a picture, and nothing of what was read can stand: said as of a file that is too large to read.
  if (imported === 'too-big') return tooBig
  if (imported === 'empty') {
    return {
      failure: 'empty',
      message: `${what} has no shapes to build from: it needs filled or outlined shapes, and text and photos do not count. To keep it as it is, ${asImage}.`,
    }
  }
  if (imported === 'not-xml') {
    return { failure: 'not-xml', message: notReadBecause(what, 'it is not well-formed XML', 'plain') }
  }
  // Refused on the road of a file that is too big, for a reason of its own: a caller that adds such a file as a
  // flat picture still does.
  if (imported === 'over-full') {
    const why = `one of its elements has more than ${MOST_ATTRIBUTES} attributes`
    return { failure: 'too-big', message: `${what} cannot be turned into a shape: ${why}. To keep it as it is, ${asImage}.` }
  }
  // Not offered as an image: a browser reads an image of this kind with the parser that the text was kept from.
  if (typeof imported === 'string') {
    return { failure: 'unparsed', message: notRead(what, imported) }
  }
  const id = addArtworkShape(imported.svg, { label: shapeNameOf(name), at })
  if (!id) return { failure: 'layer', message: '' }
  if (imported.losses.length > 0) {
    say(imported.losses.join(' '), 'info')
    offerAsPicture({ file, shape: id })
  }
  return { id }
}

/**
 * Reads an SVG file, turns it into artwork and adds a shape made of it on the active layer, selected.
 *
 * @param at where to put it on the active layer; defaults to under the pointer, else the middle of the stage.
 *   When something is already there it lands on the nearest free spot instead.
 * @returns the new shape's id, or null when the file could not be used (a toast says why)
 */
export async function addArtworkFromFile(file: Blob, at?: { x: number; z: number }): Promise<string | null> {
  const outcome = await artworkShapeFromFile(file, at)
  if ('id' in outcome) return outcome.id
  if (outcome.message) say(outcome.message, 'error')
  return null
}
