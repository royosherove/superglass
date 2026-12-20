/**
 * How an agent a person runs themselves (Claude Code, Kiro, Codex, any other) reaches the running app: what the
 * server says of itself (`GET /api/connect`) and every sentence said about it. The page (src/ui/connect), the
 * server (server/connect.ts) and the command line read these and write no second wording.
 *
 * Pure: nothing of the window and nothing of Node, so a path is quoted and shortened as text. It imports the
 * name of the product and the rule of a word of a line (lineWord.ts, which imports nothing) alone, so that a
 * browser test can import it by its file's name; the prompt that a person gives their agent needs more and
 * stands beside it, in connectPrompt.ts.
 */

import { NAME, TECH } from '../name.mjs'
import { isClean, isSaid, onWindows, pathInLine, quoted, readInPath, readInWord } from './lineWord.ts'

/** The kinds of agent the steps are written for, in the order they are offered; `folder` is under the home folder. */
export const AGENT_KINDS = {
  claude: { name: 'Claude Code', folder: ['.claude', 'skills'] },
  kiro: { name: 'Kiro', folder: ['.kiro', 'skills'] },
  // Codex reads a person's skills from the folder that the kind `agents` names: one copy there serves both.
  codex: { name: 'Codex', folder: ['.agents', 'skills'] },
  agents: { name: 'Another agent', folder: ['.agents', 'skills'] },
} as const

/** Where the skill was written for a kind of agent before, under the home folder: a copy there is left as it is and counts no longer. */
export const EARLIER_SKILL_FOLDERS: Partial<Record<keyof typeof AGENT_KINDS, readonly string[]>> = { codex: ['.codex', 'skills'] }

export type AgentKind = keyof typeof AGENT_KINDS

/**
 * The kind of an agent of the chat's list, by its id: Claude Code, Kiro and Codex are kinds by their own ids, and
 * every other agent (one of a person's own `agent.json`, none) is "Another agent".
 */
export function agentKindOf(id: string | null | undefined): AgentKind {
  return id != null && Object.hasOwn(AGENT_KINDS, id) ? (id as AgentKind) : 'agents'
}

/** What a server says is there for a kind of agent: true, false, or no word where it did not look. */
export type FoundByKind = Partial<Record<AgentKind, boolean>>

/**
 * The agents of the server's list (`GET /api/agent/harnesses`, by their ids there) that keep skills in a folder
 * of the home, in the order in which one of them is offered the skill. An agent of that list that is not here
 * keeps no skills that the app knows of.
 */
export const SKILL_AGENTS = ['claude', 'codex', 'kiro'] as const satisfies readonly AgentKind[]

export type SkillAgent = (typeof SKILL_AGENTS)[number]

/** The agents of `SKILL_AGENTS` among the installed ones: the agent that the chat starts with (`first`) first where it is one of them, then that order. */
export function skillAgentsFound(first: string, installed: readonly string[]): SkillAgent[] {
  const found = SKILL_AGENTS.filter((id) => installed.includes(id))
  return [...found.filter((id) => id === first), ...found.filter((id) => id !== first)]
}

/**
 * The file in which an agent keeps a person's MCP servers for every folder: its path from the home, how the
 * servers are written in it (`json`: one key for each under `mcpServers`; `toml`: one table
 * `[mcp_servers.<name>]` for each), and the variable that moves the agent's folder away from the home. An agent
 * that is not here has no such file that the app reads or writes: Claude Code takes a server by its own command.
 */
export const MCP_FILES = {
  kiro: { file: ['.kiro', 'settings', 'mcp.json'], form: 'json', moved: 'KIRO_HOME' },
  codex: { file: ['.codex', 'config.toml'], form: 'toml', moved: 'CODEX_HOME' },
} as const satisfies Partial<Record<SkillAgent, { file: readonly string[]; form: 'json' | 'toml'; moved: string }>>

export type McpFileAgent = keyof typeof MCP_FILES

export const hasMcpFile = (id: string): id is McpFileAgent => Object.hasOwn(MCP_FILES, id)

/** What an MCP client is given to start this installation's MCP server (`.mcp.json`). */
export interface McpEntry {
  mcpServers: Record<string, { command: string; args: string[] }>
}

/** A diagram that a tab of the app has open now. */
export interface OpenDiagram {
  id: string
  name: string
  /** How many tabs have it open. */
  tabs: number
}

/** A client outside the app that spoke to the server, as the server remembers it (never kept on disk). */
export interface HeardClient {
  /** `X-Superglass-Client`: `cli`, `mcp`, `api`, or what the caller wrote. */
  label: string
  /** What the client calls itself (`X-Superglass-Agent`). */
  name?: string
  /** When it last spoke, as an ISO time. */
  last: string
  /** The diagram it last changed, and when. */
  changed?: { id: string; at: string }
}

export type Reach = 'this-computer' | 'network'

/** The answer of `GET /api/connect`: what the dialog, the prompt and `superglass connect-agent` are made of. Never a secret. */
export interface ConnectFacts {
  /** The server's own address, as a page or a program on this computer reaches it. */
  address: string
  reach: Reach
  /** A command that is given no address finds this server. An older server has no such field. */
  byItself?: boolean
  /** The workspace folder. */
  workspace: string
  /** The home folder of the user the server runs as: what `shownPath` draws as `~`. */
  home: string
  /** The command line of this installation, and whether it has been built. */
  command: { script: string; built: boolean }
  /** The MCP entry that attaches to THIS server. */
  entry: McpEntry
  /** The skill: its folder in the installation, where the server hands its files out, and for an agent of `SKILL_AGENTS` whether it stands in that agent's folder of the home (absent where that is not known). */
  skill: { folder: string; address?: string; found?: FoundByKind }
  /** The entry of this app's tools in an agent's own MCP settings: whether the server found it there. */
  mcp?: { found?: FoundByKind }
  open: OpenDiagram[]
  /** The server takes live events (`POST /api/diagrams/<id>/live`). */
  live?: true
  /** Who spoke from outside, the latest first. Not there on a server that keeps no such record. */
  heard?: HeardClient[]
}

/** Whether a server that listens on `host` answers this computer alone. */
export function reachOf(host: string): Reach {
  const name = host.trim().toLowerCase().replace(/^\[|\]$/g, '')
  return name === '127.0.0.1' || name === 'localhost' || name === '::1' ? 'this-computer' : 'network'
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string'

/**
 * Whether a value is a word that a server says of itself: a text that can stand in a line (`isSaid` of
 * lineWord.ts). Such a word goes into lines that a person copies unread.
 */
const isWord = (value: unknown): value is string => isText(value) && isSaid(value)

/** The skill as a server says it: its folder, and its address where the server hands its files out. */
const isSkillSaid = (skill: unknown): skill is Record<string, unknown> => isRecord(skill) && isWord(skill.folder) && (skill.address === undefined || isWord(skill.address))

/** The server of an entry: under the first key of the declaration, today's first, that `mcpServers` holds; undefined where it holds none of them. */
function entryServer<Server>(servers: Record<string, Server>): Server | undefined {
  const key = TECH.mcpKey.read.find((one) => Object.hasOwn(servers, one))
  return key === undefined ? undefined : servers[key]
}

/** The most words that an entry holds after its command: the app's own has six, and a line is made of each. */
export const MOST_ENTRY_WORDS = 64

function isEntry(value: unknown): value is McpEntry {
  const server = isRecord(value) && isRecord(value.mcpServers) ? entryServer(value.mcpServers) : undefined
  return isRecord(server) && isWord(server.command) && Array.isArray(server.args) && server.args.length <= MOST_ENTRY_WORDS && server.args.every(isWord)
}

function isOpenDiagram(value: unknown): value is OpenDiagram {
  return isRecord(value) && isText(value.id) && isText(value.name) && typeof value.tabs === 'number'
}

/** A word on what is there, by kind: anything but true or false for a kind is no word, and so is anything that is no such table. */
function readFound(value: unknown): FoundByKind {
  const found: FoundByKind = {}
  if (!isRecord(value)) return found
  for (const kind of Object.keys(AGENT_KINDS) as AgentKind[]) {
    const there = value[kind]
    if (typeof there === 'boolean') found[kind] = there
  }
  return found
}

/** A part of the answer with its word on what is there read; a part that has none stays as it is. */
const withFound = (part: Record<string, unknown>): Record<string, unknown> => ('found' in part ? { ...part, found: readFound(part.found) } : part)

/**
 * The route's answer as `ConnectFacts`, or null where it is something else (an older server, another program's
 * page) or where a word of it is not said (`isWord`): its address, its folders, the path of its command, the
 * words of its entry and where its skill is. Whoever reads the facts gets those words as clean text, or no
 * facts. The home alone may be empty: no line is made of it. An entry of more than `MOST_ENTRY_WORDS` words
 * after its command is no facts either.
 */
export function readConnectFacts(value: unknown): ConnectFacts | null {
  if (!isRecord(value) || !isWord(value.address) || !isWord(value.workspace) || !isText(value.home) || !isClean(value.home)) return null
  if (value.reach !== 'this-computer' && value.reach !== 'network') return null
  const { command, skill, open } = value
  if (!isRecord(command) || !isWord(command.script) || typeof command.built !== 'boolean') return null
  if (!isSkillSaid(skill) || !isEntry(value.entry)) return null
  if (!Array.isArray(open) || !open.every(isOpenDiagram)) return null
  const { mcp, ...rest } = value
  return { ...rest, skill: withFound(skill), ...(isRecord(mcp) ? { mcp: withFound(mcp) } : {}) } as unknown as ConnectFacts
}

/**
 * What stands in a line where a word of it cannot be said (`quoted` of lineWord.ts says when), and what belongs
 * there: the path of the command, the address of the server, a word of the MCP entry. Each is a word of the
 * server: no text of a drawing has a place, so no line asks a person to type one into a terminal.
 */
export const LINE_PLACE = {
  script: { word: 'THE-CLI-BIN-JS-OF-THIS-INSTALLATION', is: 'the whole path of the file cli/bin.js of this installation' },
  address: { word: 'THE-ADDRESS-OF-THIS-APP', is: 'the address of this app, as the address bar shows it up to the port' },
  entry: { word: 'THIS-WORD-OF-THE-ENTRY', is: 'the word that the settings file of the entry has there' },
} as const

export type LinePlace = keyof typeof LINE_PLACE

const LINE_PLACES = Object.keys(LINE_PLACE) as LinePlace[]

/**
 * The places that a line was laid with, out of its words as they were written: a word is a place where it is
 * the word of its own place, which `quoted` writes bare for nothing else. Whatever else the line carries is not
 * asked, so a text in it that is spelled as a place names none.
 */
export function placesLaid(words: Partial<Record<LinePlace, string>>): LinePlace[] {
  return LINE_PLACES.filter((place) => words[place] === LINE_PLACE[place].word)
}

/**
 * Said with a line that was laid with a place: what to type there and why, one sentence for each place;
 * nothing where it was laid with none. `of` is the server whose words the line was made of: where the path of
 * its command or, on Windows, its address holds a mark that is read there (`readInPath`, `readInWord`), the
 * sentence of that place says which mark and who reads it. `because` says, as a clause of its own, why a place
 * stands that stands for no mark.
 */
export function placesSaid(named: readonly LinePlace[], of?: Pick<ConnectFacts, 'address' | 'command'>, because: Partial<Record<LinePlace, string>> = {}): string | undefined {
  if (named.length === 0) return undefined
  const read: Partial<Record<LinePlace, string>> = {
    script: of && readInPath(of.command.script),
    address: of && onWindows(of.command.script) ? readInWord(of.address) : undefined,
  }
  const why = (place: LinePlace): string => because[place] ?? `it holds ${read[place] ?? 'a mark that a terminal does not take as written'}`
  return named.map((place) => `Type ${LINE_PLACE[place].is} in the place of ${LINE_PLACE[place].word}: ${why(place)}.`).join(' ')
}

/** The path of the command of this installation as one word of a line. */
export function scriptWord(script: string): string {
  return pathInLine(script, LINE_PLACE.script.word)
}

/** The command of this installation, with the path of its file as the word that a line has for it. */
export const commandWith = (word: string): string => `node ${word}`

/** The command of this installation as a shell takes it from any folder: `node "/…/cli/bin.js"`. */
export function commandLine(script: string): string {
  return commandWith(scriptWord(script))
}

/** The address of the server as one word of a line, for the shell of the system that the installation stands on. */
export function addressWord(facts: Pick<ConnectFacts, 'address' | 'command'>): string {
  return quoted(facts.address, onWindows(facts.command.script), LINE_PLACE.address.word)
}

/** The installation's folder, out of the path of its command. */
function installFolder(script: string): string {
  return script.replace(/[\\/]cli[\\/]bin\.js$/, '')
}

/** The page of every endpoint, which comes with the installation: beside the command, by its path's own separator. */
function apiPage(script: string): string {
  return script.replace(/cli([\\/])bin\.js$/, 'docs$1api.md')
}

/**
 * The MCP entry for people, the one maker of it: `superglass mcp --config`, the skill's LOCAL.md and the dialog.
 * With `server` the MCP process attaches to that server and tries no other. The entry stands under the key that
 * is written, unless it is handed another.
 */
export function mcpEntry(script: string, where: { server?: string; dir?: string } = {}, key = TECH.mcpKey.written): McpEntry {
  const dir = where.dir === undefined ? [] : ['--dir', where.dir]
  const server = where.server === undefined ? [] : ['--server', where.server]
  return { mcpServers: { [key]: { command: 'node', args: [script, 'mcp', ...dir, ...server] } } }
}

/**
 * Said under an entry that is handed over to be copied: an entry that an agent keeps under an earlier key stays.
 * Nothing while the key is written with an earlier word, and nothing where the declaration has no earlier word.
 */
export function earlierEntrySaid(): string | undefined {
  const [todays, ...earlier] = TECH.mcpKey.read
  if (TECH.mcpKey.written !== todays || earlier.length === 0) return undefined
  return `An entry under the key ${earlier.join(' or ')} is this same server and works as it is: add no second one.`
}

/**
 * One entry, the three ways agents take it: `.mcp.json`, Claude Code's own command, Codex's TOML keys. Each is
 * made anew under the key that is written, whichever key of the declaration the entry holds its server under.
 * In Claude Code's command, which a shell reads, each word of the entry is one word of the line.
 * `scope`: where Claude Code keeps the server; `user` is for every folder, and with none it chooses itself.
 */
export function entryForms(entry: McpEntry, scope?: 'user'): { json: string; claude: string; codex: string } {
  const server = entryServer(entry.mcpServers)
  if (server === undefined) throw new Error('This entry holds the MCP server under no key that is read.')
  const key = TECH.mcpKey.written
  const { command, args } = server
  const [script = '', ...rest] = args
  const word = (one: string): string => quoted(one, onWindows(script), LINE_PLACE.entry.word)
  return {
    json: JSON.stringify({ mcpServers: { [key]: server } }, null, 2),
    claude: [`claude mcp add${scope === undefined ? '' : ` --scope ${scope}`} ${key} --`, word(command), pathInLine(script, LINE_PLACE.script.word), ...rest.map(word)].join(' '),
    codex: [`[mcp_servers.${key}]`, `command = ${JSON.stringify(command)}`, `args = [${args.map((arg) => JSON.stringify(arg)).join(', ')}]`].join('\n'),
  }
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * A text with every folder under `home` drawn from `~`: an audience reads the screen, and the folder's name is
 * the person's. What is copied keeps the whole path. A quoted path is found as JSON writes it, too. Only a path
 * that BEGINS with the home folder is under it: `/mnt/backup/home/ada` is no folder of `/home/ada`.
 */
export function shownPath(text: string, home: string): string {
  if (home.length < 2) return text
  const written = [...new Set([home, JSON.stringify(home).slice(1, -1)])]
  const underHome = (folder: string): RegExp => new RegExp(`(^|["'\`\\s=(])${escaped(folder)}(?=[\\\\/"'\`\\s]|$)`, 'g')
  return written.reduce((shown, folder) => shown.replace(underHome(folder), (_, before: string) => `${before}~`), text)
}

// ── The status ──────────────────────────────────────────────────────────────────────────────────────────────────

export type ReachState = 'cannot' | 'can' | 'heard'

export interface AgentReach {
  state: ReachState
  /** The status in words, where the bar has room: "Agents: can connect". */
  label: string
  /** The same on a laptop: "Agents: yes". */
  short: string
  /** The dialog's first sentence, and what a resting pointer is told. */
  detail: string
}

/** The status in words, by state. The bar draws every wording of a form in one cell, as wide as the longest. */
export const REACH_WORDS = {
  cannot: { label: 'Agents: cannot connect', short: 'Agents: no' },
  can: { label: 'Agents: can connect', short: 'Agents: yes' },
} as const

/** The Agent tab's own title for a page with no server behind it (src/ui/agent/States.tsx says the same words). */
export const NO_SERVER = `The local ${NAME.display} server is not running`

/**
 * The Agent tab where the page stopped waiting for the server's answer. Nothing then says that the server is not
 * running (a server that is not running refuses at once), so these words do not say it: the server is busy, or
 * the browser could not get through to it, as happens with the app open in many tabs. The title of that state.
 */
export const WAITING_FOR_SERVER = `Waiting for ${NAME.display}`

/**
 * The line under that title: what to do, and that nothing needs to be pressed. `startCommand`: the command that
 * starts the server, given where the page has no link of its own to the server either, so that it may have been
 * stopped; null where the page is in touch with it.
 */
export function waitingHint(startCommand: string | null): string {
  const busy = `It is busy. If ${NAME.display} is open in other tabs, close the ones you do not need. The chat comes back by itself.`
  return startCommand === null ? busy : `${busy} If you stopped it, start it again with "${startCommand}".`
}

/** The same state in one line, for the places that read the chat's state: the microphone, Settings, the chat history. */
export const WAITING_SAYS = `${WAITING_FOR_SERVER}.`

/** Said in the warning's tone where the server was opened to other computers. */
export const NETWORK_WARNING = 'This server was started with --host: it answers other computers too.'

/**
 * Whether an agent of the person's own can connect, in words. `facts` is null where no server answers.
 * The moment decides the third state alone ("Last agent: …" for ten minutes after a client outside spoke),
 * which stands on the server's record of who spoke: until a server sends one there are two states.
 */
export const agentReach: (facts: ConnectFacts | null, now: number) => AgentReach = (facts) => {
  if (facts === null) return { state: 'cannot', ...REACH_WORDS.cannot, detail: `Agents cannot connect. ${NO_SERVER}.` }
  const alone = facts.reach === 'this-computer' ? ' and answers this computer alone' : ''
  return { state: 'can', ...REACH_WORDS.can, detail: `Agents can connect. This app runs at ${facts.address}${alone}.` }
}

// ── The command of the app ──────────────────────────────────────────────────────────────────────────────────────

/**
 * The command's title, in the list of commands and on the menus' rows. It says where the agent connects to,
 * and by that it is long enough to stand AFTER the rows a person gets today for "connect" typed alone (the
 * connector tool, the live feed, the two that connect shapes): the list puts a shorter title first.
 */
export const CONNECT_TITLE = 'Connect your own agent to this app…'

/**
 * Found by the words a person types for it; a shape of the same name keeps the first row. "Command line" is not
 * among them: with those two words, however they are written here, the command stands over "AWS Command Line
 * Interface", whose name they are, and Enter no longer adds that shape. "cli" and "terminal" find the command.
 */
export const CONNECT_KEYWORDS = 'claude mcp api my cli skill codex kiro prompt outside local terminal server status instruction instructions toolbar'

/** The other names the command goes by, each as good as its title when typed whole: what a person asks for, and no shape's name. */
export const CONNECT_NAMES: readonly string[] = ['Prompt', 'Outside', 'Agents']

/**
 * The command that opens the dialog on its part "Live events": turning live events on must
 * be easy to find, so its title is the words a person looks for, in the Agent menu, in
 * Help and in the list of commands.
 */
export const LIVE_EVENTS_TITLE = 'Live events…'
export const LIVE_EVENTS_HINT = 'How an agent or a script sends events to this app, and the switch that shows them'
export const LIVE_EVENTS_KEYWORDS = 'live events stream streaming feed real watch turn on show agent script'

/** The command's second line: the state first, so that the list of commands and the menus' rows say it. */
export function connectHint(reach: AgentReach): string {
  return `${reach.label}. A prompt and the steps to copy for Claude Code, Kiro, Codex or any agent you run yourself`
}

// ── Who spoke ───────────────────────────────────────────────────────────────────────────────────────────────────

const SENDERS: Record<string, { who: string; way: string }> = {
  cli: { who: 'the command line', way: 'by the command line' },
  mcp: { who: 'an agent', way: `by its ${NAME.display} tools` },
  api: { who: 'a program', way: 'by the API' },
}

const SHORT_NAME = 12

/** A text cut to a length: one that is longer ends with an ellipsis. */
export const cut = (text: string, most: number): string => (text.length <= most ? text : `${text.slice(0, most - 1)}…`)

/**
 * A sender's words, the one place for them: the name the client gives itself, else what its label stands for,
 * else the label. `short` is at most twelve characters, for the bar; `way` is said only beside a name.
 */
export function whoSpoke({ label, name }: { label: string; name?: string }): { who: string; short: string; way: string | null } {
  const sender = SENDERS[label]
  if (name !== undefined && name !== '') return { who: name, short: cut(name, SHORT_NAME), way: sender?.way ?? SENDERS.api.way }
  const who = sender?.who ?? label
  return { who, short: cut(who.replace(/^the /, ''), SHORT_NAME), way: null }
}

// ── The steps and the prompt ────────────────────────────────────────────────────────────────────────────────────

/** What an agent outside gets, held against the chat inside. The dialog and `superglass connect-agent` say it. */
export const LIKE_THE_CHAT =
  'Your agent gets every tool the chat in this app has, and can also export, delete a diagram, open a window and send live events. It is not told what you select or change: it asks the app each time.'

/** Said on a row that nobody has carried out with that agent: the short mark, for a line of a terminal. */
export const NOT_TRIED = 'Not tried yet.'

/** The same where there is room to say who has not tried what: the dialog. (No real agent was run to build this.) */
export const notTriedWith = (agent: string): string => `Nobody has run this with ${agent} itself yet.`

export interface ConnectStep {
  id: 'skill' | 'tools' | 'command' | 'api'
  title: string
  /** What Copy takes: whole paths, one line or several. */
  line: string
  /** A sentence under the line. */
  note?: string
  /** False where nobody has carried this line out with this kind of agent: the row says `NOT_TRIED`. */
  tried: boolean
}

/** The form of the MCP entry each kind of agent takes; only the plain entry was carried out, with an MCP client. */
function toolsLine(entry: McpEntry, kind: AgentKind): { line: string; tried: boolean } {
  const forms = entryForms(entry)
  if (kind === 'claude') return { line: forms.claude, tried: false }
  if (kind === 'codex') return { line: forms.codex, tried: false }
  return { line: forms.json, tried: kind === 'agents' }
}

/**
 * Where an entry goes, said under every entry that is no command to run: the file of `MCP_FILES` for an agent
 * that has one, as a path from the home; for another agent no file is named.
 */
export const entryGoes = (kind: AgentKind): string => (kind === 'claude' ? '' : `Put this entry in ${hasMcpFile(kind) ? `~/${MCP_FILES[kind].file.join('/')}` : "your agent's MCP settings"}. `)

/**
 * A step with what belongs in a place that its line names, said before the step's own sentence. The line of a
 * step is made of words of the server alone, so the word of a place in it is a place.
 */
function withPlacesSaid(step: ConnectStep, facts: ConnectFacts): ConnectStep {
  const said = placesSaid(LINE_PLACES.filter((place) => step.line.includes(LINE_PLACE[place].word)), facts)
  return said === undefined ? step : { ...step, note: step.note === undefined ? said : `${said} ${step.note}` }
}

/** What sets an agent of one kind up, once: the skill, the tools, the command line, the API. */
export function connectSteps(facts: ConnectFacts, kind: AgentKind): ConnectStep[] {
  const { address } = facts
  const command = commandLine(facts.command.script)
  const server = addressWord(facts)
  const fromTheApp = facts.skill.address === undefined ? {} : { note: `No command line where your agent runs? It can read the skill from this app: ${facts.skill.address}/SKILL.md` }
  const steps: ConnectStep[] = [
    { id: 'skill', title: 'The skill', line: `${command} skill install --target ${kind} --server ${server}`, ...fromTheApp, tried: true },
    {
      id: 'tools',
      title: 'The tools (MCP)',
      ...toolsLine(facts.entry, kind),
      note: `${entryGoes(kind)}These tools work while this app runs at ${address}: start the app before your agent, and copy this again if the address changes.`,
    },
    { id: 'command', title: 'The command line', line: `${command} status --server ${server}`, tried: true },
    // An address that answers when it is asked as it is copied: `/api` alone is no endpoint.
    { id: 'api', title: 'The API', line: `${address}/api/diagrams`, note: `This address lists the diagrams. Every endpoint: ${apiPage(facts.command.script)}`, tried: true },
  ]
  return steps.map((step) => withPlacesSaid(step, facts))
}

/** Said first where the command line of the installation has not been built. */
export function notBuilt(facts: ConnectFacts): string | null {
  return facts.command.built ? null : `The command has not been built: run npm run build in ${installFolder(facts.command.script)}.`
}
