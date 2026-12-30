import type { ID } from '../model/types'
import { showWhole } from './fields'

/**
 * What an agent is told of four things a step of a story can say, each said once and read by the operation, the
 * text of a scenario, the command line and the MCP server.
 */

/** What `startsAgain: true` on a step does. */
export const STARTS_AGAIN_MEANS = 'on a step of one hop: the work starts again at the shape the step leaves, and nothing travels to it'

/** Beside a step that cannot happen because the work is elsewhere: the operation that cures it. */
export const startsAgainBy = (scenario: ID, step: ID): string =>
  `To start the work again there: { "op": "setScenario", "scenario": ${showWhole(scenario)}, "setStep": { "step": ${showWhole(step)}, "startsAgain": true } }.`

/** What "shows" does: it adds shapes to the stage and takes none off. */
export const SHOWS_ADDS =
  'A shape that a step names under "shows" comes onto the stage at that step and stays to the end; a shape that no step names is on the stage throughout; no step takes a shape off.'

/** What "looks" does: it changes how a shape is drawn while the story is told, and never the drawing. */
export const LOOKS_WORN =
  'A shape that a step names under "looks" is drawn in Story with that name ("label"), state ("state") or fill colour ("style": { "fill": … }) from that step to the end, or until a later step gives it another or puts it back ("asDrawn": true); the drawing itself is not changed. With "forThisStep": true beside them the shape wears the look at that step alone and is as before from the next step on. The answers of "addStep" and "removeSteps" name the shape by that name and say its id.'

/** What "lights" does: which shapes and connectors a step lights in Story beside what the work touches, and nothing of the work. */
export const LIGHTS_BESIDE =
  'A shape or a connector that a step names under "lights" is lit in Story at that step, with what the work touches, and in every picture, slide and film of that step; the work stays where it is: the list is of that step alone, moves no work and changes no run.'
