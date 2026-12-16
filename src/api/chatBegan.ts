/**
 * How the agent takes a chat up at the start of a turn, on the wire (docs/agent.md, "GET
 * /api/agent/chats/:chatId/events"): the few words that the server says in the event `began` and the page reads.
 *
 * Pure: read by the server and by the page. Nothing here is a sentence for a person.
 */
export const CHAT_BEGAN = {
  /** The agent goes on in its own session. */
  remembered: 'remembered',
  /** The agent is told the last part of the chat again. */
  told: 'told',
  /** The chat has no earlier turn. */
  new: 'new',
} as const

export type ChatBegan = (typeof CHAT_BEGAN)[keyof typeof CHAT_BEGAN]

/** The word that `value` is, to the letter; null for anything else. */
export function chatBeganOf(value: unknown): ChatBegan | null {
  return Object.values(CHAT_BEGAN).find((word) => word === value) ?? null
}
