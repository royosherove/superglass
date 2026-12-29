import { create } from 'zustand'
import { saveTake, stopTake, useTake } from '../../record/takeSession'
import { useUI } from '../../store/uiStore'
import { SAVING } from '../../ui/record/recordWords'
import type { PixelSize } from '../capture'
import { FORMAT_NAME } from '../filmLimits'
import type { ExportFormat } from '../index'
import { planTakeFilm, TAKE_KINDS, takeRefused } from '../recording'
import type { TakeFilmChoice, TakeFilmSize } from '../recording'
import type { VideoFormat } from '../video'
import { useExportRun } from './run'
import { clipLength, useExportSettings } from './settings'
import { takeHasCube, takeHasGrid, takeHasHoverShown, takeHasHoverTools, takeHasSelected, takeHasSheetInHand, takeHasTools, takeHoldsCommand, takeHoldsPhase, takeHoldsPointer, takeHoldsWords } from './takeTicks'

/**
 * "The recording" in the Export window: the take of Record that is held, as a film (../recording.ts). The entry
 * is the window's own and stands on the switch only while a take is held on the drawing on the stage. On it the
 * list is the kinds of film, one at a time, and the options are its size and four ticks: Hover, for a take in which
 * a shape or a connector was under the pointer or a loop lit up, on until a person turns it off; and three that are
 * off until a person turns them on: Pointer, for a take that holds where the pointer went; under it Grid, for a take whose drawing
 * showed its grid; and under that the tick of the labels, for a take in which a phase held the stage or a
 * command was chosen: Phase name, Commands, or Phase name and commands. A tick is offered only for what a film
 * of the take can show, and the words under the ticks say what the video holds and why a tick is missing.
 *
 * The kind and the size are the window's until the press that saves: that press keeps them and the ticks that
 * are offered in the browser with the other choices of the window (`recording` of settings.ts), and the next
 * window opens on them. A tick is kept there the moment it is turned (`keepTick`): the next window opens on it
 * also where this one closed without a saving, and a look at the take shows its marks by the tick Pointer and
 * the tick of the labels (src/ui/record/LookMarks.tsx).
 * Until a kind is picked the window is on the kept one where it can be made, else on the first that can.
 *
 * The film is the one export that runs (./run.ts): the window draws its bar and its Cancel as for every export.
 */

interface RecordingEntry {
  /** The window is on the take. */
  inHand: boolean
  /** The kind picked in this window; null until one is. */
  kind: VideoFormat | null
  /** The size picked in this window; null until one is. */
  size: TakeFilmSize | null
  /** Whether the film shows what the pointer did, as the tick Hover stands in this window; null until it is turned. The browser keeps it as it is turned. */
  hover: boolean | null
  /** Whether the film shows the pointer, as ticked in this window; null until it is. The browser keeps it as it is turned. */
  pointer: boolean | null
  /** Whether the film shows the tools that lie in the canvas, as the tick Grid stands in this window; null until it is turned. The browser keeps it as it is turned. */
  canvasTools: boolean | null
  /** Whether the film writes labels, as the tick of the labels stands in this window; null until it is turned. The browser keeps it as it is turned. */
  labels: boolean | null
  take: () => void
  letGo: () => void
  /** A row of the list is taken in hand: a kind of film, and nothing where the format is none. */
  pick: (format: ExportFormat) => void
  setSize: (size: TakeFilmSize) => void
  setHover: (hover: boolean) => void
  setPointer: (pointer: boolean) => void
  setCanvasTools: (canvasTools: boolean) => void
  setLabels: (labels: boolean) => void
  /** The window closed: it is on nothing and nothing is picked. */
  rest: () => void
}

const AT_REST = { inHand: false, kind: null, size: null, hover: null, pointer: null, canvasTools: null, labels: null } as const

/** How each tick stands until a person turns it. */
const AT_FIRST = { hover: true, pointer: false, canvasTools: false, labels: false } as const
type Tick = keyof typeof AT_FIRST

/** A tick in the form in which the browser keeps it: left out where it stands as at first, else by its word. */
const asKept = (tick: Tick, on: boolean): Partial<Record<Tick, boolean>> => ({ [tick]: on === AT_FIRST[tick] ? undefined : on })

/** The browser keeps a tick as it was turned, in the form of a saving. */
function keepTick(tick: Tick, on: boolean): void {
  const settings = useExportSettings.getState()
  settings.keepRecording({ ...settings.recording, ...asKept(tick, on) })
}

export const useRecordingEntry = create<RecordingEntry>()((set) => ({
  ...AT_REST,
  take: () => set({ inHand: true }),
  letGo: () => set({ inHand: false }),
  pick: (format) => set((s) => ({ kind: TAKE_KINDS.find((kind) => kind === format) ?? s.kind })),
  setSize: (size) => set({ size }),
  setHover: (hover) => (keepTick('hover', hover), set({ hover })),
  setPointer: (pointer) => (keepTick('pointer', pointer), set({ pointer })),
  setCanvasTools: (canvasTools) => (keepTick('canvasTools', canvasTools), set({ canvasTools })),
  setLabels: (labels) => (keepTick('labels', labels), set({ labels })),
  rest: () => set(AT_REST),
}))

/** The Export window opens on the take. */
export function openOnRecording(): void {
  useRecordingEntry.getState().take()
  useUI.getState().openDialog('export')
}

/** Whether the Export window stands. */
const windowStands = (): boolean => useUI.getState().dialog === 'export'

/**
 * Export on "The recording": the film of the take in hand is made as the export that runs, so the window says
 * how far it is and its Cancel stops it. Nothing where another export runs. The film is the window's: it ends
 * when the window goes in its middle, the window closes when the file is handed to the browser, and why a film
 * could not be made is said in the window (beside it, where the window has gone). The film shows what the pointer
 * did (the highlight, the lit loop, the card and the moving dots) and the pointer itself, each
 * where the take holds it and its tick is on, and the tools of the canvas (the grid where the drawing of the
 * take showed one, the outline and the handles of what the take held selected, the handles of its picked loop
 * and the view cube in its pictures of the 3D view) where their tick is on, and it
 * writes the name of the phase that held the stage and the title of each command that was chosen where that
 * tick is on; the browser keeps the choice as it was saved.
 */
export async function saveRecording(choice: TakeFilmChoice): Promise<void> {
  const run = useExportRun.getState()
  if (run.phase === 'running') return
  const { hover, pointer, grid, labels } = ticksOffered()
  // A tick as it first stands is kept by leaving it out: a saving with all of them so changes nothing that the
  // browser holds. A tick that is not offered says nothing, and what the browser held of it stays.
  if (hover !== null || pointer !== null || grid !== null || labels !== null) {
    useExportSettings.getState().keepRecording({
      ...choice,
      ...(hover !== null && asKept('hover', hover)),
      ...(pointer !== null && asKept('pointer', pointer)),
      ...(grid !== null && asKept('canvasTools', grid)),
      ...(labels !== null && asKept('labels', labels)),
    })
  }
  // The film is told of the hover and of the pointer, on or off, where the take holds them, and of the tools of the canvas and of the labels where their tick is on.
  const film: TakeFilmChoice = { ...choice, ...(hover !== null && { hover }), ...(pointer !== null && { pointer }), ...(grid && { canvasTools: true }), ...(labels && { labels: true }) }
  run.start(film.kind).addEventListener('abort', stopTake)
  const stopWatchingWindow = windowStands() ? useUI.subscribe(() => void (windowStands() || run.cancel())) : null
  const became = await saveTake(film, (fraction) => run.report(fraction, SAVING))
  stopWatchingWindow?.()
  const ui = useUI.getState()
  if (typeof became === 'object' && windowStands()) return run.fail(became.failed)
  run.finish()
  if (typeof became === 'object') ui.toast(became.failed, 'error')
  else if (became === 'saved' && windowStands()) ui.openDialog(null)
}

/** The first tick under the sizes, and what it does. */
export const HOVER_TICK = 'Hover'
export const HOVER_SHOWS = 'Draws the highlight, card, notes and dots of what you pointed at.'

/** The tick under it, and what it does. */
export const POINTER_TICK = 'Pointer'
export const POINTER_SHOWS = 'Draws an arrow where the pointer was, with a ring at each press.'

/** The tick under that one, named for what it shows of the tools that lie in the canvas, and what it does. */
export const GRID_TICK = 'Grid'
export const GRID_SHOWS = 'Draws the grid where the recording showed it.'

interface TickSays {
  readonly word: string
  readonly hint: string
}

/**
 * That tick as it reads by what a film of the take can show: a grid alone, a selected shape or connector alone,
 * or both; and the same two where the take also holds a shape that was under the pointer or a picked loop: the
 * words stand, and the hint names the dots to connect from too. A take that stood in the 3D view holds the view cube: the
 * words stand, each hint names the cube, and a take that holds nothing else reads View cube, or View cube and
 * layer where a film of it draws the frame of the layer that was in hand too.
 */
const TOOLS_TICK: Record<'grid' | 'handles' | 'both' | 'handlesAndHover' | 'bothAndHover' | 'cube' | 'cubeAndLayer' | 'gridAndCube' | 'handlesAndCube' | 'bothAndCube', TickSays> = {
  grid: { word: GRID_TICK, hint: GRID_SHOWS },
  handles: { word: 'Handles', hint: 'Draws the highlight and handles of what you selected.' },
  both: { word: 'Handles and grid', hint: 'Draws the grid, and the highlight and handles of what you selected.' },
  handlesAndHover: { word: 'Handles', hint: 'Draws the handles of what you selected and dots to connect from.' },
  bothAndHover: { word: 'Handles and grid', hint: 'Draws the grid, the handles and the dots to connect from.' },
  cube: { word: 'View cube', hint: 'Draws the view cube where the recording showed it.' },
  cubeAndLayer: { word: 'View cube and layer', hint: 'Draws the view cube and the frame of the layer you were on.' },
  gridAndCube: { word: GRID_TICK, hint: 'Draws the grid and view cube where the recording showed them.' },
  handlesAndCube: { word: 'Handles', hint: 'Draws the view cube, the handles and the dots to connect from.' },
  bothAndCube: { word: 'Handles and grid', hint: 'Draws the grid, view cube, handles and dots to connect from.' },
}

/**
 * The word and the hint of the tick of the tools of the canvas, by whether the drawing of the take showed its
 * grid, whether the take holds a selected shape or connector, and whether it holds a shape that was under the
 * pointer or a picked loop (`hover`: such a take reads as one that holds something selected),
 * whether it stood in the 3D view (`cube`), and whether a film of it draws the frame of the layer that was in
 * hand there (`layer`); null where none of these: no film can show a tool, and no tick is offered.
 */
export function toolsTickSays(grid: boolean, selected: boolean, hover = false, cube = false, layer = false): TickSays | null {
  if (cube) {
    if (selected || hover) return grid ? TOOLS_TICK.bothAndCube : TOOLS_TICK.handlesAndCube
    if (grid) return TOOLS_TICK.gridAndCube
    return layer ? TOOLS_TICK.cubeAndLayer : TOOLS_TICK.cube
  }
  if (hover) return grid ? TOOLS_TICK.bothAndHover : TOOLS_TICK.handlesAndHover
  if (selected) return grid ? TOOLS_TICK.both : TOOLS_TICK.handles
  return grid ? TOOLS_TICK.grid : null
}

/**
 * The tick under that one, named for what the labels of a film of the take say: the phase that held the stage,
 * the commands that were chosen, or both. A word for another kind of label is one more row here.
 */
const LABELS_TICK: Record<'phase' | 'commands' | 'both', TickSays> = {
  phase: { word: 'Phase name', hint: 'Draws the name of the phase you were on.' },
  commands: { word: 'Commands', hint: 'Draws the name of each command you chose.' },
  both: { word: 'Phase name and commands', hint: 'Draws the name of the phase you were on and each command you chose.' },
}

/**
 * The word and the hint of the tick of the labels, by whether a phase held the stage in the take and whether
 * the take holds a command that says its title; null where neither: no film can write a label, and no tick is
 * offered.
 */
export function labelsTickSays(phase: boolean, commands: boolean): TickSays | null {
  if (commands) return phase ? LABELS_TICK.both : LABELS_TICK.commands
  return phase ? LABELS_TICK.phase : null
}

/** Whether the film shows what the pointer did: as ticked in this window, before that as the last such film was saved, and until a person turns it off. */
export function hoverShown(ticked: boolean | null, kept: boolean | undefined): boolean {
  return ticked ?? kept ?? AT_FIRST.hover
}

/** Whether the film shows the pointer: as ticked in this window, before that as the last such film was saved, and not until a person turns it on. */
export function pointerShown(ticked: boolean | null, kept: boolean | undefined): boolean {
  return ticked ?? kept ?? false
}

/** Whether the film shows the grid: the tick Grid stands by the rule of the tick Pointer. */
export const gridShown: typeof pointerShown = pointerShown

/** Whether the film writes labels: their tick stands by the same rule. */
export const labelsShown: typeof pointerShown = pointerShown

/** The tick Hover as the window shows it; null where the take in hand holds nothing that was under the pointer and no loop that lit up. */
export function useHoverTick(): boolean | null {
  const holds = useTake((s) => takeHasHoverShown(s.take))
  const ticked = useRecordingEntry((s) => s.hover)
  const kept = useExportSettings((s) => s.recording.hover)
  return holds ? hoverShown(ticked, kept) : null
}

/** The tick Pointer as the window shows it; null where the take in hand holds no pointer: the tick is not offered for what no film can show. */
export function usePointerTick(): boolean | null {
  const holds = useTake((s) => takeHoldsPointer(s.take))
  const ticked = useRecordingEntry((s) => s.pointer)
  const kept = useExportSettings((s) => s.recording.pointer)
  return holds ? pointerShown(ticked, kept) : null
}

/** What the tick of the tools of the canvas reads for the take in hand; null where it is not offered. */
export function useToolsTickSays(): TickSays | null {
  const grid = useTake((s) => takeHasGrid(s.take))
  const selected = useTake((s) => takeHasSelected(s.take))
  const hover = useTake((s) => takeHasHoverTools(s.take))
  const cube = useTake((s) => takeHasCube(s.take))
  const layer = useTake((s) => takeHasSheetInHand(s.take))
  return toolsTickSays(grid, selected, hover, cube, layer)
}

/** That tick as the window shows it; null where the drawing of the take in hand never showed its grid and the take holds no selected shape or connector, no shape that was under the pointer, no picked loop and no look in the 3D view. */
export function useGridTick(): boolean | null {
  const has = useTake((s) => takeHasTools(s.take))
  const ticked = useRecordingEntry((s) => s.canvasTools)
  const kept = useExportSettings((s) => s.recording.canvasTools)
  return has ? gridShown(ticked, kept) : null
}

/** What the tick of the labels reads for the take in hand; null where it is not offered. */
export function useLabelsTickSays(): TickSays | null {
  const phase = useTake((s) => takeHoldsPhase(s.take))
  const commands = useTake((s) => takeHoldsCommand(s.take))
  return labelsTickSays(phase, commands)
}

/** That tick as the window shows it; null where no phase held the stage in the take in hand and it holds no command that says its title. */
export function useLabelsTick(): boolean | null {
  const holds = useTake((s) => takeHoldsWords(s.take))
  const ticked = useRecordingEntry((s) => s.labels)
  const kept = useExportSettings((s) => s.recording.labels)
  return holds ? labelsShown(ticked, kept) : null
}

/** The four ticks as the window shows them at this moment, for a press that saves; null for one that is not offered for the take in hand. */
function ticksOffered(): { hover: boolean | null; pointer: boolean | null; grid: boolean | null; labels: boolean | null } {
  const take = useTake.getState().take
  const ticked = useRecordingEntry.getState()
  const kept = useExportSettings.getState().recording
  return {
    hover: takeHasHoverShown(take) ? hoverShown(ticked.hover, kept.hover) : null,
    pointer: takeHoldsPointer(take) ? pointerShown(ticked.pointer, kept.pointer) : null,
    grid: takeHasTools(take) ? gridShown(ticked.canvasTools, kept.canvasTools) : null,
    labels: takeHoldsWords(take) ? labelsShown(ticked.labels, kept.labels) : null,
  }
}

/** The sizes of a film as the window names them. */
export const SIZE_NAMES: Record<TakeFilmSize, string> = { recorded: 'As recorded', fullHd: 'Full HD' }

/** Under the sizes while Full HD is chosen: the picture is neither cut nor stretched. */
export const FULL_HD_HOLDS = 'The whole canvas fits inside.'

/** Said where a take can be saved as no kind: the two that this browser does not write, and the one it is too long for. */
export const NO_KIND = `This browser writes neither ${FORMAT_NAME.mp4} nor ${FORMAT_NAME.webm}, and the take is too long for a ${FORMAT_NAME.gif}.`

type Refused = Partial<Record<VideoFormat, string>>

/**
 * Why a take of `length` milliseconds cannot be saved as each kind, by kind: this browser does not write the
 * kind (`unavailable`, as the window says it of every video), or the take is too long for it.
 */
export function kindsRefused(length: number, unavailable: Partial<Record<ExportFormat, string>>): Refused {
  const refused: Refused = {}
  for (const kind of TAKE_KINDS) {
    const why = unavailable[kind] ?? takeRefused(length, kind)
    if (why) refused[kind] = why
  }
  return refused
}

/**
 * The kind the window is on: the one picked in it, whatever is said of it; before that the kept one where it
 * can be made, else the first kind that can, else the kept one.
 */
export function kindInHand(picked: VideoFormat | null, kept: VideoFormat, refused: Refused): VideoFormat {
  if (picked) return picked
  return refused[kept] ? (TAKE_KINDS.find((kind) => !refused[kind]) ?? kept) : kept
}

/** Why the button rests on this kind: the kind's own reason, or that no kind can be made; undefined where it does not rest. */
export function recordingRests(kind: VideoFormat, refused: Refused): string | undefined {
  return TAKE_KINDS.every((one) => refused[one]) ? NO_KIND : refused[kind]
}

/** The film as it is said before it is made: its length, its size in pixels and its pictures a second. */
export function recordingSaid(length: number, canvas: PixelSize, choice: TakeFilmChoice): string {
  const { width, height, fps } = planTakeFilm(length, canvas, choice)
  return `${clipLength(length / 1000)}, ${width} × ${height}, ${fps} frames a second`
}
