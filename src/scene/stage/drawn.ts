import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'

/**
 * The open diagram as the stage draws it, for whoever asks outside a component: every shape where the phase
 * shown has it. The very drawing of the store while no phase and no story changes a shape, and the same object
 * for as long as the drawing, the phase and the looks stay, so it may be asked in every frame.
 */
export const diagramAsDrawn = (): ArchDocument => withShapesOnStage(useDoc.getState().doc)
