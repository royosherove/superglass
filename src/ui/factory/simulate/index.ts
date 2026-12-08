import { registerViewCommands } from '../../../commands/defs/factory'
import { registerFactoryView } from '../slots'
import { registerWhatIfActions } from '../whatIfActions'
import { Card } from './card/Card'
import { simulateCommands } from './commands'
import { Dock } from './dock/Dock'
import { enter, hint, leave, suggestions } from './enter'
import { Extras } from './Extras'
import { Panel } from './panel/Panel'
import { adoptWhatIf, applyFix, copyWhatIf, dropChange, dropOwnChange, dropWhatIf, keepWhatIf, nameWhatIf, newWhatIf, putOnStage, selectStation, setLoad, stepWhatIf, tryChanges, tryTrials } from './session'

/**
 * The Simulate view of the AI factory interface (docs/design/ai-factory-spec.md, section 10; its registration is
 * 10.10): what it puts in its places and its commands. The app loads this file by itself
 * (src/app/factoryViews.ts) and nothing else imports the folder, so this is what puts the view on the screen.
 */

/**
 * How the dock starts in a browser that has not chosen (5.7, 10.10): closed, because the dock never opens by
 * itself, and 240 px tall when it is opened, as Build's and Observe's are. In a low window the shell starts
 * every dock lower by its own rule; the view asks for no height of its own there.
 */
const dockAtFirst = { open: false, height: 240 }

registerFactoryView('simulate', {
  Panel,
  Dock,
  Card,
  // The two buttons at the end of the playback bar (2.1 gives a view up to three): "What if" and "Push it".
  Extras,
  enter,
  leave,
  // Simulate plays the load: everything the scenario sends; the lead stays on the stage while the scenario has
  // no load (2.3). It shows a run the moment it opens (5.3): the lifecycle tells the runtime both, and `enter`
  // asks for no run and says no part.
  part: 'load',
  needsRun: true,
  dock: dockAtFirst,
  hint,
  suggestions,
})
registerViewCommands('simulate', simulateCommands())

// One action for two views (ai-factory-toc.md, T9.7): what Simulate does to the what-ifs of the scenario in hand
// is what Bottleneck does, through the shell's `whatIfActions()`, so that no view imports another's folder. The
// bodies are this view's session's own; they are handed in once, when the folder has loaded.
const actions = {
  tryChanges,
  tryTrials,
  putOnStage,
  stepWhatIf,
  dropWhatIf,
  adoptWhatIf,
  keepWhatIf,
  dropOwnChange,
  // "Keep work arriving for the whole run" (10.3): the scenario in hand gets the load.
  sendStream: () => setLoad('stream'),
  selectStation,
  applyFix,
  // An empty what-if, a what-if's name and its copy are the session's too. They are handed
  // in with the eleven, so that they answer from the moment the shell's contract names them.
  newWhatIf,
  nameWhatIf,
  copyWhatIf,
  // The × beside each change of a what-if is the one of the panel's list, for both views.
  dropWhatIfChange: dropChange,
}
registerWhatIfActions(actions)
