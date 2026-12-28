import { useEffect, useMemo, useState } from 'react'
import { openScenario, runBeats, stageScope, useRun } from '../../factory'
import { filmStops } from '../../factory/movie/times'
import { backgroundOf } from '../../model/backgroundOf'
import { isDark } from '../../model/colors'
import { openDiagramName } from '../../model/diagrams'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, ID } from '../../model/types'
import { isLayerCutAway, unrevealedLayerIds } from '../../scene/layerDive'
import { useTake } from '../../record/takeSession'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { maxTextureSize, stageSize } from '../capture'
import type { PixelSize } from '../capture'
import { EXPORT_WHAT, exportText, handedRunName, isSlowFormat, storyBoard } from '../index'
import type { ExportFormat, ExportWhat } from '../index'
import { filmOf, filmRefusal, filmSize, filmTimesOf, filmWeighsAtMost, filmWeight, sizeWords } from '../movie'
import { canvasPixels } from '../recording'
import type { TakeFilmChoice } from '../recording'
import { canRecord, cannotRecordMessage, documentCanDive, documentHasFlow, playbackFactsOf } from '../video'
import type { VideoFormat } from '../video'
import { movieOnDialog, useMovieChosen, useMovieOnDialog } from './movieChosen'
import { kindInHand, kindsRefused, recordingRests, recordingSaid, useRecordingEntry } from './recordingEntry'
import { clipLength, countDiagramsInside, storyFacts, useExportSettings } from './settings'
import type { ExportContext, FactoryContext, StoryFacts } from './settings'

/** The stage's size, kept up to date while the window is resized under the dialog. */
function useStageSize(): PixelSize | null {
  const [size, setSize] = useState(stageSize)
  useEffect(() => {
    const update = () =>
      setSize((was) => {
        const now = stageSize()
        return was && now && was.width === now.width && was.height === now.height ? was : now
      })
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return size
}

/**
 * The story of the scenario in hand as the dialog says it before it is made ("12 steps, about 1 min 20 s",
 * "14 slides"): read from the board `exportDiagram` itself would make, so the two agree. It is made again only
 * when the document, the scenario in hand or the what-if on the stage changes, and only while the story is what
 * is being exported. Null otherwise, and for a scenario that cannot be worked out.
 */
function useStory(wanted: boolean): StoryFacts | null {
  const doc = useDoc((s) => s.doc)
  const scenarioId = useUI((s) => s.scenarioId)
  const whatIf = useRun((s) => s.whatIf)
  return useMemo(() => {
    if (!wanted) return null
    try {
      return storyFacts(storyBoard(), openScenario())
    } catch {
      return null
    }
    // The board reads the document, the scenario in hand and the what-if from the stores: asked again when one changes.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, doc, scenarioId, whatIf])
}

/**
 * What the dialog needs of the AI factory interface: the scenario in hand, the view that is open, how the
 * playback moves, what the run on the stage has to record, and the story when that is what is exported. Null in
 * Basic, where none of it is read or shown.
 */
function useFactoryContext(): FactoryContext | null {
  const factory = useUI((s) => s.appMode === 'factory')
  const view = useUI((s) => s.factoryView)
  const story = useStory(useExportSettings((s) => s.what === 'story') && factory)
  const movie = useMovieOnDialog()
  const doc = useDoc((s) => s.doc)
  const scenarioId = useUI((s) => s.scenarioId)
  const run = useRun((s) => s.run)
  // The record that was handed in, while it is on the stage: what its trace is named after.
  const recorded = useRun(() => handedRunName())
  const motion = useRun((s) => s.motion)
  const alone = useRun((s) => s.alone)
  // The playhead as it was last published: where a clip "from the playhead" would start.
  const time = useRun((s) => s.time)
  // The steps are another list whenever the run or what is followed changes: asked again when either does.
  useRun((s) => s.followCase)
  useRun((s) => s.beats)
  const beats = runBeats()
  // The diagram on the stage, as a run names it.
  const scope = useDoc(() => stageScope())
  // The scenario in hand, as `openScenario` finds it: the one chosen, else the first.
  const scenario = useMemo(() => {
    const all = scenariosOf(doc)
    return ((scenarioId === null ? undefined : all.find((one) => one.id === scenarioId)) ?? all[0]).name
  }, [doc, scenarioId])
  return useMemo(
    () =>
      factory
        ? { scenario, ...(recorded === null ? {} : { recorded }), motion, playback: run ? playbackFactsOf(run, motion, beats, alone ? '' : scope, time) : null, view, ...(run ? { part: run.part } : {}), story, ...(movie ? { movie } : {}) }
        : null,
    [factory, scenario, recorded, run, motion, beats, alone, scope, time, view, story, movie],
  )
}

/** What the dialog shows of a text before it is written to a file. */
export interface EntryText {
  /** The text as it will be written; null until it is there, and when it could not be written. */
  text: string | null
  /** It is being written. */
  busy: boolean
  /** Why it could not be written, in a sentence. */
  error: string | null
}

/** Milliseconds before a text is written: the dialog is drawn first, so a long run does not hold it up. */
const TEXT_DELAY = 40

/**
 * The text an entry will be exported as, written by the function that writes the file (`exportText`), so the
 * first lines the dialog shows are the first lines of the file. Written again when what it reads changes: the
 * document, the scenario in hand, the what-if, the run on the stage, the piece of work that is followed and what
 * the run is compared with.
 */
export function useEntryText(what: Exclude<ExportWhat, 'diagram'>, paused: boolean): EntryText {
  const doc = useDoc((s) => s.doc)
  const scenarioId = useUI((s) => s.scenarioId)
  const whatIf = useRun((s) => s.whatIf)
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const followCase = useRun((s) => s.followCase)
  const comparing = useRun((s) => s.comparing)
  // One object for each set of what the text reads: an answer belongs to the request it was written for.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const request = useMemo(() => ({}), [what, doc, scenarioId, whatIf, run, status, followCase, comparing])
  const [written, setWritten] = useState<{ request: object | null; text: string | null; error: string | null }>({ request: null, text: null, error: null })
  useEffect(() => {
    if (paused) return
    let stale = false
    const timer = setTimeout(() => {
      if (stale) return
      try {
        setWritten({ request, text: exportText(what), error: null })
      } catch (error) {
        setWritten({ request, text: null, error: error instanceof Error && error.message ? error.message : 'The text could not be written.' })
      }
    }, TEXT_DELAY)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [request, what, paused])
  const current = written.request === request
  return { text: current ? written.text : null, busy: !current && !paused, error: current ? written.error : null }
}

/** Everything about the app the dialog's rules need, gathered once per render. */
export function useExportContext(): ExportContext {
  const doc = useDoc((s) => s.doc)
  const factory = useFactoryContext()
  const viewMode = useUI((s) => s.viewMode)
  const stage = useStageSize()
  const hasFlow = useMemo(() => documentHasFlow(doc), [doc])
  const visibleLayers = useMemo(() => doc.layers.filter((layer) => layer.visible).length, [doc.layers])
  const name = useMemo(() => openDiagramName(doc), [doc])
  const canDive = useMemo(() => documentCanDive(doc), [doc])
  const diagramsInside = useMemo(() => countDiagramsInside(doc), [doc])
  // Layers are revealed in the 3D view only. The stage publishes the layers that are ghosts or still out of
  // sight whenever that set changes; which of them are the ones out of sight is asked of the dive itself. A
  // layer that is taken off the stage (hidden in this window, or above a pinned layer) is not one of them: no
  // zoom brings it back.
  const reveal = useUI((s) => s.reveal) && viewMode === '3d'
  const outOfSight = useUI((s) => (s.reveal && s.ghostLayerIds.length > 0 ? unrevealedLayerIds().filter((id) => !isLayerCutAway(id)).length : 0))
  const hiddenHereIds = useUI((s) => s.asideLayerIds)
  const hiddenHere = useMemo(() => doc.layers.filter((layer) => layer.visible && hiddenHereIds.includes(layer.id)).length, [doc.layers, hiddenHereIds])
  return useMemo(
    () => ({
      name,
      documentName: doc.name,
      stage,
      viewMode,
      hasFlow,
      visibleLayers,
      canDive,
      reveal,
      outOfSight: reveal ? outOfSight : 0,
      hiddenHere,
      diagramsInside,
      maxSide: maxTextureSize() ?? undefined,
      factory,
    }),
    [name, doc.name, stage, viewMode, hasFlow, visibleLayers, canDive, reveal, outOfSight, hiddenHere, diagramsInside, factory],
  )
}

/**
 * Whether the diagram's own background is dark. Not asked while a picture is being taken: a capture on another
 * background puts that colour under the diagram for as long as it lasts (`inkBackground` in capture.ts), and
 * what the dialog says about the diagram must not flicker with every preview.
 */
export function useDarkDiagram(): boolean {
  // Subscribed to both, so the answer is asked for again whenever either changes.
  useDoc((s) => backgroundOf(s.doc))
  useUI((s) => s.exporting)
  return ownBackgroundIsDark()
}

/** The last answer given while no picture was being taken. */
let knownDark: boolean | null = null

function ownBackgroundIsDark(): boolean {
  if (knownDark === null || !useUI.getState().exporting) knownDark = isDark(backgroundOf(useDoc.getState().doc))
  return knownDark
}

/** What the browser said about each video format; asked once per page. */
const recordable = new Map<VideoFormat, boolean>()

/**
 * Why this browser cannot produce some formats, by format. Empty until the browser has answered (it is asked
 * when the dialog first opens), and empty in a browser that can do everything.
 */
export function useUnavailableFormats(): Partial<Record<ExportFormat, string>> {
  const [, refresh] = useState(0)
  useEffect(() => {
    let alive = true
    for (const format of ['mp4', 'webm'] as const) {
      if (recordable.has(format)) continue
      canRecord(format)
        .catch(() => false)
        .then((ok) => {
          recordable.set(format, ok)
          if (alive) refresh((n) => n + 1)
        })
    }
    return () => {
      alive = false
    }
  }, [])
  const unavailable: Partial<Record<ExportFormat, string>> = {}
  for (const [format, ok] of recordable) {
    if (!ok && isSlowFormat(format)) unavailable[format] = cannotRecordMessage(format)
  }
  return unavailable
}

/** The take of Record as the window shows it. */
export interface RecordingOnWindow {
  /** The window is on it. */
  inHand: boolean
  /** The name of the drawing it is of: the file is named after it. */
  drawing: string
  /** The kind and the size the window is on. */
  choice: TakeFilmChoice
  /** The film as it will be made, said before it is made; empty before the stage stands. */
  said: string
  /** Why the button rests, where it does. */
  rests: string | undefined
}

/**
 * "The recording" of the window: null unless a take is held, taken or being saved, on the drawing on the
 * stage. `unavailable`: the videos that this browser does not write, as the window says them.
 */
export function useRecordingOnWindow(unavailable: Partial<Record<ExportFormat, string>>): RecordingOnWindow | null {
  const take = useTake((s) => (s.phase === 'taken' || s.phase === 'saving' ? s.take : null))
  const drawing = useDoc((s) => s.doc)
  const inHand = useRecordingEntry((s) => s.inHand)
  const picked = useRecordingEntry((s) => s.kind)
  const pickedSize = useRecordingEntry((s) => s.size)
  const kept = useExportSettings((s) => s.recording)
  // The canvas is another size when the window of the browser is: asked again then.
  const stage = useStageSize()
  return useMemo(() => {
    if (!take || take.drawing.id !== drawing.id) return null
    const refused = kindsRefused(take.length, unavailable)
    const choice = { kind: kindInHand(picked, kept.kind, refused), size: pickedSize ?? kept.size }
    const canvas = stage && canvasPixels()
    return { inHand, drawing: drawing.name, choice, said: canvas ? recordingSaid(take.length, canvas, choice) : '', rests: recordingRests(choice.kind, refused) }
  }, [take, drawing.id, drawing.name, inHand, picked, pickedSize, kept, stage, unavailable])
}

/** The movie the dialog is on with its film and the film's time line, or why it has no film; null in a document with no movie. */
function filmOnDialog(doc: ArchDocument, movieId: ID | null) {
  const movie = movieOnDialog(doc, movieId)
  if (!movie) return null
  const film = filmOf(doc, movie.id)
  return 'refused' in film ? film : { movie, film, times: filmTimesOf(doc, film) }
}

/**
 * What the dialog says of a movie's film before it is made ("16 steps, about 1 min 24 s, 1920 × 1080, about 28
 * MB"; "5 stops, …, up to 34 MB" of a run that nobody told: the most that its film weighs), or why it cannot be
 * made in this format (`filmRefusal`); null in a document with no movie. Pure. (Exported for its tests.)
 */
export function filmSaid(doc: ArchDocument, movieId: ID | null, format: VideoFormat, chosen: PixelSize | null): { made: string } | { refused: string } | null {
  const on = filmOnDialog(doc, movieId)
  if (!on || 'refused' in on) return on
  const { movie, film, times } = on
  const refused = filmRefusal(film, times, format)
  if (refused !== null) return { refused }
  const { count, stop } = filmStops(times)
  const size = filmSize(movie.shape, format, chosen)
  return { made: `${count} ${count === 1 ? stop.one : stop.many}, about ${clipLength(times.seconds)}, ${sizeWords(size)}, ${film.run ? `up to ${filmWeighsAtMost(times, size, format)}` : `about ${filmWeight(times, size, format)}`} MB` }
}

/** `filmSaid` of the movie the dialog is on, in the size chosen for it; null for a format that is no film. */
export function useFilmSaid(format: ExportFormat): ReturnType<typeof filmSaid> {
  const doc = useDoc((s) => s.doc)
  const movieId = useMovieChosen((s) => s.movieId)
  const size = useMovieChosen((s) => s.size)
  return useMemo(() => (isSlowFormat(format) ? filmSaid(doc, movieId, format, size) : null), [doc, movieId, format, size])
}

/**
 * The formats of "The movie" that the movie the dialog is on cannot be made in, each with its reason (the one
 * that `filmSaid` says of it); none in a document with no movie. The film's time line is worked out once for
 * all of them. Pure. (Exported for its tests.)
 */
export function filmsRefused(doc: ArchDocument, movieId: ID | null): Partial<Record<ExportFormat, string>> {
  const on = filmOnDialog(doc, movieId)
  const refused: Partial<Record<ExportFormat, string>> = {}
  if (!on) return refused
  for (const format of EXPORT_WHAT.movie.formats.filter(isSlowFormat)) {
    const why = 'refused' in on ? on.refused : filmRefusal(on.film, on.times, format)
    if (why !== null) refused[format] = why
  }
  return refused
}

/**
 * Why the movie the dialog is on cannot be made, by format, while the dialog is on "The movie": "Export" rests
 * while one of these is ticked and the dialog says why, where it says that a format cannot be made in this browser.
 */
export function useMovieRefused(what: ExportWhat): Partial<Record<ExportFormat, string>> {
  const doc = useDoc((s) => s.doc)
  const movieId = useMovieChosen((s) => s.movieId)
  return useMemo(() => (what === 'movie' ? filmsRefused(doc, movieId) : {}), [doc, movieId, what])
}
