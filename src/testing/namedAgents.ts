/**
 * The named always-on agents that have a shape of their own at the end of the pack Agents, in the pack's order:
 * each by its id with the name a person types and the other words that it is found by (its maker's name). Each
 * does in a run what the shape `ALWAYS_ON` does. The one table that the rows about them read: one more agent joins
 * by one line.
 */
export const NAMED_AGENTS: readonly { id: string; name: string; words?: string }[] = [
  { id: 'openclaw', name: 'OpenClaw' },
  { id: 'nemoclaw', name: 'NVIDIA NemoClaw' },
  { id: 'nanoclaw', name: 'NanoClaw', words: 'nanoco' },
  { id: 'hermes-agent', name: 'Hermes Agent', words: 'nous research' },
  { id: 'instinct', name: 'Instinct', words: 'spear street' },
  { id: 'claude-duet', name: 'Claude Duet' },
  { id: 'grok-bot', name: 'Grok Bot' },
  { id: 'meta-muse', name: 'Meta Muse' },
  { id: 'openai-dots', name: 'OpenAI dots' },
]

/** The general shape that each of them is most like. */
export const ALWAYS_ON = 'always-on-agent'
