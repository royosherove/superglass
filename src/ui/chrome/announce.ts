/**
 * What a screen reader is told about the stage: one short sentence each time something that matters changes
 * (finding a11y-10). The canvas is a picture to assistive technology, so everything the keyboard does on it
 * (select the next shape, switch to 3D, hide a layer, open the diagram inside a shape) would otherwise happen
 * in silence. The status bar holds one visually hidden, polite status region; this decides what goes in it.
 *
 * Pure: two snapshots in, a sentence (or nothing) out, so every sentence can be tested.
 */

import { loopPointHeard } from '../../commands/defs/homeLoopWords'
import { isBuiltInView } from '../../store/uiStore'
import { SIGNS_FOR_WAITING } from '../../factory/words/shellNames'
import { setOn } from '../../runDebug/words'
import type { LoopPointsCount } from '../../scene/handles/loopPoints'
import { FACTORY_VIEW_INFO, viewName as nameOfView } from '../factory/views'
import { cutSentence } from '../layers/layerMath'
import type { CutWords } from '../layers/layerMath'

export interface StageFacts {
  /** Identity of the document on the stage: another id is another diagram. */
  documentId: string
  documentName: string
  /** How many diagrams deep the stage is: 0 for the main diagram, 1 for the diagram inside one of its shapes… */
  depth: number
  /** Name of the diagram inside a shape that is open; null while the main diagram is. */
  inside: string | null
  viewMode: '2d' | '3d'
  layer: { id: string; name: string; visible: boolean; locked: boolean } | null
  selectedNodes: number
  selectedEdges: number
  /** Ids of what is selected, joined: tells one selection from another of the same size. */
  selectionKey: string
  /** The one selected shape, when exactly one shape and nothing else is selected. */
  shape: { name: string; kind: string; layer: string } | null
  /** The one selected connector, when exactly one connector and nothing else is selected. */
  connector: { from: string; to: string; label: string } | null
  /**
   * What the picked band, bar or whole Sankey carries, in the words of the status line (`sankeyPickNow` of
   * ./sankeyPicked.ts). Null or absent for every other selection.
   */
  sankey?: string | null
  /**
   * The amounts of that sentence by themselves (`sankeyPickAmountsNow` of ./sankeyPicked.ts): while the pick
   * stands the sentence is said again when they change, and for no other change of its words.
   */
  sankeyAmounts?: string | null
  /** "Show only" (section 4.17): how many shapes are on the stage out of how many; null while all are. */
  showing: { shown: number; total: number } | null
  /**
   * The cut (scene/stage/sheets/layerCut.ts): only one layer and the layers beneath it are on the stage, held
   * or pinned. Null or absent while there is none.
   */
  cut?: CutWords | null
  /**
   * The points of the picked loop as the stage draws them, and which is in hand (scene/handles/loopPoints.ts): the
   * larger dot of the point in hand is a picture. Null or absent while no loop is picked.
   */
  loopPoints?: LoopPointsCount | null
  /** The data flow is running. */
  playing: boolean
  /**
   * Which of the app's two interfaces is in use, and the AI factory view that is open in it
   * (docs/design/ai-factory-core.md, section 1). A key switches either, and nothing on the stage says so.
   */
  appMode: 'factory' | 'basic'
  factoryView: 'build' | 'story' | 'simulate' | 'observe' | 'bottleneck' | 'movie' | 'phases' | `x-${string}`
  /** The scenario is playing: the run on the stage is moving by itself (AI factory). */
  running: boolean
  /** The run on the stage rests at its end: what the scenario is said to be when it stops playing there. Absent: a pause. */
  atEnd?: boolean
  /**
   * The signs of what work waits for are on (`useUI.waits`; docs/design/ai-factory-toc.md, T2.6). A key
   * switches them, and with no run on the stage nothing a person can see says so. Absent: not said.
   */
  waits?: boolean
  /**
   * How many of the selected shapes have a breakpoint (src/store/runDebug.ts). Its mark is drawn in the canvas,
   * which a screen reader does not read: the selection's sentence says it, and says it anew when one is set
   * (a set is no message on the page). Absent: not said.
   */
  breakpoints?: number
  /**
   * The stop at a breakpoint that the region says, where no message on the page says it: what is said of it,
   * and which stop it is of those that came, so that a stop that reads like the one before it is still news.
   * Null or absent: not said.
   */
  stop?: { sentence: string; nth: number } | null
  /** Where the diagram is kept, when that is worth saying aloud (it became safe, or work is at risk); else null. */
  keeping: string | null
}

function shapes(count: number): string {
  return `${count} ${count === 1 ? 'shape' : 'shapes'}`
}

function connectors(count: number): string {
  return `${count} ${count === 1 ? 'connector' : 'connectors'}`
}

/**
 * "Layer People" for a layer called People. A name that already says it is a layer is not prefixed again:
 * every new layer is called "Layer 4" or the like, and "Layer Layer 4" is what that would make of it.
 */
function layerTitle(name: string, lead: 'Layer' | 'layer' = 'Layer'): string {
  const flat = name.trim() || 'Unnamed layer'
  return /\blayer\b/i.test(flat) ? flat : `${lead} ${flat}`
}

function layerSentence(layer: NonNullable<StageFacts['layer']>): string {
  const title = layerTitle(layer.name)
  if (!layer.visible) return `${title}, hidden`
  if (layer.locked) return `${title}, locked`
  return title
}

/** A view by the word on its tab: the one table of names (`FACTORY_VIEW_INFO`), never the id with a capital. */
const viewName = (view: StageFacts['factoryView']): string => (isBuiltInView(view) ? FACTORY_VIEW_INFO[view].name : nameOfView(view))

/** The selection's sentence, and after it the breakpoints on what is selected: "Reconcile, agent, layer Agents, selected, breakpoint set". */
function selectionSentence(facts: StageFacts): string {
  const set = facts.breakpoints ?? 0
  if (set === 0) return whatIsSelected(facts)
  const marked = setOn(set, facts.selectedNodes)
  // What a part of a Sankey carries ends with its stop: the breakpoints on it are a sentence after it.
  return facts.sankey ? `${facts.sankey} ${marked[0].toUpperCase()}${marked.slice(1)}.` : `${whatIsSelected(facts)}, ${marked}`
}

function whatIsSelected(facts: StageFacts): string {
  const { selectedNodes, selectedEdges, shape, connector } = facts
  // A picked band, bar or whole Sankey is said as the status line says it: when it is picked, and again when an amount of it changes.
  if (facts.sankey) return facts.sankey
  if (shape) {
    // A shape that still carries the name of what it is ("Production issue", a production issue) says it once.
    const kind = shape.kind && shape.kind.toLowerCase() !== shape.name.toLowerCase() ? `, ${shape.kind}` : ''
    return `${shape.name}${kind}, ${layerTitle(shape.layer, 'layer')}, selected`
  }
  if (connector) {
    const named = connector.label ? `, ${connector.label}` : ''
    return `Connector from ${connector.from} to ${connector.to}${named}, selected`
  }
  if (selectedNodes + selectedEdges === 0) return 'Nothing selected'
  if (selectedEdges === 0) return `${shapes(selectedNodes)} selected`
  if (selectedNodes === 0) return `${connectors(selectedEdges)} selected`
  return `${shapes(selectedNodes)} and ${connectors(selectedEdges)} selected`
}

/**
 * The sentence for going from `previous` to `next`, or null when nothing worth saying changed. When several
 * things change in one go (opening a diagram also moves the active layer and clears the selection) the one
 * that explains the others is said, and only that.
 */
export function announcement(previous: StageFacts, next: StageFacts): string | null {
  if (next.documentId !== previous.documentId) return `Opened ${next.documentName}`

  if (next.depth > previous.depth && next.inside !== null) return `Opened ${next.inside}`
  if (next.depth < previous.depth) return `Back in ${next.inside ?? next.documentName}`

  // The interface explains what changes with it (what was playing stops, the view may be another one).
  if (next.appMode !== previous.appMode) {
    return next.appMode === 'factory' ? `AI factory interface, ${viewName(next.factoryView)} view` : 'Basic interface'
  }
  if (next.appMode === 'factory' && next.factoryView !== previous.factoryView) return `${viewName(next.factoryView)} view`

  if (next.viewMode !== previous.viewMode) return next.viewMode === '3d' ? '3D view' : '2D view'

  // The cut is said once when it comes, in the words of the status bar, and once when it goes. A hold makes its
  // layer the active one as well: the cut is what explains that.
  const cutBefore = previous.cut ? cutSentence(previous.cut) : null
  const cutNow = next.cut ? cutSentence(next.cut) : null
  if (cutNow !== cutBefore) return cutNow ?? 'Showing every layer'

  const was = previous.showing
  const now = next.showing
  if ((was === null) !== (now === null) || (was && now && was.shown !== now.shown)) {
    return now ? `Showing only ${now.shown} of ${shapes(now.total)}` : 'Showing everything'
  }

  const reselected = next.selectionKey !== previous.selectionKey

  if (next.layer && previous.layer) {
    if (next.layer.id !== previous.layer.id) {
      // The active layer follows the selection. When that is why it changed, what was selected is the news,
      // and its sentence names the layer it is on; the layer alone would leave the shape unnamed.
      if (reselected && next.selectedNodes + next.selectedEdges > 0) return selectionSentence(next)
      return layerSentence(next.layer)
    }
    const title = layerTitle(next.layer.name)
    if (next.layer.visible !== previous.layer.visible) return `${title} ${next.layer.visible ? 'shown' : 'hidden'}`
    if (next.layer.locked !== previous.layer.locked) return `${title} ${next.layer.locked ? 'locked' : 'unlocked'}`
  }

  if (reselected) return selectionSentence(next)

  // An amount of the picked band, bar or Sankey changed: the sentence of the status line is said again, with the new sums.
  if (next.sankey && (next.sankeyAmounts ?? null) !== (previous.sankeyAmounts ?? null)) return next.sankey

  // A breakpoint was set on what is selected: nothing but its mark on the stage says so. One that is cleared has its own message on the page.
  if ((next.breakpoints ?? 0) > (previous.breakpoints ?? 0)) return selectionSentence(next)

  // Another point of the picked loop came in hand, or the point was let go and the loop stays picked.
  const point = next.loopPoints
  const pointBefore = previous.loopPoints
  if (point && (point.inHand !== (pointBefore?.inHand ?? null) || (point.inHand !== null && point.of !== pointBefore?.of))) {
    return loopPointHeard(point.inHand, point.of)
  }

  // The switch of the signs (Alt+W): said in AI factory, where it shows; Basic draws no run.
  if (next.appMode === 'factory' && next.waits !== undefined && previous.waits !== undefined && next.waits !== previous.waits) {
    return `The ${SIGNS_FOR_WAITING}: ${next.waits ? 'shown' : 'hidden'}`
  }

  // A run or the data flow came to stand at a breakpoint: where, and what arrived there, explains the pause. One that ended says nothing by itself.
  if (next.stop && next.stop.nth !== previous.stop?.nth) return next.stop.sentence

  if (next.playing !== previous.playing) return next.playing ? 'Data flow playing' : 'Data flow paused'
  if (next.running !== previous.running) return next.running ? 'Scenario playing' : next.atEnd ? 'Scenario at the end' : 'Scenario paused'

  if (next.keeping !== previous.keeping && next.keeping !== null) return next.keeping

  return null
}

export interface Settled {
  /** What to say now; null when nothing worth saying changed. */
  sentence: string | null
  /** The facts the next change is compared against. */
  facts: StageFacts
  /** A stop at a breakpoint came, or where the diagram is kept changed, and has not been said yet: it waits for a quiet moment. */
  owed: boolean
}

/**
 * Brings the region up to date: the sentence for going from `previous` to `next`, and what to compare the next
 * change against. One sentence is said per change, and where the diagram is kept is the last thing asked
 * about, so the edit that first puts work at risk says what it selected instead. That news must not be lost
 * (no toast says it in an example opened from a link): the facts keep the old value, which leaves it owed,
 * and it is said the next time nothing else is. A stop at a breakpoint that lost its turn (the stage opened
 * the diagram it is in, in the same change) is owed the same way, for as long as it stands.
 *
 * `holdNews` asks for owed news to wait a little longer: the sentence it made way for is still being read out,
 * and a polite region that changes again at once is read once, with the later words.
 */
export function settle(previous: StageFacts, next: StageFacts, holdNews = false): Settled {
  const said = announcement(previous, next)
  const stop = next.stop?.sentence ?? null
  const sentence = holdNews && said !== null && (said === stop || said === next.keeping) ? null : said
  const stopOwed = stop !== null && next.stop?.nth !== previous.stop?.nth && sentence !== stop
  const keepingOwed = next.keeping !== null && next.keeping !== previous.keeping && sentence !== next.keeping
  const facts = { ...next, ...(stopOwed && { stop: previous.stop }), ...(keepingOwed && { keeping: previous.keeping }) }
  return { sentence, facts, owed: stopOwed || keepingOwed }
}

/**
 * What is said when the stage's sentence and the sentence of a wait come at one moment (a shape that carries a
 * sign is selected: docs/design/ai-factory-toc.md, T2.5): the stage's first, as a sentence, then the wait's.
 * A polite region that changes twice at once is read once, with the later words, so the two are one message.
 * Null when there is neither.
 */
export function withWait(sentence: string | null, wait: string | null): string | null {
  if (!sentence) return wait || null
  if (!wait) return sentence
  return `${/[.!?…]$/.test(sentence) ? sentence : `${sentence}.`} ${wait}`
}

/**
 * The words of the caption on the stage as a screen reader hears them (docs/design/ai-factory-spec.md, 6.5):
 * its title, then its text, each on one line. A title that ends no sentence gets a full stop, so the two are
 * not run together. Null when there is no caption, or one with nothing in it.
 */
export function captionWords(caption: { title?: string; text: string } | null | undefined): string | null {
  if (!caption) return null
  const line = (words: string | undefined): string => (words ?? '').replace(/\s+/g, ' ').trim()
  const title = line(caption.title)
  const text = line(caption.text)
  if (!title) return text || null
  const head = /[.!?…:]$/.test(title) ? title : `${title}.`
  return text ? `${head} ${text}` : head
}
