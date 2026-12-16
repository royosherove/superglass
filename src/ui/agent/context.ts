import { graphOfRun, openScenario, phaseOfRun, runReader, useRun } from '../../factory/runStore'
import { verdict, verdictText } from '../../factory/simulate'
import { factoryOf, hasLoad, isTour } from '../../model/factory'
import type { AgentUiContext } from '../../remote/agent'
import { currentViewState } from '../../remote/uiActions'
import { useDoc } from '../../store/docStore'
import { isBuiltInView, useUI } from '../../store/uiStore'
import { viewRow } from '../factory/viewList'
import { saidAsOfPhase } from '../phases/words'

/** The most of a sentence for what is in hand that goes out with a turn. */
const MOST_IN_HAND = 400
/** The most of the sentence of the Bottleneck view's card: what the view state itself holds it to (`readViewState`). */
const MOST_BOTTLENECK = 600

/** One line of bounded length, or null when there is nothing in it. */
function sentence(text: string | null | undefined, most = MOST_IN_HAND): string | null {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!flat) return null
  return flat.length > most ? `${flat.slice(0, most - 1).trimEnd()}…` : flat
}

/**
 * One sentence for what the person has in hand in the open view (docs/design/ai-factory-spec.md, 12.4), in the
 * words the screen says it in; null when there is nothing to say.
 *
 * - Build and Observe: what the view state calls `picked`: the open finding's sentence, the picked row's.
 * - Story: the step on the stage: which step it is, and its caption with its title.
 * - Simulate: the verdict of the run on the stage, as its card says it (against the run it is compared with).
 *   None for a tour: its card has no verdict.
 * - Bottleneck: the bottleneck on their card (T8.2): what the view state calls `bottleneck`, the card's sentence
 *   of what limits how much the load gets done, or of why nothing does. None while the card has no such
 *   sentence yet (no load on the stage, or the bottleneck not read yet): the verdict is Simulate's to say.
 * - In every view: nothing while the run on the stage is a recorded one.
 * - Where the run on the stage is of a phase, the sentence ends with the phase (", as of “Pilot”").
 */
export function inHandSentence(picked: string | null, bottleneck: string | null = null): string | null {
  const said = saidInHand(picked, bottleneck)
  return said === null ? null : saidAsOfPhase(said, phaseOfRun(), MOST_IN_HAND)
}

/** That sentence as the open view says it, before the phase of the run. */
function saidInHand(picked: string | null, bottleneck: string | null): string | null {
  const view = useUI.getState().factoryView
  const state = useRun.getState()
  // A recorded run is somebody's real system (the owner's feature "traces"): the tab says that one is on its
  // stage and no word or number of it (`currentViewState`), so the chat has nothing of it in hand either.
  if (state.run?.source === 'recorded') return null
  // A view that was added says what its row says is in hand, and nothing where the row says nothing.
  if (!isBuiltInView(view)) {
    try {
      return sentence(viewRow(view)?.inHand?.() ?? null)
    } catch {
      return null
    }
  }
  if (view === 'build' || view === 'observe') return sentence(picked)
  if (view === 'bottleneck') return sentence(bottleneck, MOST_BOTTLENECK)
  if (view === 'story') {
    const caption = state.caption
    const words = sentence(caption?.text)
    if (!caption || !words) return null
    const title = sentence(caption.title)
    const step = state.beat >= 0 && state.beats > 0 ? `Step ${state.beat + 1} of ${state.beats}` : ''
    return sentence([step, title ? `${title}: ${words}` : words].filter(Boolean).join(', '))
  }
  const reader = runReader()
  if (!state.run || !reader || state.status === 'none' || state.status === 'working') return null
  try {
    // A tour tells the drawing and nothing travels: its card has no verdict ("This scenario is a tour of the
    // drawing: nothing travels", 10.3), and the line that names the view says that it is a tour. The card asks
    // the same two questions of the scenario (`scorecard` in ../factory/simulate/model/score.ts).
    const scenario = openScenario()
    if (isTour(scenario) && !hasLoad(scenario)) return null
    const compared = state.comparing ? (state.comparing.run ?? state.comparing.summary) : null
    // As the card writes it, and as `superglass run` prints it: "Falls behind at Reviewer: 54 a day arrive there, 12 a day leave."
    return sentence(verdictText(verdict(state.run, graphOfRun(), reader, compared)))
  } catch {
    // A run the verdict cannot read is a turn with nothing in hand, not a turn that cannot be sent.
    return null
  }
}

/**
 * What the person is looking at right now, sent to the agent with every message (docs/ARCHITECTURE.md §4.16):
 * with it "make these red" and "explain this one" mean something.
 *
 * In the AI factory interface it also says what the view state says of it (docs/design/ai-factory-core.md,
 * 7.6, and docs/design/ai-factory-spec.md, 12.3 and 12.4): the interface, the view, the scenario in hand,
 * whether it plays, where the playhead is and the run on the stage; the part of the scenario on the stage, the
 * what-if, the lens, whether the tab presents, the piece of work that is followed, what is picked and how many
 * things there are to fix; and one sentence of its own for what is in hand (`inHand`). While a load is on the
 * stage it says what the view state says of what work waits for as well (T8.2): the bottleneck in the sentence
 * of the Bottleneck view's card (`bottleneck`; in that view it is what is in hand) and what work waits for at
 * the playhead (`waiting`). In Basic nothing of the factory is on the screen, so nothing of it is sent, unless
 * the document has scenarios of its own: then the agent is told that the person is in Basic, where none of them
 * shows.
 */
export function currentUiContext(): AgentUiContext {
  const ui = useUI.getState()
  const doc = useDoc.getState().doc
  const context: AgentUiContext = {
    selection: { shapes: [...ui.selection.nodeIds], connectors: [...ui.selection.edgeIds] },
    shown: ui.shownNodeIds ? [...ui.shownNodeIds] : null,
    activeLayer: ui.activeLayerId,
    openDiagram: doc.openDiagramId ?? null,
    viewMode: ui.viewMode,
    focusLayers: [...ui.focusLayerIds],
  }
  const inFactory = ui.appMode === 'factory'
  if (!inFactory && factoryOf(doc).scenarios.length === 0) return context
  // The fields a tab reports to the server as its view state, read in the same place: the two cannot drift.
  const state = currentViewState()
  const { appMode, factoryView, scenario, playing, time, beat, run } = state
  Object.assign(context, { appMode, factoryView, scenario, playing, time, beat, run })
  if (!inFactory) return context
  // What is on the stage of the AI factory interface: Basic shows none of it.
  const { part, whatIf, lens, presenting, following, picked, toFix, bottleneck, waiting } = state
  Object.assign(context, { part, whatIf, lens, presenting, following, picked, toFix })
  // What work waits for, said only by a tab that has something to say of it, as the view state says it.
  if (bottleneck !== undefined) context.bottleneck = bottleneck
  if (waiting !== undefined) context.waiting = waiting
  const inHand = inHandSentence(picked, bottleneck ?? null)
  if (inHand !== null) context.inHand = inHand
  return context
}
