import { registerViewCommands } from '../../../commands/defs/factory'
import { shapeTheNextJoins } from '../../../commands/place'
import { shortcutLabel } from '../../../commands/registry'
import { registerAdvice, useRun } from '../../../factory'
import { findingsListedAgain, onRulesChanged } from '../../../factory/advice'
import { readFactory } from '../../../factory/engine'
import { aboutRunning } from '../../../factory/whileQuiet'
import { countsListedAgain } from '../../../persistence/documents'
import { docOnStage } from '../../../store/docOnStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { labelsConnector, startsDrawing } from '../../chrome/hints'
import { paletteKeyLabel } from '../../chrome/usePaletteChord'
import { asOfPhaseOnStage, onPhaseOnStageChanged } from '../../phases/advice'
import { adviseAsListed, onFindingsListedChanged } from '../quietDrawing/actions'
import { DOCK_STANDARD, DOCK_START_LOW, LOW_WINDOW } from '../dockSize'
import { registerFactoryView, registerInspectorSections } from '../slots'
import { applyFix } from './actions'
import { BuildCard } from './card/BuildCard'
import { buildCommands } from './commands'
import { BuildDock } from './dock/BuildDock'
import { goToFinding, stepFinding } from './goTo'
import { ConnectorRunSections } from './panel/ConnectorRunSections'
import { FactorySections } from './panel/FactorySections'
import { ShapeRunSections } from './panel/ShapeRunSections'
import { ConnectorQuick } from './quick/ConnectorQuick'
import { ShapeQuick } from './quick/ShapeQuick'
import { enterBuild, leaveBuild } from './stage'
import { findings, useBuild } from './store'

/**
 * The Build view of the AI factory interface (docs/design/ai-factory-spec.md, section 8; its files, 8.10): what
 * puts its pieces on the screen. Loading this file registers the view's places (the dock "To fix" and its one
 * card, the invitation on an empty diagram), how its dock starts, that it plays the lead and waits for the
 * first press of Play, its sentence for the status bar, what the Agent tab offers while it is open, what happens
 * when the view opens and closes, the sections and the quick controls that edit what the selection does in a
 * run (the properties panel and the floating toolbar show them in every view), and the view's commands. It also
 * hands the runtime the one list of what to fix, so that the strip's count and the marks on shapes say what the
 * dock says.
 *
 * The app loads it by itself (src/app/factoryViews.ts); nothing else imports this file. Build has no side tab
 * of its own (its panel is Design) and no button of its own in the playback bar.
 */

/**
 * How "To fix" starts in a browser that has not chosen for it (8.6, 8.10): closed, because the dock is closed
 * until asked for, and 240 px tall when it is opened, 200 px in a window lower than 800 px. The height is worked
 * out when it is asked for, not when this file is loaded: the window may have changed its size since. The shell
 * reads this and starts the dock (`FactoryViewParts.dock`, 5.7): Build keeps no way of its own to do it.
 */
const dockAtFirst = {
  open: false,
  get height(): number {
    return typeof window !== 'undefined' && window.innerHeight < LOW_WINDOW ? DOCK_START_LOW : DOCK_STANDARD
  },
}

/** What Enter does with one shape or one connector in hand (the word, as the bar's other sentences write that key). */
const ENTER_OPENS = 'Enter opens its options.'

/** The sentences that have something to say, as one line. */
function sentences(parts: readonly string[]): string {
  return parts.filter((part) => part !== '').join(' ')
}

/**
 * The status bar's sentence while Build is open and nothing else has something to say there (8.10), with the
 * keys as the registry names them. With a finding open: the key that fixes it and the key that goes to the
 * next; a finding that offers no fix names only the second. Else, with one shape in hand that the next shape
 * joins (`shapeTheNextJoins`, commands/place.ts: not while the layer in hand is locked or hidden): the key of the
 * list that adds it, that Enter opens the shape's options (the word, as the bar's other sentences write that key), and the
 * key that edits what it does in a run. Else, with one connector alone: Enter, that last key and the rename's chord
 * (its options and its label in place, as Basic's bar says them; a command with no key leaves its sentence out).
 * Else, with something selected: that last key. Else how to start
 * drawing, the keyboard's way first. Null in another view and in Basic.
 */
function buildHint(): string | null {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || ui.factoryView !== 'build') return null
  const { openFinding } = useBuild.getState()
  const open = openFinding === null ? undefined : findings().find((finding) => finding.id === openFinding)
  if (open) {
    const fix = open.fixes.length > 0 ? shortcutLabel('build.fix') : undefined
    const next = shortcutLabel('build.finding.next')
    const said = sentences([fix ? `${fix} fixes it.` : '', next ? `${next} goes to the next.` : ''])
    if (said !== '') return said
  }
  const list = paletteKeyLabel()
  const edit = shortcutLabel('build.edit')
  const edits = edit ? `${edit} edits what it does in a run.` : ''
  if (list && shapeTheNextJoins()) return sentences([`${list} adds the next shape, joined to this one.`, ENTER_OPENS, edits])
  const { nodeIds, edgeIds } = ui.selection
  if (nodeIds.length === 0 && edgeIds.length === 1) return sentences([ENTER_OPENS, edits, labelsConnector(shortcutLabel('edit.text'))])
  if (edits !== '' && nodeIds.length + edgeIds.length > 0) return edits
  return startsDrawing(list)
}

/** What the Agent tab offers under its message box while Build is open (12.4). The last one is finished by the person. */
const SUGGESTIONS: readonly string[] = [
  'Check this factory and fix what you can',
  'Who does what here, and where do people stand?',
  'Add a review before production',
  'Draw a factory for: ',
]

/** Puts the view's handle beside the runtime's: `window.__app.factory.build`, for scripts and checkers. */
function publish(): void {
  const debug = (globalThis as { __app?: Record<string, unknown> }).__app
  if (!debug) return
  debug.factory = { ...(debug.factory as object | undefined), build: { useBuild, findings, goToFinding, stepFinding, applyFix } }
}

registerFactoryView('build', {
  Dock: BuildDock,
  dock: dockAtFirst,
  Card: BuildCard,
  // No `Extras`: Build has no button of its own in the playback bar (8.7). A scenario is made with the shared
  // `scenario.fromHere` (Shift+7) and with the picker's "New".
  hint: buildHint,
  suggestions: SUGGESTIONS,
  enter: enterBuild,
  leave: leaveBuild,
  // Build plays the lead alone: one piece of work (docs/design/ai-factory-spec.md, 2.3). It says no `needsRun`:
  // nothing is worked out until the first press of Play (5.3).
  part: 'lead',
})
registerInspectorSections({ Shape: ShapeRunSections, Connector: ConnectorRunSections, Diagram: FactorySections, ShapeQuick, ConnectorQuick })
registerViewCommands('build', buildCommands())
// The one list (8.5, 5.2): the advice module's own function, handed to the runtime, which asks it when the drawing,
// the scenario in hand or a mark of "intended" changes. Build keeps no list of its own. Where findings rest, the
// list has them once a person asked for them (`adviseAsListed`).
const adviseOnStage = asOfPhaseOnStage(adviseAsListed)
registerAdvice(adviseOnStage)
// A rule that comes or goes changes the list of the same drawing: handed over again, the function is asked again.
onRulesChanged(() => registerAdvice(adviseOnStage))
// So does the phase that holds the stage: the list is of the drawing as of it (src/ui/phases/advice.ts).
onPhaseOnStageChanged(() => registerAdvice(adviseOnStage))
// So does a press of "List them" in the dock, and the next drawing that is opened, which takes the press back.
onFindingsListedChanged(() => registerAdvice(adviseOnStage))
// The message of an opening asks here how many findings about running the drawing are listed: the store of files
// keeps no adviser of its own. By then the runtime has published the list of the drawing on the stage, so the
// count is taken from that list and nothing is read or asked again. The drawing is read for the count only where
// the list is not of it: it is not the one on the stage, or a phase holds the stage.
countsListedAgain((doc) =>
  useDoc.getState().doc === doc && docOnStage(doc) === doc ? aboutRunning(doc, useRun.getState().advice).length : findingsListedAgain(doc, readFactory(doc)),
)
publish()
// Once more a tick later: the app fills in `factory` of its handle when its own import of the runtime resolves.
globalThis.setTimeout(publish, 0)
