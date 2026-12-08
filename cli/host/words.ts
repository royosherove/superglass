import { variableValue } from '../../src/api/variables.mjs'
import { NAME } from '../../src/name.mjs'
import { defaultServerUrl } from '../client'
import { plural } from '../format'
import { addChromiumLine, commandLine, isRelease, PICTURES_IN_A_RELEASE } from './installed'
import { quoted } from './shellWord'

/**
 * Every sentence `superglass start` and `superglass doctor` say, in one place: a test or a page quotes a sentence from
 * here and never types it a second time. A sentence that tells a person to do something ends in the one line
 * to copy.
 */

/** A release is put right and added to by other lines than the repository. */
const RELEASE = isRelease()
/** How this installation's command is typed. */
const RUN = commandLine(RELEASE)

const START_LINE = `${RUN} start`
const STOP_LINE = `${RUN} stop`
const TRY_AGENT_LINE = `${RUN} doctor --try-agent`
/** The line that shows one diagram of the workspace in the browser: the app itself opens on its example or on what the browser last drew. */
const OPEN_LINE = `${RUN} open <diagram>`
/** What makes a part that should be built be there: the repository builds it, a release only ever lost it. */
const MAKE_WHOLE = RELEASE ? 'Unpack the release again: a file of it is missing.' : 'Build it with: npm run build'
const ADD_CHROMIUM_LINE = addChromiumLine(RELEASE)
const EXPORTS_WITHOUT = 'SVG, PowerPoint and JSON exports work without it.'

const UNTIL_A_SERVER = 'not known until a server answers'
/** A server on this computer whose code is not this command's: a release beside the repository, or two releases. */
const OF_ANOTHER = `this server runs from another installation of ${NAME.display} than this command`
export const NOT_SEEN = 'cannot be seen from here'

const WARNING = 'Nothing asks who a person is: do not open this port to a network.'

/** `start` as a person would type it again, with the folder they named. */
export function startAgain(dir: string | undefined, windows = process.platform === 'win32'): string {
  return dir === undefined ? START_LINE : `${START_LINE} --dir ${quoted(dir, windows)}`
}

/**
 * The line that stops the app at `address`, for a terminal with the environment `env`: the bare command where
 * `stop` looks at that address by itself, else with the address (an app that was started on another port).
 */
export function stopLine(address: string, env: NodeJS.ProcessEnv): string {
  return address === (variableValue(env, 'SERVER') ?? defaultServerUrl(env)) ? STOP_LINE : `${STOP_LINE} --server ${address}`
}

/**
 * What `start` is given so that it takes the port of the app at `address` again, in a line "stop, then start":
 * nothing where that is the port `start` takes by itself in a terminal with the environment `env`.
 */
export function portAgain(address: string, env: NodeJS.ProcessEnv): string {
  return address === defaultServerUrl(env) ? '' : ` --port ${new URL(address).port}`
}

const installed = (name: string, version: string | undefined): string => `${name} is installed${version === undefined ? '' : `, version ${version}`}`

/**
 * What is wrong with an agent, and the server's sentence of what to do. A server's sentence that begins with
 * the agent's name, or says itself that nobody is signed in, already says what is wrong (a newer server's
 * does: "Kiro CLI is not installed on this machine. Install …"), so it stands alone: nothing is said twice.
 */
function withNote(wrong: string, name: string, note: string | undefined): string {
  if (note === undefined) return wrong
  return note.startsWith(name) || /nobody is signed in/i.test(note) ? note : `${wrong} ${note}`
}

/** What the server says of how an agent is added or signed in: lines to copy on a person's own machine (`install`, `login`, `key`), one sentence (`add`) on a hosted server. */
export type How = Readonly<Record<string, string | undefined>>

const TRY_AGAIN = `Then try again: ${TRY_AGENT_LINE}`
/** The line that does it, where the server gave one; on a hosted server its one sentence of who can. */
const todo = (lead: string, line: string | undefined, how: How): string => (line !== undefined ? `${lead}: ${line}` : (how.add ?? ''))
const joined = (...parts: string[]): string => parts.filter((part) => part !== '').join(' ')

/**
 * Words nobody recognises are said as they are, never guessed at. Where the agent said nothing the server
 * says so in a sentence of its own, which begins with the agent's name ("… ended without an answer."): that
 * sentence is told as what happened, never quoted as the agent's words.
 */
function unrecognised(name: string, says: string): string {
  if (says.startsWith(`${name} `)) return `it${says.slice(name.length)}`
  return `it did not say the word it was asked for.${says === '' ? '' : ` It said: ${says}`}`
}

/**
 * Why a tried agent did not answer, by the cause the server names (`SETUP_CAUSES` of src/api/agentSetup.ts),
 * each with what to do. A cause this table does not know is said in the agent's own words.
 */
const WHY_NOT: Readonly<Record<string, (how: How) => string>> = {
  'not-installed': (how) => joined('it is not installed.', todo('Install it with', how.install, how)),
  'signed-out': (how) => joined('nobody is signed in to it.', todo('Sign in with', how.login, how)),
  'no-key': (how) => joined('it has no key to use.', todo('Set one in the terminal that starts the server', how.key, how)),
  'key-refused': (how) => joined('its key was refused. Check the key where you got it.', todo('Then set it again in the terminal that starts the server', how.key, how)),
  'no-credentials': (how) => joined('it found nothing to sign in with.', todo('Sign in with', how.login, how)),
  'not-allowed': () => 'the server is not allowed to use its model. Whoever set the server up can allow it.',
  'no-model-access': () => `it has no access to its model yet. Ask for access to the model in the account it uses. ${TRY_AGAIN}`,
  'needs-profile': () => 'its model is reached only through an inference profile. Choose the profile as the model in the app.',
  throttled: () => `it was turned away: too many requests. Wait a minute. ${TRY_AGAIN}`,
  'denied-by-organization': () => 'a rule of your organization forbids it to use the model. Ask the administrator of your organization.',
  'no-network': () => `it could not reach its service. Check the network connection. ${TRY_AGAIN}`,
  'tools-not-built': () => `the ${NAME.display} tools it draws with are not built. The line on the agent's tools says what to do.`,
  'tools-not-connected': () => `the ${NAME.display} tools did not start for it. ${TRY_AGAIN}`,
  'would-not-ask': () => `it did not take the question. ${TRY_AGAIN}`,
  timeout: () => `it gave no answer in time. A first start can be slow. ${TRY_AGAIN}`,
  stopped: () => `the trial was stopped before it answered. ${TRY_AGAIN}`,
}

/** Why the second door turned a request away, by the word the server's health names (`refused` of `front`; server/front.ts). */
const TURNED_AWAY: Readonly<Record<string, (url: string) => string>> = {
  host: (url) => `it named another address than ${url}`,
  'no-proof': () => "it came without the load balancer's signed header",
  token: () => 'its signed header could not be read, or the signature did not hold',
  signer: () => 'its header was signed by another load balancer than the one this server was told',
  expired: () => "its header's time had run out, or could not be read",
  key: () => "the load balancer's public key could not be fetched",
  site: () => "it was a request under /api that did not say it came from the app's own page",
}

/** Said of the agent the chat starts with where it is missing: ahead of the sentence, so that the line to copy ends it. */
const STARTS_WITH_IT = ' (the chat starts with this one)'

export const doctorWords = {
  command: (version: string, node: string): string => `${NAME.display} ${version} on Node ${node}`,
  oldNode: (version: string, node: string, asked: string): string =>
    `${NAME.display} ${version} on Node ${node}: it is made for Node ${asked} or newer, so parts of it may fail. A newer Node is at nodejs.org`,

  noFolder: `"doctor" looks at a server, not at a folder, so --dir means nothing to it. Leave --dir out, or name the server: ${RUN} doctor --server <address>`,

  answers: (address: string): string => `The server answers at ${address}`,
  noServer: (address: string): string => `No server answers at ${address}. To start the app on this computer: ${START_LINE}`,

  page: 'The page is built and served',
  noPage: `The page is not built, so no app opens at this address. ${MAKE_WHOLE}`,
  noPageThere: 'The page is not built on that server, so no app opens at this address',
  pageUnknown: `The page: ${UNTIL_A_SERVER}`,

  workspace: (folder: string, diagrams: number): string => `Workspace: ${folder} (${plural(diagrams, 'diagram')})`,
  workspaceUnknown: `The workspace: ${UNTIL_A_SERVER}`,

  writable: 'The workspace can be written',
  /** `stop`, here and in `reachedNetwork`: the line that stops the server that was looked at (`stopLine`). */
  notWritable: (stop: string, port = ''): string => `The workspace cannot be written by this user, so nothing would be kept. To use a folder of yours: ${stop}, then ${START_LINE} --dir <folder>${port}`,
  writableNotSeen: `Whether the workspace can be written ${NOT_SEEN}`,
  writableUnknown: `Whether the workspace can be written: ${UNTIL_A_SERVER}`,

  tools: "The agent's tools (the MCP server) are here",
  noTools: `The agent's tools (the MCP server) are not built, so no agent can draw. ${MAKE_WHOLE}`,
  toolsNotSeen: `The agent's tools (the MCP server): ${NOT_SEEN}`,
  toolsOfAnother: `The agent's tools (the MCP server): ${OF_ANOTHER}, so they ${NOT_SEEN}`,
  toolsUnknown: `The agent's tools (the MCP server): ${UNTIL_A_SERVER}`,

  /** `note` is the server's own sentence for the agent (its recipe's), never a second copy of it. */
  agentInstalled: (name: string, version: string | undefined, first: boolean, note: string | undefined): string =>
    `Agent: ${installed(name, version)}.${first ? ' The chat starts with this one; one agent is enough.' : ''}${note === undefined ? '' : ` ${note}`}`,
  /** A recipe's own note ("Not signed in yet: run …") says it without the agent's name: doctor then only names the agent. */
  agentSignedOut: (name: string, version: string | undefined, note: string | undefined): string => {
    const there = installed(name, version)
    return `Agent: ${note !== undefined && /\bnot signed in/i.test(note) ? `${there}. ${note}` : withNote(`${there}, and nobody is signed in.`, name, note)}`
  },
  agentMissing: (name: string, first: boolean, note: string | undefined): string =>
    `Agent${first ? STARTS_WITH_IT : ''}: ${withNote(`${name} is not installed.`, name, note)}`,
  agentSettings: (error: string): string => `The agent's settings: ${error}`,
  agentsNotSaid: 'The agent: this server does not say which agents it has',
  agentsUnknown: `The agent: ${UNTIL_A_SERVER}`,

  pictures: 'Pictures (PNG, PDF): Chromium is here',
  noPictures: `Pictures (PNG, PDF): Chromium is not here. ${EXPORTS_WITHOUT} Add it with: ${ADD_CHROMIUM_LINE}`,
  /** The package that starts Chromium is not in this installation: a release leaves it out unless it was made to carry it. */
  noPicturePackage: `Pictures (PNG, PDF): this installation does not carry what draws them. ${EXPORTS_WITHOUT} ${RELEASE ? PICTURES_IN_A_RELEASE : 'Add it with: npm install'}`,
  picturesNotSeen: `Pictures (PNG, PDF): whether Chromium is there ${NOT_SEEN}`,
  picturesOfAnother: `Pictures (PNG, PDF): ${OF_ANOTHER}, so whether it draws them ${NOT_SEEN}`,
  picturesUnknown: `Pictures (PNG, PDF): ${UNTIL_A_SERVER}`,

  /**
   * A server that stands behind an address with a sign-in: the address, what has
   * come through that second door since the server started, and why the latest request there was turned away.
   */
  addressUnasked: (url: string): string => `People are to sign in at ${url}. No load balancer has asked this server yet`,
  addressReached: (url: string): string => `People are to sign in at ${url}. The load balancer reaches the server; nobody has signed in through it yet`,
  addressSignedIn: (url: string): string => `People sign in at ${url}`,
  addressRefused: (cause: string, url: string): string => `The latest request that was turned away there: ${(TURNED_AWAY[cause] ?? ((): string => `the server names the cause "${cause}"`))(url)}`,

  /** Said BEFORE the one thing `doctor` does that spends anything, and only where it was asked for. */
  asksOnce: (name: string): string => `This asks your agent, ${name}, one short question and waits for its answer, for up to a minute.`,
  /** Said only of a trial whose answer was the asked word. */
  agentAnswers: (name: string): string => `${name} answers`,
  agentDoesNotAnswer: (name: string, cause: string, says: string, how: How): string => `${name} does not answer: ${WHY_NOT[cause]?.(how) ?? unrecognised(name, says)}`,
  /** The server's own sentence where it would not start a trial now (one runs already, one ended a moment ago, too many agents are at work). */
  trialRefused: (says: string): string => `The agent was not asked. ${says}`,
  cannotTry: 'This server cannot try an agent yet.',
  noAgentToTry: 'This server offers no agent to try.',
  trialUnknown: `Whether the agent answers: ${UNTIL_A_SERVER}`,

  reachedHere: `Reached from: this computer only. ${WARNING}`,
  reachedNetwork: (stop: string, port = ''): string =>
    `Reached from: this computer AND every computer that reaches it over a network, because the server was started with --host. Nothing asks who a person is: run it for this computer only: ${stop}, then ${START_LINE}${port}`,
  reachedHosted: (name: string): string => `Reached from: ${name}, where it runs, and whoever brings its port to their own computer. ${WARNING}`,
  /** An address with a sign-in in front: a program that asked it was sent to the sign-in. */
  reachedBySignIn: (address: string): string => `Reached from: a browser, by whoever signs in at ${address}.`,
  /** The same app asked through its port forward: the address asks who a person is, the port does not. */
  reachedBehind: (url: string): string => `Reached from: a browser, by whoever signs in at ${url}; and by whoever brings its port to their own computer, whom nothing asks who they are: do not open that port to a network.`,
  reachedElsewhere: `Reached from: not known from here, because this server does not run on this computer. ${WARNING}`,
}

export const startWords = {
  /**
   * The first case: the folder the command was run in has diagrams of its own. It is said only where
   * the app that shows now is on another folder, so the line to copy stops that app first: typed as it stands,
   * it runs the app on those diagrams, and the last line shows a diagram of them (the page alone opens on its example).
   * An agent session's server is left alone by `stop`: there the line starts beside it, on a port of its own.
   * `stop`, in every sentence here: the line that stops the app the sentence speaks of (`stopLine`); the bare
   * one is right only of an app on the usual address. `port`, here and in `doctor`'s two sentences: what makes
   * the start that follows take that app's port again (`portAgain`).
   */
  ownDiagrams: (count: number, besideASession = false, stop = STOP_LINE, port = ''): string =>
    `This folder has ${plural(count, 'diagram')} of its own in ./diagrams. To run the app on ${count === 1 ? 'it' : 'those'}: ${
      besideASession ? `${START_LINE} --dir ./diagrams --port 0` : `${stop}, then ${START_LINE} --dir ./diagrams${port}. Then a diagram is shown by: ${OPEN_LINE}`
    }`,

  /**
   * `start` opened the folder in the home, and the home holds that folder under another spelling too, with
   * diagrams in it: how many, that this app does not show them, and the line that runs the app on them.
   * Beside an agent session's server, which `stop` leaves alone, the line starts on a port of its own.
   */
  otherHome: (count: number, folder: string, besideASession = false, stop = STOP_LINE, port = ''): string =>
    `Your home has another workspace, ${folder}, with ${plural(count, 'diagram')} that ${count === 1 ? 'is' : 'are'} not shown here. To run the app on ${count === 1 ? 'it' : 'those'}: ${
      besideASession ? `${startAgain(folder)} --port 0` : `${stop}, then ${startAgain(folder)}${port}`
    }`,

  /** Under the lines of an app that was already running, which do not say it: how that app is stopped. */
  stopIt: (stop = STOP_LINE): string => `  Stop it with: ${stop}`,
  /** `start` with no port, while the app of this workspace answers on the port an earlier `start` was given or took. */
  startedEarlier: (address: string, workspace: string): string => `${NAME.display} is already running at ${address}, where an earlier "start" started it.\n  Workspace  ${workspace}`,
  /** Under the lines of a start that made its folder: a mistyped --dir shows an empty app, and this says why. */
  madeWorkspace: '  That workspace folder did not exist: it was made now, and it is empty.',
  /** Two `start` typed at once: the other one's server took the port while this one's was starting. */
  startedMeanwhile: (address: string, workspace: string): string => `${NAME.display} is already running at ${address}: another "start" started it a moment ago.\n  Workspace  ${workspace}`,
  /** `start` on another port or host (`asked`: those options as they were typed) while the app of the very workspace asked for already runs, on the usual address or where an earlier `start` put it: never a second server on one folder. */
  sameWorkspace: (address: string, workspace: string, asked: string, again: string, stop = STOP_LINE): string =>
    `${NAME.display} is already running at ${address} with this workspace, ${workspace}: that is the app that opens now, and no second one was started (${asked}).\nTo run it that way instead: ${stop}, then ${again} ${asked}`,

  /** The second case: a server a person started shows another folder. Two lines: the line to copy stands by itself. */
  otherFolder: (address: string, theirs: string, mine: string, again: string, stop = STOP_LINE): string =>
    `${NAME.display} is already running at ${address} with the diagrams of ${theirs}: that is the app that opens now.\nTo run ${mine} instead: ${stop}, then ${again}`,
  /** The same where an agent session started that server for itself: `stop` leaves it alone, so the line is another. */
  otherFolderOfASession: (address: string, theirs: string, mine: string, again: string): string =>
    `${NAME.display} is already running at ${address} for an agent session, with the diagrams of ${theirs}: that is the app that opens now, and it stops with that session.\nTo run ${mine} beside it: ${again} --port 0`,

  opening: (url: string): string => `Opening ${url} in your browser. If no window comes, open that address yourself.`,
  notOpening: (url: string): string => `No browser was opened from here. Open ${url} yourself.`,
}
