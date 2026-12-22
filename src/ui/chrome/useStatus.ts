import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { isHoldingSelection, onHoldChanged } from '../../commands/hold'
import { shapeToJoin } from '../../commands/place'
import { IS_MAC, onCommandsChanged, shortcutLabel } from '../../commands/registry'
import { connectorLook, stationLook, useRun, waitCard } from '../../factory'
import type { RunState } from '../../factory'
import { canEnter, isInsideSubDiagram, openDiagramName } from '../../model/diagrams'
import { homeLoopsOf } from '../../model/homeLoop'
import { roomThatShows } from '../../model/layerRoom'
import { isStickyNote } from '../../model/noteDoc'
import type { ArchDocument, ID } from '../../model/types'
import { frameCorner, handleFamily, useHandleState } from '../../scene/handles/handleStore'
import { homeLoopShapedByHand } from '../../geometry/homeLoopShape'
import { LOOP_POINT, pickedLoopPoints } from '../../scene/handles/loopPoints'
import { BAND_BOW, bandStopSaid, useBandBowInHand, useBandDotInSight } from '../../scene/handles/bandBow'
import { LOOP_WIDTH } from '../../scene/handles/loopWidth'
import { dropBarSentence, useDropInto } from '../../scene/dropInto/offer'
import { acrossBarSentence, useAcrossSays } from '../../scene/layerAcross/acrossSays'
import { besideTakes } from '../../scene/layerAcross/besideAtRest'
import { useVisuals } from '../../scene/interaction/visuals'
import { carryBarSentence, useLayerCarry } from '../../scene/layerCarry/carry'
import { useSideBeyond } from '../../scene/layerSize/sideBeyond'
import { staysArmed, useDotsWords } from '../../scene/interaction'
import { cutIn } from '../../scene/stage/sheets/layerCut'
import { laidHomeLoops } from '../../sim/loopsPlay'
import { useDoc } from '../../store/docStore'
import { useShapesShown } from '../../store/selectors'
import { useLeanInUse } from '../../store/shellChoice'
import { hiddenByPerson, useUI } from '../../store/uiStore'
import { playheadWords } from '../factory/readout'
import { isFileShape } from '../fileShape/fileShape'
import { useGestures } from '../settings/choices'
import { useScroll } from '../settings/scrollChoices'
import { useSheetFit } from '../settings/sheetFitChoices'
import { factoryViewParts, onFactoryViewsChanged } from '../factory/slots'
import { useGroupHeld } from '../groups/heldNow'
import { useBendsAsideVoice } from '../connectors/handling/shownBends'
import { useInsideHint, useRimDragHint } from '../inside/useInsideHint'
import { dialogStands, inFloatingLayer } from '../kit/focus'
import { useTicks } from '../layers/ticks'
import { useFromTheFirstNotice, useMovedInEveryPhaseNotice, useRunOfAllVoice } from '../phases/statusVoice'
import { connectorsThere } from '../phases/there'
import { useWatchHint } from '../runWatch/useWatchHint'
import { shapeName } from '../wrap/words'
import { useFirstTakesLoop, useZoneAimedAt } from './connectionStart'
import { contextHint, startsDrawing, statusHint } from './hints'
import type { ConnectorHandle, HintContext } from './hints'
import { keyNames } from './keyNames'
import { noticeWith, useNoRoomNotice } from '../stageRoom/noRoomNotice'
import { liveNoticeDrawn, liveNoticeIsUp, liveNoticeText, onLiveNotice } from './liveNotice'
import { pickedDotStands, sankeyPickNow } from './sankeyPicked'
import { raisedOf } from './statusText'
import type { Counts, Raised } from './statusText'
import { paletteKeyLabel } from './usePaletteChord'
import { waitVoice } from './waitHint'
import type { WaitStage, WaitVoice } from './waitHint'

/**
 * Store wiring for the status bar. Each selector returns a primitive, so the bar re-renders when what it says
 * changes and not on every frame of a drag.
 */

/** Number of own keys without building the key array (this runs on every document change). */
function size(record: Record<string, unknown>): number {
  let n = 0
  for (const _ in record) n++
  return n
}

/**
 * True when there are selected shapes and every one of them is locked. (Only the shape's own lock counts: the
 * hint points at Edit > Lock, and shapes on a locked layer cannot be selected with the pointer in the first place.)
 */
function allLocked(doc: ArchDocument, nodeIds: readonly ID[]): boolean {
  return nodeIds.length > 0 && nodeIds.every((id) => doc.nodes[id]?.locked === true)
}

/**
 * Whether the selected shapes are told that a drag onto the sheet beside takes them to that layer: `besideTakes`,
 * which asks what the drag asks as it begins. Only for a selection at rest (`atRest`): a held move changes the
 * drawing at every step and has a sentence of its own. The drag reads more than the drawing, so the answer is of
 * the drawing, the phase in hand, the layers in focus, the ghosts of the dive, what show only left on the stage and
 * what a sheet fits: it is asked once for those and again when one of them is another.
 */
function useBesideTakes(nodeIds: readonly ID[], atRest: boolean): boolean {
  const focus = useUI((s) => s.focusLayerIds)
  const ghosts = useUI((s) => s.ghostLayerIds)
  const shown = useUI((s) => s.shownNodeIds)
  const fit = useSheetFit()
  const asked = useRef<{ of: readonly unknown[]; answer: boolean } | null>(null)
  return useDoc((s) => {
    if (!atRest || nodeIds.length === 0) return false
    const of = [s.doc, s.phaseForNew, nodeIds, focus, ghosts, shown, fit]
    if (!asked.current || of.some((part, nth) => part !== asked.current?.of[nth])) asked.current = { of, answer: besideTakes(s.doc, nodeIds) }
    return asked.current.answer
  })
}

/** The names of the two shapes of the picked loop, or null where no loop of the open diagram is picked. */
function pickedLoopNames(doc: ArchDocument, id: ID | null): { home: string; end: string } | null {
  const picked = id === null ? undefined : homeLoopsOf(doc).find((one) => one.id === id)
  return picked ? { home: doc.nodes[picked.home].label, end: doc.nodes[picked.end].label } : null
}

/**
 * While "show only" is on (ARCHITECTURE.md section 4.17): how many shapes of the diagram on the stage are
 * shown. Null while everything is.
 *
 * And null while a story holds the set (docs/design/ai-factory-spec.md, 6.6): its steps bring the factory onto
 * the stage part by part, which is the telling and not something the person asked for. Esc does not give that
 * set up (6.2), so the bar neither says "Showing only…" nor counts what is shown: it reads as it does with
 * everything on the stage.
 */
export function useShownCount(): number | null {
  const shownIds = useUI((s) => (s.shownBy === 'person' ? s.shownNodeIds : null))
  return useDoc((s) => (shownIds ? shownIds.reduce((n, id) => (s.doc.nodes[id] ? n + 1 : n), 0) : null))
}

export function useCounts(): Counts {
  // With a phase holding the stage the two counts are of what is there as of it, as the stage draws it (src/ui/phases/there.ts).
  const holds = useUI((s) => s.phaseHolds)
  const nodes = useDoc((s) => (holds ? holds.shapes.length : size(s.doc.nodes)))
  const edges = useDoc((s) => (holds ? connectorsThere(s.doc, holds) : size(s.doc.edges)))
  const selectedNodes = useUI((s) => s.selection.nodeIds.length)
  const selectedEdges = useUI((s) => s.selection.edgeIds.length)
  const shownNodes = useShownCount()
  return { nodes, edges, selectedNodes, selectedEdges, shownNodes }
}

/**
 * Where the run on the stage has got to: "Mon 09:42, 42 min in" while it goes by time, "Step 4 of 14" while it
 * goes by steps. The very words the playback bar prints (the factory shell's `playheadWords`), so the two never
 * read differently. Null in the Basic interface, and in AI factory until there is a run on the stage.
 *
 * The playhead is published ten times a second while a run plays; this changes only when the words do.
 */
export function usePlayhead(): string | null {
  const factory = useUI((s) => s.appMode === 'factory')
  const words = useRun(playheadWords)
  return factory ? words : null
}

/** True where the person hid one of the layers that are hidden on this page themselves: what says that layers are hidden then does not say who hid them. */
export const asideByPerson = (ui: Parameters<typeof hiddenByPerson>[0]): boolean => hiddenByPerson(ui).length > 0

/** The names of the layers that are hidden on this page (`useUI.asideLayerIds`), in the layers' order; empty while none is. */
export function useAsideNames(): string[] {
  const asideLayerIds = useUI((s) => s.asideLayerIds)
  const layers = useDoc((s) => s.doc.layers)
  return useMemo(() => layers.filter((layer) => asideLayerIds.includes(layer.id)).map((layer) => layer.name), [asideLayerIds, layers])
}

/** The layers that stand higher in the 3D view by room of their own that shows, bottom to top; empty while none does. */
export function useRaised(): Raised[] {
  const layers = useDoc((s) => s.doc.layers)
  const room = useDoc((s) => roomThatShows(s.doc))
  return useMemo(() => raisedOf(layers, room), [layers, room])
}

/** How many layers are in focus; 0 while focus is off. */
export function useFocusCount(): number {
  return useUI((s) => s.focusLayerIds.length)
}

/**
 * Which of a connector's handles the pointer went down on: an end, or a bend of the route (one that is there,
 * or the dot in the middle of a leg that makes one). The handles module names its handles `family:part`
 * (`end:target`, `waypoint:2`, `mid:0`), and `line` for a press on the line that bends nothing; every other
 * family is a shape's handle and is no business of this.
 */
export function connectorHandle(pressed: string | null): ConnectorHandle | null {
  const family = handleFamily(pressed)
  if (family === 'end') return 'end'
  if (family === 'line') return 'still'
  return family === 'waypoint' || family === 'mid' ? 'bend' : null
}

function onDrawingOrHandsChanged(listener: () => void): () => void {
  const stops = [useUI.subscribe(listener), useDoc.subscribe(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/** The name of the shape that Enter would join the armed one to; null where Enter drops it on its own. */
function joinedName(): string | null {
  const shape = shapeToJoin()
  return shape ? shapeName(shape) : null
}

/**
 * `joinedName`, asked again whenever the drawing or what the hands hold changes: the rule is the commands'
 * (`shapeToJoin`, commands/place.ts), so the bar says what Enter will do and nothing is decided here.
 */
function useJoinedName(): string | null {
  return useSyncExternalStore(onDrawingOrHandsChanged, joinedName)
}

/** What the pointer and the keys are doing right now, for the hint (see `hints.ts`). */
function useHintContext(): HintContext {
  const tool = useUI((s) => s.tool)
  const gesture = useUI((s) => s.gesture)
  const viewMode = useUI((s) => s.viewMode)
  const editing = useUI((s) => s.editing !== null)
  const typingAmount = useUI((s) => s.editing?.type === 'amount')
  const placing = useUI((s) => s.placing)
  const selection = useUI((s) => s.selection)
  // A layer that is moved by its name is the layer in hand for as long as the drag lasts.
  const movedLayerId = useUI((s) => (s.gesture === 'layerMove' ? s.activeLayerId : null))
  const layerInHand = useDoc((s) => (movedLayerId === null ? undefined : s.doc.layers.find((layer) => layer.id === movedLayerId)?.name))
  const ticked = useTicks((s) => s.ids.length)
  // The handle stays pressed for the whole drag, so this is known before the gesture is and until after it.
  const handle = useHandleState((s) => connectorHandle(s.pressed))
  // A corner of the frame of a group in hand, and whether its shapes have stopped at their least size.
  const corner = useHandleState(frameCorner)
  const sideBeyond = useSideBeyond((s) => s.beyond)
  // A square of a picked loop in hand: it reports a resize, as the handles of a shape do.
  const loopWidth = useHandleState((s) => handleFamily(s.pressed) === LOOP_WIDTH)
  // The dot of a picked band of a Sankey in hand: it reports a resize too; and the words of its plate where the band has stopped.
  const bandDot = useHandleState((s) => handleFamily(s.pressed) === BAND_BOW)
  const bandStop = useBandBowInHand((s) => bandStopSaid(s.said))
  // A point of a picked loop in hand: it reports a move, as the handles of a connector do.
  const loopPoint = useHandleState((s) => handleFamily(s.pressed) === LOOP_POINT)
  // The points of the picked loop and which of them is in hand: the keys are its own. Counted anew when the hand
  // takes another point and when the drawing changes.
  useHandleState((s) => s.loopPointInHand)
  const loopPoints = useDoc(useShallow(pickedLoopPoints))
  const layerCarry = useLayerCarry(carryBarSentence)
  const dropInto = useDropInto(dropBarSentence)
  const layerAcross = useAcrossSays(acrossBarSentence)
  // A zone cannot be connected to itself: where a connection starts from one, the Connect tool's hint promises no such connector.
  const firstTakesLoop = useFirstTakesLoop()
  const pulledOntoZone = useZoneAimedAt()
  const total = useDoc((s) => size(s.doc.nodes))
  // What "Showing only 2 of 5" is counted against while a phase holds the stage: the shapes that are there as of it.
  const there = useUI((s) => s.phaseHolds?.shapes.length)
  const shown = useShownCount()
  const inside = useDoc((s) => (isInsideSubDiagram(s.doc) ? openDiagramName(s.doc) : null))
  // The cut, held or pinned: only one layer and the layers beneath it are on the stage.
  const layerCutId = useUI((s) => s.layerCutId)
  const layerCutHeldId = useUI((s) => s.layerCutHeldId)
  const layers = useDoc((s) => s.doc.layers)
  const cut = useMemo(() => cutIn({ layerCutId, layerCutHeldId }, { layers }), [layerCutId, layerCutHeldId, layers])
  // Layers hidden on this page, by name: the bar's sentence says so while nothing is selected (its corner says it always).
  const aside = useAsideNames()
  const asidePerson = useUI(asideByPerson)

  // The picked loop by the names of its two shapes: the bar says it as it says a selection.
  const pickedHomeLoopId = useUI((s) => s.pickedHomeLoopId)
  const homeLoop = useDoc(useShallow((s) => pickedLoopNames(s.doc, pickedHomeLoopId)))
  // The picked loop is one that a hand can bend: in the 2D view, where it takes a width by hand.
  const shapesShown = useShapesShown()
  const loopBends = useDoc((s) => {
    const laid = viewMode === '2d' && pickedHomeLoopId ? laidHomeLoops(s.doc, shapesShown).get(pickedHomeLoopId) : undefined
    return laid !== undefined && homeLoopShapedByHand(s.doc, laid)
  })
  // The loop that is being drawn out of a shape: the bar says what a release would do where the pointer is.
  const draftHomeId = useVisuals((s) => s.homeLoopDraft?.homeId)
  const draftOver = useVisuals(useShallow((s) => s.homeLoopDraft?.over ?? null))
  const draftOverEmpty = useVisuals((s) => s.homeLoopDraft?.overEmpty === true)
  const draftRoom = useVisuals(useShallow((s) => s.homeLoopDraft?.room ?? null))
  // The end of a picked loop that is carried by its handle: the same ghost, said in its own words.
  const draftCarried = useVisuals((s) => s.homeLoopDraft?.carried?.end)
  const draftHome = useDoc((s) => (draftHomeId === undefined ? undefined : (s.doc.nodes[draftHomeId]?.label ?? '')))
  const draftEnd = useDoc((s) => (draftOver ? (s.doc.nodes[draftOver.endId]?.label ?? '') : null))
  const homeLoopDraft = useMemo(
    () => (draftHome === undefined ? null : { home: draftHome, over: draftOver && draftEnd !== null ? { end: draftEnd, why: draftOver.why } : null, overEmpty: draftOverEmpty, ...(draftRoom && { room: draftRoom }), ...(draftCarried && { carried: draftCarried }) }),
    [draftHome, draftOver, draftEnd, draftOverEmpty, draftRoom, draftCarried],
  )

  const nodes = selection.nodeIds.length
  const edges = selection.edgeIds.length
  const only = nodes === 1 && edges === 0 ? selection.nodeIds[0] : null
  const onlyKind = useDoc((s) => (only ? s.doc.nodes[only]?.kind : undefined))
  const locked = useDoc((s) => allLocked(s.doc, selection.nodeIds))
  // A shape's own handle sets no gesture: while one is pressed the selection is not at rest either.
  const handleHeld = useHandleState((s) => s.pressed !== null)
  const takenBeside = useBesideTakes(selection.nodeIds, viewMode === '3d' && gesture === null && !handleHeld)
  const group = useGroupHeld()
  const hasDiagram = useDoc((s) => only !== null && canEnter(s.doc, only))
  const givesFile = useDoc((s) => {
    const node = only === null ? undefined : s.doc.nodes[only]
    return node !== undefined && isFileShape(s.doc, node) && !node.explodesTo
  })
  const stickyNote = useDoc((s) => {
    const node = only === null ? undefined : s.doc.nodes[only]
    return node !== undefined && isStickyNote(node)
  })
  // Adding to the selection from the keyboard is a mode the commands module keeps; it says when it changes.
  const adding = useSyncExternalStore(onHoldChanged, isHoldingSelection)
  const joinsAfter = useJoinedName()
  const gestures = useGestures()
  const scroll = useScroll()

  return {
    tool,
    gesture,
    viewMode,
    editing,
    typingAmount,
    placing,
    // Asked at each render: the interaction module marks the spec as the store takes it, before this runs.
    staysArmed: staysArmed(placing),
    joinsAfter,
    selection: { nodes, edges, onlyKind, locked, besideTakes: takenBeside, hasDiagram, givesFile, stickyNote, group },
    empty: total === 0,
    inside,
    showing: shown === null ? null : { shown, total: there ?? total },
    aside,
    asideByPerson: asidePerson,
    cut,
    handle,
    frameCorner: corner,
    sideBeyond,
    loopWidth,
    bandBow: bandDot ? { held: bandStop } : null,
    loopPoint,
    loopPoints,
    loopBends,
    layerCarry,
    dropInto,
    layerAcross,
    firstTakesLoop,
    pulledOntoZone,
    adding,
    // Read from the registry, so the bar names the same keys as the menus and the cheat sheet.
    commandKeys: { open: shortcutLabel('diagram.open'), add: shortcutLabel('select.add'), rename: shortcutLabel('edit.text'), showAll: shortcutLabel('view.showAll'), delete: shortcutLabel('edit.delete'), merge: shortcutLabel('layer.merge') },
    homeLoop,
    homeLoopDraft,
    gestures,
    scroll,
    layerInHand,
    ticked,
    keys: keyNames(IS_MAC),
  }
}

/** The hint for what the pointer does right now (see `hints.ts`): the whole of it in Basic. */
export function useContextHint(): string {
  return contextHint(useHintContext())
}

/**
 * What the element that has the keyboard says its keys do: the text of `data-status-hint` on it or on the
 * nearest element it is inside (a view's dock says there what Enter and the arrows do on its rows). Null when
 * the keyboard is nowhere that says, and for an attribute left empty.
 */
export function focusHint(active: Element | null): string | null {
  const text = active?.closest('[data-status-hint]')?.getAttribute('data-status-hint')
  return text?.trim() ? text : null
}

function onFocusMoved(listener: () => void): () => void {
  document.addEventListener('focusin', listener)
  document.addEventListener('focusout', listener)
  return () => {
    document.removeEventListener('focusin', listener)
    document.removeEventListener('focusout', listener)
  }
}

/** `focusHint` for the element that has the keyboard now, read again whenever the keyboard moves. */
function useFocusHint(): string | null {
  return useSyncExternalStore(onFocusMoved, () => focusHint(document.activeElement))
}

/**
 * What the open view says a person can do next (`FactoryViewParts.hint`): a sentence, or a function that gives
 * one or null. Null in Basic, for a view that registered none, for an empty answer, and for a function that
 * throws: a view's mistake must not take the status bar down.
 */
export function viewHint(): string | null {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return null
  const hint = factoryViewParts(ui.factoryView).hint
  try {
    const sentence = typeof hint === 'function' ? hint() : hint
    return typeof sentence === 'string' && sentence.trim() ? sentence : null
  } catch {
    return null
  }
}

/**
 * True when nothing but the playhead's time differs between two states of the run store. It publishes the
 * time ten times a second while a scenario plays, and that alone is no reason to ask a view for its hint again.
 */
function onlyTheTimeMoved(now: RunState, before: RunState): boolean {
  const a = now as unknown as Record<string, unknown>
  const b = before as unknown as Record<string, unknown>
  for (const key in a) if (key !== 'time' && a[key] !== b[key]) return false
  return true
}

/**
 * How often a view's hint is asked again with nothing else to say that it changed, in milliseconds. Twice a
 * second: a sentence that is out of date is put right before it has been read, and asking costs one call of
 * the view's function (the bar draws again only when the sentence differs).
 */
export const ASK_AGAIN_MS = 500

/**
 * When a view's hint may have changed: the document, the selection, the scenario in hand, the open view and the
 * interface (all of `useUI` and `useDoc`), the run, what a view registered, where the keyboard is, and the
 * commands (a hint names their keys). A view also keeps a store of its own, which the chrome does not know:
 * most of what changes it began with a key or a press, so the hint is asked again as each of those ends. The
 * rest began with neither (the agent starts a recording, a timer of the view runs out), and a view has no way
 * to say so: for that the hint is asked again every `ASK_AGAIN_MS` as well.
 */
function onViewHintMayChange(listener: () => void): () => void {
  const stops = [
    useDoc.subscribe(listener),
    useUI.subscribe(listener),
    useRun.subscribe((now, before) => {
      if (!onlyTheTimeMoved(now, before)) listener()
    }),
    onFactoryViewsChanged(listener),
    onCommandsChanged(listener),
    onFocusMoved(listener),
  ]
  // After the key or the press has been handled, so what it changed is there to be read.
  const later = (): void => void window.setTimeout(listener, 0)
  window.addEventListener('keyup', later)
  window.addEventListener('pointerup', later)
  const beat = window.setInterval(listener, ASK_AGAIN_MS)
  return () => {
    for (const stop of stops) stop()
    window.removeEventListener('keyup', later)
    window.removeEventListener('pointerup', later)
    window.clearInterval(beat)
  }
}

/**
 * `viewHint`, asked again when it may have changed. The bar draws again only when the sentence differs.
 *
 * Asked once for each of those moments and kept, not at every render: a view's function is not the chrome's to
 * trust, and one that answers differently each time it is called must cost a redraw, not the bar.
 */
function useViewHint(): string | null {
  const [sentence, setSentence] = useState(viewHint)
  useEffect(() => {
    const ask = (): void => setSentence(viewHint())
    // What was registered or opened between the first drawing and this.
    ask()
    return onViewHintMayChange(ask)
  }, [])
  return sentence
}

/** The stage's own answers about what work waits for, as `waitVoice` asks them (src/factory/stage.ts). */
const STAGE: WaitStage = {
  sign: (node) => stationLook(node).wait,
  tied: (edge) => connectorLook(edge).tie !== undefined,
  card: waitCard,
}

/**
 * What the bar and the live region say of what work waits for right now (`waitHint.ts`): the sentence of the
 * selected shape that carries a sign, or of the step that rests in Build. Null in Basic, with the signs off,
 * with no run on the stage, where nothing waits, and when the stage's answer throws: its mistake must not take
 * the status bar down.
 */
export function waitVoiceNow(): WaitVoice | null {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || !ui.waits || useRun.getState().run === null) return null
  try {
    return waitVoice(
      { factory: true, view: ui.factoryView, waits: ui.waits, run: true, selection: ui.selection, shapes: Object.keys(useDoc.getState().doc.nodes) },
      STAGE,
    )
  } catch {
    return null
  }
}

/**
 * The sentence of `waitVoiceNow`, asked again whenever a view's hint is: the selection, the run and the step in
 * hand say when it may have changed, and twice a second catches the rest (a load that plays changes its counts
 * with no store saying so, and a sign shows when a step's glide is over). The bar draws again only when the
 * sentence differs.
 */
function useWaitHint(): string | null {
  const [sentence, setSentence] = useState(() => waitVoiceNow()?.sentence ?? null)
  useEffect(() => {
    const ask = (): void => setSentence(waitVoiceNow()?.sentence ?? null)
    ask()
    return onViewHintMayChange(ask)
  }, [])
  return sentence
}

/** The sentence about live events while it is up (`liveNotice.ts`): once in a session, for six seconds. */
function useLiveNotice(): string | null {
  const up = useSyncExternalStore(onLiveNotice, liveNoticeIsUp)
  // Its six seconds count from when the bar has drawn it, not from when the event came.
  useEffect(() => {
    if (up) liveNoticeDrawn()
  }, [up])
  return up ? liveNoticeText(shortcutLabel('factory.interface.basic')) : null
}

/** True while a window is open over the stage: a dialog stands, or the keyboard is in a menu, a list or a popover. */
function windowOpen(): boolean {
  const active = document.activeElement
  return dialogStands() || (active !== null && inFloatingLayer(active))
}

/**
 * The dots' voice of the bar (`useDotsWords`). It is of the stage at rest: while a
 * run plays and while a window is open the bar is to the letter what it was. A bar that `teaches` also says how
 * a connector is pulled out of a dot.
 */
function useDotsVoice(teaches: boolean): string | null {
  const dots = useDotsWords(teaches)
  const playing = useRun((s) => s.playing)
  const open = useSyncExternalStore(onFocusMoved, windowOpen)
  return playing || open ? null : dots
}

/**
 * What the picked band, bar or whole Sankey carries (./sankeyPicked.ts). Read again when the selection or the
 * drawing changes, when a hand lets go and when the stage or the camera takes the dot of a picked band away or
 * brings it back (once as it turns, not at every step of a zoom); the reader answers from memory while all stand.
 */
function useSankeyVoice(): string | null {
  useUI((s) => s.selection)
  useUI((s) => s.gesture === null)
  useUI(() => pickedDotStands())
  useBandDotInSight((s) => s.seen)
  return useDoc(() => sankeyPickNow())
}

/**
 * The sentence at the left of the status bar. In Basic it is what the pointer and the keys do, as it always
 * was, and one voice more: that zooming in brings the dots a shape holds back, once the pointer has rested on
 * such a shape with nothing selected, and nowhere else; what a picked band, bar or whole Sankey carries, in both
 * interfaces; and while the simple UI (UI-v2) is in use, what the keys
 * do where the keyboard is: its own lists (the layers at the foot, "Said earlier") stand over a plain diagram
 * too. In the AI factory interface the open view, a dock that has the keyboard, the live
 * feed and what work waits for where the person is speak there too, in the order of `statusHint`
 * (docs/design/ai-factory-spec.md, 2.2).
 */
export function useStatusHint(): string {
  const ctx = useHintContext()
  const factory = useUI((s) => s.appMode === 'factory')
  const lean = useLeanInUse()
  // Both are asked in every drawing. The sentence of no room for a selection's tools is of both interfaces.
  const live = useLiveNotice()
  const noRoom = useNoRoomNotice()
  // After them, each said once (src/ui/phases/statusVoice.ts): which phase a shape drawn where the stage shows every phase is of, and that a move made with a later phase in hand is of every phase.
  const fromTheFirst = useFromTheFirstNotice()
  const movedInEveryPhase = useMovedInEveryPhaseNotice()
  const notice = noticeWith(live, noRoom) ?? fromTheFirst ?? movedInEveryPhase
  const focus = useFocusHint()
  const view = useViewHint()
  const phases = useRunOfAllVoice()
  const wait = useWaitHint()
  const inside = useInsideHint()
  const bendsAside = useBendsAsideVoice()
  const drag = useRimDragHint()
  const watch = useWatchHint()
  const viewRests = view === startsDrawing(paletteKeyLabel())
  // Build's sentence of rest alone gives way to how a connector is pulled: Basic's bar and the other views hear of held-back dots only.
  const dots = useDotsVoice(factory && viewRests)
  const sankey = useSankeyVoice()
  const basic = lean ? { notice: noRoom, dots, drag, bendsAside, sankey, focus } : { notice: noRoom, dots, drag, bendsAside, sankey }
  return statusHint(ctx, factory ? { notice, focus, wait, bendsAside, inside, sankey, dots, watch, view, phases, viewRests, drag } : basic)
}
