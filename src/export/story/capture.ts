import { engine, factoryGraph, openScenario, playbackIsAnimating, playhead, restorePlayback, runBeats, runHeadline, runReader, snapshotPlayback, stageScope, useRun } from '../../factory'
import type { CompareWith, PlaybackSnapshot, RunPart, RunState } from '../../factory'
import { headline, scorecard, whatIfOf } from '../../factory/simulate'
import type { Storyboard } from '../../factory/story'
import type { StoryPicture } from '../../factory/story/storyboard'
import { hasLoad } from '../../model/factory'
import type { CameraPose, ID, Selection } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { setLegendCorner } from '../../scene/factory/stageText'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AnyView, FactoryView, SidePanelTab } from '../../store/uiStore'
import { nextFrame, whenDiagramIsSteady, withCaptureLock } from '../capture'
import { captureImage } from '../image'
import { returnToDiagram, samePose, whenStoryArrives } from '../video'

/**
 * A story, or a scenario's results, on the stage for a capture (docs/design/ai-factory-spec.md, 13, 9.9, 10.9).
 *
 * "The scene is the picture": nothing of a run is drawn a second time for an export. So what a capture is of is
 * put on the stage by the view that tells it, whichever view is open: the Story view tells the story (the lead,
 * step by step, with its captions, its name tag, its plates and its light), the Simulate view shows the results
 * (the load, in time). A clip, a slide and the screen therefore cannot differ. And "nothing is disturbed":
 * afterwards the view, the playback, the part, the what-if, the camera, the open diagram and what is shown are
 * put back exactly as they were found.
 *
 * A story is framed for its picture: the whole diagram, seen from the angle the camera stood at, whichever view
 * it is captured from and wherever the camera had been taken there (close on a shape that Observe framed, or on
 * a step by a camera that Story directs). So every step is in the picture, with its name tag, and the clip and
 * the slides of a story are the same from every view.
 *
 * This file knows no view: it opens one by its name in `useUI` (without the browser remembering it), and the
 * view's own `leave` and `enter` do the rest.
 */

/** What a capture is of: the story of the scenario in hand (the lead, told step by step) or its results (the load, in time). */
export type StageFor = 'story' | 'results'

/** What `captureStory` may be told: the size of each picture (2560 × 1440 unless said) and a way to stop. */
export interface CaptureStoryOptions {
  width?: number
  height?: number
  signal?: AbortSignal
}

/** The size of a slide's picture, in pixels (9.9). */
export const STORY_PICTURE = { width: 2560, height: 1440, quality: 0.9 } as const

/** The size of each picture: what was asked for, a side that was not said following the slide's shape (16:9). */
function pictureSize(opts: CaptureStoryOptions): { width: number; height: number } {
  const side = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null)
  const width = side(opts.width)
  const height = side(opts.height)
  const shape = STORY_PICTURE.width / STORY_PICTURE.height
  if (width && height) return { width, height }
  if (width) return { width, height: Math.round(width / shape) }
  if (height) return { width: Math.round(height * shape), height }
  return { width: STORY_PICTURE.width, height: STORY_PICTURE.height }
}

/** The view that tells each. */
const VIEW: Record<StageFor, FactoryView> = { story: 'story', results: 'simulate' }
/** Longest a picture waits for the stage to stop moving after a step was sought, in milliseconds: the camera's move, what is lit easing in. */
const STILL_PATIENCE = 2000
/** Milliseconds between two looks at a stage that is still moving. */
const STILL_TICK = 30
/** Longest a capture waits for a run that is being worked out: a long one takes a few seconds. */
const RUN_PATIENCE = 20_000
/**
 * How long a run that is due to be worked out again is left to the playback, which does so by itself a moment
 * after a change (a quarter of a second), before it is asked for outright.
 */
const OLD_PATIENCE = 1000
/** Milliseconds between two looks at a run that is not whole yet. */
const RUN_TICK = 20
/** Longest the stage is waited for to take the size its view gives it (a dock that comes or goes), in milliseconds: a few frames, however slowly they are drawn. */
const SIZE_PATIENCE = 4000
/** Longest the camera is waited for to come to rest once the stage is its own again, in milliseconds. */
const REST_PATIENCE = 2500
const NOT_FACTORY = 'A story and its results are told in the AI factory interface. Switch to it and try again.'
const NO_RUN = 'This scenario could not be worked out, so there is nothing of it to capture.'

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError')
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function sameIds(a: readonly ID[] | null, b: readonly ID[] | null): boolean {
  if (a === null || b === null) return a === b
  return a.length === b.length && a.every((id, index) => id === b[index])
}

/**
 * Resolves once the run on the stage is whole: worked out to its end, and not due to be worked out again (the
 * other part of a scenario is worked out a moment after it is asked for), or there is none. Resolves all the
 * same when it does not come to that in time: the caller looks at what is there.
 */
async function whenRunIsWhole(signal: AbortSignal | undefined): Promise<void> {
  const began = performance.now()
  let asked = false
  for (;;) {
    throwIfAborted(signal)
    const { status } = useRun.getState()
    if (status === 'ready' || status === 'none') return
    const waited = performance.now() - began
    if (waited > RUN_PATIENCE) return
    if (status === 'old' && !asked && waited > OLD_PATIENCE) {
      // Not worked out again by itself: asked for outright, once.
      asked = true
      useRun.getState().rerun()
    }
    await pause(RUN_TICK)
  }
}

/** How the stage stood before a capture took it: everything `stageFor` puts back. */
interface Found {
  view: AnyView
  sidePanel: SidePanelTab
  exporting: boolean
  shown: ID[] | null
  shownBy: 'person' | 'story' | 'phase' | null
  selection: Selection
  playback: PlaybackSnapshot
  part: RunPart
  whatIf: ID | null
  comparing: RunState['comparing']
  pose: CameraPose | null
  scope: string
  /** The stage's size in the page: another view may give it another (a dock), and the camera's picture goes by it. */
  size: { width: number; height: number } | null
}

function stageSize(): { width: number; height: number } | null {
  const size = bridge.root?.size
  return size && size.width > 0 && size.height > 0 ? { width: size.width, height: size.height } : null
}

/** True while the page is not shown at all: nothing is laid out there and no frame is drawn, so neither is waited for. */
function pageIsHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

/**
 * Waits for the stage to draw frames of its own, by its own loop: until `settled` has said yes at two looks
 * running and two frames were drawn meanwhile (the scene's clock moves on with each), or `patience`
 * milliseconds have gone by. At once where there is no scene or the page is hidden.
 */
async function whenFramesShow(settled: () => boolean, patience: number): Promise<void> {
  if (!bridge.root || pageIsHidden()) return
  const deadline = performance.now() + patience
  let clock = bridge.root.clock.elapsedTime
  let frames = 0
  let yes = 0
  while (performance.now() < deadline && !(frames >= 2 && yes >= 2)) {
    bridge.root?.invalidate()
    await nextFrame()
    const tick = bridge.root?.clock.elapsedTime ?? clock
    if (tick !== clock) frames++
    clock = tick
    yes = settled() ? yes + 1 : 0
  }
}

/**
 * Resolves once the stage has the size the open view gives it and frames of it have been drawn: its size is
 * `size` (when one is given: the size it was found with) and has stopped changing. A view that opens or closes
 * may bring or take a dock, which the page lays out a frame later. Gives up after `SIZE_PATIENCE` (a window
 * that was resized meanwhile never gets its old size back).
 *
 * The frames matter for themselves: in each, the playback looks at where the playhead stands and the rig at
 * the stage's size, and a capture wants both looked at while it still has the stage.
 */
async function whenStageHasItsSize(size: { width: number; height: number } | null = null): Promise<void> {
  let last = stageSize()
  await whenFramesShow(() => {
    const now = stageSize()
    const steady = now?.width === last?.width && now?.height === last?.height
    last = now
    return steady && (size === null || now === null || (now.width === size.width && now.height === size.height))
  }, SIZE_PATIENCE)
}

/**
 * Frames a story for its picture: everything on the stage, seen from the angle the camera stands at. Asked
 * while `useUI.exporting` is set, when nothing floats over the stage for the rig to keep clear of, so the
 * diagram stands in the middle of the picture and not beside a card that is not in it. The pose that was found
 * is put back when the capture ends.
 */
async function frameStory(): Promise<void> {
  const camera = bridge.camera
  if (!camera) return
  // For the stage as the Story view lays it out, which another view's dock may have made lower.
  await whenStageHasItsSize()
  camera.fit('all', { animate: false })
  bridge.root?.invalidate()
}

/**
 * Puts the camera back where it was found, once the stage is its own again, should anything have moved it since
 * the capture gave it back (a view that frames what is picked as it opens, a hold that follows the step in
 * hand): waits for the camera to rest, compares, and places it. A camera that was held stays held: placing it
 * reads to the playback as the person taking it back.
 */
async function cameraAsFound(found: Found): Promise<void> {
  const camera = bridge.camera
  if (!camera || !found.pose || !bridge.root || pageIsHidden() || stageScope() !== found.scope) return
  // A run that plays on with the camera held on a piece of work takes the camera with it: that is not to be undone.
  if (useRun.getState().playing) return
  let last = camera.getPose()
  await whenFramesShow(() => {
    const now = camera.getPose()
    const rests = samePose(now, last)
    last = now
    return rests
  }, REST_PATIENCE)
  if (samePose(camera.getPose(), found.pose)) return
  const held = useRun.getState().cameraHeld
  await camera.setPose(found.pose, { animate: false }).catch(() => undefined)
  await whenFramesShow(() => true, REST_PATIENCE)
  if (held && !useRun.getState().cameraHeld) useRun.getState().holdCamera(true)
}

function find(): Found {
  const ui = useUI.getState()
  const run = useRun.getState()
  return {
    view: ui.factoryView,
    sidePanel: ui.sidePanel,
    exporting: ui.exporting,
    shown: ui.shownNodeIds,
    shownBy: ui.shownBy,
    selection: ui.selection,
    playback: snapshotPlayback(),
    part: run.part,
    whatIf: run.whatIf,
    comparing: run.comparing,
    pose: bridge.camera?.getPose() ?? null,
    scope: stageScope(),
    size: stageSize(),
  }
}

/** What a run was compared with, as `useRun.compare` takes it. */
function comparedWith(comparing: NonNullable<RunState['comparing']>): CompareWith | null {
  if (comparing.what === 'asDrawn' || comparing.what === 'noWhatIf') return comparing.what
  if (comparing.what === 'whatIf') return typeof comparing.whatIf === 'string' ? { whatIf: comparing.whatIf } : null
  if (comparing.what === 'kept') return { kept: comparing.summary.id }
  return comparing.run ? { run: comparing.run, name: comparing.name } : null
}

/**
 * The caption of a scenario's results (10.9): the scenario's name, the what-if's after "with", what the run came
 * to in one sentence (the strip's headline), and "Simulated.": "Month-end close, with a second reviewer: all 40
 * done in 3.4 days, $1.76 each. Simulated." Null with no run that is worked out.
 *
 * It is the sentence the Simulate view itself puts on the stage in a capture, written by the functions that view
 * writes it with (`headline` of the scorecard, the published face of its pure half), so the two cannot differ.
 * Should the card not be readable, the same sentence is put together here from the run's headline.
 */
export function resultsCaption(): string | null {
  const { run, status, whatIf, comparing, advice, alone } = useRun.getState()
  if (!run || status !== 'ready') return null
  const scenario = openScenario()
  let graph = factoryGraph()
  try {
    // A run of the open inner diagram alone names its shapes on that diagram's own graph (I7).
    const { doc } = useDoc.getState()
    if (alone && doc.openDiagramId) graph = engine.readFactory(doc, { root: doc.openDiagramId })
    const other = comparing ? (comparing.run ?? comparing.summary) : null
    const compared = comparing && other ? { totals: other.totals, stations: other.stations, name: comparing.name } : null
    return headline(scorecard({ run, graph, scenario, whatIf: whatIfOf(scenario, whatIf), compared, problems: advice, reader: runReader() ?? undefined }))
  } catch {
    const named = whatIf === null ? undefined : scenario.whatIfs?.find((one) => one.id === whatIf)?.name.trim()
    const name = named ? `${scenario.name}, with "${named}"` : scenario.name
    const came = runHeadline(run, graph).replace(/[.…]+$/, '')
    return `${name}: ${came.charAt(0).toLowerCase()}${came.slice(1)}. Simulated.`
  }
}

/**
 * The results' words in every capture (10.9): the scorecard is not in the scene, so while a picture or a clip is
 * taken the caption carries the headline. The view that shows the results says it in its own words; when no
 * caption is on the stage as a capture begins, this puts one there, and takes it off when the capture ends.
 * Returns what stops it.
 */
function captionResults(): () => void {
  let mine: RunState['caption'] = null
  const put = (): void => {
    const state = useRun.getState()
    // Words a view has on the stage are the view's.
    if (state.caption !== null) return
    const text = resultsCaption()
    if (text === null) return
    mine = { text }
    state.setCaption(mine)
  }
  const take = (): void => {
    if (mine !== null && useRun.getState().caption === mine) useRun.getState().setCaption(null)
    mine = null
  }
  // Heard after the views, which have followed the store for longer: their words are there by now.
  const stop = useUI.subscribe((state, before) => {
    if (state.exporting === before.exporting) return
    if (state.exporting) put()
    else take()
  })
  if (useUI.getState().exporting) put()
  return () => {
    stop()
    take()
  }
}

/**
 * Puts what a capture is of on the stage, from any view: the story of the scenario in hand at its title, or its
 * results where the playhead stands. Resolves once the run is worked out and the stage is steady.
 *
 * The answer puts everything back as it was found: the view first (its `leave` takes off what it put on the
 * stage), then the part, the what-if, the playback, what was shown, the open diagram and the camera, and waits
 * for a steady stage. It may be called once; a second call does nothing. When the stage cannot be set (the run
 * cannot be worked out, `signal` aborts) everything is put back before this rejects.
 *
 * Each part of a scenario keeps a playhead of its own (2.3). When the capture is of another part than the one on
 * the stage (a story told from Simulate, the results from Build), that part's playhead is put back too, before
 * it leaves the stage: whoever goes back to Story finds the step they left there, not where a clip ended.
 *
 * For a story `useUI.exporting` is held from here until everything is back: a part that a step brings in is
 * simply there (6.6), the legend is in the picture (6.5), and a camera that a view directs stands down. The
 * story is framed for its picture (`frameStory`): the whole diagram, from the angle the camera stood at.
 *
 * The results of a part that was never played (the load, asked for from Build: its playhead stands at its
 * start) are shown at the end of the run, which is what the headline in the caption says; a playhead a person
 * has moved is left where it is.
 *
 * It waits its turn: a picture that is still being taken (the dialog's preview) has the stage, and holds
 * `exporting`, until it is done. What is found is read after that.
 */
export async function stageFor(what: StageFor, signal?: AbortSignal): Promise<() => Promise<void>> {
  throwIfAborted(signal)
  if (useUI.getState().appMode !== 'factory') throw new Error(NOT_FACTORY)
  await withCaptureLock(async () => undefined)
  return stageInTurn(what, signal)
}

/**
 * `stageFor` for a capture that has its turn already: a clip sets its stage inside the capture lock, where
 * waiting for the lock would wait for itself.
 */
export async function stageInTurn(what: StageFor, signal?: AbortSignal): Promise<() => Promise<void>> {
  throwIfAborted(signal)
  if (useUI.getState().appMode !== 'factory') throw new Error(NOT_FACTORY)
  await whenDiagramIsSteady(signal)
  const found = find()
  const view = VIEW[what]
  let stopCaption: (() => void) | null = null
  /** The part the capture plays, when it is another than the one found on the stage: its playback as it came onto the stage, and its record. */
  let theirs: { playback: PlaybackSnapshot; run: RunState['run'] } | null = null
  let done = false

  const back = async (): Promise<void> => {
    if (done) return
    done = true
    stopCaption?.()
    // The other part's own playhead, while its run is still the one on the stage: it is kept with it as it leaves.
    if (theirs !== null && useRun.getState().run === theirs.run && useRun.getState().status === 'ready') restorePlayback(theirs.playback)
    // The view first: its `leave` takes its caption, plates and light off, and the view that was open dresses the stage again.
    if (useUI.getState().factoryView !== found.view) useUI.setState({ factoryView: found.view })
    if (useUI.getState().sidePanel !== found.sidePanel) useUI.getState().setSidePanel(found.sidePanel)
    // Then the part, and with it the run that was on the stage; a what-if a view took in hand meanwhile goes too.
    if (useRun.getState().part !== found.part) useRun.getState().setPart(found.part)
    // Not while a run is handed in (a recorded run that came onto the stage while the capture was in flight): the
    // runtime has put the what-if aside and brings it back itself, and asked here it would say why not to nobody.
    if (!useRun.getState().handed && useRun.getState().whatIf !== found.whatIf) useRun.getState().setWhatIf(found.whatIf)
    // The playhead is put back in a run that is whole: one that is still being worked out ends short of it.
    await whenRunIsWhole(undefined)
    const compared = useRun.getState().comparing
    if (found.comparing === null && compared !== null) useRun.getState().compare(null)
    // Nor is the comparison asked again of a run that was handed in: there is no other run of it.
    else if (!useRun.getState().handed && found.comparing !== null && compared === null) {
      const other = comparedWith(found.comparing)
      if (other !== null) useRun.getState().compare(other)
    }
    restorePlayback(found.playback)
    // What was shown: a person's own choice, or the parts a story had brought in.
    const ui = useUI.getState()
    if (!sameIds(ui.shownNodeIds, found.shown) || ui.shownBy !== found.shownBy) ui.showOnly(found.shown, found.shownBy ?? 'person')
    // The diagram that was open.
    await returnToDiagram(found.scope, null).catch(() => undefined)
    const { selection, select } = useUI.getState()
    if (!sameIds(selection.nodeIds, found.selection.nodeIds) || !sameIds(selection.edgeIds, found.selection.edgeIds)) {
      const { nodes, edges } = useDoc.getState().doc
      select({ nodeIds: found.selection.nodeIds.filter((id) => nodes[id]), edgeIds: found.selection.edgeIds.filter((id) => edges[id]) })
    }
    // While the capture still has the stage: the stage takes the size the view that is back gives it (the rig
    // keeps its picture through that only in a capture; afterwards it would keep the drawing's size on screen,
    // and the camera would end nearer or farther than it stood), and a frame is drawn, in which the playback
    // sees the step that was put back (seen first once the capture is over, it would be a step that begins, and
    // a camera that is held would go to it). Then the camera, where it stood.
    await whenStageHasItsSize(found.size)
    await returnToDiagram(found.scope, found.pose).catch(() => undefined)
    if (useUI.getState().exporting !== found.exporting) useUI.getState().setExporting(found.exporting)
    await whenDiagramIsSteady().catch(() => undefined)
    bridge.root?.invalidate()
    // And once more with the stage its own again, should anything have framed it since.
    await cameraAsFound(found).catch(() => undefined)
  }

  try {
    // Before the view opens: a view that directs the camera stands down, and nothing arrives with an animation.
    if (what === 'story') useUI.getState().setExporting(true)
    // Not `setFactoryView`: the browser goes on remembering the view the person chose.
    if (useUI.getState().factoryView !== view) useUI.setState({ factoryView: view })
    // The view says what it plays as it opens (`useRun.wantPart`). Said here too, for a view that is open
    // already with another part on the stage, or that has not said: a story is the lead's, the results the load's.
    const part: RunPart = what === 'results' && hasLoad(openScenario()) ? 'load' : 'lead'
    if (what === 'story' || part === 'load') {
      if (useRun.getState().part !== part) useRun.getState().setPart(part)
    }
    const before = useRun.getState()
    if (before.playing) before.pause()
    // A view that shows a run the moment it opens has asked for one; with none on its way, it is asked for here.
    if (before.run === null && before.status === 'none') before.rerun()
    await whenRunIsWhole(signal)
    const run = useRun.getState()
    if (!run.run || run.status !== 'ready') throw new Error(NO_RUN)
    // Another part than the one that was on the stage: where its own playhead stands is remembered before it moves.
    if (run.part !== found.part) theirs = { playback: snapshotPlayback(), run: run.run }

    if (what === 'story') {
      run.setMotion('beats')
      // The title is shown on the diagram the story begins in, should another one be open.
      const first = runBeats()[0]
      if (first && !useRun.getState().alone && first.scope !== stageScope()) {
        useRun.getState().seekBeat(0)
        await whenStoryArrives(null, signal)
      }
      useRun.getState().restart()
      await whenDiagramIsSteady(signal)
      throwIfAborted(signal)
      await frameStory()
    } else {
      // The results are read in time; the playhead stays where a person left it.
      run.setMotion('time')
      // Never played: this part came onto the stage for the capture and stands at its start. Its results are the run at its end.
      if (theirs !== null && !(playhead().time > 0) && run.run.ended > 0) useRun.getState().seek(run.run.ended)
      stopCaption = captionResults()
    }
    await whenDiagramIsSteady(signal)
    throwIfAborted(signal)
    return back
  } catch (error) {
    await back()
    throw error
  }
}

/** Waits until the stage has stopped moving for the step that was sought: its diagram is open, the camera has arrived, what is lit has eased in. */
async function whenStageIsStill(signal: AbortSignal | undefined): Promise<void> {
  // A step told inside a shape: the playback takes the stage there (and out again), which is waited for.
  await whenStoryArrives(null, signal)
  await whenDiagramIsSteady(signal)
  const deadline = performance.now() + STILL_PATIENCE
  while (playbackIsAnimating() && performance.now() < deadline) {
    bridge.root?.invalidate()
    await pause(STILL_TICK)
    throwIfAborted(signal)
  }
}

/**
 * One picture for each frame of the board, in order (9.9, "Slides"): the stage at the title, then at the end of
 * each step, as the Story view tells it, 2560 × 1440 JPEG. The caption is left out of every picture (a slide
 * carries its words as text); the name tag, the plates, the light and the legend are in it. The end frame shows
 * the last step's stage, so that picture is used again.
 *
 * The legend's plate stands at the top right of these pictures, and at the bottom left again
 * afterwards: a slide's caption and facts lie on a band along its bottom, which would cover it there.
 *
 * `onProgress` hears "Step 4 of 12": the stop's own number, of as many as the story has, also for a board of a
 * range of them. Aborting stops between two pictures. Whatever happens, the stage is put
 * back as it was found before this settles.
 */
export async function captureStory(
  board: Storyboard,
  opts: CaptureStoryOptions = {},
  onProgress?: (fraction: number, message?: string) => void,
): Promise<StoryPicture[]> {
  const { signal } = opts
  const size = pictureSize(opts)
  const frames = board.frames
  onProgress?.(0, 'Getting ready')
  const back = await stageFor('story', signal)
  // How many stops the story has: a board of a range of them ("Step 11 of 12") carries the numbers of its own only.
  const stops = Math.max(runBeats().length, ...frames.map((frame) => (frame.kind === 'step' ? (frame.number ?? 0) : 0)), frames.filter((frame) => frame.kind === 'step').length)
  const pictures: StoryPicture[] = []
  /** The picture taken of each beat, to use again for a frame that shows the same one. */
  const taken = new Map<number, StoryPicture>()
  try {
    // Clear of the band of words a slide carries along its bottom.
    setLegendCorner('topRight')
    for (let index = 0; index < frames.length; index++) {
      throwIfAborted(signal)
      const frame = frames[index]
      const said = frame.kind === 'step' ? `Step ${frame.number ?? index} of ${stops}` : frame.kind === 'title' ? 'The title' : 'The end'
      onProgress?.(index / frames.length, said)
      const again = frame.kind === 'end' ? taken.get(frame.beat) : undefined
      if (again) {
        pictures.push({ ...again, frame: index })
        continue
      }
      const playback = useRun.getState()
      // A beat lands arrived: the picture is of the end of the step. The title is before the first.
      if (frame.beat < 0) playback.restart()
      else playback.seekBeat(frame.beat)
      await whenStageIsStill(signal)
      // The caption is taken off for the picture, and put back as the view had it.
      const worn = useRun.getState().caption
      if (worn !== null) useRun.getState().setCaption(null)
      let picture: StoryPicture
      try {
        const image = await captureImage({ format: 'jpeg', width: size.width, height: size.height, quality: STORY_PICTURE.quality })
        picture = { frame: index, dataUrl: image.dataUrl, width: image.width, height: image.height }
      } finally {
        if (worn !== null && useRun.getState().caption === null) useRun.getState().setCaption(worn)
      }
      taken.set(frame.beat, picture)
      pictures.push(picture)
    }
    throwIfAborted(signal)
    onProgress?.(1, 'Done')
    return pictures
  } finally {
    setLegendCorner('bottomLeft')
    await back()
  }
}
