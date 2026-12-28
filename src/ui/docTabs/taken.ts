import { hasNoShapes } from '../../persistence/wholeDocument'
import { fileOf, rememberFile, rememberFileName } from '../../persistence/openFile'
import { linkedDocumentId, linkedPlace } from '../../persistence/opened'
import { inPractice } from '../../persistence/practice'
import { useKeeping } from '../../persistence/status'
import { putView, takeView } from '../../persistence/view'
import { poseOnStage } from '../../docTabs/pose'
import { bridge } from '../../scene/bridge'
import { asKept, useDoc } from '../../store/docStore'
import type { DocState } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { givePlayed, takePlayed } from './playing'
import type { Kept } from './store'

/**
 * Taking what a tab keeps of a diagram as it leaves the stage, and giving it back when the tab comes to the
 * front. The taking happens the moment another diagram is on the stage and before anyone else has heard of it
 * (./openTabs.ts): the window, the file and the camera are all still the old diagram's then.
 */

/** A diagram as it stood on the stage: the store's state before another took its place, or its state now. */
export type Stood = Pick<DocState, 'doc' | 'past' | 'future' | 'dirty'>

/**
 * The workspace's name for the diagram on the stage, noted as it arrived. By the time another workspace diagram
 * takes the stage the link names that one already, so the one that leaves is asked for here.
 */
let arrivedLinkedAs: string | null = null

/** The workspace's name for a diagram as it stood on the stage; null for one the workspace does not have. */
export const linkedAs = (stood: Stood): string | null => (linkedDocumentId() === stood.doc.id ? linkedPlace() : null)

/**
 * Whether the diagram on the stage came as a tutorial's practice drawing, noted as it arrived. A practice
 * session ends the moment another diagram is on its stage, so the one that leaves is asked for here.
 */
let arrivedInPractice = false

/** Notes whether the diagram that has just come onto the stage is the workspace's, or a tutorial's practice drawing. */
export function noteArrival(): void {
  arrivedLinkedAs = linkedAs(useDoc.getState())
  arrivedInPractice = inPractice()
}

/** Whether the diagram that the stage held until now was a tutorial's practice drawing: asked as another arrives. */
export function leftPractice(): boolean {
  return arrivedInPractice
}

/** How tall the stage is that the camera is measured for now, in pixels; null where no stage stands. */
const stageHeight = (): number | null => bridge.root?.size?.height ?? null

export function takeOf(stood: Stood): Kept {
  const ui = useUI.getState()
  return {
    doc: asKept(stood.doc),
    past: stood.past,
    future: stood.future,
    dirty: stood.dirty,
    view: takeView(stood.doc),
    stageHeight: stageHeight(),
    selection: ui.selection,
    focusLayerIds: ui.focusLayerIds,
    file: fileOf(stood.doc.id),
    fileName: useKeeping.getState().fileName,
    workspace: linkedAs(stood) ?? arrivedLinkedAs,
    picturesUnder: null,
    played: takePlayed(stood.doc.id),
  }
}

/**
 * Whether replacing it would cost changes: it has changes that are not saved, is not empty, and the workspace
 * does not hold it. THE ONE RULE of what the tabs promise to keep, for the keeper and for the strip alike: a
 * diagram with nothing drawn is taken by an opening as an untouched one is, wears no dot and is closed without a
 * word, as this browser keeps no diagram without a shape (`hasNoShapes`).
 */
export function hasChangesToLose(stood: Stood & { workspace?: string | null }): boolean {
  const inWorkspace = stood.workspace !== undefined ? stood.workspace !== null : linkedAs(stood) !== null
  return stood.dirty && !hasNoShapes(stood.doc) && !inWorkspace
}

/** Whether it is blank: nothing is drawn in it and it was never changed, as the diagram the app opens with. Nobody's work. */
export function isBlank(stood: Stood): boolean {
  return !stood.dirty && hasNoShapes(stood.doc)
}

/**
 * Gives the diagram on the stage what its tab kept beside the document: its file, its view, the selection and
 * the layers in focus, as far as the diagram still has them (a workspace diagram comes back as the workspace has
 * it now), and what played on it plays on.
 */
export function giveBack(kept: Kept): void {
  const { doc } = useDoc.getState()
  if (doc.id !== kept.doc.id) return
  if (kept.file) rememberFile(kept.file, doc.id)
  else if (kept.fileName !== null) rememberFileName(kept.fileName)
  // The strip may have come or gone since the view was taken: the pose is given for the stage as tall as it is now.
  const { pose } = kept.view
  putView(pose ? { ...kept.view, pose: poseOnStage(pose, kept.stageHeight, stageHeight()) } : kept.view)
  const { doc: shown } = useDoc.getState()
  useUI.setState({
    selection: {
      nodeIds: kept.selection.nodeIds.filter((id) => shown.nodes[id]),
      edgeIds: kept.selection.edgeIds.filter((id) => shown.edges[id]),
    },
    focusLayerIds: kept.focusLayerIds.filter((id) => shown.layers.some((layer) => layer.id === id)),
  })
  givePlayed(kept.played)
}
