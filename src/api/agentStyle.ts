/**
 * The style guide the chat's agent is told with every message, unseen
 * in the chat, on how a diagram is to be drawn: the app's own text,
 * the name of the file in which a person keeps theirs, and how long it may be. One place for the server that
 * reads and writes the file and for whatever else names them.
 */

/** The server's one address for the style guide: read by GET, set by PUT (docs/agent.md). */
export const STYLE_ADDRESS = '/api/agent/style'

/** The file of the workspace folder that holds a person's own style guide. */
export const STYLE_FILE = 'agent-style.md'

/** The most letters of a style guide: what the file is written with at the most, and what the agent is told of a longer one. */
export const MOST_STYLE = 4_000

/** The point on AWS: a copy of the app without the pack of AWS leaves it out (`STYLE_HERE` of ./awsToldAgents.ts). */
export const STYLE_OF_AWS = 'For AWS\'s services use AWS\'s own shapes and icons, as they are built in, unless asked otherwise.'

/** The app's own style guide, told where the workspace holds no file: the owner's points, in their order and no more than they said. */
export const OWN_STYLE = [
  'Keep the drawing readable.',
  'Use several logical layers where they help, and no more than are needed: do not overcomplicate it.',
  'Point every connector\'s arrow the way the data flows.',
  STYLE_OF_AWS,
  'Where it makes sense to show an inner process or an algorithm, give the shape a diagram inside it.',
  'Draw deployment diagrams by default: services, integrations and what is deployed where, not blocks of code.',
].join('\n')

/** The chat's tool by which the agent changes the style guide, when the person's own message asks it to. */
export const STYLE_TOOL = 'set_style_guide'

/** The chat's line for that deed. */
export const STYLE_CHANGED = 'Changed the style guide'

/**
 * Whether a line of the chat says that deed: the agent's own, or a sub-agent's as the chat words one
 * (server/agent/streams.ts). Never a call that failed: its line begins with other words.
 */
export function saysStyleChanged(line: string): boolean {
  return line === STYLE_CHANGED || line === `A sub-agent: ${STYLE_CHANGED[0].toLowerCase()}${STYLE_CHANGED.slice(1)}`
}
