import type { Health } from '../client'
import { EXIT } from '../errors'
import type { ExitCode } from '../errors'
import { doctorWords as say } from './words'
import type { How } from './words'

/**
 * What `superglass doctor` looks at and what each answer means. Pure: it is handed what a server said and what
 * was read from this machine's disk, and answers the lines, always the same ones in the same order, and
 * last who can reach the app.
 *
 * A server that is not this machine's is described by its own answers alone: `local` is then null, and the
 * lines that would need this machine's disk say that the thing cannot be seen from here.
 */

export type Status = 'ok' | 'no' | '?'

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
  /** How the server says this agent is added or signed in, where it says. */
  how?: How
}

/**
 * What became of `--try-agent`: the server's answer to its one question (`ok` only where the agent said the
 * asked word), the server's own sentence where it would not ask now, or that there was nothing to ask.
 */
export type Trial =
  | { state: 'answered'; name: string; ok: boolean; cause: string; says: string; how: How }
  | { state: 'refused'; says: string }
  | { state: 'no-route' }
  | { state: 'no-agent' }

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
  /** Null: the server is not this machine's, or none answers. */
  local: Local | null
  /** The server says that it listens beyond this computer (it was started with `--host`). */
  network: boolean
  /** Only where the address asks for a sign-in in a browser instead of answering: the sentence for a program that was pointed at it. */
  signIn?: string
  /** Only where the person asked for the agent to be tried. Null: no server answered, so nothing was asked. */
  trial?: Trial | null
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
  exit: ExitCode
}

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

function readHow(how: unknown): { how?: How } {
  if (typeof how !== 'object' || how === null) return {}
  return { how: Object.fromEntries(Object.entries(how).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) }
}

function readAgent(item: unknown): AgentSeen[] {
  if (typeof item !== 'object' || item === null) return []
  const { id, name, installed, version, note, signedOut, how } = item as Record<string, unknown>
  if (typeof id !== 'string' || typeof name !== 'string') return []
  return [{ id, name, installed: installed === true, version: text(version), note: text(note), ...(signedOut === true ? { signedOut } : {}), ...readHow(how) }]
}

/** The agent the chat starts with: the one `--try-agent` asks. */
export function firstAgent(agents: AgentList | null): AgentSeen | undefined {
  return agents?.agents.find((agent) => agent.id === agents.first)
}

/**
 * What the server's answer to `POST /api/agent/harnesses/:id/trial` means. A server that has no such route
 * answers that there is none (404, or 405 for the method); any other refusal is said in the server's own sentence.
 */
export function readTrial(status: number, body: unknown, agent: AgentSeen): Trial {
  const said = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (status === 200 && typeof said.ok === 'boolean') return { state: 'answered', name: agent.name, ok: said.ok, cause: text(said.cause) ?? 'unknown', says: text(said.says) ?? '', how: agent.how ?? {} }
  if (status === 404 || status === 405) return { state: 'no-route' }
  return { state: 'refused', says: text(said.error) ?? `The server answered ${status}.` }
}

/** The answer of `GET /api/agent/harnesses`, or null when what answered is not such a list. */
export function readAgentList(body: unknown): AgentList | null {
  if (typeof body !== 'object' || body === null) return null
  const said = body as Record<string, unknown>
  if (typeof said.default !== 'string' || !Array.isArray(said.harnesses)) return null
  return { first: said.default, agents: said.harnesses.flatMap(readAgent), place: text(said.place), placeName: text(said.placeName), settingsError: text(said.configError) }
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

function toolsCheck(health: Health | null, local: Local | null): Check {
  if (!health) return unknown('tools', say.toolsUnknown)
  if (!local) return unknown('tools', say.toolsNotSeen)
  if (local.tools === null) return unknown('tools', say.toolsOfAnother)
  return local.tools ? ok('tools', say.tools) : no('tools', say.noTools)
}

function agentCheck(agent: AgentSeen, first: boolean): Check {
  const id = `agent:${agent.id}`
  if (!agent.installed) return no(id, say.agentMissing(agent.name, first, agent.note))
  if (agent.signedOut) return no(id, say.agentSignedOut(agent.name, agent.version, agent.note))
  return ok(id, say.agentInstalled(agent.name, agent.version, first, agent.note))
}

function agentChecks(health: Health | null, agents: AgentList | null): Check[] {
  if (!health) return [unknown('agent', say.agentsUnknown)]
  if (!agents) return [unknown('agent', say.agentsNotSaid)]
  const lines = agents.agents.map((agent) => agentCheck(agent, agent.id === agents.first))
  return agents.settingsError === undefined ? lines : [...lines, no('agent-settings', say.agentSettings(agents.settingsError))]
}

/**
 * The address people sign in at, only for a server that stands behind one: what has come through that second
 * door, and why the latest request there was turned away. Until a load balancer has asked, nothing is known of it.
 */
function addressChecks(health: Health | null): Check[] {
  const front = health?.front
  if (!front) return []
  const seen = front.seen === 'nothing' ? say.addressUnasked(front.url) : front.seen === 'signed-in' ? say.addressSignedIn(front.url) : say.addressReached(front.url)
  const says = front.refused === undefined ? seen : `${seen}. ${say.addressRefused(front.refused, front.url)}`
  return [front.seen === 'nothing' ? unknown('address', says) : ok('address', says)]
}

/** The line of `--try-agent`, where it was asked for: after the agents it is about. `ok` only for an agent that said the asked word. */
function trialChecks(trial: Trial | null | undefined): Check[] {
  if (trial === undefined) return []
  if (trial === null) return [unknown('trial', say.trialUnknown)]
  if (trial.state === 'no-route') return [unknown('trial', say.cannotTry)]
  if (trial.state === 'no-agent') return [unknown('trial', say.noAgentToTry)]
  if (trial.state === 'refused') return [unknown('trial', say.trialRefused(trial.says))]
  return [trial.ok ? ok('trial', say.agentAnswers(trial.name)) : no('trial', say.agentDoesNotAnswer(trial.name, trial.cause, trial.says, trial.how))]
}

function picturesCheck(health: Health | null, local: Local | null): Check {
  if (!health) return unknown('pictures', say.picturesUnknown)
  if (!local) return unknown('pictures', say.picturesNotSeen)
  if (local.pictures === null) return unknown('pictures', say.picturesOfAnother)
  if (local.pictures === 'here') return ok('pictures', say.pictures)
  return no('pictures', local.pictures === 'no-chromium' ? say.noPictures : say.noPicturePackage)
}

function reach({ address, stop, port, health, agents, network, signIn }: Seen, here: boolean): string {
  if (!health) return signIn === undefined ? say.reachedHere : say.reachedBySignIn(address)
  if (health.front) return say.reachedBehind(health.front.url)
  if (here) return network ? say.reachedNetwork(stop, port) : say.reachedHere
  return saysHosted(agents) ? say.reachedHosted(agents?.placeName ?? 'a hosted server') : say.reachedElsewhere
}

/**
 * The lines whose `no` is exit 1: the parts without which the app does not work, and the trial, which is there
 * only because the person asked whether the agent answers. An agent or pictures can be added later.
 */
const NEEDED: ReadonlySet<string> = new Set(['page', 'writable', 'tools', 'trial'])

export function examine(seen: Seen): Report {
  const { address, health, agents, local } = seen
  const here = health !== null && local !== null
  const checks = [
    commandCheck(seen),
    health ? ok('server', say.answers(address)) : no('server', seen.signIn ?? say.noServer(address)),
    ...addressChecks(health),
    pageCheck(health, here),
    health ? ok('workspace', say.workspace(health.workspace, health.diagrams)) : unknown('workspace', say.workspaceUnknown),
    writableCheck(seen),
    toolsCheck(health, local),
    ...agentChecks(health, agents),
    ...trialChecks(seen.trial),
    picturesCheck(health, local),
  ]
  const missing = checks.some((check) => check.status === 'no' && NEEDED.has(check.id))
  return { url: address, running: health !== null, here, checks, reach: reach(seen, here), exit: !health ? EXIT.unavailable : missing ? EXIT.failed : EXIT.ok }
}
