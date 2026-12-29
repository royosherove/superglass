import { shortcutLabel } from '../../../commands/registry'
import { factoryGraph, openScenario, useRun } from '../../../factory'
import { runFields } from '../../../factory/build/fields'
import type { RunField } from '../../../factory/build/fields'
import type { FactoryGraph } from '../../../factory/engine/types'
import { KEEP_ARRIVING_TITLE } from '../../../factory/words/loadTitles'
import { hasLoad } from '../../../model/factory'
import type { ScenarioChange } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { SidePanelTab } from '../../../store/uiStore'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import { viewOpensOn } from '../../sidePanel/away'
import { hereFor } from './model/fields'
import { linkOf, stationsOf } from './model/whatIf'
import type { Target } from './model/whatIf'
import { describeChange } from './model/words'
import { canStage, onStage, putOnStage, targetsOfSelection } from './session'
import { startStageNotes } from './stageNotes'
import { useSimulate } from './store'

/**
 * What happens when the Simulate view opens and when it closes, what it says in the status bar while it is
 * open, and what the Agent tab offers there (docs/design/ai-factory-spec.md, 2.3, 5.3, 10.10 and 12.4). The
 * shell calls `enter` and `leave` once each (src/ui/factory/lifecycle.ts) and sets the motion in time itself.
 *
 * Opening: the view shows its tab of the side panel the first time, puts the what-if back that was last on the
 * stage for the scenario in hand, and starts setting its plates. The dock is the shell's to start, from what
 * the view registers (index.ts; `startDocks` in ../lifecycle.ts): closed, and it never opens by itself. Closing
 * takes off the stage what only this view put there (its plates, its caption, its spotlight); the what-if
 * stays, because the other views show the same run.
 *
 * Opening asks for no run and says no part: the view registers that it plays the load and shows a run the
 * moment it opens (index.ts), and the lifecycle tells the runtime both. The scenario in hand is never changed
 * by opening the view (2.3: "The scenario in hand never changes by itself"; 10.1: refused for good). One with
 * no load stays in hand, its lead on the stage: the card says so and offers "Keep work arriving for the whole run".
 */

/**
 * The tab of the side panel that was showing when the view was last left; null until it has been left once.
 * The side panel shows one tab for all four views, and the others change it on the way: Story and Observe
 * bring their own tab forward the first time they open, and Build, which has none of its own, shows Design.
 * Neither is a choice the person made here.
 */
let tabAtLeave: SidePanelTab | null = null
/** Simulate has been opened in this session. */
let tabShown = false

/**
 * The view's own tab comes forward in place of Design the first time Simulate opens in a session, as Story's
 * and Observe's do. After that the person's choice stands: the tab they had here when they left is the one they
 * come back to. The agent's chat is never taken away, at the first opening or at a later one: someone who is
 * talking to the agent, or whom the agent brought here, goes on reading it.
 */
function showTab(): void {
  const tab = tabShown ? tabAtLeave : 'view'
  tabShown = true
  // By the side panel's own rule (src/ui/sidePanel/away.ts): never in place of the chat, and a panel that a
  // person put away stays away and shows this tab when it comes back.
  if (tab !== null) viewOpensOn(tab)
}

/** What `enter` started, for `leave` to stop. */
let stopFollowing: (() => void) | null = null
let stopNotes: (() => void) | null = null

/**
 * Once the runtime can put a what-if on the stage: the one that was last there for the scenario in hand goes
 * back on it. One that is on the stage already stays, with whatever the person compared it with, and one the
 * scenario no longer has leaves "No what-if" there.
 */
function putBackWhatIf(): void {
  if (!canStage() || onStage() !== null) return
  const last = useSimulate.getState().lastWhatIf[openScenario().id] ?? null
  if (last !== null) putOnStage(last)
}

function stop(): void {
  stopFollowing?.()
  stopFollowing = null
  stopNotes?.()
  stopNotes = null
}

export function enter(): void {
  stop()
  showTab()
  putBackWhatIf()
  // Another scenario taken in hand while the view is open has its own what-if put back in the same way, and
  // so has the scenario of another document that is opened here.
  const stopScenario = useUI.subscribe((state, before) => {
    if (state.scenarioId !== before.scenarioId) putBackWhatIf()
  })
  const stopDocument = useDoc.subscribe((state, before) => {
    if (state.doc.id !== before.doc.id) putBackWhatIf()
  })
  stopFollowing = () => {
    stopScenario()
    stopDocument()
  }
  stopNotes = startStageNotes()
}

export function leave(): void {
  tabAtLeave = useUI.getState().sidePanel
  // Stopping the notes takes the plates and the caption off.
  stop()
  useRun.getState().setSpotlight(null)
}

/* ------------------------------------------------------------- the status bar */

/** A change that holds from the first second of the run to the last. */
const forWholeRun = (change: ScenarioChange): boolean => !((change.from ?? 0) > 0) && (change.until === undefined || change.until === null)

/** What a list of changes sets for one shape or connector, the later change winning; null when none of them is about it. */
function setFor(changes: readonly ScenarioChange[], target: Target, graph: FactoryGraph): ScenarioChange['set'] | null {
  const link = 'edge' in target ? linkOf(graph, target) : null
  const station = 'node' in target ? stationsOf(graph, target)[0] : undefined
  let set: ScenarioChange['set'] | null = null
  for (const change of changes) {
    if (!change?.target || !change.set) continue
    // A change may name the shape itself or its concept ("every reviewer"): either way it holds here.
    const about =
      'edge' in change.target
        ? link !== null && linkOf(graph, change.target)?.id === link.id
        : station !== undefined && stationsOf(graph, change.target).some((one) => one.id === station.id)
    if (about) set = { ...set, ...change.set } as ScenarioChange['set']
  }
  return set
}

/** A change in words with where it holds before what is drawn: "Reviewer: 2 at once in this what-if (drawn: 1)." */
function saidOf(target: Target, set: ScenarioChange['set'], where: string, graph: FactoryGraph): string {
  const words = describeChange({ target, set }, graph)
  const drawn = words.lastIndexOf(' (drawn: ')
  return drawn < 0 ? `${words} ${where}.` : `${words.slice(0, drawn)} ${where}${words.slice(drawn)}.`
}

/** The kinds of field that are a number: the card's foot leads with the first two of them (10.3). */
const NUMBERS: ReadonlySet<RunField['kind']> = new Set<RunField['kind']>(['count', 'span', 'share'])

/** The fields the card's foot shows for one shape or connector: the first two numbers Build leads with; for a call, how many times and whether it lets go. */
function leading(graph: FactoryGraph, target: Target): RunField[] {
  if ('edge' in target) {
    const link = linkOf(graph, target)
    if (!link) return []
    const { first } = runFields(link, graph)
    if (link.role === 'call') return first.filter((field) => field.key === 'times' || field.key === 'parks')
    return first.filter((field) => NUMBERS.has(field.kind)).slice(0, 2)
  }
  const station = stationsOf(graph, target)[0]
  return station ? runFields(station, graph).first.filter((field) => NUMBERS.has(field.kind)).slice(0, 2) : []
}

/**
 * The numbers the card's foot holds for what is selected (10.3, "The foot"), as the card reads them
 * (card/HereFields.tsx): the fields Build leads with for what it is (`runFields` of src/factory/build/fields),
 * and for several the ones they all lead with. None for what takes no part in a run, for the way into a diagram
 * inside a shape, for a relation, and for what Build leads with no number for (a hand-off that is the only way
 * on): the foot then says "Nothing to try here." This is what the hint names and where "Try a change here" puts
 * the cursor, so neither points at a number the card does not show.
 */
export function footNumbers(graph: FactoryGraph, targets: readonly Target[]): RunField[] {
  if (targets.length === 0 || hereFor(graph, targets).nothing !== undefined) return []
  const [first, ...rest] = targets.map((target) => leading(graph, target))
  return first.filter((field) => rest.every((fields) => fields.some((one) => one.key === field.key && one.kind === field.kind)))
}

/** The numbers the card shows for a shape or connector as they are drawn: "Reviewer: 1 at once, takes 20 min." Null when it shows none. */
function drawnOf(target: Target, graph: FactoryGraph): string | null {
  const set: Record<string, unknown> = {}
  for (const field of footNumbers(graph, [target])) if (field.value !== undefined) set[field.key] = field.value
  if (Object.keys(set).length === 0) return null
  const words = describeChange({ target, set: set as ScenarioChange['set'] }, graph)
  const tail = words.lastIndexOf(' (drawn: ')
  return `${tail < 0 ? words : words.slice(0, tail)}.`
}

/**
 * The view's sentence for the status bar, for when nothing else has one (10.10). With nothing selected: what a
 * person can do next, "Select a shape and press Shift+Q to try a change on it. Shift+6 lists what-ifs.", each
 * chord as the registry has it for its command and left out when that command has none that works. While the
 * scenario has no load the card holds no numbers (10.3: one sentence and "Keep work arriving for the whole run"), so the first half
 * says what gives it some: "Keep work arriving for the whole run to try a change on a shape." With one shape or connector selected:
 * its name and its numbers in force, "Reviewer: 2 at once in this what-if (drawn: 1)." for what the what-if on
 * the stage changes there, the same "in this scenario" for a change of the scenario's own, else the numbers the
 * card shows for it, as drawn. Null where the view has nothing to say: nothing takes part in a run, several
 * things are selected, or the card shows no number for what is.
 */
export function hint(): string | null {
  const graph = graphAsDrawn(factoryGraph())
  if (graph.stations.size === 0) return null
  const targets = targetsOfSelection()
  if (targets.length === 0) {
    const here = shortcutLabel('simulate.here')
    const list = shortcutLabel('simulate.whatIf.new')
    const first = hasLoad(openScenario()) ? `Select a shape${here ? ` and press ${here}` : ''} to try a change on it.` : `Choose “${KEEP_ARRIVING_TITLE}” to try a change on a shape.`
    return `${first}${list ? ` ${list} lists what-ifs.` : ''}`
  }
  if (targets.length > 1) return null
  const [target] = targets
  const tried = setFor(onStage()?.changes ?? [], target, graph)
  if (tried) return saidOf(target, tried, 'in this what-if', graph)
  const own = setFor((openScenario().changes ?? []).filter(forWholeRun), target, graph)
  if (own) return saidOf(target, own, 'in this scenario', graph)
  return drawnOf(target, graph)
}

/* --------------------------------------------------------------- the Agent tab */

/** What the Agent tab offers under its message box while Simulate is open (12.4), word for word. */
export const suggestions: readonly string[] = Object.freeze([
  'Where does work wait most, and why?',
  'What if the work doubles?',
  'What is one more reviewer worth?',
  'What is the human review worth here?',
])
