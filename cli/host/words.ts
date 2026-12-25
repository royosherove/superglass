import type { SetupCause } from '../../src/api/agentSetup'
import { entryForms, mcpEntry } from '../../src/api/connect'
import { variableValue } from '../../src/api/variables.mjs'
import { NAME, TECH } from '../../src/name.mjs'
import { defaultServerUrl } from '../client'
import { plural } from '../format'
import { NO_HOME, startedIn } from '../io'
import type { ClaudeAdd } from './claudeAdds'
import { onOneLine } from './heldLine'
import { chromiumLine, commandLine, installedAs, makeWhole, PICTURES_IN_A_RELEASE } from './installed'
import type { Left } from '../mcpFile'
import { pathSaid } from '../pathSaid'
import { cliScript } from '../paths'
import { PLACE, quoted } from './shellWord'

/**
 * Every sentence `superglass start` and `superglass doctor` say, in one place: a test or a page quotes a sentence from
 * here and never types it a second time. A sentence that tells a person to do something ends in the one line
 * to copy.
 */

/** How this copy came here: each kind is typed, put right and added to by its own lines. */
const KIND = installedAs()
/** How this installation's command is typed in the folder that the command was started in. */
const RUN = commandLine(KIND, undefined, startedIn())

const START_LINE = `${RUN} start`
const STOP_LINE = `${RUN} stop`
/** The line that shows one diagram of the workspace in the browser: the app itself opens on its example or on what the browser last drew. */
const OPEN_LINE = `${RUN} open <diagram>`
/** What makes a part that should be built be there, in this copy. */
const MAKE_WHOLE = makeWhole(KIND)
const ADD_CHROMIUM_LINE = chromiumLine(KIND)
const EXPORTS_WITHOUT = 'SVG, PowerPoint and JSON exports work without it.'

const UNTIL_A_SERVER = 'not known until a server answers'
/** A server on this computer whose code is not this command's: a release beside the repository, or two releases. */
const OF_ANOTHER = `this server runs from another installation of ${NAME.display} than this command`
export const NOT_SEEN = 'cannot be seen from here'

const WARNING = 'Nothing asks who a person is: do not open this port to a network.'

/** How the line of the workspace begins under the line that says where the app runs: `serve` begins its own the same way. */
const WORKSPACE = '  Workspace  '

/** `start` as a person would type it again, with the folder they named: `PLACE.folder` where that folder cannot stand in a line. */
export function startAgain(dir: string | undefined, windows = process.platform === 'win32'): string {
  return dir === undefined ? START_LINE : `${START_LINE} --dir ${quoted(dir, windows, PLACE.folder)}`
}

/** A line of `startAgain`, with the port of `portAgain` or without it, in which the place stands for the folder. */
const NAMES_THE_PLACE = new RegExp(` --dir ${PLACE.folder}( --port \\d+)?$`)

/**
 * The words of a sentence that lead to its line to copy (`head`), where the line starts the app again (`again`:
 * `startAgain`, with the port of `portAgain` or without it). Where the place stands in the line for a folder
 * that it cannot name, the words say that the person's own folder belongs there. The place is known by its
 * word: no folder stands bare in a line under that spelling (`quoted`).
 */
export function leadsTo(head: string, again: string): string {
  return NAMES_THE_PLACE.test(again) ? `${head}, with your folder in the place of ${PLACE.folder}` : head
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
 * nothing where that is the port `start` takes by itself in a terminal with the environment `env`. An address
 * of the web leaves its usual port out (80, and 443 for https): the line names it by its number.
 */
export function portAgain(address: string, env: NodeJS.ProcessEnv): string {
  const { port, protocol } = new URL(address)
  return address === defaultServerUrl(env) ? '' : ` --port ${port || (protocol === 'https:' ? 443 : 80)}`
}

/**
 * The lines of `start` with how many diagrams the workspace holds on their line "Workspace", in the words of
 * `doctor`'s report. Lines that name a folder in a sentence have no such line, and stay as they are.
 */
export function withDiagrams(lines: string, diagrams: number): string {
  return lines.replace(new RegExp(`^${WORKSPACE}.*$`, 'm'), (line) => `${line} (${plural(diagrams, 'diagram')})`)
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

/** The most letters that are said of a cause that the table above has no row for. */
const MOST_CAUSE = 40

/**
 * A cause that has no row, as it is quoted: the server's own word, without the letters that nobody sees, cut.
 * The word is read from an answer, so it may be no text at all: then it is quoted as the answer wrote it.
 */
export const causeQuoted = (cause: unknown): string => onOneLine(typeof cause === 'string' ? cause : JSON.stringify(cause), MOST_CAUSE)

/** Why the request was turned away: the table's sentence for a word that is a row of it, the word itself for any other. */
const turnedAway = (cause: unknown, url: string): string =>
  typeof cause === 'string' && Object.hasOwn(TURNED_AWAY, cause) ? TURNED_AWAY[cause](url) : `the server names the cause "${causeQuoted(cause)}"`

/** Why an agent that was tried does not answer, in everyday words, by the cause that the server names (`SETUP_CAUSES`). */
const TRIAL_WHY: Readonly<Record<SetupCause, string>> = {
  'not-installed': 'it is not installed',
  'signed-out': 'nobody is signed in to it',
  'no-key': 'it has no key',
  'key-refused': 'its key was refused',
  'no-credentials': 'it found no credentials',
  'not-allowed': 'its account is not allowed to use the model',
  'no-model-access': 'its account has no access to the model',
  'needs-profile': 'the model asks for a profile that is not set',
  throttled: 'its service is asked too often right now',
  'denied-by-organization': 'its organization does not allow it',
  'no-network': 'it could not reach its service',
  'tools-not-built': "the app's tools are not built",
  'tools-not-connected': "it could not start the app's tools",
  'would-not-ask': 'it would not go on without asking a person',
  timeout: 'it took longer than it is given',
  stopped: 'it was stopped before it answered',
  unknown: 'the cause is not known',
}



/** Why a tried agent does not answer: the table's words for a cause that is a row of it, the cause itself, as it is quoted, for any other. */
const trialWhy = (cause: string): string => (Object.hasOwn(TRIAL_WHY, cause) ? TRIAL_WHY[cause as SetupCause] : `the server names the cause "${cause}"`)

/** A cause that says why: none was named, or the one that says that it is not known. */
const namesWhy = (cause: string | undefined): cause is string => cause !== undefined && cause !== 'unknown'

/** The line of a trial that did not answer, with the server's sentence of what to do said once (`withNote`). */
const notAnswering = (name: string, wrong: string, note?: string): string => `${name} does not answer: ${withNote(`${wrong}.`, name, note)}`

/** Said of the agent the chat starts with where it is missing: ahead of the sentence, so that the line to copy ends it. */
const STARTS_WITH_IT = ' (the chat starts with this one)'

export const doctorWords = {
  command: (version: string, node: string): string => `${NAME.display} ${version} on Node ${node}`,
  oldNode: (version: string, node: string, asked: string): string =>
    `${NAME.display} ${version} on Node ${node}: it is made for Node ${asked} or newer, so parts of it may fail. A newer Node is at nodejs.org`,

  noFolder: `"doctor" looks at a server, not at a folder, so --dir means nothing to it. Leave --dir out, or name the server: ${RUN} doctor --server <address>`,

  answers: (address: string): string => `The server answers at ${address}`,
  serverLate: (address: string, seconds: number): string => `The server at ${address} did not answer within ${plural(seconds, 'second')}`,
  noServer: (address: string): string => `No server answers at ${address}. To start the app on this computer: ${START_LINE}`,

  page: 'The page is built and served',
  noPage: `The page is not built, so no app opens at this address. ${MAKE_WHOLE}`,
  noPageThere: 'The page is not built on that server, so no app opens at this address',
  pageUnknown: `The page: ${UNTIL_A_SERVER}`,

  /** `diagrams` is null where the server names no count of them. */
  workspace: (folder: string, diagrams: number | null): string => `Workspace: ${folder} (${diagrams === null ? 'how many diagrams is not known' : plural(diagrams, 'diagram')})`,
  workspaceUnknown: `The workspace: ${UNTIL_A_SERVER}`,

  writable: 'The workspace can be written',
  /** `stop`, here and in `reachedNetwork`: the line that stops the server that was looked at (`stopLine`). */
  notWritable: (stop: string, port = ''): string => `The workspace cannot be written by this user, so nothing would be kept. To use a folder of yours: ${stop}, then ${START_LINE} --dir <folder>${port}`,
  writableNotSeen: `Whether the workspace can be written ${NOT_SEEN}`,
  writableUnknown: `Whether the workspace can be written: ${UNTIL_A_SERVER}`,

  /** How many browser tabs have a diagram of the workspace open now. */
  openTabs: (tabs: number): string => `Open tabs: ${tabs}`,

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
  /** The server answered its health, and its list of agents did not come within the wait. */
  agentsLate: (seconds: number): string => `The agent: the server did not say which agents it has within ${plural(seconds, 'second')}`,
  agentsUnknown: `The agent: ${UNTIL_A_SERVER}`,

  /**
   * The trial of the agent that the chat starts with (`doctor --try-agent`). `name` and `note` are the list's,
   * held to one line by whoever read them; `said` is the first line of the agent program, quoted, and ends its line.
   */
  trialBefore: (name: string, address: string, seconds: number): string =>
    `Asking ${name} of the server at ${address} one short question. This starts the agent whole for one word: it uses the subscription or the tokens of whoever runs that server, as one message of theirs would. Waiting up to ${seconds} seconds.`,
  trialAnswers: (name: string): string => `${name} answers`,
  trialNotInstalled: (name: string, note?: string): string => notAnswering(name, 'it is not installed', note),
  trialSignedOut: (name: string, note?: string): string => notAnswering(name, 'nobody is signed in to it', note),
  trialTimedOut: (name: string): string => `${name} does not answer: it gave no answer in time. A first start can be slow. To try again: ${RUN} doctor --try-agent`,
  trialRefused: (name: string, cause?: string): string => `${name} does not answer: ${namesWhy(cause) ? trialWhy(cause) : 'it was refused'}.`,
  trialFault: (name: string, cause?: string, said?: string): string =>
    `${name} does not answer: its program failed${namesWhy(cause) ? ` (${trialWhy(cause)})` : ''}.${said === undefined ? '' : ` It said: ${said}`}`,
  trialUnknown: `The trial of the agent: ${UNTIL_A_SERVER}`,
  trialNotSaid: 'The trial of the agent: this server does not say which agents it has, so none was asked',
  trialListLate: (seconds: number): string => `The trial of the agent: the server did not say which agents it has within ${plural(seconds, 'second')}, so none was asked`,
  trialNoAgent: 'The trial of the agent: this server names no agent of its list that the chat starts with, so none was asked',
  trialCannot: 'The trial of the agent: this server cannot try an agent, so none was asked',
  trialNoPart: (name: string): string => `${name} was not asked: its id cannot stand in an address`,
  trialRunning: (name: string): string => `${name} was not asked: the server tries an agent right now. Ask again in a minute`,
  trialResting: (name: string, seconds?: number): string => `${name} was not asked: the server tried an agent a moment ago. Ask again in ${seconds === undefined ? 'a moment' : plural(seconds, 'second')}`,
  trialClosing: (name: string): string => `${name} was not asked: the server is closing`,
  trialUnknownAgent: (name: string): string => `${name} was not asked: this server does not know the agent`,
  trialStatus: (name: string, status: number): string => `${name} was not asked: the server answered ${status}`,
  trialUnread: (name: string): string => `Whether ${name} answers is not known: the server answered what this command cannot read`,
  trialSilent: (name: string, seconds: number): string => `Whether ${name} answers is not known: the server gave no answer within ${plural(seconds, 'second')}`,
  trialGone: (name: string): string => `Whether ${name} answers is not known: the connection to the server ended before its answer`,

  pictures: 'Pictures (PNG, PDF): Chromium is here',
  noPictures: `Pictures (PNG, PDF): Chromium is not here. ${EXPORTS_WITHOUT} Add it with: ${ADD_CHROMIUM_LINE}`,
  /** The package that starts Chromium is not in this installation: a release leaves it out unless it was made to carry it. */
  noPicturePackage: `Pictures (PNG, PDF): this installation does not carry what draws them. ${EXPORTS_WITHOUT} ${KIND === 'source' ? 'Add it with: npm install' : PICTURES_IN_A_RELEASE}`,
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
  /** What stands in the place of the address where the server names none that is a text. */
  addressNotNamed: 'an address that this server does not name',
  addressRefused: (cause: string, url: string): string => `The latest request that was turned away there: ${turnedAway(cause, url)}`,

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

/** The commands that a line of `start` gives for an agent, by the agent's id: typed as they stand, each does what the line says. */
export const commandOf = {
  /** Installs the skill; `update`: writes it over the one that is there. */
  skill: (agent: string, update: boolean): string => `${RUN} skill install --target ${agent}${update ? ' --force' : ''}`,
  /** Prints how the agent is given the tools. */
  tools: (agent: string): string => `${RUN} connect-agent --kind ${agent}`,
}

const SKILL = `${NAME.display} skill`
/** The command of the app that says how an agent is given the tools. */
const toolsLater = (id: string): string => `For its tools (MCP): ${commandOf.tools(id)}`
/** The command of Claude Code that adds this installation's MCP server for every folder: `start` writes and reads nothing of Claude Code's configuration, and runs this command only where a person picks it at the wizard or names it with `--set-up`. */
const CLAUDE_ADDS = entryForms(mcpEntry(cliScript()), 'user').claude
/** Why the file of an agent's MCP servers is left as it is. */
const LEFT: Record<Left, string> = {
  notPlain: 'it is not a plain file of your own',
  large: 'it is larger than 1 MiB',
  form: 'this command cannot tell where its MCP servers are set',
  readOnly: 'it is read-only',
}

const entryAdded = (file: string): string => `Added the entry to ${pathSaid(file)}`

/** How an agent gets the tools where `start` asks no question for it, and after a command of Claude Code that added nothing: for Claude Code its own command, which adds them for every folder; for another agent the command of the app that says how. */
const toolsByHand = (id: string): string => (id === 'claude' ? `For its tools (MCP), run: ${CLAUDE_ADDS}` : toolsLater(id))

/** A bound of time as a sentence says it. */
const seconds = (ms: number): string => `${Math.round(ms / 1000)} seconds`

/** A thing of the wizard that was not set up, as the line after a no names it: "Claude Code skill". */
export interface NotSetUp {
  said: string
}

/**
 * What follows the head of a line on things that were not set up, where their noes were kept (`kept`): that
 * `start` does not offer them again, and the one command that shows the whole list again. `again`: `start` as
 * the person typed it, with their folder and the port of the app (`startAgain`, `portAgain`). One thing alone
 * is `it`. Where the noes were not kept the list comes at the next start by itself, so the line ends at its head.
 * Where the line cannot name the folder, the words before it say that the person's folder belongs there (`leadsTo`).
 */
function later(things: readonly NotSetUp[], kept: boolean, all: string, again: string): string {
  return kept ? ` Start does not offer ${things.length === 1 ? 'it' : all} again. ${leadsTo('To be asked again', again)}: ${again} --ask` : ''
}

/**
 * What `start` says under its own lines of the skill and of the tools (MCP) of the agents that the server
 * found: after the wizard at a terminal, with `--set-up`, with `--connect`, and through a pipe. `agent` is the app's own
 * name for it, `id` its id in the server's list; `update`: the skill is there and is not the one of this
 * version; `file`: the agent's file of MCP servers.
 */
export const offerWords = {
  /** After answers that set something up, once: when an agent reads it. `agents`: the names of the agents that something was written for; `things`: how many things were written. */
  newSession: (agents: readonly string[], things: number): string => (agents.length === 1 ? `A new session of ${agents[0]} picks ${things === 1 ? 'it' : 'these'} up.` : 'A new session of each agent picks these up.'),
  /** After answers that left some things out: which. `kept`: their noes stand in the file of the home, so no later start offers them; `again`: see `later`. */
  leftOut: (things: readonly NotSetUp[], kept: boolean, again: string): string => `Skipped: ${things.map(({ said }) => said).join(', ')}.${later(things, kept, 'them', again)}`,
  /** After a no to every question; `kept` and `again` as in `leftOut`. */
  nothingSetUp: (things: readonly NotSetUp[], kept: boolean, again: string): string => `Nothing was set up.${later(things, kept, 'these', again)}`,
  /** Where the person left the wizard (Ctrl-C), or its input ended, before the last answer. */
  left: `Setup was left before the last answer: nothing was written, and ${NAME.display} was not started. To start it: ${START_LINE}`,
  /** Where Ctrl-C came while the chosen things were set up: the one in hand was finished, the rest was not begun. */
  stopped: `Stopped by Ctrl-C: nothing more was set up, and ${NAME.display} was not started. To start it: ${START_LINE}`,
  /** With `--set-up`: an agent that it names is not on this computer. */
  notFound: (agent: string): string => `${agent} was not found on this computer, so nothing was set up for it.`,
  /** With `--set-up`: a thing that it names cannot be set up, or is there already. `why`: the words of the list. */
  notOffered: (thing: string, why: string): string => `${thing}: not set up, because ${why}.`,
  /** With `--set-up all` where no thing can be set up. */
  nothingToSetUp: 'Nothing is left to set up for the agents on this computer. Nothing was written.',
  tools: toolsByHand,
  /** Right before the command of an agent that adds its own tools is started, where the question stood: the wait is said, with its bound (`within`, in milliseconds). */
  claudeStarts: (agent: string, within: number): string => `Starting ${agent} to add the tools (MCP). This can take up to ${seconds(within)}.`,
  /**
   * How that command ended, in one line. The agent wrote, not `start`, so no line says that `start` did. After
   * an end that added nothing and of which nothing is kept, the line ends in the command to run by hand.
   * `within`: the bound that the program was given, in milliseconds.
   */
  claudeEnded: (agent: string, id: string, end: ClaudeAdd, within: number): string => {
    switch (end.is) {
      case 'added':
        return `${agent} added the tools (MCP) for every folder.`
      case 'alreadyThere':
        return `${agent} already has a server named ${TECH.mcpKey.written}. Start does not know what it runs, and changed nothing.`
      case 'failed':
        return `${end.said} ${toolsByHand(id)}`
      case 'timedOut':
        return `${agent} did not finish in ${seconds(within)}, so start stopped it. ${toolsByHand(id)}`
      case 'notFound':
        return `${agent} is no longer where it was found, so nothing was started. ${toolsByHand(id)}`
    }
  },
  /** Under that line, where the agent added the tools or has a server of that name and the file of the home (`file`) could not take it: the next start has the number again. */
  claudeNotKept: (file: string): string => `Start could not keep this in ${pathSaid(file)}, so start asks about it again at the next start.`,
  /** After an entry was added by an answer of the wizard: one sentence under every such line says when an agent picks them up. */
  entryAdded,
  /** After `--connect` added an entry: the same, and that a new session of the agent picks it up. */
  toolsAdded: (agent: string, file: string): string => `${entryAdded(file)}. A new session of ${agent} picks it up.`,
  /** A file that cannot take the entry safely: nothing is asked, and it stays as it is. */
  toolsLeft: (agent: string, id: string, file: string, why: Left): string => `${pathSaid(file)} was left as it is: ${LEFT[why]}. To see how to add the tools (MCP) of ${agent}: ${commandOf.tools(id)}`,
  /** An entry under a key of the app that does not run the app's command: nothing is asked, and it is never written over. */
  toolsOther: (file: string, key: string, id: string): string => `${pathSaid(file)} has an entry ${key} that does not run this app's command; it was left as it is. To see this app's entry: ${commandOf.tools(id)}`,
  /** After a yes: the file is not as it was shown, or the system refused the write. */
  toolsNotAdded: (file: string, id: string, why: 'changed' | 'refused'): string =>
    `${why === 'changed' ? `${pathSaid(file)} is not as it was shown. Nothing was written` : `Could not write to ${pathSaid(file)}, so nothing was written`}. To see how to add the entry: ${commandOf.tools(id)}`,
  /** After a yes: another start may be adding in the agent's folder now. `mark`: the file there that says so. */
  toolsBusy: (file: string, mark: string): string =>
    `Nothing was written to ${pathSaid(file)}: another start may be adding to it right now, as ${pathSaid(mark)} is there. If no other start is running, delete that file and start again.`,
  others: (without: readonly { name: string; id: string; update: boolean }[]): string => `Also on this computer without it: ${without.map(({ name, id, update }) => `${name} (${commandOf.skill(id, update)})`).join(', ')}.`,
  /** With nobody to ask: what is missing and the two commands, in one line. */
  noTerminal: (agent: string, id: string, update: boolean): string =>
    `${update ? `The ${SKILL} of ${agent} is not the one of this version. To update it` : `${agent} does not have the ${SKILL}. To install it`}: ${commandOf.skill(id, update)}. ${toolsLater(id)}`,
  /** In the place of the whole offer, where no home folder is known: nothing of an agent is looked at, asked or written. */
  noHome: `${NO_HOME}, so nothing was looked at or written for an agent.`,
  noAgent: 'No agent that takes the skill was found on this computer (Claude Code, Codex CLI or Kiro CLI). Nothing was written.',
  alreadyThere: (agent: string, folder: string): string => `${agent} has the ${SKILL} of this version in ${pathSaid(folder)}. Nothing was written.`,
  notTheSkill: (folder: string): string => `${pathSaid(folder)} is not as it was shown, or holds something that is not the ${SKILL}. Nothing was written.`,
  /** After a yes: the system refused a write in the agent's folder. `part`: something of the skill stands there, so the command for later writes over it. */
  notWritten: (folder: string, id: string, part: boolean): string =>
    part
      ? `Could not write every file to ${pathSaid(folder)}, so the skill there may be incomplete. To write it again later: ${commandOf.skill(id, true)}`
      : `Could not write to ${pathSaid(folder)}, so nothing was written. To install it later: ${commandOf.skill(id, false)}`,
}

/** The three ways an agent drives the app, in the one sentence that every start and the help of the bare command say. */
export const AGENT_NATIVE = `${NAME.display} is agent-native: an agent drives it by the command line, the MCP server or the skill.`

export const startWords = {
  /** Said at every start, under its own lines: the three ways an agent drives the app, and the command that says how to connect one. */
  agentNative: `${AGENT_NATIVE} To connect yours: ${RUN} connect-agent`,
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
    `Your home has another workspace, ${folder}, with ${plural(count, 'diagram')} that ${count === 1 ? 'is' : 'are'} not shown here. ${leadsTo(`To run the app on ${count === 1 ? 'it' : 'those'}`, startAgain(folder))}: ${
      besideASession ? `${startAgain(folder)} --port 0` : `${stop}, then ${startAgain(folder)}${port}`
    }`,

  /** Under the lines of an app that was already running, which do not say it: how that app is stopped. */
  stopIt: (stop = STOP_LINE): string => `  Stop it with: ${stop}`,
  /** `start` with no port, while the app of this workspace answers on the port an earlier `start` was given or took. */
  startedEarlier: (address: string, workspace: string): string => `${NAME.display} is already running at ${address}, where an earlier "start" started it.\n${WORKSPACE}${workspace}`,
  /** Under the lines of a start that made its folder: a mistyped --dir shows an empty app, and this says why. */
  madeWorkspace: '  That workspace folder did not exist: it was made now, and it is empty.',
  /** Two `start` typed at once: the other one's server took the port while this one's was starting. */
  startedMeanwhile: (address: string, workspace: string): string => `${NAME.display} is already running at ${address}: another "start" started it a moment ago.\n${WORKSPACE}${workspace}`,
  /** `start` on another port or host (`asked`: those options as they were typed) while the app of the very workspace asked for already runs, on the usual address or where an earlier `start` put it: never a second server on one folder. */
  sameWorkspace: (address: string, workspace: string, asked: string, again: string, stop = STOP_LINE): string =>
    `${NAME.display} is already running at ${address} with this workspace, ${workspace}: that is the app that opens now, and no second one was started (${asked}).\n${leadsTo('To run it that way instead', again)}: ${stop}, then ${again} ${asked}`,

  /** The second case: a server a person started shows another folder. Two lines: the line to copy stands by itself. */
  otherFolder: (address: string, theirs: string, mine: string, again: string, stop = STOP_LINE): string =>
    `${NAME.display} is already running at ${address} with the diagrams of ${theirs}: that is the app that opens now.\n${leadsTo(`To run ${mine} instead`, again)}: ${stop}, then ${again}`,
  /** The same where an agent session started that server for itself: `stop` leaves it alone, so the line is another. */
  otherFolderOfASession: (address: string, theirs: string, mine: string, again: string): string =>
    `${NAME.display} is already running at ${address} for an agent session, with the diagrams of ${theirs}: that is the app that opens now, and it stops with that session.\n${leadsTo(`To run ${mine} beside it`, again)}: ${again} --port 0`,

  /** `--set-up` beside `--connect`: each chooses without a question, so one of them is given. */
  setUpOrConnect: 'Give --set-up or --connect, not both: --set-up names what is set up, and --connect chooses by itself.',
  /** A word of `--set-up` that names nothing. Nothing of the word is said back. */
  setUpWord: (_word: string): string => '--set-up takes all, none, or agents apart by commas: claude, codex or kiro, each alone or with :skill or :tools behind it (--set-up claude,kiro:tools).',
  opening: (url: string): string => `Opening ${url} in your browser. If no window comes, open that address yourself.`,
  notOpening: (url: string): string => `No browser was opened from here. Open ${url} yourself.`,
}
