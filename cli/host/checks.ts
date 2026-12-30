import type { Health } from '../client'
import { EXIT } from '../errors'
import type { ExitCode } from '../errors'
import { showWhole } from '../../src/api/fields'
import { MOST_ADDRESS, MOST_NAME, MOST_NOTE, MOST_PATH, MOST_SETTINGS, onOneLine } from './heldLine'
import { TRIAL_WAIT_SECONDS } from './tryAgent'
import type { NotAsked, Tried } from './tryAgent'
import { doctorWords as say } from './words'

/**
 * What `superglass doctor` looks at and what each answer means. Pure: it is handed what a server said and what
 * was read from this machine's disk, and answers the lines, always the same ones in the same order, and
 * last who can reach the app.
 *
 * A server that is not this machine's is described by its own answers alone: `local` is then null, and the
 * lines that would need this machine's disk say that the thing cannot be seen from here.
 */

export type Status = 'ok' | 'no' | '?'

/** How long `start` and `doctor` wait for a server's health, whole. */
export const HEALTH_WAIT_SECONDS = 5

/**
 * How long `start` and `doctor` wait for the list of agents, and for how the server is reached. A server asks
 * its agent programs side by side and ends each after five seconds, so its list takes little more than that.
 */
export const LIST_WAIT_SECONDS = 15

export interface Check {
  /** Which thing the line is about: `server`, `page`, `agent:claude` … The same in every state. */
  id: string
  status: Status
  says: string
}

/** One agent of `GET /api/agent/harnesses`, as far as the lines need it. */
interface AgentSeen {
  id: string
  name: string
  installed: boolean
  version?: string
  note?: string
  signedOut?: true
}

/** What draws pictures on this machine: all of it, or which part is missing. */
export type Pictures = 'here' | 'no-chromium' | 'no-package'

export interface AgentList {
  /** The id of the agent the chat starts with. */
  first: string
  agents: AgentSeen[]
  /** Where the server says it runs: `this-computer`, or `hosted` with a name. Absent on a server that does not say. */
  place?: string
  placeName?: string
  /** Why the file of more agents is not used, in the server's words. */
  settingsError?: string
  /** The server says that it tries an agent when asked (the word `trial` of its list). Absent on a server that does not say it. */
  trial?: true
}

/** What was read from this machine's disk, for a server that is this machine's. */
export interface Local {
  writable: boolean
  /** Null: the server runs from another installation of Superglass than this command, and only this one's files were read. */
  tools: boolean | null
  /** Null as `tools`: pictures are drawn by the server's installation, with the package it carries. */
  pictures: Pictures | null
}

export interface Seen {
  version: string
  node: string
  /** The Node this installation asks for (`22.12`), or null where it does not say. */
  nodeAsked: string | null
  address: string
  /** The line that stops the server at the address, typed where `doctor` was (`stopLine` of words.ts). */
  stop: string
  /** What makes a `start` after that stop take the address's port again (`portAgain` of words.ts): empty on the usual port. */
  port: string
  /** Null: no server answers at the address. */
  health: Health | null
  /** Null: the server did not say which agents it has. */
  agents: AgentList | null
  /** Only where the health did not come whole within `HEALTH_WAIT_SECONDS`, or was longer than is read. */
  healthLate?: true
  /** Only where the server answered its health and its list of agents did not come within `LIST_WAIT_SECONDS`. */
  agentsLate?: true
  /** Null: the server is not this machine's, or none answers. */
  local: Local | null
  /** Only where no server answers at an address of this computer: what this installation has, which is what a server started now would draw with. */
  ownPictures?: Pictures
  /** The server says that it listens beyond this computer (it was started with `--host`). */
  network: boolean
  /** How many browser tabs have a diagram of the workspace open. Null: the server is not this machine's, or it did not list its open diagrams. */
  tabs: number | null
  /** Only where the address asks for a sign-in in a browser instead of answering: the sentence for a program that was pointed at it. */
  signIn?: string
  /** Only where a trial of the agent that the chat starts with was asked for (`doctor --try-agent`): what it came to. */
  trial?: Tried
}

/** What a trial came to, as `--json` says it: the id of the agent where one was chosen, and the kind. */
export interface TrialSaid {
  agent?: string
  kind: Tried['kind']
  cause?: string
  /** The first line of the agent program: its words, never the command's. */
  line?: string
}

/** What `doctor` found. `--json` prints it as it is: the same facts as the lines and no more. */
export interface Report {
  url: string
  running: boolean
  /** Whether the server that answered runs on this computer. */
  here: boolean
  checks: Check[]
  /** The last line, in every state: who can reach the app. */
  reach: string
  /** Only where a trial was asked for. */
  trial?: TrialSaid
  exit: ExitCode
}

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

/** A count as an answer may name one: a whole number of nought or more. */
export const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0

/** A text of an answer that may be absent, as a line says it (`onOneLine`). */
const held = (said: string | undefined, most: number): string | undefined => (said === undefined ? undefined : onOneLine(said, most))

/** The address that people sign in at, as a line says it: one that is no text is no address. */
const addressSaid = (url: unknown): string => (typeof url === 'string' ? onOneLine(url, MOST_ADDRESS) : say.addressNotNamed)

function readAgent(item: unknown): AgentSeen[] {
  if (typeof item !== 'object' || item === null) return []
  const { id, name, installed, version, note, signedOut } = item as Record<string, unknown>
  if (typeof id !== 'string' || typeof name !== 'string') return []
  return [{ id, name, installed: installed === true, version: text(version), note: text(note), ...(signedOut === true ? { signedOut } : {}) }]
}

/** The answer of `GET /api/agent/harnesses`, or null when what answered is not such a list. */
export function readAgentList(body: unknown): AgentList | null {
  if (typeof body !== 'object' || body === null) return null
  const said = body as Record<string, unknown>
  if (typeof said.default !== 'string' || !Array.isArray(said.harnesses)) return null
  return { first: said.default, agents: said.harnesses.flatMap(readAgent), place: text(said.place), placeName: text(said.placeName), settingsError: text(said.configError), ...(said.trial === true ? { trial: true as const } : {}) }
}

/** The server says of itself that it runs somewhere set up for it, not on a person's own machine. */
export function saysHosted(agents: AgentList | null): boolean {
  return agents?.place === 'hosted'
}

/** `22.12` is enough for `22.12.0` and for `26.1.0`, not for `22.11.9` or `20.19.0`. */
export function nodeIsEnough(node: string, asked: string): boolean {
  const [major = 0, minor = 0] = node.split('.').map(Number)
  const [askedMajor = 0, askedMinor = 0] = asked.split('.').map(Number)
  return major > askedMajor || (major === askedMajor && minor >= askedMinor)
}

const ok = (id: string, says: string): Check => ({ id, status: 'ok', says })
const no = (id: string, says: string): Check => ({ id, status: 'no', says })
const unknown = (id: string, says: string): Check => ({ id, status: '?', says })

function commandCheck({ version, node, nodeAsked }: Seen): Check {
  return nodeAsked === null || nodeIsEnough(node, nodeAsked) ? ok('command', say.command(version, node)) : unknown('command', say.oldNode(version, node, nodeAsked))
}

function pageCheck(health: Health | null, here: boolean): Check {
  if (!health) return unknown('page', say.pageUnknown)
  if (health.app) return ok('page', say.page)
  return no('page', here ? say.noPage : say.noPageThere)
}

function writableCheck({ health, local, stop, port }: Seen): Check {
  if (!health) return unknown('writable', say.writableUnknown)
  if (!local) return unknown('writable', say.writableNotSeen)
  return local.writable ? ok('writable', say.writable) : no('writable', say.notWritable(stop, port))
}

/** How many browser tabs have a diagram open, only for an app of this computer that said so: a count, so it is never a "no". */
function tabsChecks({ tabs }: Seen): Check[] {
  return tabs === null ? [] : [ok('tabs', say.openTabs(tabs))]
}

function toolsCheck(health: Health | null, local: Local | null): Check {
  if (!health) return unknown('tools', say.toolsUnknown)
  if (!local) return unknown('tools', say.toolsNotSeen)
  if (local.tools === null) return unknown('tools', say.toolsOfAnother)
  return local.tools ? ok('tools', say.tools) : no('tools', say.noTools)
}

function agentCheck(agent: AgentSeen, first: boolean): Check {
  const id = `agent:${agent.id}`
  const [name, version, note] = [onOneLine(agent.name, MOST_NAME), held(agent.version, MOST_NAME), held(agent.note, MOST_NOTE)]
  if (!agent.installed) return no(id, say.agentMissing(name, first, note))
  if (agent.signedOut) return no(id, say.agentSignedOut(name, version, note))
  return ok(id, say.agentInstalled(name, version, first, note))
}

function agentChecks({ health, agents, agentsLate }: Seen): Check[] {
  if (!health) return [unknown('agent', say.agentsUnknown)]
  if (agentsLate) return [unknown('agent', say.agentsLate(LIST_WAIT_SECONDS))]
  if (!agents) return [unknown('agent', say.agentsNotSaid)]
  const lines = agents.agents.map((agent) => agentCheck(agent, agent.id === agents.first))
  return agents.settingsError === undefined ? lines : [...lines, no('agent-settings', say.agentSettings(onOneLine(agents.settingsError, MOST_SETTINGS)))]
}

/** Why no kind of a trial is known, in the command's own words. `name` is of the agent, where one was chosen. */
const NOT_ASKED: Readonly<Record<NotAsked, (name: string, tried: { status?: number; seconds?: number }) => string>> = {
  'no-server': () => say.trialUnknown,
  'list-late': () => say.trialListLate(LIST_WAIT_SECONDS),
  'not-said': () => say.trialNotSaid,
  cannot: () => say.trialCannot,
  'no-agent': () => say.trialNoAgent,
  'no-part': say.trialNoPart,
  running: say.trialRunning,
  resting: (name, { seconds }) => say.trialResting(name, seconds),
  closing: say.trialClosing,
  'unknown-agent': say.trialUnknownAgent,
  status: (name, { status = 0 }) => say.trialStatus(name, status),
  unread: say.trialUnread,
  silent: (name) => say.trialSilent(name, TRIAL_WAIT_SECONDS),
  gone: say.trialGone,
}

/** The one line of a trial. The first line of the agent program stands last in it, between quotation marks, on one line and in letters alone. */
function trialCheck(tried: Tried): Check {
  const { name = '', note } = tried.agent ?? {}
  switch (tried.kind) {
    case 'not-asked':
      return unknown('trial', NOT_ASKED[tried.why](name, tried))
    case 'answers':
      return ok('trial', say.trialAnswers(name))
    case 'not-installed':
      return no('trial', say.trialNotInstalled(name, note))
    case 'signed-out':
      return no('trial', say.trialSignedOut(name, note))
    case 'timed-out':
      return no('trial', say.trialTimedOut(name))
    case 'refused':
      return no('trial', say.trialRefused(name, tried.cause))
    case 'fault':
      return no('trial', say.trialFault(name, tried.cause, tried.line === undefined ? undefined : showWhole(tried.line)))
  }
}

function trialSaid(tried: Tried): TrialSaid {
  const { cause, line } = tried.kind === 'refused' || tried.kind === 'fault' ? tried : {}
  return { ...(tried.agent ? { agent: tried.agent.id } : {}), kind: tried.kind, ...(cause === undefined ? {} : { cause }), ...(line === undefined ? {} : { line }) }
}

/** The exit of a report whose parts are there, by its trial: 0 where the agent answers, 1 where it does not, 5 where that is not known. */
const trialExit = (tried: Tried): ExitCode => (tried.kind === 'answers' ? EXIT.ok : tried.kind === 'not-asked' ? EXIT.unavailable : EXIT.failed)

/**
 * The address people sign in at, only for a server that stands behind one: what has come through that second
 * door, and why the latest request there was turned away. Until a load balancer has asked, nothing is known of it.
 */
function addressChecks(health: Health | null): Check[] {
  const front = health?.front
  if (!front) return []
  const url = addressSaid(front.url)
  const seen = front.seen === 'nothing' ? say.addressUnasked(url) : front.seen === 'signed-in' ? say.addressSignedIn(url) : say.addressReached(url)
  const says = front.refused === undefined ? seen : `${seen}. ${say.addressRefused(front.refused, url)}`
  return [front.seen === 'nothing' ? unknown('address', says) : ok('address', says)]
}

function picturesCheck({ health, local, ownPictures }: Seen): Check {
  const pictures = health ? local?.pictures : ownPictures
  if (pictures === 'here') return ok('pictures', say.pictures)
  if (pictures) return no('pictures', pictures === 'no-chromium' ? say.noPictures : say.noPicturePackage)
  return unknown('pictures', !health ? say.picturesUnknown : local ? say.picturesOfAnother : say.picturesNotSeen)
}

function reach({ address, stop, port, health, agents, network, signIn }: Seen, here: boolean): string {
  if (!health) return signIn === undefined ? say.reachedHere : say.reachedBySignIn(address)
  if (health.front) return say.reachedBehind(addressSaid(health.front.url))
  if (here) return network ? say.reachedNetwork(stop, port) : say.reachedHere
  return saysHosted(agents) ? say.reachedHosted(held(agents?.placeName, MOST_NAME) ?? 'a hosted server') : say.reachedElsewhere
}

/** The lines whose `no` is exit 1: the parts without which the app does not work. An agent or pictures can be added later. */
const NEEDED: ReadonlySet<string> = new Set(['page', 'writable', 'tools'])

export function examine(seen: Seen): Report {
  const { address, health, local, trial } = seen
  const here = health !== null && local !== null
  const checks = [
    commandCheck(seen),
    health ? ok('server', say.answers(address)) : no('server', seen.signIn ?? (seen.healthLate ? say.serverLate(address, HEALTH_WAIT_SECONDS) : say.noServer(address))),
    ...addressChecks(health),
    pageCheck(health, here),
    health ? ok('workspace', say.workspace(onOneLine(health.workspace, MOST_PATH), isCount(health.diagrams) ? health.diagrams : null)) : unknown('workspace', say.workspaceUnknown),
    writableCheck(seen),
    ...tabsChecks(seen),
    toolsCheck(health, local),
    ...agentChecks(seen),
    ...(trial ? [trialCheck(trial)] : []),
    picturesCheck(seen),
  ]
  const missing = checks.some((check) => check.status === 'no' && NEEDED.has(check.id))
  const parts = !health ? EXIT.unavailable : missing ? EXIT.failed : EXIT.ok
  return { url: address, running: health !== null, here, checks, reach: reach(seen, here), ...(trial ? { trial: trialSaid(trial) } : {}), exit: trial && parts === EXIT.ok ? trialExit(trial) : parts }
}
