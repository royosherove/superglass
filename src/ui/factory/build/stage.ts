import { isHoldingSelection } from '../../../commands/hold'
import { inputHeld, isTextInput } from '../../../commands/registry'
import { useRun } from '../../../factory'
import type { Callout, RunState } from '../../../factory'
import type { Finding } from '../../../factory/advice'
import type { Tone } from '../../../model/factory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { isImeKey } from '../../kit/chord'
import { useShell } from '../shell'
import { goToFinding, layerOf, leaveFinding } from './goTo'
import { findings, useBuild } from './store'

/**
 * What Build tells the stage (docs/design/ai-factory-spec.md, 8.7): the plate and the spotlight of the open
 * finding, and nothing else. Through `useRun`, and through nothing else.
 *
 * While Build is open the stage follows the store (`useBuild`) and the list (`findings()`): the open finding is
 * one plate and, when it is about more than one thing, a spotlight on what it involves. It is closed when the
 * selection moves off it, by Esc, and when it is gone from the list, also when that is found out as a drag
 * ends. None of it needs a run on the stage, and none is made: Build is about the factory.
 *
 * Build is quiet at rest (6.3) and never sets the lens: what the shapes show is the lens of every view, one
 * press of 9 away, and the lines and the marks are the runtime's to draw. A finding that the shell was asked to
 * open (`openFinding(id)`, 5.7: the chip's "worth fixing", every "See it in Build") is gone to here, when Build
 * opens and while it is open.
 */

/** The owner of Build's callouts on the stage. */
const OWNER = 'build'

const TONES: Record<Finding['level'], Tone> = { error: 'bad', warning: 'warn', hint: 'plain' }

type Spotlight = NonNullable<RunState['spotlight']>

/** Stops following the stores; null while Build is closed. */
let stop: (() => void) | null = null
/** The spotlight Build put on the stage, to tell it from somebody else's; and what it and the callout were made from. */
let lit: Spotlight | null = null
let painted = ''

function onStage(finding: Finding): boolean {
  if ('scenario' in finding.at) return false
  return (finding.at.diagram ?? null) === (useDoc.getState().doc.openDiagramId ?? null)
}

/** The open finding as the list has it now; undefined when none is open or it is gone. */
function openFinding(): Finding | undefined {
  const { openFinding: id } = useBuild.getState()
  return id === null ? undefined : findings().find((one) => one.id === id)
}

/** What a finding pins and lights: its callout, and a spotlight when it is about more than one thing. */
function findingOnStage(finding: Finding): { callouts: Callout[]; spotlight: Spotlight | null } {
  const { doc } = useDoc.getState()
  const { at } = finding
  if (!onStage(finding) || 'scenario' in at) return { callouts: [], spotlight: null }
  // On a layer the person hid there is nothing to pin a plate to, and nothing to step back from.
  if (layerOf(doc, at)?.visible === false) return { callouts: [], spotlight: null }
  const place = 'node' in at ? (doc.nodes[at.node] ? { node: at.node } : null) : doc.edges[at.edge] ? { edge: at.edge } : null
  const callouts: Callout[] = place ? [{ id: `build:${finding.id}`, at: place, title: finding.title, text: finding.say, tone: TONES[finding.level] }] : []
  const nodes = finding.involves.nodes.filter((id) => doc.nodes[id])
  const edges = finding.involves.edges.filter((id) => doc.edges[id])
  return { callouts, spotlight: nodes.length + edges.length > 1 ? { nodes, edges } : null }
}

/** What the last look at the stores was made from: nothing is worked out again while all of it is the same. */
let seen: readonly unknown[] = []

/** Puts on the stage what the store and the list say now. Does nothing when that is what is there already. */
function paint(): void {
  const finding = openFinding()
  const { doc } = useDoc.getState()
  // The finding as the list has it, the diagram on the stage, and whether its layer is shown: a plate is pinned
  // to nothing on a layer the person hid, and is back when the layer is.
  const shown = finding && !('scenario' in finding.at) ? layerOf(doc, finding.at)?.visible !== false : true
  const looked = [finding, doc.openDiagramId ?? null, shown]
  if (looked.length === seen.length && looked.every((one, i) => one === seen[i])) return
  seen = looked
  const { callouts, spotlight } = finding ? findingOnStage(finding) : { callouts: [], spotlight: null }
  const next = JSON.stringify([callouts, spotlight])
  if (next === painted) return
  painted = next
  // Build is about the factory, not about a run: the stage pins a plate and steps the rest back with none on it.
  const run = useRun.getState()
  run.setCallouts(OWNER, callouts)
  if (spotlight) {
    lit = spotlight
    run.setSpotlight(spotlight)
  } else {
    // Only Build's own spotlight is taken off: one that something else put there since is left alone.
    if (lit !== null && run.spotlight === lit) run.setSpotlight(null)
    lit = null
  }
}

/** Nothing of Build's is on the stage, as far as Build knows: the next look puts on what is wanted. */
function forget(): void {
  painted = ''
  seen = []
  lit = null
}

/** A finding is closed when it is gone from the list. */
function followList(): void {
  const { openFinding: id } = useBuild.getState()
  if (id !== null && !findings().some((one) => one.id === id)) useBuild.getState().setOpenFinding(null)
  paint()
}

/** A finding is closed when the selection moves off it: when none of what it is about is selected any more. */
function followSelection(): void {
  const finding = openFinding()
  if (!finding) return
  const { nodeIds, edgeIds } = useUI.getState().selection
  const held = [finding.at, ...finding.all].some((ref) => ('node' in ref ? nodeIds.includes(ref.node) : 'edge' in ref && edgeIds.includes(ref.edge)))
  if (!held) useBuild.getState().setOpenFinding(null)
}

/**
 * Esc closes the open finding. With something selected that is the selection's doing: Esc clears it, and the
 * finding goes when the selection moves off it. A finding that selected nothing (it is about a scenario or one
 * of its steps, or on a layer the person hid) is closed here, where Esc would otherwise go on to "show
 * everything" or leave the open diagram: one press does one thing. Heard on `document`, so after the control
 * that has the keyboard and before the app's own keys on `window`, and only when the stage's Esc has nothing
 * to do before the selection: no dialog, no field being typed in, no drag, no armed tool, no adding to the
 * selection.
 */
function onEscape(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.defaultPrevented || isImeKey(e) || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  if (useBuild.getState().openFinding === null) return
  const ui = useUI.getState()
  if (ui.dialog !== null || ui.gesture !== null || ui.tool !== 'select' || inputHeld()) return
  if (ui.selection.nodeIds.length > 0 || ui.selection.edgeIds.length > 0) return
  if (isHoldingSelection() || isTextInput(e.target)) return
  e.preventDefault()
  e.stopPropagation()
  leaveFinding()
}

/** Listens for Esc while Build is open. Returns what stops it. */
function followEscape(): () => void {
  if (typeof document === 'undefined') return () => {}
  const page = document
  page.addEventListener('keydown', onEscape)
  return () => page.removeEventListener('keydown', onEscape)
}

/**
 * Goes to the finding the shell was asked to open (`openFinding(id)` leaves its id in `useShell.wantedFinding`),
 * and puts null back: once, whether or not the list still has it. An idea is shown first, so that its row is in
 * the list the dock walks.
 */
function followWanted(): void {
  const id = useShell.getState().wantedFinding
  if (id === null) return
  useShell.setState({ wantedFinding: null })
  const wanted = findings().find((one) => one.id === id)
  if (!wanted) return
  if (wanted.level === 'hint') useBuild.getState().setShowIdeas(true)
  void goToFinding(id)
}

/**
 * Build opens: the whole drawing stays lit while a run plays (the person is still building), and from now on
 * the stage follows the store and the list. What the shapes show is left as it is: the lens is the person's.
 */
export function enterBuild(): void {
  if (stop) leaveBuild()
  useRun.getState().setLightBeats(false)

  const stopBuild = useBuild.subscribe((state, before) => {
    if (state.openFinding !== before.openFinding) paint()
  })
  const stopDoc = useDoc.subscribe((state, before) => {
    if (state.doc === before.doc) {
      // A drag or a slider was let go: the document is the same one, but where the shapes came to stand is
      // read only now, and the list may no longer have the finding that is open.
      if (!state.inGesture()) followList()
      return
    }
    // Another document on the stage: the run was dropped, and with it everything that was pinned and lit.
    if (state.doc.id !== before.doc.id) forget()
    followList()
  })
  const stopUI = useUI.subscribe((state, before) => {
    if (state.selection !== before.selection) followSelection()
    if (state.scenarioId !== before.scenarioId) followList()
  })
  const stopShell = useShell.subscribe((state, before) => {
    if (state.wantedFinding !== before.wantedFinding) followWanted()
  })
  // The list is the runtime's: whenever it says something else, the open finding is looked for in it again.
  const stopList = useRun.subscribe((state, before) => {
    if (state.advice !== before.advice) followList()
  })
  const stopKeys = followEscape()
  stop = () => {
    stopBuild()
    stopDoc()
    stopUI()
    stopShell()
    stopList()
    stopKeys()
  }
  forget()
  paint()
  followWanted()
}

/**
 * Build closes: its plate and its spotlight are taken off the stage, the open finding is closed, and the beats
 * are lit again.
 */
export function leaveBuild(): void {
  stop?.()
  stop = null
  const run = useRun.getState()
  run.setCallouts(OWNER, [])
  if (lit !== null && run.spotlight === lit) run.setSpotlight(null)
  forget()
  useBuild.getState().setOpenFinding(null)
  run.setLightBeats(true)
}

/** For tests: Build closed, with nothing of it on the stage. */
export function resetBuildStage(): void {
  if (stop) leaveBuild()
}
