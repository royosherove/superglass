/**
 * The marks of an agent session, and the environment without them.
 *
 * An agent program sets variables in the environment of what it starts: by them a program can tell that a
 * session of that agent started it, and which one. A server that was started from inside such a session (a
 * terminal the agent opened, a task it ran) holds them in its own environment, where they say nothing of a chat
 * of this app. So a program that the server starts for an agent is handed none of them: not the program of a
 * turn (./childEnv.ts), and not the two checks of the list of agents (./harnesses.ts, `detect`).
 *
 * The list is closed, and it is a list of marks of a session, not of the names of a product: what sets an
 * agent's program up passes as it always did (`CLAUDE_CONFIG_DIR`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_EFFORT`).
 * `AI_AGENT` is a mark too, under a name of no product: a session of an agent sets it in what it starts.
 * Its last two names are folder variables of other tools: each names a folder the server stood in.
 * A recipe that sets one of these names in its own `env` hands it on: the recipe is laid after this.
 *
 * A name is held to the letter. An entry that ends in `*` stands for every name that begins as it does.
 * docs/agent.md names each entry ("Adding a harness"); a row holds the page against this list.
 */
export const SESSION_MARKS = [
  'CLAUDECODE',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_SESSION_KIND',
  'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_CHILD_NOTES_DIR',
  'CLAUDE_JOB_DIR',
  'CLAUDE_PID',
  'CLAUDE_RUNNER_START_FOLDER',
  'CLAUDE_PROJECT_DIR',
  'CLAUDE_BG_*',
  'AI_AGENT',
  'INIT_CWD',
  'OLDPWD',
] as const

const WHOLE_NAMES = new Set<string>(SESSION_MARKS.filter((mark) => !mark.endsWith('*')))
const BEGINNINGS = SESSION_MARKS.filter((mark) => mark.endsWith('*')).map((mark) => mark.slice(0, -1))

/** True for a variable that is on the list: by its whole name, or by how its name begins. */
export function isSessionMark(variable: string): boolean {
  return WHOLE_NAMES.has(variable) || BEGINNINGS.some((beginning) => variable.startsWith(beginning))
}

/** An environment without the marks of an agent session; every other variable as it was, in its place. */
export function withoutSessionMarks<Value>(env: Record<string, Value>): Record<string, Value> {
  return Object.fromEntries(Object.entries(env).filter(([variable]) => !isSessionMark(variable)))
}
