import { isInsideSubDiagram } from '../../model/diagrams'
import type { ArchDocument, Selection } from '../../model/types'
import { closeDiagram } from '../../scene/diagramTransition'
import { letGoOfLoopPoint } from '../../scene/handles/handleStore'
import { cancelActiveGesture } from '../../scene/interaction'
import { clearCut } from '../../scene/stage/sheets/layerCut'
import { hasSelection } from '../../store/selectors'
import { hiddenByPerson, useUI } from '../../store/uiStore'
import type { Tool } from '../../store/uiStore'
import { toLeave } from '../../tutorials/running'
import { escCloses, escLetGo } from '../../ui/chrome/leanPlace'
import type { LetGo } from '../../ui/chrome/leanPlace'
import { currentDoc, toast } from '../context'
import { isHoldingSelection, releaseSelection } from '../hold'
import type { CommandDef } from '../meta'
import { letGoToDropAlone } from '../place'
import { showEverything, showEverythingButHiddenByHand } from './view'

function tool(id: string, title: string, target: Tool, key: string, keywords: string, hint: string, names?: readonly string[]): CommandDef {
  return {
    id,
    title,
    group: 'Tools',
    keys: [key],
    keywords,
    run: () => useUI.getState().setTool(target),
    checked: () => useUI.getState().tool === target,
    meta: names ? { hint, names } : { hint },
  }
}

/**
 * The selection the last collapse left behind: the shape the diagram folded back into. The person did not
 * select it, so Esc does not stop to clear it: pressed again it carries on up, one level a press. Any change
 * of selection since (a new object in the store) makes it the person's own again.
 */
let leftByCollapse: Selection | null = null

/** Collapses the open diagram back into its shape, notes the selection that leaves behind, and answers whether the diagram was left. */
async function leaveDiagram(): Promise<boolean> {
  leftByCollapse = null
  if (!(await closeDiagram())) return false
  const { selection } = useUI.getState()
  leftByCollapse = selection.nodeIds.length === 1 && selection.edgeIds.length === 0 ? selection : null
  return true
}

/** `leaveDiagram` as a command runs it: the registry takes no answer ("Collapse": ./diagrams.ts). */
export async function collapseDiagram(): Promise<void> {
  await leaveDiagram()
}

/** Escape's way out of the open diagram: it let go of the diagram only where the diagram was left. */
async function wayOut(): Promise<LetGo | undefined> {
  return (await leaveDiagram()) ? 'out' : undefined
}

/**
 * Escape, in order of what the person most likely wants out of: the drag or armed shape in progress, then a
 * tool other than Select, then adding to the selection, then the selection, then what stands out for a while
 * (the rest of the drawing is whole again), then "show only", then a pinned
 * cut (the layers above one layer taken off the stage: every layer is shown again), and when none of those is
 * in the way, the diagram that is open inside a shape, which collapses back into it. One press does one of
 * these, never two. (Dialogs and the inline text editor take Escape themselves before it gets here, and
 * while presenting Escape is presenting's own first: `factory.present.end`, ../present.ts.)
 *
 * It answers what it let go, one word a rung, and nothing where it had nothing to let go. In the simple UI
 * (UI-v2) two rungs follow the drawing's own: the panel under the drawing, then the page at the right, which
 * that interface's folder closes through its door (../../ui/chrome/leanPlace.ts). In the classic UI the door is
 * empty.
 *
 * "Show only" is the person's to get out of only while it is theirs. A story that brings the factory onto the
 * stage part by part holds the shown set itself (`useUI.shownBy` is 'story'), and Escape does not give that up:
 * the press goes on to the next thing (docs/design/ai-factory-spec.md, 6.2 and 6.6). "Show everything"
 * (`view.showAll`) still shows everything, until the story's next step.
 */
function cancel(): LetGo | undefined | Promise<LetGo | undefined> {
  // An armed shape that Enter would join to the shape in hand: the first press lets go of that shape (../place.ts).
  if (letGoToDropAlone()) return 'held'
  // With no drag under way the stage itself puts an armed shape or the Connect tool down: that is the tool let go, not a drag.
  const armed = useUI.getState().tool !== 'select'
  if (cancelActiveGesture()) return armed && useUI.getState().tool === 'select' ? 'tool' : 'gesture'
  const ui = useUI.getState()
  if (ui.tool !== 'select') {
    ui.setTool('select')
    return 'tool'
  }
  if (isHoldingSelection()) {
    releaseSelection()
    toast('Stopped adding to the selection.')
    return 'adding'
  }
  const inside = isInsideSubDiagram(currentDoc())
  // On the way out of nested diagrams each collapse selects the shape it came out of. That selection is the
  // app's doing, so the next press goes on up instead of spending itself on clearing it.
  if (inside && leftByCollapse !== null && ui.selection === leftByCollapse) return wayOut()
  // The point of a picked loop in hand is let go before its loop is: the loop stays picked for the next press.
  if (letGoOfLoopPoint()) return 'selection'
  // A picked loop is let go as a selection is: one stands only where nothing is selected.
  if (hasSelection() || ui.pickedHomeLoopId !== null) {
    leftByCollapse = null
    ui.clearSelection()
    return 'selection'
  }
  // What stands out for a while ends before "show only" does: it was asked for last, over whatever is shown.
  if (ui.standOut !== null) {
    ui.setStandOut(null)
    return 'shown'
  }
  // A layer that the person hid themselves stays through this rung and the next: Escape lets go of one thing,
  // and they hid the layer to work under it. "Show everything" and the list on the stage bring it back.
  if (ui.shownNodeIds !== null && ui.shownBy === 'person') {
    showEverythingButHiddenByHand()
    return 'shown'
  }
  // A layer an agent set aside on this page (src/remote/viewReach.ts) comes back as what "show only" hid does.
  const byPerson = hiddenByPerson(ui)
  if (ui.asideLayerIds.length > byPerson.length) {
    if (byPerson.length > 0) {
      ui.setLayersAside(byPerson, byPerson)
      return 'aside'
    }
    showEverything()
    // Where a story held the shown set, "show everything" let go of that too and said so itself.
    return ui.shownNodeIds === null ? 'aside' : 'shown'
  }
  // The cut is the last thing of the stage's own that Escape takes away (scene/stage/sheets/layerCut.ts).
  if (clearCut()) return 'cut'
  if (inside) return wayOut()
  // The drawing has nothing left to let go: the simple UI closes its panel under the drawing, then its page at the right.
  const closed = escCloses()
  if (closed !== null) return closed
  // Nothing else has a use for the press: while a tutorial is in hand the keyboard moves to its card's "Leave".
  toLeave()
  return undefined
}

/** Hands the simple UI's door what a press let go, with the document as it stood before the press. */
function tell(what: LetGo | undefined, before: ArchDocument): void {
  if (what !== undefined) escLetGo(what, before)
}

/**
 * Escape as its command runs it: the press, and then what it let go is told. The registry is handed a promise
 * only on a way out of a diagram, as it always was: one that fails as the way out fails.
 */
function cancelAndTell(): void | Promise<void> {
  const before = currentDoc()
  const letGo = cancel()
  if (letGo instanceof Promise) return letGo.then((what) => tell(what, before))
  tell(letGo, before)
}

export function toolCommands(): CommandDef[] {
  return [
    tool('tool.select', 'Select tool', 'select', 'V', 'pointer arrow move pick', 'Click and drag shapes, select several with a box'),
    tool('tool.hand', 'Hand tool', 'hand', 'H', 'pan grab drag view scroll', 'Drag to pan the view'),
    // The rail calls it "Connect" and the Insert menu "Connector": either word typed out is this tool, ahead of
    // the commands that merely begin with it ("Connect a live feed" used to take Enter, keyboard-18).
    tool('tool.connect', 'Connector tool', 'connect', 'C', 'arrow line link edge connect draw', 'Drag from one shape to another', ['Connect', 'Connector']),
    {
      id: 'tool.cancel',
      title: 'Cancel, or clear the selection',
      group: 'Tools',
      keys: ['Escape'],
      keywords: 'escape deselect stop back abort close collapse leave diagram out show everything',
      run: cancelAndTell,
      // Kept to what fits beside the title: "everything" is what "show only" hid, "every layer" what a cut did.
      meta: { hint: 'Then shows everything, every layer, then leaves the diagram' },
    },
  ]
}
