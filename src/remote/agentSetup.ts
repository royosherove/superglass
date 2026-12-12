/**
 * What the page takes of the server's list about setting an agent up on a person's own computer: the line that
 * installs its program and the line that signs in. A person pastes a line into a terminal, and the list comes
 * over the network: so a line is taken as it came, or not at all.
 */

/** The longest line that is taken. */
export const LONGEST_LINE = 200

/** Characters that a keyboard types and a person sees (U+0020 to U+007E), with no blank at either end. */
const TYPED_AND_SEEN = /^[\x21-\x7E](?:[\x20-\x7E]*[\x21-\x7E])?$/

/** The lines to run in a terminal for an agent, where the list has them. */
export interface TerminalLines {
  install?: string
  login?: string
}

/** A line as it came, or nothing: never a cleaned line and never a cut one, because a command that was mended is another command. */
function lineOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= LONGEST_LINE && TYPED_AND_SEEN.test(value) ? value : undefined
}

/** Reads the two lines of what the list says of setting an agent up; undefined where it holds neither. */
export function terminalLinesOf(how: unknown): TerminalLines | undefined {
  const said: { install?: unknown; login?: unknown } = typeof how === 'object' && how !== null ? how : {}
  const install = lineOf(said.install)
  const login = lineOf(said.login)
  if (install === undefined && login === undefined) return undefined
  return { ...(install !== undefined ? { install } : {}), ...(login !== undefined ? { login } : {}) }
}
