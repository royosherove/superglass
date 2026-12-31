import { nameInMarksWhole } from '../api/labelSaid'
import { artworkShapeFromFile } from '../art/importSvg'
import { saidName } from '../drop/words'
import { copyTurned, joinsLook } from '../look/joins'
import { carriedInLoopRoom, shiftOnto, someFoundRoom } from '../model/copy'
import type { CopiesLaid } from '../model/copy'
import { pastBoundSays } from '../model/copyLanding'
import { KINDS } from '../model/defaults'
import { keepExplanations } from '../model/explanation'
import { isMark, marksRead } from '../model/formatMarks'
import { shapeIdsInAll } from '../model/held'
import { homeLoopsNotCopiedSentence } from '../model/homeLoopTravel'
import { newId } from '../model/ids'
import { isNodeEditable, layerElevation } from '../model/layers'
import { cleanText, cutTo, feedsAsBlanks } from '../model/line'
import { picturesLeftOutOfCopies } from '../model/noteDocPictures'
import { lockedBarsOf, readSankeys, SANKEY_LIMITS, sankeysOf } from '../model/sankey'
import { barKey, sankeyMade, sankeyMerged, withSankeyParts } from '../model/sankeyMade'
import type { SankeyParts } from '../model/sankeyMade'
import { readSankeyTable, readSankeyTableOfTags, SANKEY_TABLE_LIMITS } from '../model/sankeyTable'
import type { RowLeftOut, SankeyTableKept, SankeyTableRead, SankeyTableRow, SankeyTableRows } from '../model/sankeyTable'
import type { ArchDocument, ID, Sankey, Vec2 } from '../model/types'
import { LIMITS } from '../model/validate'
import { openFromFile, openFromText } from '../persistence'
import { keepCarriedFiles } from '../remote/files'
import { bridge, stagePoint } from '../scene/bridge'
import { ridersTaken } from '../scene/handles/ridersInZone'
import { downOnStage } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import type { Fragment } from '../store/docStore'
import { takeLayerOfPlace } from '../store/partOfPage'
import { isNodeShown } from '../store/selectors'
import { stands } from '../store/stands'
import { useUI } from '../store/uiStore'
import { lineSpeaks } from '../ui/chrome/leanStands'
import { inNewTab } from '../ui/docTabs/openTabs'
import { dialogStands } from '../ui/kit/focus'
import { staysBeforeSays, undoPutsBack } from '../ui/phases/words'
import { isSvgFile, isSvgText, svgFileFromText } from './artwork'
import {
  currentDoc,
  dropPoint,
  freeDropPoint,
  keepShown,
  keyHint,
  layerForNewShapes,
  phaseForNew,
  pointerOnStage,
  revealNodes,
  selectedNodes,
  toast,
  transact,
} from './context'
import { copyOffset, pasteOffset } from './copyBeside'
import { COPIED_SANKEY_UNREAD, copiedBandsPast, copiedBandsPlain, drawingFullOfSankeys, laidOntoSankey, lockedBarsKeep, NOT_WHILE_PRESENTING, madeFromRows, tableKeptText, tableTooLong, tableUnread, tooManyBands } from './defs/sankeyWords'
import { asArriving, buildFragment, fragmentBounds, parseFragment, planPaste, retargetFragment, serializeFragment, withPictureRoom } from './fragment'
import type { ClipboardFragment, LayerLook } from './fragment'
import { addImageFromFile } from './images'
import { inputHeld, isTextInput, shortcutLabel } from './registry'
import { takeOut } from './takeOut'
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
}

let held: HeldCopy | null = null
/** The copies that the clipboard content in hand has laid: a further paste of it stands on none of them. */
let laid = { text: '', ids: new Set<ID>() }

function hold(fragment: ClipboardFragment): string {
  const text = serializeFragment(fragment)
  held = { fragment, text, onSystemClipboard: false }
  laid = { text, ids: new Set() }
  return text
}

/** Forgets the copy kept in memory (used by tests). */
export function clearClipboard(): void {
  held = null
  laid = { text: '', ids: new Set() }
}

/* ------------------------------------------------------------ copy and cut */

/**
 * These shapes with what stands on the zones among them, to any depth: what a drag of those zones carries, of
 * which a copy takes what is shown (`ridersTaken`). So a zone is cut as it is moved, and with a later phase in
 * hand it takes the shapes that the phase draws in it.
 */
function withZonesCarried(ids: readonly ID[], locks?: 'open'): ID[] {
  return [...ids, ...ridersTaken(ids, locks).filter(isNodeShown)]
}

/**
 * The shapes that a copy of the selection takes: the selected ones and what stands on the zones among them
 * (`withZonesCarried`), locked or not: a lock keeps a shape where it is and as it is, and from no copy.
 */
function selectionWithZonesCarried(): ID[] {
  return withZonesCarried(useUI.getState().selection.nodeIds, 'open')
}

/**
 * Copies the selected shapes, what stands on the zones among them (`selectionWithZonesCarried`) and the
 * connectors between all of those that are drawn as of the phase in hand.
 * @returns the text for the system clipboard, or null when no shape is selected
 */
export function copySelection(): string | null {
  const ui = useUI.getState()
  const doc = currentDoc()
  const fragment = buildFragment(doc, selectionWithZonesCarried(), ui.activeLayerId, useDoc.getState().phaseForNew)
  return fragment ? hold(fragment) : null
}

/**
 * Copies the selection as Copy does, then takes its shapes out as Delete does (./takeOut.ts): with a later phase
 * in hand a shape that an earlier phase has too stays there, gone from the phase in hand, and a message says so.
 * Locked shapes are neither copied nor taken out: cutting must not leave a second copy of something that stayed,
 * nor delete something the paste cannot bring back. So a zone takes along what a drag of it carries
 * (`withZonesCarried`), and a locked shape that stands on it stays.
 * @returns the text for the system clipboard, or null when nothing could be cut
 */
export function cutSelection(): string | null {
  const doc = currentDoc()
  const ui = useUI.getState()
  const nodeIds = withZonesCarried(
    selectedNodes()
      .filter((node) => isNodeEditable(doc, node))
      .map((node) => node.id),
  )
  const fragment = buildFragment(doc, nodeIds, ui.activeLayerId, useDoc.getState().phaseForNew)
  if (!fragment) return null
  const text = hold(fragment)
  // The shapes are handed over and no connector: each connector follows its shapes, as after Delete of the same
  // shapes. So a selected connector with an end left behind stays.
  const { phase, stayed, remove } = takeOut(doc, { nodes: nodeIds, edges: [] })
  remove()
  if (phase && stayed.shapes > 0) toast(`${staysBeforeSays(stayed, phase.name)} ${undoPutsBack(stayed, shortcutLabel('edit.undo'))}`, lineSpeaks() ? 'success' : undefined)
  return text
}

/* ------------------------------------------------------------------- paste */

/**
 * How far pasted shapes are moved from where they were copied, and the shapes they then stand beside: the rule
 * of ./copyBeside.ts, asked for the place under the pointer where that is over the stage (the shift to it
 * snapped to the grid).
 */
function placeOfPaste(fragment: Fragment, layerId: ID, sourceText: string): { offset: Vec2; beside: ID[] } {
  const doc = currentDoc()
  const bounds = fragmentBounds(fragment)
  const seen = pointerOnStage() ? stagePoint(layerElevation(doc, layerId)) : null
  // The copied shapes stand where the file has them: so does the place that they are asked for.
  const hit = seen && { x: seen.x, z: seen.z - (downOnStage(doc)?.get(layerId) ?? 0) }
  if (laid.text !== sourceText) laid = { text: sourceText, ids: new Set() }
  return pasteOffset(fragment.nodes, bounds && hit ? shiftOnto(bounds, hit, doc.settings) : null, laid.ids)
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

const MOST_SANKEYS = SANKEY_LIMITS.sankeys

/**
 * Says why copied bands came as plain connectors, where they did: the drawing or the document keeps no Sankey
 * more (and how many of the copied Sankeys found room, where some did), a copied Sankey brought more bands
 * than a Sankey keeps, or the pasted copy named a Sankey that it does not hold whole (`unread`).
 */
function sayPlainBands(laid: CopiesLaid, unread = false): void {
  if (laid.full) {
    const found = laid.sankeyIds.length > 0 ? someFoundRoom(laid.sankeyIds.length, laid.sankeysLeft ?? 0) : undefined
    toast(laid.full === 'diagram' ? copiedBandsPlain(MOST_SANKEYS, false, found) : copiedBandsPlain(SANKEY_LIMITS.sankeysOfDocument, true, found))
  } else if (laid.bandsPast) toast(copiedBandsPast(SANKEY_LIMITS.bands, laid.bandsPast))
  else if (unread) toast(COPIED_SANKEY_UNREAD)
}

/** Says where copies of sticky notes were laid without pictures for which the drawing has no room left: then, and not when the drawing is next opened. `before`: how many were left out before the copies were laid. */
function sayPicturesPast(laid: CopiesLaid, before = 0): void {
  const past = (laid.picturesPast ?? 0) + before
  if (past > 0) toast(picturesLeftOutOfCopies(past, LIMITS.explanationPictures))
}

/**
 * Says where loops were not copied because the diagram or the document has room for no more: once, in the
 * sentence of the model, counting those between the copied shapes and those inside the diagrams that the
 * shapes brought along (`carriedPast`).
 */
function sayHomeLoopsPast(laid: CopiesLaid, carriedPast = 0): void {
  const past = (laid.homeLoopsPast ?? 0) + carriedPast
  if (past > 0) toast(homeLoopsNotCopiedSentence(past))
}

function plural(count: number, one: string): string {
  return `${count} ${count === 1 ? one : `${one}s`}`
}

/** Adds one layer a paste needs beyond an end of the stack. Null where the drawing took no layer more. */
function addLayerFor(look: LayerLook | null, where: 'above' | 'below'): ID | null {
  const store = useDoc.getState()
  const edge = where === 'above' ? store.doc.layers[store.doc.layers.length - 1] : store.doc.layers[0]
  const id = store.addLayer({ relativeTo: edge.id, where, name: look?.name.trim() || undefined })
  if (!stands(id)) return null
  if (look?.color) store.updateLayer(id, { color: look.color })
  return id
}

/**
 * Adds the layers a paste needs, working outwards from both ends of the stack, and returns their names. Null,
 * with none of them left, where the drawing took one of them not: a paste is not laid on fewer storeys.
 */
function addLayers(below: ReadonlyArray<LayerLook | null>, above: ReadonlyArray<LayerLook | null>): string[] | null {
  const made: ID[] = []
  for (const [looks, where] of [[below, 'below'], [above, 'above']] as const) {
    for (const look of looks) {
      const id = addLayerFor(look, where)
      if (!id) {
        for (const one of made) useDoc.getState().removeLayer(one)
        return null
      }
      made.push(id)
    }
  }
  const { layers } = useDoc.getState().doc
  return made.map((id) => layers.find((layer) => layer.id === id)?.name ?? '')
}

/**
 * Inserts a fragment: its anchor layer lands on the active layer, centred under the pointer when that is over
 * the stage and otherwise beside the shapes it was copied from, where Duplicate lays a copy; a copy lies on no
 * shape it was copied from and on no copy pasted before it. Selects what was pasted.
 *
 * A piece that spans layers keeps its storeys: when the document has too few layers above or below the active
 * one, the missing ones are added, named and coloured like the layers the shapes came from. Shapes that
 * explode into a diagram bring it along, with its pictures and everything further in, when the document does not
 * have that very diagram. Shapes and connectors that show an
 * explanation bring it along too, each kept in the very step that brings an item that shows it: an explanation
 * that nothing shows does not outlive a step. Copied bars with the bands between them are a Sankey of their own
 * (`layCopies` of the model), and a toast says where their bands came as plain connectors instead. Shapes that were copied while their drawing was in another look, or
 * in none, come in the look of this drawing. All of it is one undo step, and a toast says what was added,
 * since none of it shows in the flat view, and how many explanations did not come along whole.
 */
export function pasteFragment(copied: ClipboardFragment, sourceText: string): boolean {
  // With the pointer off the stage the copies stand beside their originals, on the layer in hand.
  if (pointerOnStage()) takeLayerOfPlace(dropPoint(useUI.getState().activeLayerId))
  const layer = layerForNewShapes()
  if (!layer) return false
  // The copy comes in the look of this drawing before anything of it is planned or laid.
  const arriving = asArriving(copyTurned(copied, currentDoc().settings), currentDoc())
  const planned = planPaste(arriving, currentDoc(), layer.id)
  if (planned.past) {
    toast(`Nothing was pasted: ${pastBoundSays(planned.past)}.`)
    return false
  }
  const { fragment, plan, unplaced } = withPictureRoom(arriving, planned, currentDoc())
  const outcome = transact(() => {
    const layers = addLayers(plan.layersBelow, plan.layersAbove)
    if (!layers) return null
    // The files of every level come along in this step, before what names them: where a copy lands, a file is found by its bytes.
    keepCarriedFiles(plan.files)
    // The loops inside the diagrams that come along share the room of the document with the loops that stand.
    const carried = carriedInLoopRoom(currentDoc(), plan.diagrams)
    if (carried.diagrams.length > 0) {
      useDoc.getState().apply((draft) => {
        draft.diagrams ??= {}
        for (const diagram of carried.diagrams) draft.diagrams[diagram.id] = diagram
        keepExplanations(draft as ArchDocument, plan.explanations)
      })
    }
    const placed = retargetFragment(fragment, currentDoc(), layer.id)
    const { offset, beside } = placeOfPaste(placed, layer.id, sourceText)
    const created = useDoc.getState().insertFragment({ ...placed, sankeyRecords: copied.sankeyRecords ?? {}, homeLoops: copied.homeLoops ?? {} }, { offset, fallbackLayerId: layer.id, placesOf: 'file' })
    if (created.nodeIds.length > 0) sayPlainBands(created, copied.bandsUnread)
    if (unplaced.explanations > 0) toast(picturesLeftOutOfCopies(unplaced.explanations, LIMITS.explanationPictures, 'explanations'))
    sayPicturesPast(created, unplaced.notes)
    sayHomeLoopsPast(created, carried.homeLoopsPast)
    for (const id of created.nodeIds) laid.ids.add(id)
    return { created, layers, beside }
  })
  if (!outcome || outcome.created.nodeIds.length === 0) return false
  const { created, layers, beside } = outcome
  selectCreated(created, beside)

  const said: string[] = []
  if (layers.length === 1) said.push(`Added the layer ${nameInMarksWhole(layers[0])} to keep the pasted shapes on the storeys they were copied from.`)
  else if (layers.length > 1) said.push(`Added ${layers.length} layers to keep the pasted shapes on the storeys they were copied from.`)
  if (plan.withNewDiagram > 0) {
    said.push(`${plural(plan.withNewDiagram, 'shape')} brought the diagram inside ${plan.withNewDiagram === 1 ? 'it' : 'them'} along.`)
  }
  if (plan.withoutDiagram > 0) {
    said.push(`The diagram inside ${plan.withoutDiagram === 1 ? '1 shape' : `${plan.withoutDiagram} shapes`} did not come along${plan.insidePast ? `: ${pastBoundSays(plan.insidePast)}` : ''}.`)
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

/** A pasted text as a text shape takes it: cleaned as a label, its feeds blanks, nothing round it. */
const asLabel = (raw: string): string => cleanText(feedsAsBlanks(raw), 'label').trim()

/**
 * A pasted text as it is held for a later press. Up to the bound of the table reader it is held whole. A
 * longer one is held by its beginning as a text shape takes it, with the count of all its `letters`: a text
 * shape shows less than that beginning, and its sentence says how many letters it left out.
 */
interface PastedText {
  text: string
  letters?: number
}

function heldOf(text: string): PastedText {
  if (text.length <= SANKEY_TABLE_LIMITS.characters) return { text }
  const whole = asLabel(text)
  return { text: whole.slice(0, SANKEY_TABLE_LIMITS.characters), letters: whole.length }
}

/** @param letters how many letters the whole text has, where `raw` is its beginning alone */
function addTextShape(raw: string, letters?: number): boolean {
  const whole = asLabel(raw)
  const label = cutTo(whole, MAX_PASTED_TEXT)
  if (!label) return false
  takeLayerOfPlace(dropPoint(useUI.getState().activeLayerId))
  const layer = layerForNewShapes()
  if (!layer) return false
  const fontSize = KINDS.text.style.fontSize ?? 20
  const size = textFootprint(label, fontSize)
  const at = freeDropPoint(layer.id, size)
  const id = useDoc.getState().addNode({ kind: 'text', layerId: layer.id, x: at.x, z: at.z, label, size })
  // A drawing that holds no more shapes took none and said so: the paste is answered.
  if (!stands(id)) return true
  selectCreated({ nodeIds: [id], edgeIds: [] })
  const rest = (letters ?? whole.length) - label.length
  if (rest > 0) {
    toast(`Pasted the first ${MAX_PASTED_TEXT.toLocaleString('en')} characters of the text. The rest, ${rest.toLocaleString('en')} more, was left out.`)
  }
  return true
}

/* ----------------------------------------------------------- a table, pasted */

/** How many lines of a text past a bound are read to tell whether it is a table at all. */
const HEAD_LINES = 20

/** Where a line of a pasted text ends. */
const LINE_END = /\r\n?|\n/

/**
 * True where a text past a bound begins as a table does, one that a rule keeps a text among them: only then
 * is a person told why it became no Sankey.
 */
function beginsAsTable(text: string): boolean {
  const head = text.slice(0, SANKEY_TABLE_LIMITS.characters).split(LINE_END, HEAD_LINES + 1)
  const read = readSankeyTable(head.slice(0, HEAD_LINES).join('\n'))
  return read.ok || read.kept !== undefined
}

/** The command that the message of a pasted Sankey offers. */
export const PASTE_AS_TEXT = 'edit.pasteAsText'

/** The text that the last paste made a Sankey from, the words of its message, and the drawing as it stood before that paste and after it. */
let madeSankey: { pasted: PastedText; said: string; before: ArchDocument; made: ArchDocument } | null = null

/**
 * What became of rows that were to be a new Sankey: `laid`; a drawing that is `full` of Sankeys; no `layer`
 * that takes a new shape; `rows` that make none; or a `drawing` that took nothing and said why.
 */
export type SankeyLaid = 'laid' | 'full' | 'layer' | 'rows' | 'drawing'

/** The new bars and the new bands of rows as a new shape of the drawing comes: the bars in its look, both with the phase in hand. */
function asNewOf(drawing: ArchDocument, made: SankeyParts): Pick<SankeyParts, 'bars' | 'bands'> {
  const phase = phaseForNew()
  const inPhase = phase === undefined ? {} : { phase }
  return { bars: made.bars.map((bar) => joinsLook({ ...bar, ...inPhase }, drawing.settings)), bands: made.bands.map((band) => ({ ...band, ...inPhase })) }
}

/**
 * Lays a new Sankey of rows on the layer for new shapes: its frame stands in the next free spot, its bars come
 * in the look of the drawing and with the phase in hand, and the store settles their sizes and the sides of the
 * bands in the one step that lays them. The bars and the bands are selected and the view takes the whole Sankey
 * in. It says no sentence: whoever asked says what was made.
 */
export function laySankey(rows: readonly SankeyTableRow[], unit?: string): SankeyLaid {
  takeLayerOfPlace(dropPoint(useUI.getState().activeLayerId))
  const layer = layerForNewShapes()
  if (!layer) return 'layer'
  const drawing = currentDoc()
  const shapes = shapeIdsInAll(drawing)
  const ask = { rows, layer: layer.id, newId, drawing: drawing.settings, taken: (id: ID) => shapes.has(id), ...(unit !== undefined && { unit }) }
  // The maker is asked twice: once for the room of the frame, then for the Sankey at the free spot of that room.
  const room = sankeyMade(drawing, { ...ask, at: { x: 0, z: 0 } })
  if (!room.ok) return room.why === 'full' ? 'full' : 'rows'
  const { along, across } = room.sankey
  const middle = freeDropPoint(layer.id, { width: along, depth: across })
  // The free spot is one of the page, and a Sankey is laid in the file.
  const down = downOnStage(drawing)?.get(layer.id) ?? 0
  const made = sankeyMade(drawing, { ...ask, at: { x: middle.x - along / 2, z: middle.z - across / 2 - down } })
  if (!made.ok) return 'rows'
  const { bars, bands } = asNewOf(drawing, made)
  const laid = withSankeyParts(drawing, { ...made, bars, bands })
  useDoc.getState().apply((draft) => void Object.assign(draft, laid), { placesOfFile: true })
  // A drawing that holds no more shapes took none and said so.
  if (currentDoc() === drawing) return 'drawing'
  const created = { nodeIds: bars.map((bar) => bar.id), edgeIds: bands.map((band) => band.id) }
  selectCreated(created)
  // A Sankey is wider than the view of one shape: the camera takes all of it in, in the room that no bar of the page covers.
  bridge.camera?.fit(created.nodeIds, { least: true })
  return 'laid'
}

/**
 * The table on a clipboard: of its plain text where that reads as a table, else of its `tagged` flavour (the
 * tags of a table that was copied from a page, where the plain text holds more than the table). The tagged
 * flavour is a table by its tags of a table alone. The tags are read as text: nothing of them is made part
 * of this page. Where neither is a table, the answer is that of the plain text, with the table that the
 * tagged flavour kept a text where the plain text kept none and shows the rows of that table: a table that
 * the pasted text does not show is not offered beside it.
 */
export function tablePasted(text: string, tagged = ''): SankeyTableRead {
  const read = readSankeyTable(text)
  if (read.ok || tagged === '') return read
  const ofTags = readSankeyTableOfTags(tagged)
  if (ofTags.ok) return ofTags
  if (read.kept !== undefined || ofTags.kept === undefined || !showsRows(text, ofTags.kept.table)) return read
  return { ...read, kept: ofTags.kept }
}

/** Whether the text shape of a pasted text shows the rows of a table: every name of them stands in the letters that the shape shows. */
function showsRows(text: string, table: SankeyTableRows): boolean {
  const shown = cutTo(asLabel(text), MAX_PASTED_TEXT)
  return table.rows.every((row) => shown.includes(row.from) && shown.includes(row.to))
}

/** After rows became a Sankey by a paste: the paste is remembered for “Paste as text instead”, and the toast offers it. */
function sankeyPasted(pasted: PastedText, table: SankeyTableRows, before: ArchDocument): void {
  const said = madeFromRows(table.lines, table.leftOut, table.outside)
  madeSankey = { pasted, said, before, made: currentDoc() }
  toast(said, undefined, PASTE_AS_TEXT)
}

/* ------------------------------------- a table, pasted onto a picked Sankey */

/**
 * The Sankey that everything picked lies in: each picked shape is a bar of it and each picked connector a band
 * of it. None where nothing is picked, and where something picked is of another Sankey or of none.
 */
function sankeyOfPick(): Sankey | undefined {
  const { nodeIds, edgeIds } = useUI.getState().selection
  const drawing = currentDoc()
  const { sankeyOf, sankeyOfBar, isBand } = readSankeys(drawing)
  const found = new Set<Sankey | undefined>(nodeIds.map(sankeyOfBar))
  for (const id of edgeIds) {
    const edge = drawing.edges[id]
    found.add(edge && isBand(edge) ? sankeyOf(edge.sankey) : undefined)
  }
  return found.size === 1 ? [...found][0] : undefined
}

/** What a pasted text is for a picked Sankey: the rows of a table with what the reader left out, and its lines that do not read where it has such. */
interface TableOnto extends Pick<SankeyTableRows, 'leftOut' | 'outside'> {
  rows: readonly SankeyTableRow[]
  unread?: readonly RowLeftOut[]
}

/** The first line that tells the reader of tables that a text is a Sankey: under it one row is a table, and a line that fails is left out and told (the sheet asks so, src/ui/sankeySheet/sankeyRaw.ts). */
const SAYS_SANKEY = 'sankey'

/**
 * A pasted text read for a picked Sankey. First as every paste is read (`tablePasted`: each form, both
 * flavours). Where that reads no table by a line or by too few rows, the same reader is asked again under a
 * first line that says the text is a Sankey: one row is a table, and every line that does not read is told
 * by its number in the text itself. A text of which no line is a row is no table and is pasted as any text;
 * so is a table past a bound of the reader.
 */
function tableOnto(text: string, tagged: string): TableOnto | undefined {
  const read = tablePasted(text, tagged)
  if (read.ok) return read
  if (read.why !== 'row' && read.why !== 'few') return undefined
  const sure = readSankeyTable(`${SAYS_SANKEY}\n${text}`)
  if (!sure.ok || sure.rows.length === 0) return undefined
  const leftOut = sure.leftOut.map(({ line, fault }) => ({ line: line - 1, fault }))
  const unread = leftOut.filter((line) => line.fault !== 'total')
  return { rows: sure.rows, leftOut: leftOut.filter((line) => line.fault === 'total'), ...(unread.length > 0 && { unread }) }
}

/**
 * Lays a pasted table onto the Sankey that everything picked lies in, where the table names at least one bar
 * of it (names are compared as the reader of tables compares them, `barKey`): a table that names none is
 * another Sankey's and is pasted as any table, so that a paste after the paste that made a Sankey, which
 * leaves it picked, does not mix two sets of amounts. The rows are laid as the sheet and the operation lay
 * rows onto a Sankey (`sankeyMerged`): a pair that is there gets the amount, a new pair is a band, a new name
 * a bar, which comes as a new shape of the drawing does. A row names its bars by their names alone. It is one
 * step of the store, and one toast says how many amounts changed and how many bands were added; the message
 * of the paste that made the Sankey leaves with what it offered. The frame, the unit and the look of the
 * Sankey stay, and so do the pick and the view. A table of which a line does not read, and one that would
 * leave the Sankey with more bands than it keeps, changes nothing, and the toast says which lines or which
 * bound: a line is named by its number, never by its words. Nor is a table laid onto a Sankey of which a bar
 * is locked: one sentence says so, and nothing is changed.
 * @returns whether the paste was answered here: not where no one Sankey is picked, the text is no table that names a bar of it, or the maker takes a row of it for none
 */
function addTableOnto(text: string, tagged: string): boolean {
  const sankey = sankeyOfPick()
  const table = sankey && tableOnto(text, tagged)
  if (!table) return false
  const drawing = currentDoc()
  const bars = readSankeys(drawing).barsOf(sankey.id)
  const names = new Set(bars.map((bar) => barKey(bar.label)))
  if (!table.rows.some((row) => names.has(barKey(row.from)) || names.has(barKey(row.to)))) return false
  const locked = lockedBarsOf(drawing, sankey.id).length
  if (locked > 0) {
    toast(lockedBarsKeep(locked))
    return true
  }
  if (table.unread) {
    toast(tableUnread(table.unread))
    return true
  }
  const made = sankeyMerged(drawing, sankey.id, { rows: table.rows, layer: bars[0].layerId, newId, drawing: drawing.settings, byName: true })
  if (!made.ok) {
    // Rows that the maker takes for no row are not laid here: the paste is answered as any other.
    if (made.why !== 'rows') return false
    toast(tooManyBands(SANKEY_LIMITS.bands))
    return true
  }
  const changes = made.changed.length + made.bands.length > 0
  if (changes) {
    const laid = withSankeyParts(drawing, { ...made, ...asNewOf(drawing, made) })
    useDoc.getState().apply((draft) => void Object.assign(draft, laid), { placesOfFile: true })
    // A drawing that holds no more shapes took none and said so.
    if (currentDoc() === drawing) return true
    // The drawing no longer stands as a paste left it: what the message of that paste offers cannot be taken.
    offersLeave(PASTE_AS_TEXT)
  }
  toast(laidOntoSankey(made.changed.length, made.bands.length, made.bars.length, sankeysOf(drawing).length > 1, table.leftOut, table.outside))
  return true
}

/**
 * A pasted table of from, to and amount becomes a Sankey (`laySankey`), and a toast says how many rows it was
 * made from and offers to paste the text as text instead; a row is named by its line, never by its words.
 *
 * A table past a bound (too long, or a drawing that is full of Sankeys) is a text shape, and a toast says why.
 * A table that a rule of the reader kept a text is a text shape too (`addTableAsText`).
 * While everything picked lies in one Sankey, a table that names a bar of it is laid onto that Sankey and none is made (`addTableOnto`).
 * @returns whether the paste was answered, as `pasteText` says
 */
function addTableOrText(text: string, tagged: string): boolean {
  if (addTableOnto(text, tagged)) return true
  const read = tablePasted(text, tagged)
  if (!read.ok) {
    const past = read.why === 'long' ? 'characters' : read.why === 'rows' ? 'rows' : null
    // A table that a rule kept a text was read within the bounds: its own message says why it is a text.
    if (past && read.kept === undefined && beginsAsTable(text)) toast(tableTooLong(SANKEY_TABLE_LIMITS[past], past))
    return read.kept === undefined ? addTextShape(text) : addTableAsText(text, read.kept)
  }
  const before = currentDoc()
  const laid = laySankey(read.rows, read.unit)
  if (laid === 'full') toast(drawingFullOfSankeys(MOST_SANKEYS))
  if (laid === 'full' || laid === 'rows') return addTextShape(text)
  if (laid === 'laid') sankeyPasted(heldOf(text), read, before)
  // No layer takes a new shape: the paste is not answered. A drawing that took nothing said so: it is.
  return laid !== 'layer'
}

/* ------------------------------------------ a pasted Sankey, as text instead */

/** True while the drawing stands as the paste of a Sankey left it, or as it stood before that paste (after its Undo). */
export function canPasteAsText(): boolean {
  const drawing = currentDoc()
  return madeSankey !== null && (drawing === madeSankey.made || drawing === madeSankey.before)
}

/**
 * Takes the Sankey that the last paste made away and lays the same text as the text shape that a paste makes of
 * a text that is no table: at the same place and cut as that paste would. With the paste it is one step: Undo
 * after it leaves the drawing as it stood before the paste. Where the text shape cannot be laid, the Sankey
 * stays. The message of the Sankey leaves.
 * @returns whether the text shape took the place of the Sankey
 */
export function pasteAsTextInstead(): boolean {
  if (!madeSankey || !canPasteAsText()) return false
  const { pasted, said, made } = madeSankey
  // Where no text shape is laid (the layer in hand takes none now), the Sankey stands again.
  if (!laidInstead(made, () => void addTextShape(pasted.text, pasted.letters))) return false
  madeSankey = null
  offersLeave(PASTE_AS_TEXT, said)
  return true
}

/**
 * Takes a paste back where the drawing stands as that paste `made` it, and lets `lay` lay another thing in its
 * place: with the paste it is one step. Where `lay` lays nothing, what was taken back stands again.
 * @returns whether the other thing was laid
 */
function laidInstead(made: ArchDocument, lay: () => void): boolean {
  const stood = currentDoc() === made
  if (stood) useDoc.getState().undo()
  const ground = currentDoc()
  // The history did not step back (a drag is held): nothing is changed.
  if (ground === made) return false
  lay()
  if (currentDoc() !== ground) return true
  if (stood) useDoc.getState().redo()
  return false
}

/** The messages that offer a command leave; where the words of one are given, that one alone: the message of another paste stays. */
function offersLeave(command: string, said?: string): void {
  const ui = useUI.getState()
  for (const up of ui.toasts) {
    if (up.action === command && (said === undefined || up.message === said)) ui.dismissToast(up.id)
  }
}

/* ------------------------------------- a table pasted as text, a Sankey instead */

/** The command that the message of a table that was pasted as text offers. */
export const MAKE_SANKEY = 'edit.makeSankey'

/** A table that a paste kept a text: its text, the table as it reads, and the drawing before that paste and after it. */
interface TableAsText {
  pasted: PastedText
  table: SankeyTableRows
  before: ArchDocument
  made: ArchDocument
}

/** The last such table, for as long as the drawing stands as its paste left it or as it stood before that paste. */
let tableAsText: TableAsText | null = null
let endTableWatch: (() => void) | null = null

/** Lets the held table go, with its text. */
function letTableGo(): void {
  tableAsText = null
  endTableWatch?.()
  endTableWatch = null
}

/** Holds a table in the place of the one before it, until the next edit of the drawing: what was pasted is not kept for a drawing that has moved on. */
function holdTable(held: TableAsText): void {
  letTableGo()
  tableAsText = held
  endTableWatch = useDoc.subscribe(() => {
    if (!canMakeSankey()) letTableGo()
  })
}

/**
 * A pasted table whose rows read and that a rule of the reader kept a text: the text shape of any text, and a
 * toast that says which rule and offers to make the Sankey instead. The rows are kept as they were read: the
 * text is not read a second time.
 */
function addTableAsText(text: string, kept: SankeyTableKept): boolean {
  const before = currentDoc()
  const answered = addTextShape(text)
  const made = currentDoc()
  // Inside a held gesture the paste is a part of that gesture's one step: taking it back would take the
  // gesture's own change with it, so the table is a text there and nothing more is offered.
  if (made === before || useDoc.getState().inGesture()) return answered
  // One table is held, and the button of every message that offers it lays that one: the older messages leave.
  offersLeave(MAKE_SANKEY)
  holdTable({ pasted: heldOf(text), table: kept.table, before, made })
  toast(tableKeptText(kept.why), undefined, MAKE_SANKEY)
  return answered
}

/** True while the drawing stands as the paste of a table as text left it, or as it stood before that paste (after its Undo). */
export function canMakeSankey(): boolean {
  const drawing = currentDoc()
  return tableAsText !== null && (drawing === tableAsText.made || drawing === tableAsText.before)
}

/**
 * Takes the text shape that the last paste made of a table away and lays the Sankey of its rows. With the
 * paste it is one step: Undo after it leaves the drawing as it stood before the paste. Where the Sankey cannot
 * be laid, the text shape stays. The message of the text leaves, and the Sankey is said as a pasted one is.
 * @returns whether the Sankey took the place of the text shape
 */
export function makeSankeyInstead(): boolean {
  if (!tableAsText || !canMakeSankey()) return false
  const { pasted, table, before, made } = tableAsText
  const lay = (): void => {
    if (laySankey(table.rows, table.unit) === 'full') toast(drawingFullOfSankeys(MOST_SANKEYS))
  }
  if (!laidInstead(made, lay)) return false
  letTableGo()
  offersLeave(MAKE_SANKEY)
  sankeyPasted(pasted, table, before)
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
 * diagram when the text is one, a Sankey when the text is a table of from, to and amount (or, where it is
 * none, when the `tagged` flavour of the clipboard is one; onto the Sankey that everything picked lies in,
 * where the table names a bar of it), and otherwise a text shape holding the text. While presenting nothing is
 * pasted, whatever the clipboard holds: one sentence says so.
 * @returns false when there was nothing to paste or nowhere to put it
 */
export function pasteText(text: string, picture: Blob | null = null, tagged = ''): boolean {
  if (useUI.getState().presenting) {
    toast(NOT_WHILE_PRESENTING)
    return true
  }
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
  return addTableOrText(text, tagged)
}

/* --------------------------------------------------------------- duplicate */

/** Copies the selected shapes and what stands on the zones among them (`selectionWithZonesCarried`) beside themselves (./copyBeside.ts), on their own layers: bars with the bands between them as a Sankey of their own (`layCopies` of the model), in one step. Selects the copies. */
export function duplicateSelection(): boolean {
  const ui = useUI.getState()
  const doc = currentDoc()
  const fragment = buildFragment(doc, selectionWithZonesCarried(), ui.activeLayerId, useDoc.getState().phaseForNew)
  if (!fragment) return false
  const nodes = fragment.nodes.map((node) => {
    const copy = { ...node }
    delete copy.locked
    return copy
  })
  const created = transact(() => useDoc.getState().insertFragment({ nodes, edges: fragment.edges, sankeyRecords: fragment.sankeyRecords ?? {}, homeLoops: fragment.homeLoops ?? {} }, { offset: copyOffset(nodes), fallbackLayerId: ui.activeLayerId, placesOf: 'file' }))
  sayPlainBands(created)
  sayPicturesPast(created)
  sayHomeLoopsPast(created)
  if (created.nodeIds.length === 0) return false
  selectCreated(
    created,
    nodes.map((node) => node.id),
  )
  return true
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

/** The flavour of a clipboard that holds what was copied with its tags: of a table of a page, its rows and cells. */
const TAGGED = 'text/html'

interface SystemClipboard {
  text: string
  tagged: string
  image: Blob | null
}

/** What the clipboard of the browser holds, or null where the browser has none or does not let the page read it. */
export async function readSystemClipboard(): Promise<SystemClipboard | null> {
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
  if (!clipboard) return null
  try {
    if (typeof clipboard.read === 'function') {
      let text = ''
      let tagged = ''
      let image: Blob | null = null
      for (const item of await clipboard.read()) {
        if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text()
        if (!tagged && item.types.includes(TAGGED)) tagged = await (await item.getType(TAGGED)).text()
        const imageType = item.types.find((type) => type.startsWith('image/'))
        if (!image && imageType) image = await item.getType(imageType)
      }
      return { text, tagged, image }
    }
    return { text: await clipboard.readText(), tagged: '', image: null }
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
    byThePerson(pasteText(system.text, system.image, system.tagged))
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
  byThePerson(pasteText(text, image, data.getData(TAGGED)))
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
