import { registerViewCommands } from '../../../commands/defs/factory'
import { getCommand } from '../../../commands/registry'
import { openScenario, registerConstraint } from '../../../factory'
import { verdict } from '../../../factory/simulate'
import { constraintOf } from '../../../factory/waits'
import { onCanBeAskedChanged } from '../../agent/asking'
import { registerFactoryView } from '../slots'
import { registerPlayInHand } from '../whatIfActions'
import { Card } from './card/Card'
import { bottleneckCommands } from './commands'
import { BottleneckDock } from './dock/Dock'
import { enter, hint, leave, playheadMoved, suggestions, watchPlayhead } from './enter'
import { Extras } from './Extras'
import { BottleneckPanel } from './panel/Panel'
import * as session from './session'
import { lightChain } from './stageNotes'
import { useBottleneck } from './store'

/**
 * The Bottleneck view of the AI factory interface (ai-factory-toc.md, T3; its registration is T3.7): what it
 * puts in its places and its commands. Loading this file registers the view and hands the runtime the reading of
 * the bottleneck. The app loads it by itself (src/app/factoryViews.ts); nothing else imports this folder.
 *
 * **The tab is there from the first paint** (`viewHasTab` in ../views.ts): the fifth
 * view is on the strip, "Go to Bottleneck" (Alt+Shift+5) can run and the welcome card's sentence counts five
 * views before this folder has loaded. Registering here puts the card and the rest in the view's places and has
 * the view's own commands found; a page that opens in Bottleneck has nothing in those places until then, as in
 * any of the four.
 *
 * The view plays the load and shows a run the moment it opens (T3.6): the lifecycle tells the runtime both, and
 * `enter` asks for no run and says no part. Its places: the side tab "Bottleneck" (./panel), the dock "Tried"
 * (./dock), the card on the stage (./card) and three buttons of the playback bar (./Extras).
 */

/** How the dock "Tried" starts in a browser that has not chosen (T3.7): closed, 200 px tall; it opens by itself with the first try. */
const dockAtFirst = { open: false, height: 200 }

/**
 * Puts the view's handle beside the runtime's, for tests and harness scripts (T3.7):
 * `window.__arch3d.factory.bottleneck`. The app lays it over the view's pure half (src/app/boot.ts), which is
 * under the same name: `playsFor`, `proofAsks`, `bottleneckText` and the rest of src/factory/bottleneck are there
 * beside these. `useBottleneck` is the view's store; `session` is what the card, the tab and the commands call
 * (`context()`, `handNow()`, `tryInHand()`, `prove()`, `keep()`, …).
 */
function publish(): void {
  const debug = (globalThis as { __arch3d?: Record<string, unknown> }).__arch3d
  if (!debug) return
  debug.factory = { ...(debug.factory as object | undefined), bottleneck: { useBottleneck, session, playheadMoved, lightChain } }
}

registerFactoryView('bottleneck', {
  Panel: BottleneckPanel,
  Dock: BottleneckDock,
  Card,
  // "Go to the worst moment", "Try the one that is picked" and "Keep this change and look for the next bottleneck", after Present (T3.6).
  Extras,
  enter,
  leave,
  part: 'load',
  needsRun: true,
  dock: dockAtFirst,
  hint,
  suggestions,
})
/** Registers the view's commands as they read now: `bottleneck.ask` is titled by what a press of it does (`askWords`). */
function registerCommands(): void {
  registerViewCommands('bottleneck', bottleneckCommands())
}
registerCommands()
// A command's title is a fixed text in the registry: the commands are made again whenever the answer changes (the
// chat's, or a tutorial's practice drawing that starts or ends), so the list of commands, the menu and the cheat
// sheet say what the card's button says.
onCanBeAskedChanged(() => {
  if (getCommand('bottleneck.ask')?.title !== session.askWords()) registerCommands()
})
// The runtime imports no view: the rule that names the bottleneck is handed in here, with Simulate's verdict
// inside it (T9.4), at once and not when the view opens, so that what the stage and the findings read of it is
// there whichever view is open.
registerConstraint((run, graph, reader) => constraintOf(run, graph, reader, verdict(run, graph, reader)))
// How another view puts a thing to try in hand here: Observe's "What to try" hands the
// id to the shell, which hands it to this: the list's cursor goes to that entry for the scenario in hand.
registerPlayInHand((play) => useBottleneck.getState().setCursor(openScenario().id, play))
// The playhead's rule (T3.6) needs to know whether a load's playhead has ever moved, in whichever view.
watchPlayhead()
publish()
