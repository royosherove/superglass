import { artworkShapeFromFile } from '../art/importSvg'
import { saidName } from '../drop/words'
import { KINDS } from '../model/defaults'
import { keepExplanations } from '../model/explanation'
import { isMark, marksRead } from '../model/formatMarks'
import { rectCenter, snap } from '../model/geometry'
import { isNodeEditable, layerElevation } from '../model/layers'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { openFromFile, openFromText } from '../persistence'
import { keepCarriedFiles } from '../remote/files'
import { stagePoint } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import type { Fragment } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { inNewTab } from '../ui/docTabs/openTabs'
import { dialogStands } from '../ui/kit/focus'
import { isSvgFile, isSvgText, svgFileFromText } from './artwork'
import {
  currentDoc,
  freeDropPoint,
  keepShown,
  keyHint,
  layerForNewShapes,
  pointerOnStage,
  revealNodes,
  selectedNodes,
  toast,
  transact,
} from './context'
import { copyOffset, offsetStep } from './copyBeside'
import { buildFragment, fragmentBounds, parseFragment, planPaste, retargetFragment, serializeFragment, withArrivingExplanations } from './fragment'
import type { ClipboardFragment, LayerLook } from './fragment'
import { addImageFromFile } from './images'
import { inputHeld, isTextInput } from './registry'
import { endTextSelection, textIsSelected } from './textSelection'

/**
 * Copy, cut, paste and duplicate.
 *
 * The keyboard shortcuts are not bound by the hotkey dispatcher: ⌘C / ⌘X / ⌘V are left to the browser, whose
 * `copy` / `cut` / `paste` events give us the real system clipboard with no permission prompt (that is what
 * makes pasting between tabs, and pasting screenshots, work). The handlers below listen for those events.
 *
 * The same actions run from menus and the palette (`edit.copy`, `edit.cut`, `edit.paste`), where there is no
 * clipboard event. They use the asynchronous clipboard API when the browser allows it and otherwise fall back
 * to the copy kept in memory.
 */

const MAX_PASTED_TEXT = 4000
/** Clipboard text longer than this is not looked at for being a whole diagram. */
const MAX_DOCUMENT_TEXT = 64_000_000

interface HeldCopy {
  fragment: ClipboardFragment
  text: string
  /** False when the copy was made from a menu and the browser refused to put it on the system clipboard. */
  onSystemClipboard: boolean
  /** True from a Cut until the first Paste of its text: that paste puts back what the Cut took out. */
  cut: boolean
}

let held: HeldCopy | null = null
/** How often the same clipboard content has been pasted without a pointer position: each paste steps further. */
let cascade = { text: '', count: 0 }

function hold(fragment: ClipboardFragment, cut = false): string {
  const text = serializeFragment(fragment)
  held = { fragment, text, onSystemClipboard: false, cut }
  cascade = { text, count: 0 }
  return text
}

/** Forgets the copy kept in memory (used by tests). */
export function clearClipboard(): void {
  held = null
  cascade = { text: '', count: 0 }
}

/* ------------------------------------------------------------ copy and cut */

/**
 * Copies the selected shapes and the connectors between them that are drawn as of the phase in hand.
 * @returns the text for the system clipboard, or null when no shape is selected
 */
export function copySelection(): string | null {
  const ui = useUI.getState()
  const fragment = buildFragment(currentDoc(), ui.selection.nodeIds, ui.activeLayerId, useDoc.getState().phaseForNew)
  return fragment ? hold(fragment) : null
}

/**
 * Copies the selection, then removes what was copied. Locked shapes are neither copied nor removed: cutting
 * must not leave a second copy of something that stayed, nor delete something the paste cannot bring back.
 * @returns the text for the system clipboard, or null when nothing could be cut
 */
export function cutSelection(): string | null {
  const doc = currentDoc()
  const ui = useUI.getState()
  const nodeIds = selectedNodes()
    .filter((node) => isNodeEditable(doc, node))
    .map((node) => node.id)
  const fragment = buildFragment(doc, nodeIds, ui.activeLayerId)
  if (!fragment) return null
  const text = hold(fragment, true)
  // What was copied is what goes. A selected connector that could not travel (an end of it stays behind) is
  // left in the diagram, unless the shape it hangs on is among those cut: then it goes with the shape.
  useDoc.getState().removeItems(
    nodeIds,
    fragment.edges.map((edge) => edge.id),
  )
  return text
}

/* ------------------------------------------------------------------- paste */

/** How far pasted shapes are shifted from where they were copied. */
function pasteOffset(fragment: Fragment, layerId: ID, sourceText: string): Vec2 {
  const doc = currentDoc()
  const bounds = fragmentBounds(fragment)
  if (bounds && pointerOnStage()) {
    const hit = stagePoint(layerElevation(doc, layerId))
    if (hit) {
      const centre = rectCenter(bounds)
      const dx = hit.x - centre.x
      const dz = hit.z - centre.z
      // Snapping the shift (not the shapes) keeps them on the grid exactly as far as their originals were.
      const { snapToGrid, gridSize } = doc.settings
      return snapToGrid ? { x: snap(dx, gridSize), z: snap(dz, gridSize) } : { x: dx, z: dz }
    }
  }
  if (cascade.text !== sourceText) cascade = { text: sourceText, count: 0 }
  cascade.count += 1
  const shift = offsetStep() * cascade.count
  return { x: shift, z: shift }
}

/**
 * Whether this paste puts back what a Cut took out: the first paste of the text that was cut. It is a move, so
 * the things stay in the phases they were in; a paste after it, and a paste of any copy, makes new things, which
 * come in with the phase in hand.
 */
function putsBackTheCut(sourceText: string): boolean {
  if (!held?.cut || held.text !== sourceText) return false
  held.cut = false
  return true
}

/**
 * Selects what was just made and brings it into view.
 *
 * @param beside what it was copied from, where that stands next to it: kept in view with it, so that the shape
 *   a person copied does not leave the window for its copy, and is still there after one Undo, which moves no
 *   view. As a connected shape keeps its source in view (./connectedShape.ts).
 */
function selectCreated(created: { nodeIds: ID[]; edgeIds: ID[] }, beside: readonly ID[] = []): void {
  const ui = useUI.getState()
  if (ui.tool !== 'select') ui.setTool('select')
  // While only some shapes are shown, what was just made joins them rather than vanishing as it arrives.
  keepShown(created.nodeIds)
  ui.select(created)
  revealNodes([...created.nodeIds, ...beside])
}

function plural(count: number, one: string): string {
  return `${count} ${count === 1 ? one : `${one}s`}`
}

/** Adds the layers a paste needs, working outwards from one end of the stack, and returns how many it added. */
function addLayers(looks: ReadonlyArray<LayerLook | null>, where: 'above' | 'below'): string[] {
  const store = useDoc.getState()
  const names: string[] = []
  for (const look of looks) {
    const layers = useDoc.getState().doc.layers
    const edge = where === 'above' ? layers[layers.length - 1] : layers[0]
    const id = store.addLayer({ relativeTo: edge.id, where, name: look?.name.trim() || undefined })
    if (look?.color) store.updateLayer(id, { color: look.color })
    const added = useDoc.getState().doc.layers.find((layer) => layer.id === id)
    if (added) names.push(added.name)
  }
  return names
}

/**
 * Inserts a fragment: its anchor layer lands on the active layer, centred under the pointer when that is over
 * the stage and otherwise one step down and to the right of where it was copied. Selects what was pasted.
 *
 * A piece that spans layers keeps its storeys: when the document has too few layers above or below the active
 * one, the missing ones are added, named and coloured like the layers the shapes came from. Shapes that
 * explode into a diagram bring it along when the document does not have it. Shapes and connectors that show an
 * explanation bring it along too, each kept in the very step that brings an item that shows it: an explanation
 * that nothing shows does not outlive a step. All of it is one undo step, and a toast says what was added,
 * since none of it shows in the flat view, and how many explanations did not come along whole.
 */
export function pasteFragment(copied: ClipboardFragment, sourceText: string): boolean {
  const layer = layerForNewShapes()
  if (!layer) return false
  const fragment = withArrivingExplanations(copied, currentDoc())
  const plan = planPaste(fragment, currentDoc(), layer.id)
  const outcome = transact(() => {
    const layers = [...addLayers(plan.layersBelow, 'below'), ...addLayers(plan.layersAbove, 'above')]
    if (plan.diagrams.length > 0) {
      useDoc.getState().apply((draft) => {
        draft.diagrams ??= {}
        for (const diagram of plan.diagrams) draft.diagrams[diagram.id] = diagram
        keepExplanations(draft as ArchDocument, plan.explanations)
      })
    }
    // The files the copied shapes name come along in this step: where a copy lands, a file is found by its bytes.
    keepCarriedFiles(fragment.files)
    const placed = retargetFragment(fragment, currentDoc(), layer.id)
    const created = useDoc.getState().insertFragment(placed, {
      offset: pasteOffset(placed, layer.id, sourceText),
      fallbackLayerId: layer.id,
      keepsMarks: putsBackTheCut(sourceText),
    })
    return { created, layers }
  })
  const { created, layers } = outcome
  if (created.nodeIds.length === 0) return false
  selectCreated(created)

  const said: string[] = []
  if (layers.length === 1) said.push(`Added the layer “${layers[0]}” to keep the pasted shapes on the storeys they were copied from.`)
  else if (layers.length > 1) said.push(`Added ${layers.length} layers to keep the pasted shapes on the storeys they were copied from.`)
  if (plan.withNewDiagram > 0) {
    said.push(`${plural(plan.withNewDiagram, 'shape')} brought the diagram inside ${plan.withNewDiagram === 1 ? 'it' : 'them'} along.`)
  }
  if (plan.withoutDiagram > 0) {
    said.push(`The diagram inside ${plan.withoutDiagram === 1 ? '1 shape' : `${plan.withoutDiagram} shapes`} did not come along.`)
  }
  if (copied.explanationsNotWhole) said.push(`${plural(copied.explanationsNotWhole, 'explanation')} did not come along whole.`)
  if (plan.withoutModel > 0) said.push(plan.withoutModel === 1 ? 'The 3D model of 1 shape did not come along, so it is a plain box here.' : `The 3D models of ${plan.withoutModel} shapes did not come along, so they are plain boxes here.`)
  if (said.length > 0) toast(said.join(' '))
  return true
}

/** A footprint that roughly holds the text at a font size, so a pasted paragraph does not start as one long line. */
export function textFootprint(label: string, fontSize: number): { width: number; depth: number } {
  const glyph = fontSize * 0.56
  const lines = label.split('\n')
  const longest = Math.max(...lines.map((line) => line.length))
  const width = Math.max(80, Math.min(520, Math.ceil(longest * glyph + 24)))
  const perLine = Math.max(1, Math.floor((width - 24) / glyph))
  const rows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0)
  return { width, depth: Math.max(KINDS.text.size.depth, Math.ceil(rows * fontSize * 1.35 + 16)) }
}

function addTextShape(raw: string): boolean {
  const whole = raw.replace(/\r\n?/g, '\n').trim()
  const label = whole.slice(0, MAX_PASTED_TEXT)
  if (!label) return false
  const layer = layerForNewShapes()
  if (!layer) return false
  const fontSize = KINDS.text.style.fontSize ?? 20
  const size = textFootprint(label, fontSize)
  const at = freeDropPoint(layer.id, size)
  const id = useDoc.getState().addNode({ kind: 'text', layerId: layer.id, x: at.x, z: at.z, label, size })
  selectCreated({ nodeIds: [id], edgeIds: [] })
  if (whole.length > label.length) {
    toast(`Pasted the first ${MAX_PASTED_TEXT.toLocaleString('en')} characters of the text. The rest, ${(whole.length - label.length).toLocaleString('en')} more, was left out.`)
  }
  return true
}

/* -------------------------------------------------- a whole diagram, pasted */

/** True when the text is a Superglass document (the content of a saved file), as opposed to a piece of one. */
export function isDocumentText(text: string): boolean {
  if (text.length > MAX_DOCUMENT_TEXT || !marksRead('drawing').some((mark) => text.includes(`"${mark}"`))) return false
  try {
    const raw: unknown = JSON.parse(text)
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) && isMark('drawing', (raw as { format?: unknown }).format)
  } catch {
    return false
  }
}

function isDocumentFile(file: File): boolean {
  return /\.json$/i.test(file.name) || file.type === 'application/json'
}

/**
 * A whole diagram on the clipboard is opened, as File, Open would: pasted as text it used to become a text
 * shape holding the first few thousand characters of JSON. The persistence module keeps the diagram that was
 * open and says so itself, as it says when the text could not be read.
 */
function openPastedDocument(source: string | File): boolean {
  void inNewTab(() => (typeof source === 'string' ? openFromText(source) : openFromFile(source)))
  return true
}

/**
 * Adds a pasted SVG picture as an artwork shape: a shape made of the picture, which stands up as a relief in 3D.
 * An SVG that has nothing to build a shape from (a photo wrapped in an SVG, a page of text), or is too big to
 * read, is still a picture: it becomes an image shape instead, just as it does when it is dropped on the stage.
 */
async function addSvgPicture(picture: Blob): Promise<ID | null> {
  const outcome = await artworkShapeFromFile(picture)
  if ('id' in outcome) return outcome.id
  if (outcome.failure === 'empty' || outcome.failure === 'too-big') {
    const id = await addImageFromFile(picture)
    const what = saidName(picture instanceof File ? picture.name : '', 'That SVG')
    const why = outcome.failure === 'empty' ? 'has no shapes to build from' : 'is too big to turn into a shape'
    if (id) toast(`${what} ${why}, so it was added as a flat picture.`)
    return id
  }
  // A layer that cannot take shapes has been named in a toast already; anything else comes with its own words.
  if (outcome.message) toast(outcome.message, 'error')
  return null
}

/**
 * Adds a pasted picture: an SVG as an artwork shape, any other picture as an image shape.
 * Resolves with the new shape's id, or null when the picture could not be used (a toast says why).
 */
function addPicture(picture: Blob): Promise<ID | null> {
  return isSvgFile(picture) ? addSvgPicture(picture) : addImageFromFile(picture)
}

/** Adds the source of an SVG picture, pasted as text, as an artwork shape. */
function addArtworkFromText(text: string): Promise<ID | null> {
  return addSvgPicture(svgFileFromText(text))
}

/**
 * Pastes what is on the clipboard: shapes when the text is a fragment, an artwork shape when it is the source
 * of an SVG picture (even when a bitmap of the same picture came with it), a picture when one came along (it
 * wins over plain text: copying an image in a browser often puts its address alongside as text), a whole
 * diagram when the text is one, and otherwise a text shape holding the text.
 * @returns false when there was nothing to paste or nowhere to put it
 */
export function pasteText(text: string, picture: Blob | null = null): boolean {
  const fragment = text ? parseFragment(text) : null
  if (fragment) return pasteFragment(fragment, text)
  if (isSvgText(text)) {
    void addArtworkFromText(text)
    return true
  }
  if (picture) {
    void addPicture(picture)
    return true
  }
  if (isDocumentText(text)) return openPastedDocument(text)
  return addTextShape(text)
}

/* --------------------------------------------------------------- duplicate */

/** Copies the selected shapes beside themselves (./copyBeside.ts), on their own layers. Selects the copies. */
export function duplicateSelection(): boolean {
  const ui = useUI.getState()
  const fragment = buildFragment(currentDoc(), ui.selection.nodeIds, ui.activeLayerId, useDoc.getState().phaseForNew)
  if (!fragment) return false
  const nodes = fragment.nodes.map((node) => {
    const copy = { ...node }
    delete copy.locked
    return copy
  })
  const created = useDoc.getState().insertFragment(
    { nodes, edges: fragment.edges },
    { offset: copyOffset(nodes), fallbackLayerId: ui.activeLayerId },
  )
  selectCreated(
    created,
    nodes.map((node) => node.id),
  )
  return created.nodeIds.length > 0
}

/* ------------------------------------------------ menu and palette variants */

async function writeSystemClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    if (held?.text === text) held.onSystemClipboard = true
  } catch {
    // Not allowed here (no permission, or not a secure page): the copy in memory still pastes within this tab.
  }
}

/** `edit.copy` from a menu or the palette. */
export function copyFromMenu(): void {
  const text = copySelection()
  if (text) void writeSystemClipboard(text)
}

/** `edit.cut` from a menu or the palette. */
export function cutFromMenu(): void {
  const text = cutSelection()
  if (text) void writeSystemClipboard(text)
}

interface SystemClipboard {
  text: string
  image: Blob | null
}

async function readSystemClipboard(): Promise<SystemClipboard | null> {
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
  if (!clipboard) return null
  try {
    if (typeof clipboard.read === 'function') {
      let text = ''
      let image: Blob | null = null
      for (const item of await clipboard.read()) {
        if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text()
        const imageType = item.types.find((type) => type.startsWith('image/'))
        if (!image && imageType) image = await item.getType(imageType)
      }
      return { text, image }
    }
    return { text: await clipboard.readText(), image: null }
  } catch {
    return null
  }
}

/**
 * What the person pastes is theirs to go on with, so text they had selected on the page is let go
 * (./textSelection.ts). Said here, as the paste is made, because much of it arrives later than the click or the
 * key that asked for it (a menu's Paste reads the clipboard first, a picture is decoded first), and whoever
 * watches the selection of shapes takes only what changes during the press itself for the person's doing.
 */
function byThePerson(pasted: boolean): void {
  if (pasted) endTextSelection()
}

/** `edit.paste` from a menu or the palette. */
export async function pasteFromMenu(): Promise<void> {
  // A copy that never reached the system clipboard is newer than whatever is on it.
  if (held && !held.onSystemClipboard) {
    byThePerson(pasteFragment(held.fragment, held.text))
    return
  }
  const system = await readSystemClipboard()
  if (system && (system.text.trim() !== '' || system.image)) {
    byThePerson(pasteText(system.text, system.image))
    return
  }
  if (held) {
    byThePerson(pasteFragment(held.fragment, held.text))
    return
  }
  toast(
    system
      ? 'There is nothing on the clipboard to paste. Copy some shapes, an image or some text first.'
      : `The browser did not let this page read the clipboard. Press the paste shortcut${keyHint('edit.paste')} instead.`,
  )
}

/* --------------------------------------------------- native clipboard events */

/** True when a clipboard event is about the diagram rather than about text someone is typing or reading. */
function isForDiagram(e: ClipboardEvent): boolean {
  if (e.defaultPrevented) return false
  const ui = useUI.getState()
  // A dialog that a store of its own opened (a picture shown large) says that it stands, as every dialog does.
  if (ui.dialog !== null || ui.exporting || dialogStands()) return false
  return !isTextInput(e.target) && !isTextInput(document.activeElement)
}

function imageFrom(data: DataTransfer): File | null {
  for (const file of Array.from(data.files ?? [])) {
    // Some systems give a copied file no type; an SVG is then known by its name.
    if (file.type.startsWith('image/') || isSvgFile(file)) return file
  }
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  return null
}

function onCopy(e: ClipboardEvent): void {
  // Text a person selected on the page is theirs to copy, and the browser does that: until they are back at the
  // stage, where that selection ends (./textSelection.ts) and a copy is of the selected shapes again.
  if (!e.clipboardData || !isForDiagram(e) || textIsSelected()) return
  const text = copySelection()
  if (!text || !held) return
  e.clipboardData.setData('text/plain', text)
  e.preventDefault()
  held.onSystemClipboard = true
}

function onCut(e: ClipboardEvent): void {
  if (!e.clipboardData || !isForDiagram(e) || textIsSelected()) return
  // While a shape is exploding or collapsing the diagram on the stage is the one that is leaving: hands off.
  if (inputHeld()) {
    e.preventDefault()
    return
  }
  const text = cutSelection()
  if (!text || !held) return
  e.clipboardData.setData('text/plain', text)
  e.preventDefault()
  held.onSystemClipboard = true
}

/** A saved diagram copied as a file (from a folder window), when there is one among the pasted files. */
function documentFileFrom(data: DataTransfer): File | null {
  return Array.from(data.files ?? []).find(isDocumentFile) ?? null
}

function onPaste(e: ClipboardEvent): void {
  const data = e.clipboardData
  if (!data || !isForDiagram(e)) return
  if (inputHeld()) {
    e.preventDefault()
    return
  }
  const file = documentFileFrom(data)
  if (file) {
    e.preventDefault()
    openPastedDocument(file)
    return
  }
  const text = data.getData('text/plain')
  const image = imageFrom(data)
  if (!text.trim() && !image) return
  e.preventDefault()
  byThePerson(pasteText(text, image))
}

let uninstall: (() => void) | null = null

/** Starts listening for the browser's copy / cut / paste events. Safe to call more than once. */
export function installClipboard(target: Document = document): () => void {
  if (uninstall) return uninstall
  const listeners: Array<[string, (e: ClipboardEvent) => void]> = [
    ['copy', onCopy],
    ['cut', onCut],
    ['paste', onPaste],
  ]
  for (const [type, listener] of listeners) target.addEventListener(type, listener as EventListener)
  uninstall = () => {
    for (const [type, listener] of listeners) target.removeEventListener(type, listener as EventListener)
    uninstall = null
  }
  return uninstall
}
