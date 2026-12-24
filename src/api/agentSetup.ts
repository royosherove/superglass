/**
 * Setting the agent up, on the wire (docs/agent.md, "Adding a harness"): the words that a config file, the
 * server and the page share.
 *
 * Pure: read by the server and by the page. Nothing here is a sentence for a person, and nothing here ever
 * holds a key.
 */

/** The ways an agent can get its credential: its own login, a key in a variable, or Amazon Bedrock by the server's role. */
export const SIGN_IN_WAYS = ['login', 'key', 'bedrock'] as const
export type SignInWay = (typeof SIGN_IN_WAYS)[number]

/** Why an agent did not answer, where the words it failed with are known. Words nobody recognises are `unknown`. */
export const SETUP_CAUSES = [
  'not-installed',
  'signed-out',
  'no-key',
  'key-refused',
  'no-credentials',
  'not-allowed',
  'no-model-access',
  'needs-profile',
  'throttled',
  'denied-by-organization',
  'no-network',
  'tools-not-built',
  'tools-not-connected',
  'would-not-ask',
  'timeout',
  'stopped',
  'unknown',
] as const
export type SetupCause = (typeof SETUP_CAUSES)[number]

/**
 * What a trial of an agent says, in one word: its program was asked one short fixed question and answers, or
 * why it does not. `refused`: its key, its credentials or its rights were not taken. `fault`: every other end.
 */
export const TRIAL_KINDS = ['answers', 'not-installed', 'signed-out', 'timed-out', 'refused', 'fault'] as const
export type TrialKind = (typeof TRIAL_KINDS)[number]

/** The answer of a trial that was begun. Nothing of what the agent said stands in it. */
export interface TrialAnswer {
  /** The id of the harness that was tried. */
  harness: string
  kind: TrialKind
  /** Beside `refused` and `fault` alone. */
  cause?: SetupCause
  /** Beside `fault` alone, where the program left one: the first line of what it complained of, 200 characters at the most. */
  line?: string
}

/** Where the server runs: on the computer of the person who uses it, or on a server somebody set up for them. */
export type ServerPlace = 'this-computer' | 'hosted'

/** On a person's own machine: the lines to copy into a terminal. `key` holds `<your key>` where the key goes. */
export interface HowOnThisComputer {
  install?: string
  login?: string
  key?: string
}

/** On a hosted server: the one sentence of what puts an agent there. */
export interface HowHosted {
  add: string
}

/** What the list says of each harness beside its name, its version and its lists. */
export interface HarnessSetup {
  /** The ways this recipe has. */
  signIn: SignInWay[]
  /** The one this server would use now. */
  signInBy: SignInWay
  /** Its recipe has not been run for a whole turn by the people who wrote it. */
  untested?: true
  how: HowOnThisComputer | HowHosted
}

/** What the list says once, of the server. */
export interface ServerSetup {
  place: ServerPlace
  /** The short name a hosted server was started with. */
  placeName?: string
  /** This server keeps no key: one goes into the variable that an agent's recipe names, where the server is started. */
  keys: false
}
