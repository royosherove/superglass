/**
 * The lines a person copies into a terminal on their own machine for an agent's program: how it is installed
 * and how it signs in. Each is a line of the built-in recipe's own note (harnesses.ts), given apart so that a
 * page can offer it to be copied.
 */

interface CopiedLines {
  /** The id of the built-in recipe whose program the lines are about. */
  id: string
  program: string
  install?: string
  login?: string
}

const LINES: CopiedLines[] = [
  { id: 'kiro', program: 'kiro-cli', login: 'kiro-cli login' },
  { id: 'claude', program: 'claude', install: 'npm install -g @anthropic-ai/claude-code', login: 'claude' },
  { id: 'codex', program: 'codex', install: 'npm install -g @openai/codex', login: 'codex login' },
  { id: 'gemini', program: 'gemini', install: 'npm install -g @google/gemini-cli', login: 'gemini' },
]

/** The lines to copy for a recipe, where it starts the very program they are about: a file's recipe that took the id for another program has none. */
export function linesFor(recipe: { id: string; program: string }): { install?: string; login?: string } {
  const lines = LINES.find((one) => one.id === recipe.id)
  if (lines === undefined || lines.program !== recipe.program) return {}
  return { ...(lines.install !== undefined ? { install: lines.install } : {}), ...(lines.login !== undefined ? { login: lines.login } : {}) }
}
