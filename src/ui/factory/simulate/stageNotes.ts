import { baselineReader, engine, factoryGraph, openScenario, playhead, runReader, stageScope, useRun } from '../../../factory'
import type { Callout, RunState } from '../../../factory'
import type { Cursor, FactoryGraph, RunReader, StationNow } from '../../../factory/engine'
import { findingsOf } from '../../../factory/findings'
import type { RunFinding } from '../../../factory/findings'
import type { ArchDocument, FactoryRun, ID, Seconds, StationId } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { plates } from './model/plates'
import type { PlateInput } from './model/plates'
import { scorecard } from './model/score'
import { waitsMostSoFar } from './model/series'
import { headline } from './model/text'
import type { RunFacts } from './model/verdict'
import { onStage } from './session'

/**
 * The plates the Simulate view sets on the stage, and its caption in an export
 * (docs/design/ai-factory-spec.md, 10.6 "On the stage" and 10.9). No React, and nothing is drawn here: the scene
 * draws the callouts and the caption this file hands to `useRun`.
 *
 * `startStageNotes()` follows the run, the playhead, the what-if on the stage and the diagram that is open, and
 * sets the plates of `model/plates.ts` under the owner 'simulate': three at most, and "Waits most" only while
 * the signs of what work waits for are turned off (`useUI`'s `waits`). While a run plays it looks
 * again at most twice a second, and it tells the stage only when the list has changed. While a picture or a
 * video is being taken (`useUI`'s `exporting`) the caption is the headline of the scorecard, which ends
 * "Simulated.", and the plates are looked at for the playhead the picture is taken at: a plate and the badge
 * under it say one line. The what-if on the stage and the run it is compared with are read as the runtime has
 * them (`useRun`'s `whatIf` and `comparing`). When it stops (the view's `leave`) nothing of this view stays on
 * the stage: no plate of this owner and no caption of its own (2.3).
 */

/** The owner of this view's callouts. */
const OWNER = 'simulate'
/** While the playhead moves, the plates are looked at again no sooner than this after the last time. */
const EVERY_MS = 500

/* ------------------------------------------------------- the run as this view reads it */

let aloneFor: { doc: ArchDocument; root: ID; graph: FactoryGraph } | null = null

/**
 * The graph the run on the stage names its shapes in, and the diagram on the stage as that run names it ('' the
 * main one). A run of the open inner diagram alone (the core's I7) names its shapes as if that diagram were the
 * main one: its graph is the graph of that diagram, and its scope is ''.
 */
export function stageOfRun(): { graph: FactoryGraph; scope: StationId } {
  const { doc } = useDoc.getState()
  const root = doc.openDiagramId ?? null
  if (!useRun.getState().alone || root === null) return { graph: factoryGraph(), scope: stageScope() }
  if (!aloneFor || aloneFor.doc !== doc || aloneFor.root !== root) {
    let graph: FactoryGraph
    try {
      graph = engine.readFactory(doc, { root })
    } catch {
      graph = factoryGraph()
    }
    aloneFor = { doc, root, graph }
  }
  return { graph: aloneFor.graph, scope: '' }
}

/**
 * A shape of a run at a moment, whichever diagram it is in: the picture of that diagram has it by its own id
 * there. Asked of the reader, not of the picture the stage keeps for its frame: a playhead that was just moved
 * is known here before the stage has drawn it.
 */
function nowAt(reader: RunReader, cursor: Cursor, id: StationId): StationNow | undefined {
  const cut = id.lastIndexOf('/')
  const scope = cut < 0 ? '' : id.slice(0, cut)
  const node = cut < 0 ? id : id.slice(cut + 1)
  return reader.frameAt(cursor, { scope }).stations.get(node)
}

/* ------------------------------------------------------------------------ the plates */

/** The record the plates were last worked out for, and the shape that has "Waits most" in it. */
let heldFor: FactoryRun | null = null
let held: StationId | null = null
/** What the stage was last told, as text: it is told again only when this changes. */
let told = '[]'
/** The scenario of the run the standing plates are about. */
let toldFor: ID | null = null

function tell(callouts: readonly Callout[], scenario: ID | null): void {
  const text = JSON.stringify(callouts)
  toldFor = scenario
  if (text === told) return
  told = text
  useRun.getState().setCallouts(OWNER, callouts)
}

/** The run it is compared with, as what it came to: its record's totals once that is whole, its summary's until then, and for a kept run. */
function comparedFacts(comparing: RunState['comparing']): RunFacts | null {
  if (!comparing) return null
  return comparing.run ? { totals: comparing.run.totals, stations: comparing.run.stations } : { totals: comparing.summary.totals, stations: comparing.summary.stations }
}

/** The findings about the run on the stage, and the record and the graph they were asked for: asked once for each. */
let found: { run: FactoryRun; graph: FactoryGraph; findings: readonly RunFinding[] } | null = null

/**
 * The findings about a run (`findingsOf`, the module Simulate shares with Observe), for the plate "Failed, with
 * no way on". They do not change with the playhead, so they are asked for once for a record. Undefined when
 * there are none, or they cannot be read: the plates then read the record itself.
 */
function findingsFor(run: FactoryRun, graph: FactoryGraph, reader: RunReader): readonly RunFinding[] | undefined {
  if (!found || found.run !== run || found.graph !== graph) {
    let findings: readonly RunFinding[] = []
    try {
      findings = findingsOf(run, graph, reader)
    } catch (error) {
      console.error('Simulate could not read the findings of the run', error)
    }
    found = { run, graph, findings }
  }
  return found.findings.length > 0 ? found.findings : undefined
}

function setPlates(): void {
  const { run, status, comparing } = useRun.getState()
  const reader = runReader()
  if (!run || !reader || status === 'none') {
    heldFor = null
    held = null
    tell([], null)
    return
  }
  // A record that is still being worked out has no totals yet. The plates of the run before it stand until
  // it is whole, unless they are about another scenario.
  if (status === 'working') {
    if (toldFor !== run.scenario.id) tell([], run.scenario.id)
    return
  }
  const { graph, scope } = stageOfRun()
  const { time, cursor } = playhead()
  if (heldFor !== run) {
    heldFor = run
    held = null
  }
  let waitsMost: PlateInput['waitsMost'] = null
  try {
    held = waitsMostSoFar(reader, graph, time, held)
    if (held !== null) {
      const now = nowAt(reader, cursor, held)
      const soFar = reader.station(held, time)
      const other = comparing ? baselineReader() : null
      waitsMost = {
        at: held,
        waiting: now?.waiting ?? 0,
        oldest: now?.oldest ?? 0,
        // A compared run that does not know the shape has no "was" to say.
        was: other ? (nowAt(other, cursor, held)?.waiting ?? null) : null,
        longestLine: soFar.longestLine,
        longestWait: soFar.longestWait,
      }
    }
    // One voice about waiting on the stage: while the signs of what work waits for are
    // shown, "Waits most" is not drawn. Which shape has it is followed all the same, so that with the signs
    // turned off the plate stands where it would have stood.
    const signs = useUI.getState().waits
    const input: PlateInput = { run, graph, whatIf: onStage(), compared: comparedFacts(comparing), scope, waitsMost, findings: findingsFor(run, graph, reader), signs }
    tell(plates(input), run.scenario.id)
  } catch (error) {
    // A record that cannot be read at this moment has no plates; the run and the stage go on.
    console.error('Simulate could not set its plates', error)
    tell([], run.scenario.id)
  }
}

/* ----------------------------------------------------------------------- the caption */

/**
 * The headline of the scorecard, as the card has it, for a picture and for a video (10.9): "A working week, with
 * a second reviewer: … Simulated." The run it is compared with is called what the runtime calls it.
 */
function captionText(): string | null {
  const { run, status, comparing, advice: problems } = useRun.getState()
  if (!run || status === 'none') return null
  const { graph } = stageOfRun()
  const facts = comparedFacts(comparing)
  return headline(
    scorecard({
      run: status === 'working' ? null : run,
      graph,
      scenario: openScenario(),
      whatIf: onStage(),
      compared: facts && comparing ? { ...facts, name: comparing.name } : null,
      problems,
    }),
  )
}

/* ------------------------------------------------------------------------- following */

/**
 * Starts setting this view's plates and its caption in an export. Returns the function that stops it: that
 * takes the plates off, and the caption if it is this view's.
 */
export function startStageNotes(): () => void {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let after: ReturnType<typeof setTimeout> | null = null
  let lastLook = 0
  /** The playhead the plates were last looked at for. */
  let lookedAt: Seconds | null = null
  /** True while a picture or a clip is being taken, and the frame of the browser this waits for then. */
  let exporting = false
  let frame: number | null = null
  /** The caption this view set for an export, and what was there before it. */
  let caption: { set: RunState['caption']; before: RunState['caption'] } | null = null

  const look = (): void => {
    if (stopped) return
    if (timer !== null) clearTimeout(timer)
    timer = null
    lastLook = Date.now()
    lookedAt = playhead().time
    setPlates()
  }
  /**
   * Looks now, and once more when whoever changed the stores has finished: what is set right after a run comes
   * onto the stage (which what-if it was worked out with) is then in the list too.
   */
  const lookNow = (): void => {
    look()
    if (stopped || after !== null) return
    after = setTimeout(() => {
      after = null
      look()
    }, 0)
  }
  /** Looks again soon: at once when the last look is long enough ago, else when it will be. */
  const lookSoon = (): void => {
    if (stopped || timer !== null) return
    const wait = EVERY_MS - (Date.now() - lastLook)
    if (wait <= 0) look()
    else timer = setTimeout(look, wait)
  }

  /**
   * While a picture is taken of a run that plays, the playhead goes on for the frames the exporter waits before
   * it holds the scene still, and none of them need be published. After each frame the browser draws, the plates
   * are looked at again if the playhead has moved since: the frame that is kept then has the plates of its moment.
   */
  const watchFrames = (): void => {
    if (stopped || !exporting || frame !== null || typeof requestAnimationFrame !== 'function') return
    frame = requestAnimationFrame(() => {
      frame = null
      if (stopped || !exporting) return
      if (playhead().time !== lookedAt) look()
      watchFrames()
    })
  }

  const exportChanged = (on: boolean): void => {
    exporting = on
    if (on) {
      // The picture is the stage at the playhead (section 9): the plates are of this moment, not of the last look.
      look()
      watchFrames()
    } else if (frame !== null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
      frame = null
    }
    if (on && caption === null) {
      let text: string | null = null
      try {
        text = captionText()
      } catch (error) {
        console.error('Simulate could not write its caption', error)
      }
      if (text === null) return
      const set = { text }
      caption = { set, before: useRun.getState().caption }
      useRun.getState().setCaption(set)
    } else if (!on && caption !== null) {
      // Taken off only if it is still the one set here.
      if (useRun.getState().caption === caption.set) useRun.getState().setCaption(caption.before)
      caption = null
    }
  }

  const stopRun = useRun.subscribe((state, before) => {
    // What changes which plates stand, or what they say, is looked at straight away; a playhead that only
    // moved, twice a second. In an export it is looked at every time the playhead is published: an exporter steps
    // the frames of a clip as fast as it can draw them, and half a second of the clock on the wall is many of them.
    if (state.run !== before.run || state.status !== before.status || state.comparing !== before.comparing || state.alone !== before.alone || state.whatIf !== before.whatIf) lookNow()
    else if (state.time !== before.time || state.beat !== before.beat) {
      if (exporting) look()
      else lookSoon()
    }
  })
  const stopUI = useUI.subscribe((state, before) => {
    if (state.exporting !== before.exporting) exportChanged(state.exporting)
    // Another scenario in hand, and the signs of what work waits for turned on or off (Alt+W): "Waits most"
    // stands only while they are off.
    if (state.scenarioId !== before.scenarioId || state.waits !== before.waits) lookNow()
  })
  // The diagram that is open, and a what-if that was renamed, edited or deleted: both are in the document.
  const stopDoc = useDoc.subscribe((state, before) => {
    if (state.doc.openDiagramId !== before.doc.openDiagramId || state.doc.factory !== before.doc.factory) lookNow()
  })

  lookNow()
  if (useUI.getState().exporting) exportChanged(true)

  return () => {
    if (stopped) return
    stopped = true
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (after !== null) clearTimeout(after)
    after = null
    if (frame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
    frame = null
    exporting = false
    stopRun()
    stopUI()
    stopDoc()
    if (caption !== null && useRun.getState().caption === caption.set) useRun.getState().setCaption(caption.before)
    caption = null
    heldFor = null
    held = null
    found = null
    toldFor = null
    told = '[]'
    useRun.getState().setCallouts(OWNER, [])
  }
}
