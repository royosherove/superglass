/**
 * Where the packets of the data flow show, and where they do not: said once in the answer of a batch that sets a
 * word of the data flow, and to the letter in docs/api.md and in the reference of the skill.
 */

/** Two sentences for an agent that sets how packets look, how fast they come or how many there may be. */
export const PACKETS_SHOW =
  'Packets show while the data flow plays, is paused or just took a burst: in the app in the Basic interface, flat and in 3D, and in an embedded page; they leave each shape that sends and travel the connectors whose flow is on, on layers that are shown, and AI factory shows them only while the flows of a drawing play by themselves. ' +
  'A picture shows only the packets on their way when it is taken, so one that the server makes shows none, since no flow plays on its page; a saved SVG or 3D model shows none, a PDF or a deck none but in the picture of the view that may open it, and a clip (gif, mp4 or webm) with no scenario and no script plays the flow and shows them unless its motion.flow is false.'

/** The batches that set a word of the data flow, each known by its list of warnings. */
const FLOW_WRITTEN = new WeakSet<string[]>()

/** Notes that an operation of the batch laid these words of the data flow; a map in which no word is said notes nothing. */
export function noteDataFlow(warnings: string[], written: object | undefined): void {
  if (written && Object.values(written).some((word) => word !== undefined)) FLOW_WRITTEN.add(warnings)
}

/** When a batch ends: says once where packets show, where one of its operations set a word of the data flow. Answers what it said. */
export function packetsLineAtEnd(warnings: string[]): string[] {
  if (!FLOW_WRITTEN.has(warnings)) return []
  warnings.push(PACKETS_SHOW)
  return [PACKETS_SHOW]
}
