import { takeRunOff, useRun } from '../factory/runStore'
import { WINDOW_IS_AS_SIMPLE_OPENS } from '../factory/words/shellSwitch'
import { inPractice } from '../persistence/practice'
import { bridge } from '../scene/bridge'
import { leanInUse } from '../store/shellChoice'
import { useUI } from '../store/uiStore'
import { windowAsItOpens } from '../tutorials/freshStage'
import { BUILD_ONLY_WHILE_PRESENTING } from '../ui/modes/words'
import { toast } from './context'
import { onlyIn } from './interface'
import type { CommandDef } from './meta'
import { layLeanRoom } from './shellSwitch'

/**
 * "Put the window back as it opens": the one way home for a person who is lost in front of a room. After a demo
 * a run stays on the stage in Build, the camera is still held where a step was told, Build's dock stands open,
 * a lens or "show only" is left on: each has its own way off, and nobody remembers five of them with an
 * audience watching. This puts every one of them back at once and touches nothing of the drawing.
 */

export const WINDOW_BACK = 'view.windowBack'
/** What is said once it is done: the second sentence is the one a person in doubt needs. */
export const WINDOW_IS_BACK = 'The window is as it opens. Your drawing was not changed.'
/** In a tutorial's practice tab the stage is the tutorial's, and its card has the button that sets it up again. */
const IN_PRACTICE = 'The tutorial’s card has Put it back'

/**
 * Puts the window back as a browser that remembers nothing opens it (`windowAsItOpens`): Build, no run on the
 * stage, the camera let go and fitted to everything, the tool, the lens, "show only", the cut, the signs and
 * the side panel as they start, every view's dock as its view starts it.
 *
 * What the browser keeps (the view, the signs, the docks) goes through the setter that keeps it, so that a
 * reload agrees with what is on the screen. Left alone: the drawing (no undo step, nothing to save), the
 * interface, the theme, the readable names, the view mode and the selection.
 *
 * In the simple UI (UI-v2) the window opens with its side panel and every dock closed: that interface's own rest
 * is laid over the rest (`layLeanRoom`, as a page that starts there has it), what the browser keeps of the docks
 * is the classic UI's and is not emptied (src/store/uiStore.ts), and the sentence says which window it is.
 */
function putWindowBack(): void {
  const ui = useUI.getState()
  const opens = windowAsItOpens()
  // The modes first: each gives back what it closed, and what follows is laid over that.
  ui.setBuildOnly(opens.session.buildOnly)
  ui.setShowUI(opens.session.showUI)
  ui.setFactoryView('build')
  takeRunOff()
  // Nothing is followed, which lets the camera go as well.
  useRun.getState().follow(null)
  const { tool, placing, shownNodeIds, shownBy, layerCutId, layerCutHeldId, sidePanel, panels, waitCard } = opens.session
  // The lenses of the five views; a view that was added keeps the one it has.
  const lens = { ...useUI.getState().lens, ...opens.session.lens }
  useUI.setState({ tool, placing, lens, shownNodeIds, shownBy, layerCutId, layerCutHeldId, sidePanel, panels, waitCard })
  ui.setWaits(opens.session.waits)
  ui.putDocksBack(opens.dock)
  layLeanRoom()
  bridge.camera?.fit('all')
  toast(leanInUse() ? WINDOW_IS_AS_SIMPLE_OPENS : WINDOW_IS_BACK)
}

/** Why the command cannot run, where it cannot. */
function whyNot(): string | undefined {
  if (inPractice()) return IN_PRACTICE
  return useUI.getState().presenting ? BUILD_ONLY_WHILE_PRESENTING : undefined
}

/** The command: in the AI factory interface, with no key (the list of commands finds it by what a person would type). */
export function windowBackCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: WINDOW_BACK,
      title: 'Put the window back as it opens',
      group: 'View',
      keywords: 'reset tidy clean start over default layout panels dock camera stuck fresh restore run off clear signs waits',
      run: putWindowBack,
      enabled: () => whyNot() === undefined,
      meta: {
        // As long as its row has room for, after the title (rowsAndPlacing.test.ts): the list shows it whole.
        hint: 'Build, no run, fresh panels and camera. Your drawing stays.',
        // What a person who is lost types in one word: the command leads the list for it ("Tidy" is no
        // name of it: that word leads to "Tidy the connectors", whose own word it is). A name counts where
        // the word typed is the whole of it, so words typed in twos ("start over") find the row by the keywords.
        names: ['Reset'],
        unavailable: whyNot,
      },
    },
  ])
}
