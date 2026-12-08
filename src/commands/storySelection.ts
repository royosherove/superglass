import { playhead } from '../factory'
import type { Selection } from '../model/types'
import { useDiagramTransition } from '../scene/diagramTransition'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'

/**
 * The shape a story left selected (docs/design/ai-factory-core.md, 7.1 and 3.6).
 *
 * A step of a told scenario may be in the diagram inside a shape: the stage opens that diagram for it and closes
 * it again when the story comes out. Closing a diagram leaves the shape it came out of selected, as it does when
 * a person presses Escape. That selection is the stage's doing: the person selected nothing. So Page Down and
 * Page Up, which a presenter's clicker sends, go on stepping through the story and do not lower or lift that
 * shape (`run.stepForward.page`, `arrange.liftUp`).
 *
 * What is remembered is the one selection the stage made by itself at the end of a swap of diagrams, while a
 * story was being stepped through in AI factory. It stands for as long as the selection is left alone: whatever
 * is selected after that, by a click, a key or a command, is the person's, and so is that same shape once the
 * person has pressed on the stage (`installStorySelection`). Basic never has one.
 */

let stageMade: Selection | null = null

function isEmpty(selection: Selection): boolean {
  return selection.nodeIds.length === 0 && selection.edgeIds.length === 0
}

/** Whether the selection that has just been made is the stage's own: the shape a swap of diagrams came out of. */
function madeByTheStage(now: Selection, before: Selection): boolean {
  if (!isEmpty(before) || now.nodeIds.length !== 1 || now.edgeIds.length > 0) return false
  if (useUI.getState().appMode !== 'factory') return false
  // The stage selects the shape it came out of as the last thing of the swap, before it is steady again. A
  // person's click lands on a steady stage.
  if (useDiagramTransition.getState().steady) return false
  // Only a shape with a diagram inside is ever selected that way…
  if (!useDoc.getState().doc.nodes[now.nodeIds[0]]?.explodesTo) return false
  // …and only a story that is being stepped through moves the stage by itself.
  return playhead().cursor.at === 'beat'
}

useUI.subscribe((state, prev) => {
  if (state.selection === prev.selection) return
  stageMade = madeByTheStage(state.selection, prev.selection) ? state.selection : null
})

const listeners = new Set<() => void>()

/**
 * Tells the listener when the selection becomes the person's without changing: a press on the very shape a story
 * left selected. No store says so, and what a command says of the selection follows it. Returns the way to stop.
 */
export function onStorySelectionTaken(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

let installed = false

/**
 * Listens for a press on the stage: it takes the stage in hand, so what is selected from then on is the person's.
 * A click on the very shape the story left selected selects nothing anew, and this is what makes it theirs. A
 * press on a button or in a panel is not one: the playback bar can be clicked without the Page keys changing
 * their meaning. Called once at startup; calling it again adds nothing.
 */
export function installStorySelection(target: Window = window): void {
  if (installed) return
  installed = true
  target.addEventListener(
    'pointerdown',
    (event) => {
      if (!(event.target instanceof HTMLCanvasElement) || stageMade === null) return
      stageMade = null
      for (const listener of [...listeners]) listener()
    },
    true,
  )
}

/** True while the only thing selected is the shape a story's own swap of diagrams left selected. */
export function selectionIsTheStorys(): boolean {
  const ui = useUI.getState()
  return stageMade !== null && ui.selection === stageMade && ui.appMode === 'factory'
}
