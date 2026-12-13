/**
 * What the app says of the steps of a turn of the chat, each in one place: how many there are, for the page that
 * counts the lines of a turn (src/ui/agent/chat.ts), and the sentence for a turn that the agent ended without a
 * word to the person, for the server that ends such a turn with it (server/agent/streams.ts). The sentence is the
 * app's own: fixed words and counts, and nothing that the agent or a tool wrote.
 */

/** "1 step", "6 steps": each line of the chat is a step. */
export function stepsWords(count: number): string {
  return count === 1 ? '1 step' : `${count} steps`
}

/** What a turn did, as the chat showed it. */
export interface TurnCounts {
  /** The lines of the chat, one for each thing the agent did. */
  steps: number
  /** How many of those lines say that a thing did not work. */
  failed: number
  /** Whether a step that adds, changes or removes something went well. */
  changed: boolean
}

const NO_ANSWER = 'The agent gave no answer'

/** How many of the steps worked, in words: a count only where some worked and some did not. */
function workedWords(steps: number, failed: number): string {
  if (failed === 0) return steps === 1 ? 'it worked' : 'all worked'
  if (failed === steps) return steps === 1 ? 'it did not work' : 'none worked'
  return `${failed} did not work`
}

/** "The agent gave no answer: 12 steps, 9 did not work, nothing changed." A turn with no step names no number. */
export function noAnswerWords({ steps, failed, changed }: TurnCounts): string {
  if (steps === 0) return `${NO_ANSWER}.`
  return `${NO_ANSWER}: ${stepsWords(steps)}, ${workedWords(steps, failed)}, ${changed ? 'changes were made' : 'nothing changed'}.`
}
