import { useEffect, useRef, useState } from 'react'
import { useRun } from '../../factory'
import { conceptById, KINDS } from '../../model/defaults'
import { diagramDepth, isInsideSubDiagram, openDiagramName } from '../../model/diagrams'
import { labelWords } from '../../model/noteDocPlain'
import type { ArchDocument, NodeItem } from '../../model/types'
import { useHandleState } from '../../scene/handles/handleStore'
import { pickedLoopPoints } from '../../scene/handles/loopPoints'
import { cutIn } from '../../scene/stage/sheets/layerCut'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { breakpointsNow, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { stopWordsNow } from '../breakpoints/onStop'
import { restsAtEnd } from '../factory/readout'
import { captionWords, settle, withWait } from './announce'
import type { StageFacts } from './announce'
import type { Keeping } from './keeping'
import { placeLineStands } from './leanStands'
import { sankeyPickAmountsNow, sankeyPickNow } from './sankeyPicked'
import { ASK_AGAIN_MS, waitVoiceNow } from './useStatus'

/** Store wiring for the status region a screen reader hears (see `announce.ts`). */

/** How long things must have been changing before the region is brought up to date: one sentence per action. */
const SETTLE_MS = 150
/**
 * How long news that had to wait (where the diagram is kept, when another sentence was said instead) is held
 * back after that sentence: long enough for it to be read out first.
 */
const OWED_MS = 2500
/**
 * How long the caption on the stage must have stood before it is read out: a third of a second. A caption that
 * is being typed changes at every letter, and must not be read letter by letter.
 */
export const CAPTION_MS = 333

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** "Diamond" as it reads in the middle of a sentence; a name that starts with an abbreviation is left alone. */
function midSentence(name: string): string {
  return /^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name
}

function kindOf(node: NodeItem): string {
  const concept = conceptById(node.concept)
  // A service of AWS is called by its own name, as AWS writes it: "Amazon Nova Pro", never "amazon Nova Pro".
  if (concept?.aws) return concept.name
  return midSentence(concept?.name ?? KINDS[node.kind]?.name ?? 'shape')
}

function nameOf(doc: ArchDocument, nodeId: string): string {
  const node = doc.nodes[nodeId]
  return (node && oneLine(labelWords(node))) || 'an unnamed shape'
}

function layerName(doc: ArchDocument, layerId: string): string {
  return oneLine(doc.layers.find((l) => l.id === layerId)?.name ?? '') || 'Unnamed layer'
}

/**
 * Said aloud only when it became safe or work is at risk: the quiet states in between are not news. A state
 * that is merely on its way (a workspace diagram being saved after every change) leaves what was last said
 * standing, so "Saved to the workspace" is heard once and not after each edit.
 */
function keepingNews(keeping: Keeping, last: string | null): string | null {
  if (keeping.tone === 'busy') return last
  return keeping.tone === 'risk' || keeping.tone === 'safe' ? keeping.label : null
}

/** `stopsCome`: how many stops the breakpoints' store has written since the region came. */
function stageFacts(keeping: Keeping, lastNews: string | null, stopsCome: number): StageFacts {
  const { doc } = useDoc.getState()
  // What is selected is called as the stage draws it; everything else is the drawing's own.
  const drawn = withShapesOnStage(doc)
  const ui = useUI.getState()
  const { nodeIds, edgeIds } = ui.selection
  const layer = doc.layers.find((l) => l.id === ui.activeLayerId) ?? null
  const node = nodeIds.length === 1 && edgeIds.length === 0 ? drawn.nodes[nodeIds[0]] : undefined
  const edge = edgeIds.length === 1 && nodeIds.length === 0 ? doc.edges[edgeIds[0]] : undefined
  // A set a story holds is the telling, not "show only" (the specification, 6.6): nothing is said of it.
  const shownIds = ui.shownBy === 'person' ? ui.shownNodeIds : null
  // Where the place line of the simple UI stands no message says a stop at a breakpoint, so the region does; elsewhere nothing of a run is read for it.
  const stop = placeLineStands() ? stopWordsNow() : null

  return {
    documentId: doc.id,
    documentName: oneLine(doc.name) || 'Untitled diagram',
    depth: diagramDepth(doc),
    inside: isInsideSubDiagram(doc) ? oneLine(openDiagramName(doc)) || 'the diagram inside' : null,
    viewMode: ui.viewMode,
    layer: layer && { id: layer.id, name: layer.name, visible: layer.visible, locked: layer.locked },
    selectedNodes: nodeIds.length,
    selectedEdges: edgeIds.length,
    selectionKey: [...nodeIds, ...edgeIds].join(' '),
    shape: node ? { name: oneLine(labelWords(node)) || 'Unnamed', kind: kindOf(node), layer: layerName(doc, node.layerId) } : null,
    connector: edge
      ? { from: nameOf(drawn, edge.source.nodeId), to: nameOf(drawn, edge.target.nodeId), label: oneLine(edge.label) }
      : null,
    sankey: sankeyPickNow(),
    sankeyAmounts: sankeyPickAmountsNow(),
    showing: shownIds
      ? { shown: shownIds.reduce((n, id) => (doc.nodes[id] ? n + 1 : n), 0), total: ui.phaseHolds?.shapes.length ?? Object.keys(doc.nodes).length }
      : null,
    cut: cutIn(ui, doc),
    loopPoints: pickedLoopPoints(),
    playing: useSim.getState().playing,
    appMode: ui.appMode,
    factoryView: ui.factoryView,
    running: useRun.getState().playing,
    atEnd: restsAtEnd(useRun.getState()),
    waits: ui.waits,
    breakpoints: nodeIds.filter((id) => breakpointsNow(doc).has(id)).length,
    stop: stop === null ? null : { sentence: stop, nth: stopsCome },
    keeping: keepingNews(keeping, lastNews),
  }
}

/**
 * The sentence for the status region: what just happened on the stage. It changes once per action, a moment
 * after things settle, and stays until the next one (a region that empties itself is read as nothing).
 *
 * The caption on the stage is read out here too (docs/design/ai-factory-spec.md, 6.5), so a screen reader hears
 * each step of a story: its title, then its text, once they have stood for a third of a second.
 *
 * And what work waits for where the person is (docs/design/ai-factory-toc.md, T2.5): the sentence the status
 * bar has for the selected shape that carries a sign, or for the step that rests in Build. It is said when that
 * shape is selected (after the sentence of the selection, as one message) and when the cause changes, never for
 * a count alone: a count changes four times a second while a load plays (`WaitVoice.key`).
 *
 * And a stop at a breakpoint, where the place line of the simple UI stands and no message says it: the sentence
 * of the stop in the place of the pause, once for each stop, also after a jump to the next one.
 */
export function useAnnouncement(keeping: Keeping): string {
  const [message, setMessage] = useState('')
  const latest = useRef(keeping)
  const wake = useRef<() => void>(() => {})

  useEffect(() => {
    /** How many stops the breakpoints' store has written: tells one stop from the next that reads the same. */
    let stopsCome = 0
    let last = stageFacts(latest.current, null, stopsCome)
    let timer: number | null = null
    /** Set while news is owed: it is said when this runs out, unless something else happens first. */
    let later: number | null = null
    /** Owed news is not said before this (milliseconds since 1970): the sentence said instead is being read. */
    let quietUntil = 0
    /** The wait that was said last, by whose it is and why (`WaitVoice.key`); null when nothing waited there since. */
    let saidWait: string | null = waitVoiceNow()?.key ?? null
    const update = (): void => {
      // Whichever of the two timers brought this about, the other has nothing left to do.
      if (timer !== null) window.clearTimeout(timer)
      if (later !== null) window.clearTimeout(later)
      timer = null
      later = null
      const now = Date.now()
      const { sentence, facts, owed } = settle(last, stageFacts(latest.current, last.keeping, stopsCome), now < quietUntil)
      last = facts
      // The wait where the person is, when it is another shape's or another cause than was said last.
      const wait = waitVoiceNow()
      const words = withWait(sentence, wait !== null && wait.key !== saidWait ? wait.sentence : null)
      saidWait = wait?.key ?? null
      if (words) {
        // The same sentence twice in a row must still be heard: a trailing no-break space makes it new text.
        setMessage((shown) => (shown === words ? `${words}\u00a0` : words))
      }
      if (sentence) quietUntil = owed ? now + OWED_MS : 0
      if (owed) later = window.setTimeout(update, Math.max(0, quietUntil - now))
    }
    const schedule = (): void => {
      timer ??= window.setTimeout(update, SETTLE_MS)
    }
    wake.current = schedule

    /** The caption that was read out last; null when the stage had none since. */
    let saidCaption: string | null = null
    let captionTimer: number | null = null
    const sayCaption = (): void => {
      captionTimer = null
      const words = captionWords(useRun.getState().caption)
      // The same words still standing were read already; a caption taken off the stage is not news.
      if (words !== null && words !== saidCaption) setMessage((shown) => (shown === words ? `${words}\u00a0` : words))
      saidCaption = words
    }
    /** The caption changed: it is read once it has stood, and what was waiting to be read is dropped. */
    const captionChanged = (): void => {
      if (captionTimer !== null) window.clearTimeout(captionTimer)
      captionTimer = window.setTimeout(sayCaption, CAPTION_MS)
    }
    // A caption that is on the stage as the app opens (a link to a step of a story) is read like any other.
    if (captionWords(useRun.getState().caption) !== null) captionChanged()
    // The cause of a wait changes with the playhead, and a sign shows when a step's glide is over: no store says
    // either, so it is looked at twice a second, as the bar's hint is. A count alone changes nothing here.
    const waitWatch = window.setInterval(() => {
      if ((waitVoiceNow()?.key ?? null) !== saidWait) schedule()
    }, ASK_AGAIN_MS)
    const stops = [
      useDoc.subscribe(schedule),
      useUI.subscribe(schedule),
      useSim.subscribe(schedule),
      // The point of a picked loop in hand is kept with the handles of the stage: another point in hand is the news.
      useHandleState.subscribe((hands, before) => {
        if (hands.loopPointInHand !== before.loopPointInHand) schedule()
      }),
      // A breakpoint is set or cleared in the breakpoints' own store, and a run or the data flow comes to another stop there; what else that store keeps is no news here.
      useRunDebug.subscribe((debug, before) => {
        const anotherStop = debug.stopped !== before.stopped || debug.flowStopped !== before.flowStopped
        if (anotherStop) stopsCome += 1
        if (anotherStop || debug.kept !== before.kept) schedule()
      }),
      // The run's store changes ten times a second while a scenario plays; only its starting and stopping is news.
      useRun.subscribe((run, before) => {
        if (run.playing !== before.playing) schedule()
        if (run.caption !== before.caption && captionWords(run.caption) !== captionWords(before.caption)) captionChanged()
      }),
    ]
    return () => {
      for (const stop of stops) stop()
      if (timer !== null) window.clearTimeout(timer)
      if (later !== null) window.clearTimeout(later)
      if (captionTimer !== null) window.clearTimeout(captionTimer)
      window.clearInterval(waitWatch)
      wake.current = () => {}
    }
  }, [])

  // Where the diagram is kept comes from more stores than the three watched above: it arrives by render.
  useEffect(() => {
    latest.current = keeping
    wake.current()
  }, [keeping])

  return message
}
