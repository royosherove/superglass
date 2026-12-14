/**
 * What an agent is told of two things a step of a story can say, each said once and read by the operation, the
 * text of a scenario, the command line and the MCP server.
 */

/** What `startsAgain: true` on a step does. */
export const STARTS_AGAIN_MEANS = 'on a step of one hop: the work starts again at the shape the step leaves, and nothing travels to it'

/** Beside a step that cannot happen because the work is elsewhere: the field that cures it. */
export const STARTS_AGAIN_FOR_AGENT = '(for an agent: "startsAgain": true on that step)'

/** What "shows" does: it adds shapes to the stage and takes none off. */
export const SHOWS_ADDS =
  'A shape that a step names under "shows" comes onto the stage at that step and stays to the end; a shape that no step names is on the stage throughout; no step takes a shape off.'
