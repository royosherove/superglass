import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { sentParts } from '../../api/sentParts'
import { layerForNewShapes } from '../../commands/context'
import { footprintOfPicture } from '../../commands/images'
import { keyWord } from '../../commands/registry'
import { carriesFiles, droppedFiles } from '../../drop/carried'
import { WHILE_OPENING } from '../../drop/diagramsSaid'
import { becomes, besideLast, FILE_SHAPE, typeTold } from '../../drop/plan'
import { isCad, isOtherProgram, LISTS, pictureType, tell, TELL_BYTES } from '../../drop/tell'
import type { Lists, Told } from '../../drop/tell'
import { ADD_ARTWORK, altKept, AS_PICTURE, BESIDE_STAGE, exportInstead, FOLDER, notAsDrawn, saidName, shapeNameOf, whileConverting, WHILE_EXPORTING, WHILE_PRESENTING } from '../../drop/words'
import type { Taken } from '../../drop/words'
import type { NeverRead } from '../../import/neverRead'
import { neverReadKept, neverReadSays } from '../../import/words'
import { isFileShape } from '../../ui/fileShape/fileShape'
import { entryOf } from '../../files/table'
import { snap } from '../../model/geometry'
import type { ID } from '../../model/types'
import { openFromFile } from '../../persistence'
import { useConverting } from '../../persistence/converting'
import { showCarriedDrawing, showImported } from '../../persistence/files'
import type { DrawioEnded, InsideRefused } from '../../persistence/files'
import type { ImportEnded } from '../../persistence/files'
import { bodyModel } from '../../solid/body'
import { useDoc } from '../../store/docStore'
import { takeLayerOfPlace } from '../../store/partOfPage'
import { useUI } from '../../store/uiStore'
import { inNewTab } from '../../ui/docTabs/openTabs'
import { Button } from '../../ui/kit'
import { placeOwnShape } from '../../ui/myShapes/place'
import { addAsPictureInstead, standingOffer, useOfferedShape, useOfferPlace } from './asPicture'
import { ConvertingBar } from './ConvertingBar'
import { asksOfFile, diagramsAmong, isOpeningDiagrams, openDiagrams, textIsNoDiagram } from './dropDiagrams'
import type { KeptInstead } from './dropDiagrams'
import { cascade, describeDrag, dragHint, firstOfDrop, flatFallbackMessage, formatTold, formsSaidOnce, leftOutMessage, noDiagramsOf, planDrop, skippedMessage, stoppedMessage, withFileShapes, withRest } from './dropFiles'
import type { DragContent, DropPlan, DroppedPicture } from './dropFiles'
import { takeImports } from './dropImports'
import type { ImportsTaken, ReadFormat } from './dropImports'
import { dropSpotAt, followHeldFiles, keepDropSpot } from './dropSpot'
import { dropUnderWay } from './dropUnderWay'
import type { UnderWay } from './dropUnderWay'
import { landingSpot } from './landing'
import { notify, reason } from './notify'
import { findStage } from './stageDom'
import type { OfDrop } from './storedDrop'
import { sayTaken } from './takenSaid'

/**
 * Dropping files on the stage: an SVG becomes a shape made of that picture where it was dropped (a flat picture
 * with Alt held), other pictures become image shapes, a file of parts becomes a figure that stands, a 3D model
 * that is read becomes a shape that stands (modelDrop.ts), a Superglass
 * file is opened, several of them each in a tab of its own (dropDiagrams.ts), and any other file becomes a file shape that holds it. Where the Superglass server is, a picture
 * and such a file are uploaded to it (storedDrop.ts). What a file is, is told by its first bytes
 * (src/drop/tell.ts), not by its name. What was taken is said in one sentence. One drop adds its first files, up
 * to the most of one drop, and says how many it left out; Esc ends it at its next file (dropUnderWay.ts).
 * While files are held over the stage a quiet hint says what letting go will do, and a square on the active layer
 * shows where they will stand (dropSpot.ts): it stays after they are let go until the first of them stands in
 * it. An SVG that lost something as it
 * became a shape is offered as a flat picture instead, for as long as that shape is the one selected.
 */

interface Held {
  content: DragContent
  count: number
  /** The type of each held file: all a browser says of them before they are let go. */
  types: string[]
  /** Alt is held: SVG files will be added as flat pictures. */
  flat: boolean
}

/** A file input takes dropped files by itself; everything else must not. */
function takesFiles(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type === 'file'
}

/**
 * A message lies over the stage and only says something: the pointer goes through it, but for its small buttons.
 * Files held or let go on one of those are the stage's all the same. Not while a dialog is open: there the
 * messages lie over the dialog.
 */
function onMessage(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('.chrome-toasts:not([data-dialog-open])') !== null
}

/**
 * The roads to the drawing's store, asked for when a file is let go: with them comes the app's whole talk with its
 * server (src/remote), which the hint over the stage does not need.
 */
const stored = () => import('./storedDrop')

/** The road of a 3D model, asked for when the first one is let go: with it comes the reader of models. */
const models = () => import('./modelDrop')

type Spot = { x: number; z: number }
/** Where a shape that is about to be made is aimed, by how wide it will be where that is known beforehand. */
type Aim = (width?: number) => Spot

/**
 * The aim of a file of a drop: the drop point for the first, and for each later one the place beside the shape
 * the file before it became (`last`), on the grid, so that they stand in the order they were given.
 */
function aimAfter(last: ID | undefined, origin: Spot, grid: number): Aim {
  const node = last && useDoc.getState().doc.nodes[last]
  if (!node) return () => origin
  const before = { x: node.position.x, z: node.position.z, width: node.size.width }
  return (width) => {
    const spot = besideLast(before, width)
    return { x: snap(spot.x, grid), z: spot.z }
  }
}

/**
 * Where a flat picture lands: where it is aimed when that is free, else on the nearest free spot, like a shape
 * made of an SVG (which finds its own). How much room it needs is only known once it has been read, so it is read
 * here first; a picture that cannot be measured is aimed at `otherwise`.
 */
async function flatSpot(file: File, aim: Aim, otherwise: Spot): Promise<Spot> {
  // A picture that is not measured (one that no browser is handed, one that was not drawn) is aimed at `otherwise`: the door that adds it says why.
  const size = await footprintOfPicture(file)
  return size ? landingSpot({ kind: 'image', layerId: useUI.getState().activeLayerId, size }, aim(size.width)) : otherwise
}

/**
 * Makes a shape from a dropped SVG. One that has nothing to build a shape from (a photo wrapped in an SVG, a
 * page of text) or is too big to read is still a picture, so it is added flat rather than turned away.
 */
async function addArtwork(file: File, aim: Aim | undefined, drop: UnderWay): Promise<ID | null> {
  // The importer is sizeable and only needed once somebody brings a picture in.
  const { artworkShapeFromFile } = await import('../../art/importSvg')
  const outcome = await artworkShapeFromFile(file, aim?.())
  if ('id' in outcome) return outcome.id
  if (outcome.failure === 'empty' || outcome.failure === 'too-big') {
    // A file it cannot use comes back as null, after it has said why itself.
    const id = await (await stored()).addDroppedPicture(file, aim && (await flatSpot(file, aim, aim())), false, drop)
    if (id) notify(flatFallbackMessage(file, outcome.failure))
    return id
  }
  if (outcome.message) notify(outcome.message, 'error')
  return null
}

/** A dropped file as it is handed on, and what its first bytes say it is. One that cannot be read is left to its type and its name. */
async function toldFile(file: File, lists: Lists): Promise<{ file: File; told?: Told }> {
  try {
    const head = new Uint8Array(await file.slice(0, TELL_BYTES).arrayBuffer())
    const told = tell(head, file.size, file.name, lists)
    const type = typeTold(told, file.type, pictureType(head))
    return { file: type === file.type ? file : new File([file], file.name, { type }), told }
  } catch {
    return { file }
  }
}

/**
 * Stands a figure made of a dropped file of parts (the form an agent writes: src/solid/parts.ts) on the active
 * layer, selected. It takes the name written in the file, and the file's name where it has none. Parts that
 * cannot be used are refused with every thing that is wrong, in the words an operation is answered with.
 */
async function addFigure(file: File, at: Spot | undefined): Promise<ID | null> {
  const judged = sentParts(await file.text())
  if (!judged.ok) {
    notify(`${saidName(file.name, 'That file')} was not added. ${judged.refusal}`, 'error')
    return null
  }
  const name = judged.parts.name ?? shapeNameOf(file.name.replace(/\.shape\.json$/i, ''), 'Figure')
  return placeOwnShape({ name, body: { parts: judged.parts } }, at)
}

/**
 * What is said of a dropped file that became the shape `id`: the two names, what the shape is, where the file's
 * bytes are where a store holds them, and what the reader of models said of it (`said`). A model that would have
 * been read and is a file shape with nothing said of it was let go with Alt held. `never`: the row of a file that
 * is told and never read.
 */
function takenOf(file: File, id: ID, told: Told | undefined, said: string | undefined, never: NeverRead | undefined): Taken {
  const { doc } = useDoc.getState()
  const node = doc.nodes[id]
  const stored = entryOf(doc, node.file)
  const as = bodyModel(node, doc.files) ? 'model' : node.kind !== 'image' ? 'shape' : isFileShape(doc, node) ? 'file' : 'picture'
  const read = told !== undefined && becomes(told) === 'model'
  return {
    file: file.name,
    shape: node.label,
    as,
    kept: stored && (stored.data === undefined ? 'server' : 'drawing'),
    cad: isCad(told),
    other: isOtherProgram(told) ? told : undefined,
    noDiagram: told === 'no-diagram',
    said: said ?? (read && as === 'file' ? altKept(keyWord('Alt')) : undefined),
    what: never && neverReadKept(never, true),
  }
}

/** What a file that is told and never read is, as it is said before the sentence of a store that does not take the file. */
const whatIs = (row: NeverRead): string => neverReadSays('', row, 'opened')

/**
 * What is said of a file before the sentence of a store that does not take it: what a file that is told and never
 * read is, and what to export in place of a file of another 3D program. Of any other file nothing.
 */
const saidFirst = (never: NeverRead | undefined, told: Told | undefined): string | undefined => (never ? whatIs(never) : isOtherProgram(told) ? exportInstead([told]) : undefined)

/**
 * The drop as the store of one file sees it of which something is said first (`what`): a refusal that is not the
 * drop's to say (the file is larger than the store takes) is said after it, in one message.
 */
function saysWhatFirst(drop: OfDrop, what: string): OfDrop {
  return {
    refused: (refusal) => {
      if (!drop.refused(refusal)) notify(`${what} ${refusal.error}`, 'error')
      return true
    },
  }
}

/** How the adding of a drop's files ended. */
interface Added {
  /** How many of them became shapes. */
  shapes: number
  /** Esc ended it before its last file. */
  stopped: boolean
  /** The files that a model of the drop read as parts of itself. */
  inModels: ReadonlySet<File>
}

/**
 * Adds the dropped shapes in a row from the drop point, in the order they were given: SVGs as shapes, files of
 * parts as figures, 3D models as shapes that stand, pictures as image shapes (`flat`: an SVG among them, kept
 * light), any other file as a file shape. What was added is said in one sentence (takenSaid.ts), but for a shape
 * whose plate says it is not as it was drawn. `imports`: why a file of another diagram tool is kept as a file, and what is said of it where the store does not take it. `stands`: told when a file has become its shape or was told why it does not:
 * the first is the one at the drop point. `drop`: asked before each file whether Esc has ended the drop.
 */
/** What the readers of a drop said of its files, for the sentences of the shapes that they become. */
type Sentences = Pick<ImportsTaken<File>, 'said' | 'unkept' | 'never'>

/** The sentences of a drop with those of its one picture whose drawing the reader refused: the sentence about "it" after the sentence of its shape, and where that is not said, the same by the picture's name. */
const withInside = (imports: Sentences, picture: File, { it, named }: InsideRefused): Sentences => ({
  ...imports,
  said: new Map([...imports.said, [picture, it]]),
  unkept: new Map([...imports.unkept, [picture, named]]),
})

async function addPictures(
  pictures: ReadonlyArray<DroppedPicture<File>>,
  client: { x: number; y: number } | undefined,
  flat: boolean,
  told: ReadonlyMap<File, Told>,
  imports: Sentences,
  stands: () => void,
  drop: UnderWay,
): Promise<Added> {
  const { doc } = useDoc.getState()
  const grid = doc.settings.snapToGrid ? doc.settings.gridSize : 0
  // No point (the files were chosen with the keys) or no hit (the camera is level with the layer, say): let each picture land where pictures land by default.
  const origin = (client && dropSpotAt(client.x, client.y)) ?? undefined
  // Two grid cells apart, so the fan stays on the grid.
  const step = Math.max(doc.settings.gridSize, 10) * 2

  const added: ID[] = []
  const taken: Taken[] = []
  /** The files that a model of this drop read as parts of itself. */
  const inAModel = new Set<File>()
  let stopped = false
  // One after another, so the pictures are stacked in the order they were dropped.
  for (const [index, { file, as, beside }] of pictures.entries()) {
    // Only a file that would have been kept as a file: a picture or another model that a model named stays a shape of its own.
    if (as === 'file' && inAModel.has(file)) continue
    // Esc ends the drop before its next file: the file that was in hand at the key has become its shape.
    if (drop.stopped()) {
      stopped = true
      break
    }
    drop.says()
    // The first is aimed at the drop point and each later one beside the shape before it; each lands on the
    // nearest spot that is still free. A shape made of an SVG finds that spot for itself; for a flat picture
    // it is found here. One that cannot be measured beforehand is fanned out from the drop point instead.
    const spot = origin && { aim: aimAfter(added.at(-1), origin, grid), fanned: cascade(origin, index, step) }
    const never = imports.never.get(file)
    const first = saidFirst(never, told.get(file))
    try {
      // A model says while it is read that it is, and what its sentence adds once it is a shape.
      const model = as === 'model' ? await (await models()).addModelShape(file, spot?.aim, beside, drop) : undefined
      model?.took.forEach((part) => inAModel.add(part))
      // A file that cannot be used comes back as null, after a toast has said why.
      const id = model
        ? model.id
        : as === 'artwork'
          ? await addArtwork(file, spot?.aim, drop)
          : as === 'figure'
            ? await addFigure(file, spot?.aim())
            : as === 'file'
              ? await (await stored()).addFileShape(file, spot?.aim(FILE_SHAPE.width), first ? saysWhatFirst(drop, first) : drop)
              : await (await stored()).addDroppedPicture(file, spot && (await flatSpot(file, spot.aim, spot.fanned)), flat, drop)
      if (id) added.push(id)
      // A shape that is offered as a picture instead is named by the plate of that offer already.
      if (id && standingOffer()?.shape !== id) taken.push(takenOf(file, id, told.get(file), model?.said ?? imports.said.get(file), never))
      else {
        // The store has said why it does not take the file, or the plate names its shape: what its reader made of it is said after that.
        const refusal = imports.unkept.get(file)
        if (refusal) notify(refusal, 'error')
      }
    } catch (err) {
      console.error(`Could not add ${file.name}`, err)
      notify(`${saidName(file.name, 'That file')} could not be added. ${reason(err)}`, 'error')
    } finally {
      stands()
    }
  }
  // Each picture selected itself as it arrived; leave all of them selected, ready to be moved together. The Esc
  // that ended a drop let the selection go on its way: what was added is selected again.
  if (added.length > 1 || (stopped && added.length === 1)) useUI.getState().select({ nodeIds: added })
  if (taken.length > 0) sayTaken(taken)
  return { shapes: added.length, stopped, inModels: inAModel }
}

/**
 * In the AI factory interface a file that is no picture may be a recorded run (docs/traces.md): the JSON file of
 * the drop, or with no JSON file and no picture the first other file, is told from what is in it. A trace or a
 * run file goes to Observe and nothing else of the drop is used. Answers what to do with the plan: 'done' when
 * the file was taken, else the plan to go on with (a diagram with another ending is opened as a diagram).
 */
async function asRecordedRun(plan: DropPlan<File>, told: ReadonlyMap<File, Told>, lists: Lists): Promise<DropPlan<File> | 'done'> {
  const asked = plan.document ?? (plan.pictures.length === 0 ? plan.skipped[0] : undefined)
  // A file of another diagram tool is no recorded run, opened or kept as a file, and neither is a file of another 3D program: it is not asked.
  const word = asked && told.get(asked)
  if (!asked || word === 'import-kept' || formatTold(word, lists) || lists.neverRead.some((row) => row.word === word) || isOtherProgram(word)) return plan
  // Asked for only when such a file is let go in AI factory: the stage does not load the reader of traces, or the
  // runtime it shows a run with, for anything else.
  const { takeDropped } = await import('../../ui/factory/traces/drop')
  const what = await takeDropped(asked)
  if (what === 'trace') return 'done'
  if (what === 'diagram' && !plan.document) return { document: asked, pictures: [], skipped: plan.skipped.filter((file) => file !== asked) }
  return plan
}

/**
 * Reads a file of another diagram tool that a drop brought, by the reader of its format, into a tab of its own.
 * One that cannot be read at all is said so, as a diagram that cannot be opened is.
 */
async function readImport(file: File, format: ReadFormat, keeps: boolean): Promise<ImportEnded> {
  let ended: ImportEnded = 'refused'
  try {
    await inNewTab(async () => {
      ended = await showImported(file, format, keeps)
    })
  } catch (err) {
    console.error(`Could not open ${file.name}`, err)
    notify(`${saidName(file.name, 'That file')} could not be opened. ${reason(err)}`, 'error')
  }
  return ended
}

/**
 * Opens the draw.io drawing that a dropped SVG picture carries, in a tab of its own, as a dropped draw.io file
 * opens. The door has said what there is to say.
 *
 * @returns how the opening ended; null also where it threw
 */
async function carriedDrawing(picture: File, lists: Lists): Promise<DrawioEnded> {
  let ended = null as DrawioEnded
  try {
    await inNewTab(async () => {
      ended = await showCarriedDrawing(picture, lists, { key: keyWord('Alt'), command: ADD_ARTWORK })
    })
  } catch (err) {
    console.error(`Could not open the drawing in ${picture.name}`, err)
  }
  return ended
}

/**
 * Takes the files of a drop: each is told by its first bytes, and the whole drop is planned from that. Of more
 * files than one drop adds the first are taken (`firstOfDrop`), and the last sentence says how many were left
 * out. A file of another diagram tool is read by the rule of dropImports.ts. One SVG picture that carries a
 * draw.io drawing, let go alone with Alt not held, opens as that drawing; in every other case it is the picture
 * that any SVG is. Several diagrams are opened each in a tab of its own (dropDiagrams.ts), and nothing is added
 * beside them. `client`: where they were let go.
 * `stands`: told when the first of them stands as a shape or was told why it does not. `lists`: the formats of
 * other diagram tools and the files that are never read.
 */
async function receive(dropped: File[], client: { x: number; y: number } | undefined, flat: boolean, stands: () => void = () => {}, lists: Lists = LISTS): Promise<void> {
  if (dropped.length === 0) return
  // One file is converted at a time, and nothing is added to a drawing that is about to leave the front.
  const reading = useConverting.getState().busy
  if (reading !== null) return notify(whileConverting(reading))
  const { first, rest } = firstOfDrop(dropped)
  const read = await Promise.all(first.map((file) => toldFile(file, lists)))
  const files = read.map(({ file }) => file)
  const told = new Map(read.flatMap(({ file, told }) => (told ? [[file, told] as const] : [])))
  const carried = !flat && dropped.length === 1 && told.get(files[0]) === 'svg-drawio' ? await carriedDrawing(files[0], lists) : null
  // Its drawing opened; or another file was being converted, and one sentence has said that nothing else is opened or added.
  if (carried === true || carried === 'busy') return
  // The reader refused its drawing: the picture is added, and the sentence of its shape says why the drawing inside was not opened.
  const inside = typeof carried === 'object' && carried !== null ? carried : undefined
  const factory = useUI.getState().appMode === 'factory'
  // A model among the first files may read a file past them as a part of itself: it is handed the whole drop.
  const options = { flat, traces: factory, told, beside: [...files, ...rest], lists }
  const among = await diagramsAmong(files, options, asksOfFile(lists))
  // Asked here, with nothing waited for between it and the first opening: two drops of one moment are told apart too.
  if (isOpeningDiagrams()) return notify(WHILE_OPENING)
  const isAmong = (file: File): boolean => among.diagrams.includes(file) || among.runs.includes(file)
  let kept: KeptInstead | null = null
  if (among.diagrams.length > 1) {
    kept = await openDiagrams(among, options.beside.filter((file) => !isAmong(file)).map(({ name }) => name), options)
    if (kept === null) return
    // None of them was opened and each is kept as a file: the drop goes on, and no reader is asked a second time.
    for (const file of among.diagrams) told.set(file, 'import-kept')
  }
  // Beside a recorded run the one diagram is the first that is planned: it opens, whichever of the two came first.
  const inTurn = among.diagrams.length === 1 && among.runs.length > 0 ? [...among.diagrams, ...files.filter((file) => file !== among.diagrams[0])] : files
  const plans = async (left: readonly File[]): Promise<DropPlan<File> | 'done'> => {
    const plan = planDrop(left, options)
    const next = factory ? await asRecordedRun(plan, told, lists) : plan
    if (next === 'done') return next
    // A file that only its type or its name call a diagram is asked of its text before it is opened. One that is
    // none is told so and the drop is planned anew: it is kept as a file, and what came with it is added.
    const none = await noDiagramsOf(left, options, textIsNoDiagram)
    for (const file of none) told.set(file, 'no-diagram')
    return none.length > 0 ? planDrop(left, options) : next
  }
  const taken = await takeImports(inTurn, options, plans, readImport)
  const imports = kept ? { ...taken, said: new Map([...taken.said, ...kept.said]), unkept: new Map([...taken.unkept, ...kept.unkept]) } : taken
  // A recorded run took the drop; or a file that is no plain text was not opened: it has said why, and nothing is kept or added.
  if (imports.plan === 'done' || imports.ended === 'refused') return
  const plan = withRest(withFileShapes(imports.plan, inTurn), rest)
  // One file of another 3D program is larger than the store takes: what to export is said once for all of them, at
  // the head of that error, so no file of the drop says it for itself: each goes on as a file that nothing told.
  const once = formsSaidOnce(plan, (file) => (imports.never.has(file) ? undefined : told.get(file)))
  const says = once.length > 0 ? new Map([...told].filter(([, word]) => !isOtherProgram(word))) : told
  let ended: Added | undefined
  // A file of another diagram tool that its reader opened has said so: what is left is to say what its diagram left out.
  if (plan.document && imports.ended !== 'opened') {
    const before = useDoc.getState().doc
    try {
      const diagram = plan.document
      await inNewTab(() => openFromFile(diagram))
    } catch (err) {
      console.error(`Could not open ${plan.document.name}`, err)
      notify(`${saidName(plan.document.name, 'That file')} could not be opened. ${reason(err)}`, 'error')
      return
    }
    // Opening says for itself whether it worked. When it did not, the diagram is still the one that was
    // there, and there is nothing to add about the other files.
    if (useDoc.getState().doc === before) return
  } else if (plan.pictures.length > 0) {
    const under = client && dropSpotAt(client.x, client.y)
    if (under) takeLayerOfPlace(under)
    // A layer that takes no shapes takes nothing of the drop: it says why itself, once, and that is all that is said.
    if (!layerForNewShapes()) return
    const drop = dropUnderWay(plan.pictures.length)
    ended = await addPictures(plan.pictures, client, flat, says, inside ? withInside(imports, files[0], inside) : imports, stands, drop).finally(drop.ends)
  }
  const note = skippedMessage(plan, (file) => saidFirst(imports.never.get(file), says.get(file)))
  // A refusal: said as an error, which stays until it is read.
  if (note) notify(once.length > 0 ? `${exportInstead(once)} ${note}` : note, 'error')
  // The files past the first: a diagram's sentence has counted them, and a model has read its parts among them.
  if (plan.document) return
  const left = rest.filter((file) => !ended?.inModels.has(file)).length
  const bound = leftOutMessage(left)
  // Esc ended the drop: that is its last word, of all the files that came. Else what the bound left out is a refusal.
  if (ended?.stopped) notify(stoppedMessage(ended.shapes, dropped.length))
  else if (bound) notify(bound, 'error')
}

/** Takes files chosen with the keys (Insert › From a file › Any file…) as a drop takes them; they land where new shapes land. */
export const takeChosenFiles = (files: File[], lists: Lists = LISTS): Promise<void> => receive(files, undefined, false, undefined, lists)

export interface FileDropProps {
  /** Any element of the overlay; the stage is found from it. */
  host: RefObject<HTMLElement | null>
  /** Told when files start and stop being held over the stage, so other hints can step aside. */
  onHeldChange?: (held: boolean) => void
}

export function FileDrop({ host, onHeldChange }: FileDropProps) {
  const [held, setHeld] = useState<Held | null>(null)
  const exporting = useUI((s) => s.exporting)
  const converting = useConverting((s) => s.bar !== null)
  const swapping = useUI((s) => s.diagramTransition !== null)
  // In the AI factory interface a held JSON file may be a recorded run: the hint says both.
  const factory = useUI((s) => s.appMode === 'factory')
  const isHeld = held !== null
  const offered = useOfferedShape()
  const offerPlace = useOfferPlace()

  useEffect(() => {
    onHeldChange?.(isHeld)
  }, [isHeld, onHeldChange])

  useEffect(() => {
    const stage = host.current && findStage(host.current)
    if (!stage) return

    // Enter and leave fire for every element the pointer crosses inside the stage; the stage itself has been
    // left only when they balance out.
    let depth = 0
    /** The types of the held files, as the browser last gave them. */
    let types: string[] = []
    const place = followHeldFiles()
    const clear = () => {
      depth = 0
      setHeld(null)
      place.stop()
    }

    const onEnter = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      e.preventDefault()
      depth += 1
      const files = Array.from(e.dataTransfer?.items ?? []).filter((i) => i.kind === 'file')
      types = files.map((i) => i.type)
      setHeld({ content: describeDrag(files, useUI.getState().appMode === 'factory'), count: files.length, types, flat: e.altKey })
      place.at(e.clientX, e.clientY, types)
    }
    const onOver = (e: DragEvent) => {
      if (!carriesFiles(e) || !e.dataTransfer) return
      // Without this the browser refuses the drop.
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      // Alt may be pressed or let go at any moment while the files are held; the hint says what it will do.
      const flat = e.altKey
      setHeld((held) => (held && held.flat !== flat ? { ...held, flat } : held))
      // Only where the frame is up: files that came over a message alone were never said to be held.
      if (depth > 0) place.at(e.clientX, e.clientY, types)
    }
    const onLeave = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) clear()
    }
    const onDrop = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      e.preventDefault()
      clear()
      // Nothing may change before a room (which was told why as the files came over the page), nor under a capture in progress.
      if (useUI.getState().presenting) return
      if (useUI.getState().exporting) return notify(WHILE_EXPORTING)
      const { files, folders } = droppedFiles(e.dataTransfer)
      if (folders > 0) notify(FOLDER)
      const point = { x: e.clientX, y: e.clientY }
      // The square stays where the files were let go until the first of them stands in it, or nothing of the drop does.
      const stands = keepDropSpot(point.x, point.y, files.map((file) => file.type))
      void receive(files, point, e.altKey, stands).finally(stands)
    }

    // A file let go anywhere else in the window would make the browser navigate to it, taking the diagram
    // with it. Nothing in the app wants that, so refuse such drops outright.
    const refuseOver = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      if (onMessage(e.target)) return onOver(e)
      // Enter and leave do not always pair up (an element that goes away under the pointer never reports
      // the leave), so where the pointer really is has the last word on whether the hint shows.
      if (depth > 0 && !(e.target instanceof Node && stage.contains(e.target))) clear()
      if (e.defaultPrevented || !e.dataTransfer || takesFiles(e.target)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'none'
    }
    const refuseDrop = (e: DragEvent) => {
      if (onMessage(e.target)) return onDrop(e)
      // A drop on the stage was the stage's to take: it has put the frame away, and keeps the square for what was let go.
      if (!(e.target instanceof Node && stage.contains(e.target))) clear()
      if (e.defaultPrevented || !carriesFiles(e) || takesFiles(e.target)) return
      e.preventDefault()
      // While presenting the room was told already why nothing is added.
      if (!useUI.getState().presenting) notify(BESIDE_STAGE)
    }
    // While presenting the stage hears nothing of files: src/commands/presentPointer.ts takes them on the window
    // first, with the cursor that says no, and a browser then lets nothing go. So a room is told why as the files
    // come over the page (once: the same sentence is not said while it stands), and where they are let go.
    const whilePresenting = (e: DragEvent) => {
      if (useUI.getState().presenting && carriesFiles(e)) notify(`${WHILE_PRESENTING}.`)
    }
    // Dragged back out of the window altogether. Judged by position: not every browser says where a drag went.
    const onLeaveWindow = (e: DragEvent) => {
      const outside = e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight
      if (outside) clear()
    }
    // Escape ends a drag from a folder, and a browser then says that the files left; where it hands the key over instead, the key says so.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clear()
    }

    stage.addEventListener('dragenter', onEnter)
    stage.addEventListener('dragover', onOver)
    stage.addEventListener('dragleave', onLeave)
    stage.addEventListener('drop', onDrop)
    window.addEventListener('dragover', refuseOver)
    window.addEventListener('drop', refuseDrop)
    window.addEventListener('dragleave', onLeaveWindow)
    window.addEventListener('dragenter', whilePresenting, true)
    window.addEventListener('drop', whilePresenting, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      place.stop()
      stage.removeEventListener('dragenter', onEnter)
      stage.removeEventListener('dragover', onOver)
      stage.removeEventListener('dragleave', onLeave)
      stage.removeEventListener('drop', onDrop)
      window.removeEventListener('dragover', refuseOver)
      window.removeEventListener('drop', refuseDrop)
      window.removeEventListener('dragleave', onLeaveWindow)
    window.removeEventListener('dragenter', whilePresenting, true)
    window.removeEventListener('drop', whilePresenting, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [host])

  // The stage still takes the drop while one diagram is swapped for another; only the frame steps aside.
  if (exporting) return null
  // A file that is held meanwhile gets no hint: it would not be taken.
  if (converting) return <ConvertingBar />
  if (held && !swapping) {
    return (
      <div className="so-drop" role="status" data-testid="drop-hint">
        <span className="so-drop__note">{dragHint(held.content, held.count, held.flat, factory, held.types)}</span>
      </div>
    )
  }
  if (held || offered === null) return null
  return (
    <div className="so-drop-offer" data-place={offerPlace} role="group" aria-label={AS_PICTURE} data-testid="drop-offer">
      <span role="status">{notAsDrawn(offered)}</span>
      <Button size="sm" onClick={() => void addAsPictureInstead()} data-testid="drop-as-picture">
        {AS_PICTURE}
      </Button>
    </div>
  )
}
