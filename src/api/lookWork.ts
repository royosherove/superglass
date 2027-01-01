import type { DiagramContent } from '../model/types'
import { checkWork, SIDE_STEP_WORK } from './check'
import { labelSteps, STEPS_OF_A_SEARCH_STEP, widthSteps } from './checkBound'

/** So many steps of the check (./checkBound.ts) in the unit of `checkWork`. */
export const workOfSteps = (steps: number): number => (steps * SIDE_STEP_WORK) / STEPS_OF_A_SEARCH_STEP

type Drawn = Pick<DiagramContent, 'nodes' | 'edges'>

/** How much work it is to measure the labels of a drawing once, letter by letter, in the unit of `checkWork`. */
export function labelsWork({ nodes, edges }: Drawn): number {
  const ofShapes = Object.values(nodes).reduce((sum, { label }) => sum + labelSteps(label), 0)
  const ofConnectors = Object.values(edges).reduce((sum, { label }) => sum + widthSteps(label), 0)
  return workOfSteps(ofShapes + ofConnectors)
}

/** How much work it is to check a drawing that is laid out on objects of its own: `checkWork`, which counts no letter, and its labels. */
export const lookWork = (drawn: Drawn): number => checkWork(drawn) + labelsWork(drawn)
