import { execFile } from 'node:child_process'
import { access, constants, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { isHome } from '../../cli/io'
import { SIGN_IN_WAYS } from '../../src/api/agentSetup'
import type { SignInWay } from '../../src/api/agentSetup'
import { STYLE_TOOL } from '../../src/api/agentStyle'
import { EXTENSION_TOOLS } from '../../src/api/extensions'
import { show } from '../../src/api/fields'
import { variableWritten } from '../../src/api/variables.mjs'
import { oneLine } from '../../src/model/line'
import { NAME, TECH } from '../../src/name.mjs'
import { keyNamedBy } from './activity'
import { withoutSessionMarks } from './sessionMarks'
import { givesWeb, NO_WEB } from './web'
import type { WebGiven } from './web'

/**
 * The agent harnesses this server can run, as fixed recipes chosen by name (docs/agent.md).
 *
 * A recipe is a program and an argument list with places for what changes from turn to turn. A request names
 * a recipe by its id: no part of a command ever comes from a request. More recipes come only from the server's
 * own config file (`agent.json` in the workspace folder), which is checked here.
 *
 * A request may also name the folder the program is started in (./folder.ts checks it). That path is the
 * working folder of the process and never an argument: no recipe has a place for it. What a built-in recipe's
 * command is in such a folder is the recipe's own word (`inFolder`), written here and in no config file.
 *
 * A recipe may also say what a person can choose for it, its model and its effort (`HarnessChoice`). The rule
 * holds there too: a request names an option by its id, `chooseOption` looks it up in the recipe's own list, and
 * what goes into the command is the recipe's string, never the request's.
 *
 * And a request may name what the agent is given of the web, by one of three ids (./web.ts). The hosts a recipe
 * is then handed are read from the person's message by one rule (src/api/webStands.ts), and what becomes of
 * them in a command is the recipe's own word (`web`), written here and in no config file.
 */

/** How a harness's output is read: Claude Code's streamed JSON, or plain text. */
export type OutputStyle = 'claude-stream-json' | 'text'

/** A file written into the chat's working folder before the harness starts. */
export interface HarnessFile {
  /** Relative to the working folder; never leaves it. */
  path: string
  text?: string
  /** Written as JSON; places in its strings are filled. */
  json?: unknown
}

/** The two things a person can choose for a recipe besides the recipe itself. */
export const CHOICES = ['model', 'effort'] as const
export type ChoiceKind = (typeof CHOICES)[number]

/** One option of a list: the id a request names, which is also the program's own word for it, and the name a person reads. */
export interface ChoiceOption {
  id: string
  name: string
}

/**
 * What a person may choose for a recipe (its model, or its effort), and how the chosen option reaches the program.
 *
 * "As it is set up" is always the first thing offered and is no option of the list: nothing is passed for it, so
 * the command is the recipe's own, argument for argument. For a chosen option the list's `args` are added to the
 * command and its `env` to the environment, with the option's id at the place `{model}` (in a list of models)
 * or `{effort}` (in a list of efforts); `{model:json}` gives it as a quoted JSON string. The arguments go after
 * the recipe's own, or where the recipe's `args` hold the argument `{modelArgs}` (`{effortArgs}`).
 */
export interface HarnessChoice {
  options: ChoiceOption[]
  args?: string[]
  env?: Record<string, string>
}

/** What a turn was asked with: the option of each list, or null for "as it is set up". */
export type Chosen = Record<ChoiceKind, ChoiceOption | null>

export const AS_SET_UP: Chosen = { model: null, effort: null }

export interface HarnessRecipe {
  id: string
  name: string
  /** A program name looked up on the PATH, or an absolute path. */
  program: string
  /** The arguments of a chat's first turn (and of every turn, for a harness that cannot resume). */
  args: string[]
  /** The arguments of a turn that continues the chat's session. Absent: earlier turns are summarised into the prompt. */
  resumeArgs?: string[]
  /** The models a person may choose for it. Absent: there is no choice, and the program answers with the model it is set up with. */
  model?: HarnessChoice
  /** The efforts a person may choose for it. Absent: no choice (a program with no way to say an effort has no list). */
  effort?: HarnessChoice
  /** `prompt`: the prompt is written to standard input. Otherwise it travels as the argument holding `{prompt}`. */
  stdin?: 'prompt'
  output: OutputStyle
  files?: HarnessFile[]
  /** Extra environment variables; values may hold places. */
  env?: Record<string, string>
  /** Arguments that make it print its version. Default `--version`. */
  versionArgs?: string[]
  /** One line on how to get it, shown when it is not installed. */
  note?: string
  /**
   * Written from the documentation and never run by the people who wrote it. A sentence in place of `true`
   * says how far it was tried, for a recipe that was run but not to the end. Shown as the harness's note.
   */
  untested?: boolean | string
  /**
   * How to tell that nobody is signed in to the harness: arguments to run it with, and words its answer then
   * holds (case ignored). The harness is listed with `note` when they are found.
   */
  signedOut?: { args: string[]; says: string; note: string }
  /**
   * The ways this program can get its credential. Absent: its own login, and a key or Amazon Bedrock where
   * `keyEnv` or `bedrock` is there. Like those two it is read only from a built-in recipe or from a file
   * somebody named when the server started, never from the workspace's own `agent.json`.
   */
  signIn?: SignInWay[]
  /** The variable its key travels in. */
  keyEnv?: string
  /**
   * More variables in which a key of this program's own may stand in the server's environment. Like `keyEnv`
   * they reach this recipe's program as the server has them, and no other agent's; the app hands no key over
   * by them. Only a built-in recipe has the list: no file is read for it.
   */
  moreKeyEnv?: string[]
  /** The variables that make it ask Amazon Bedrock with the server's own role, and no key. */
  bedrock?: Record<string, string>
  /**
   * What the recipe does when a turn names a folder of the person's to be started in (./folder.ts). `false`: it
   * is never started there. Lists: its arguments there, in place of `args` and `resumeArgs`, with a sentence
   * for the person on what it is given. Absent: its own arguments. No field of a config file.
   */
  inFolder?: false | { args: string[]; resumeArgs?: string[]; note?: string }
  /**
   * The recipe's lists for a turn that is given some of the web (./web.ts): the sites of the hosts in the
   * person's message, or all of it; `inFolder` says whether the turn is started in a folder of the person's.
   * Absent: the program is given no web, and a request that asks for some is refused. Like `inFolder`, no field
   * of a config file.
   */
  web?: (given: WebGiven, inFolder: boolean) => { args: string[]; resumeArgs?: string[] }
  /**
   * What a person is told before a message with a picture goes to this agent, where the chat cannot show whether
   * the agent looked at it (`unseenPictures`). Like `inFolder`, no field of a config file.
   */
  pictureNote?: string
}

/**
 * The places a recipe can hold, written `{name}`; `{name:json}` gives the value as a quoted JSON string.
 *
 * prompt: the context and the person's message. systemPrompt: the standing instructions (a recipe with no
 * place for them gets them at the top of the prompt). mcpConfig: a file `{ "mcpServers": { "<key>": … } }`.
 * session: the id of the chat's session. serverUrl: this server. workdir: the chat's working folder.
 * node and mcpEntry: the command and script of the Superglass MCP server. diagram, chatId: ids.
 */
export const PLACES = ['prompt', 'systemPrompt', 'mcpConfig', 'session', 'serverUrl', 'workdir', 'node', 'mcpEntry', 'diagram', 'chatId'] as const
export type Place = (typeof PLACES)[number]
export type PlaceValues = Record<Place, string>

const SLOT = new RegExp(`\\{(${PLACES.join('|')})(:json)?\\}`, 'g')

/** Fills the places of one template. One pass over the template: a value that looks like a place stays as it is. */
export function fill(template: string, values: PlaceValues): string {
  return template.replace(SLOT, (_match, name: Place, json: string | undefined) => (json ? JSON.stringify(values[name]) : values[name]))
}

/** Fills the places in every string of a JSON value. */
export function fillJson(value: unknown, values: PlaceValues): unknown {
  if (typeof value === 'string') return fill(value, values)
  if (Array.isArray(value)) return value.map((item) => fillJson(item, values))
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillJson(item, values)]))
  return value
}

/** Every string of a JSON value. */
function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(stringsOf)
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(stringsOf)
  return []
}

function mentions(value: unknown, place: Place): boolean {
  return stringsOf(value).some((text) => text.includes(`{${place}}`) || text.includes(`{${place}:json}`))
}

/** What of a recipe is looked through for a place or for a tool's name: its arguments, its files and its environment. */
const lookedThrough = (recipe: HarnessRecipe): unknown[] => [recipe.args, recipe.resumeArgs ?? [], recipe.files ?? [], recipe.env ?? {}]

/** True when the recipe has a place for `place` anywhere: its arguments, its files or its environment. */
export function uses(recipe: HarnessRecipe, place: Place): boolean {
  return mentions(lookedThrough(recipe), place)
}

/**
 * The key under which a recipe is handed the tools: the key by which its own arguments, files or environment
 * name the server or a tool of it, so that its file and those names carry one key; where they name none, the
 * key that is written.
 */
export function toolsKey(recipe: HarnessRecipe): string {
  return keyNamedBy(stringsOf(lookedThrough(recipe))) ?? TECH.mcpKey.written
}

/* ----------------------------------------------- what a person chooses for a recipe */

/** The words for a list, in sentences. */
const KIND_WORDS: Record<ChoiceKind, { one: string; many: string }> = { model: { one: 'model', many: 'models' }, effort: { one: 'effort', many: 'efforts' } }

/** Where a list's arguments go among the recipe's own: an argument that is exactly this. */
const ARGS_PLACE: Record<ChoiceKind, string> = { model: '{modelArgs}', effort: '{effortArgs}' }

const ID_SLOT: Record<ChoiceKind, RegExp> = { model: /\{model(:json)?\}/g, effort: /\{effort(:json)?\}/g }

/** Puts a chosen option's id at its place in one argument or environment value of its list. */
function fillChoice(template: string, kind: ChoiceKind, id: string): string {
  return template.replace(ID_SLOT[kind], (_match, json: string | undefined) => (json ? JSON.stringify(id) : id))
}

function said(ids: string[]): string {
  return ids.length <= 1 ? ids.join('') : `${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}`
}

/**
 * The option of a recipe's list that a request names: the one door between a request and a command.
 *
 * What comes back is the recipe's own option (the string that reaches the program is the recipe's, found by
 * comparing, never the request's), `null` for "as it is set up" (the request named nothing), or the reason the
 * request is refused, as a sentence that says which id and which list.
 */
export function chooseOption(recipe: HarnessRecipe, kind: ChoiceKind, wanted: unknown): { option: ChoiceOption | null } | { error: string } {
  if (wanted === undefined || wanted === null) return { option: null }
  const { one, many } = KIND_WORDS[kind]
  const list = recipe[kind]
  const asSetUp = `leave "${kind}" out and it answers with the ${one} it is set up with`
  if (!list) return { error: `${recipe.name} offers no choice of ${one}: ${asSetUp}.` }
  if (typeof wanted !== 'string') return { error: `"${kind}" must be the id of one of the ${many} of ${recipe.name}: ${said(list.options.map((option) => option.id))}. Or ${asSetUp}.` }
  const option = list.options.find((item) => item.id === wanted)
  if (!option) {
    // The id is said back as one short line of visible characters: it is a stranger's text. What stands at its
    // ends stays between the quotes (as a space), and where that alone keeps it off the list the sentence says
    // so: it must never name as missing an id that it then lists.
    const shown = wanted.replace(/[^\x20-\x7e]+/g, ' ')
    const padded = wanted.trim() !== wanted && list.options.some((item) => item.id === wanted.trim())
    const why = padded ? ': an id is compared as it is written, and this one has a space, a tab or a line break around it' : ''
    return { error: `${recipe.name} has no ${one} called "${shown.length > 40 ? `${shown.slice(0, 39)}…` : shown}"${why}. Its ${many} are ${said(list.options.map((item) => item.id))}. Or ${asSetUp}.` }
  }
  return { option }
}

/**
 * The command of one turn: the recipe's arguments and environment with their places filled, and, for each
 * option that was chosen, what its list adds. With nothing chosen it is the recipe's own command, argument
 * for argument. `inFolder`: the turn is started in a folder of the person's, so a recipe that has lists of its
 * own for that (`HarnessRecipe.inFolder`) is read from those. `web`: what the turn is given of the web, so a
 * recipe that is given it (`HarnessRecipe.web`) is read from its lists for that; with none of it, and for a
 * recipe that is given none, the command is the one it would be without this argument.
 */
export function commandOf(recipe: HarnessRecipe, resuming: boolean, chosen: Chosen, values: PlaceValues, inFolder = false, web: WebGiven = NO_WEB): { args: string[]; env: Record<string, string> } {
  const lists = recipe.web && givesWeb(web) ? recipe.web(web, inFolder) : inFolder && recipe.inFolder ? recipe.inFolder : recipe
  const added = (kind: ChoiceKind): string[] => {
    const option = chosen[kind]
    return option ? (recipe[kind]?.args ?? []).map((arg) => fillChoice(arg, kind, option.id)) : []
  }
  const args: string[] = []
  const placed = new Set<ChoiceKind>()
  for (const arg of resuming && lists.resumeArgs ? lists.resumeArgs : lists.args) {
    const kind = CHOICES.find((item) => ARGS_PLACE[item] === arg)
    if (kind === undefined) args.push(fill(arg, values))
    else if (!placed.has(kind)) {
      // The list's arguments go in once, at the first place a recipe gives them.
      args.push(...added(kind))
      placed.add(kind)
    }
  }
  for (const kind of CHOICES) if (!placed.has(kind)) args.push(...added(kind))
  const env = Object.fromEntries(Object.entries(recipe.env ?? {}).map(([name, value]) => [name, fill(value, values)]))
  for (const kind of CHOICES) {
    const option = chosen[kind]
    if (option) for (const [name, value] of Object.entries(recipe[kind]?.env ?? {})) env[name] = fillChoice(value, kind, option.id)
  }
  return { args, env }
}

/* ------------------------------------------------------------------ the recipes */

/** The key under which every built-in recipe hands the Superglass MCP server on, and of which the names of its tools are made. */
const KEY = TECH.mcpKey.written

/**
 * The Superglass tools a chat's agent works with. An allow-list: a tool added to the MCP server is not the chat's
 * until it is named here. The tools' process of a chat is started with this list (`MCP_SERVER`) and lists no other.
 */
export const CHAT_TOOLS = [
  'list_diagrams',
  'create_diagram',
  'get_diagram',
  'get_catalogue',
  'apply_ops',
  'add_shapes',
  'connect_shapes',
  'update_where',
  'layout_diagram',
  'check_diagram',
  // What the drawing shows as a threat model (src/threats): read only, and every word of the drawing in it stands in quotes.
  'get_threat_model',
  'undo_change',
  'screenshot_diagram',
  // The pictures a person attached to a message (./pictures.ts): the context block of such a turn asks for the call.
  'get_message_pictures',
  // The person's style guide for drawing (./style.ts), changed when their own message asks for it: the server holds the call to that.
  STYLE_TOOL,
  'get_view',
  'select',
  'show_only',
  'show_all',
  'focus_layers',
  'set_view',
  'open_inner_diagram',
  'close_inner_diagram',
  'say',
  // The diagram as a factory (docs/design/ai-factory-core.md, 7.4): how it will run, its scenarios, a run and
  // its scorecard, and a scenario shown in the person's tab. A removed scenario comes back with undo_change.
  'get_factory',
  'set_scenario',
  'remove_scenario',
  'run_scenario',
  'show_scenario',
  // The app itself, extended (docs/extensions.md): what can be added, a try that keeps nothing, an offer and
  // taking one out. No tool adds for the person: the button on the card in the app is theirs.
  ...EXTENSION_TOOLS,
]

/**
 * The Superglass tools a chat's agent does not get: one writes files wherever it is told (`export_diagram`), one
 * hands out a whole drawing as the block that shows it in a web page, or writes that block to a file (`embed_diagram`), one cannot be undone
 * (`delete_diagram`), one opens windows on the person's screen (`open_in_browser`). The app has all four for
 * the person to use. And two are not the chat's to use at all: one
 * reports what a system outside the app is doing (`send_live_events`), and one writes over a brand that other
 * diagrams wear, or removes it, with no way back (`save_brand`); the chat lays a brand that is kept.
 */
export const DENIED_TOOLS = ['export_diagram', 'embed_diagram', 'delete_diagram', 'open_in_browser', 'send_live_events', 'save_brand']

/**
 * How the Superglass MCP server is started for a chat's agent: on this server, as the chat's (`--chat` with the
 * names of `CHAT_TOOLS`: it lists those tools alone, described for the chat, and sends no instructions of its
 * own: mcp/chat.ts), and told its chat (`--chat-id`), which makes it the one process that shows the pictures of
 * that chat's messages (mcp/server.ts). Every recipe's start line is this one.
 */
export const MCP_SERVER = { command: '{node}', args: ['{mcpEntry}', '--server', '{serverUrl}', '--chat', CHAT_TOOLS.join(','), '--chat-id', '{chatId}'] }

/** A word of that line as a `-c` of Codex CLI takes it (TOML): a place is filled as JSON, any other word is written as JSON. */
const tomlWord = (word: string): string => (/^\{\w+\}$/.test(word) ? `${word.slice(0, -1)}:json}` : JSON.stringify(word))

/** Claude Code's sub-agent tool, by the name its command line takes for it (the tool's own name is `Agent` since 2.1.63). */
const SUB_AGENT_TOOL = 'Task'

/** Claude Code's tool that fetches a page and its tool that searches the web, by the names its tools reference gives them. */
const WEB_FETCH = 'WebFetch'
const WEB_SEARCH = 'WebSearch'

/** The rule that names the fetches of one host, as Claude Code's documentation writes it. */
const fetchOf = (host: string): string => `${WEB_FETCH}(domain:${host})`

/**
 * The names this computer answers to itself by, as an address writes them. The app's own server listens on one
 * of them wherever a turn is given any of the web (`chooseWeb` of ./web.ts refuses every other server), and it
 * answers a request that names no page as it answers a program: a fetch of it would hand a page's author the
 * kept chats and every diagram of the workspace.
 */
const OWN_NAMES = ['localhost', '127.0.0.1', '[::1]']

/**
 * What Claude Code is given of the web: the tools it has for it (`--tools`), the rules that let them run
 * without asking (`--allowedTools`) and the rules that refuse a fetch (`--disallowedTools`), each as its
 * documentation writes it (read on 5 December 2026: "Configure permissions", its parts on the order of rules
 * and on WebFetch rules; "Tools reference", WebFetch and WebSearch tool behavior; "CLI reference", `--tools`,
 * `--allowedTools` and `--disallowedTools`):
 * - the hosts of a person's message: the tool that fetches, and for each host the rule `WebFetch(domain:<host>)`,
 *   which "matches requests to <host> only", its subdomains not among them. The permission mode denies what no
 *   rule allows (`dontAsk`), so a fetch of any other host is refused. A rule reads `*` in a host as a wildcard
 *   and a bare `WebFetch` as every site: no host is handed over that holds anything but letters, digits, dots
 *   and hyphens (`hostsOf` of src/api/webStands.ts, the one maker of hosts);
 * - all of the web: the tool that fetches and the tool that searches, each allowed by its bare name (a bare
 *   `WebFetch` allows every fetch; `WebSearch` rules "take no specifier");
 * - none of it: no tool of the web and no rule, the command it always was;
 * - with any of it: the fetch is denied this computer's own names, one rule `WebFetch(domain:<name>)` for each
 *   of `OWN_NAMES`. "Rules are evaluated in order: deny, then ask, then allow", and "an allow rule can't carve
 *   an exception out of a deny rule": the bare `WebFetch` of all of the web, and a rule of the person's own
 *   settings, leave these names refused. A rule holds a name and not where the name leads: a name of the web
 *   that resolves to this computer is not held by it.
 * Two things no rule here holds, in the documentation's words: Claude Code fetches without asking from "a
 * built-in set of preapproved documentation domains", so with the tool it reaches those too; and where "a
 * redirect changes the host by more than adding or dropping `www.`" it "returns the new URL and no page
 * content", so a link to another site is followed only where a rule allows that site. Never run with a whole turn.
 */
function claudeWeb(web: WebGiven): { tools: string[]; allowed: string[]; denied: string[] } {
  if (!givesWeb(web)) return { tools: [], allowed: [], denied: [] }
  const denied = OWN_NAMES.map(fetchOf)
  if (web === 'all') return { tools: [WEB_FETCH, WEB_SEARCH], allowed: [WEB_FETCH, WEB_SEARCH], denied }
  return { tools: [WEB_FETCH], allowed: web.map(fetchOf), denied }
}

/**
 * Claude Code, headless (flags as `claude --help` of 2.1 lists them):
 * - streamed JSON out, the prompt in on standard input;
 * - only the MCP servers of our own config file (`--strict-mcp-config`);
 * - of its built-in tools only the sub-agent tool (`--tools Task`): no shell, no file tools, and of the web
 *   what the turn is given (`claudeWeb` below: with none of it, no tool of the web);
 * - the chat's Superglass tools and the sub-agent tool run without asking; the denied ones are taken away, and
 *   anything else is refused: nobody answers a question (`--permission-prompts none`), and the permission
 *   mode is set here (`--permission-mode dontAsk`: what is not allowed by name is denied) rather than left
 *   to the person's settings. Without it this agent runs in whatever default mode those settings name
 *   (seen on 2.1.330), and one that lets everything through would leave the allow-list meaning nothing;
 * - the person's own login and settings (`--setting-sources user`), but no project settings or CLAUDE.md
 *   from the folders above the working folder, and no skills or slash commands;
 * - nothing of a project: the working folder is outside every repository (index.ts), so there is no git
 *   status to hand the agent, and its notes on projects ("auto-memory") are off
 *   (`CLAUDE_CODE_DISABLE_AUTO_MEMORY`): it could not write them without file tools anyway.
 * A turn that names a folder of the person's is started in that folder with `claudeFolderArgs` below.
 */
const claudeArgs = (web: WebGiven): string[] => [
  '-p',
  '--output-format',
  'stream-json',
  '--verbose',
  '--include-partial-messages',
  '--mcp-config',
  '{mcpConfig}',
  '--strict-mcp-config',
  '--tools',
  [SUB_AGENT_TOOL, ...claudeWeb(web).tools].join(','),
  '--allowedTools',
  ...CHAT_TOOLS.map((tool) => `mcp__${KEY}__${tool}`),
  SUB_AGENT_TOOL,
  ...claudeWeb(web).allowed,
  '--disallowedTools',
  ...DENIED_TOOLS.map((tool) => `mcp__${KEY}__${tool}`),
  ...claudeWeb(web).denied,
  '--permission-prompts',
  'none',
  '--permission-mode',
  'dontAsk',
  '--disable-slash-commands',
  '--setting-sources',
  'user',
  '--append-system-prompt',
  '{systemPrompt}',
]

/** The built-in tools Claude Code has in a folder of the person's: the three that read. */
const CLAUDE_FOLDER_TOOLS = 'Read,Glob,Grep'
/**
 * What a run in a folder of the person's denies by name, each a rule as Claude Code's documentation writes it
 * (a tool's name alone takes the tool away): the sub-agent tool, whose call may ask for a git worktree, which
 * Claude Code then makes in the person's repository, and that call by its own rule; the tool that makes a
 * worktree for the session itself; every tool that writes a file, runs a command or fetches from the web. None
 * of them is among the folder's tools: the denial holds where a setting, a plugin or a later version would hand
 * one back. A tool of the web that a turn is given (`claudeWeb`) is the one thing taken off this list, for that turn.
 */
const CLAUDE_FOLDER_DENIED = ['Agent', 'Agent(isolation:worktree)', 'EnterWorktree', 'Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell', 'Monitor', 'REPL', 'Workflow', WEB_FETCH, WEB_SEARCH]
/**
 * The settings of one run in a folder of the person's, which go before their own for that run and are written
 * nowhere: the file tools refuse reads outside the working folder, in every permission mode (Claude Code's own
 * files under `~/.claude` stay readable: its documentation says so), the denials above, the repository's git
 * status is not sent along, and every hook is off: the person's own user-level hooks would otherwise run
 * standing in their folder at every message, and one that formats or commits would write there. `disableAllHooks`
 * is the key Claude Code's documentation gives for one run (hooks, "Disable or remove hooks": pass it with
 * `--settings`); it also turns off a custom status line, and it does not reach hooks an administrator manages.
 */
const claudeFolderSettings = (web: WebGiven): string =>
  JSON.stringify({ permissions: { blockReadsOutsideWorkingDirectories: true, deny: CLAUDE_FOLDER_DENIED.filter((rule) => !claudeWeb(web).tools.includes(rule)) }, includeGitInstructions: false, disableAllHooks: true })

/**
 * Claude Code in a folder of the person's: `claudeArgs` with three changes and no other. It is given the three
 * tools that read (`--tools`; no sub-agent tool, none that writes, no shell, and of the web what the turn is
 * given), the sub-agent tool is not allowed by name either, and the settings above go with it (`--settings`).
 * `Read` never stands in `--allowedTools`: a bare tool name there approves paths outside the working folder
 * too; a read in the working folder needs no approval. `--setting-sources user` and `--strict-mcp-config` are
 * what keeps the folder's own settings, hooks and `.mcp.json` out. Written from Claude Code's documentation
 * (1 and 2 December 2026: its pages on tools, permissions, settings, sub-agents, worktrees and the command line;
 * the lock of the reads needs 2.1.257 or later) and never run with a whole turn: the recipe's note for a folder
 * says so.
 */
const claudeFolderArgs = (web: WebGiven): string[] =>
  claudeArgs(web).flatMap((arg, index, own) => {
    if (own[index - 1] === '--tools') return [[CLAUDE_FOLDER_TOOLS, ...claudeWeb(web).tools].join(',')]
    if (arg === SUB_AGENT_TOOL) return []
    return arg === '--append-system-prompt' ? ['--settings', claudeFolderSettings(web), arg] : [arg]
  })

/** Claude Code's two lists, of a chat's first turn and of one that goes on with its session, for what the turn is given of the web. */
function claudeLists(inFolder: boolean, web: WebGiven = NO_WEB): { args: string[]; resumeArgs: string[] } {
  const own = inFolder ? claudeFolderArgs(web) : claudeArgs(web)
  return { args: [...own, '--session-id', '{session}'], resumeArgs: [...own, '--resume', '{session}'] }
}

/**
 * What a person may choose for Claude Code, word for word from `claude --help` of 2.1.330 (read on 23 November
 * 2026, with the help of its eighteen sub-commands: only `claude agents` names a model and an effort, with the
 * same two options and no further names, as defaults for the sessions of its own view; no help names an
 * environment variable for either):
 * - `--model <model>`: "Model for the current session. Use an alias for the latest model (e.g. 'fable', 'opus',
 *   or 'sonnet') or a model's full name." The three aliases the help names are the list. A full name, or an
 *   alias the help does not name, is not guessed here: a person adds it in `agent.json` ("models").
 * - `--effort <level>`: "Effort level for the current session (low, medium, high, xhigh, max)". All five.
 * Both are options of the session being started, so they go on a turn that resumes a chat as on its first.
 * Which level a model can do is Claude Code's to say: the help names no pairs, and none is assumed here.
 */
const CLAUDE_MODEL: HarnessChoice = {
  options: [
    { id: 'fable', name: 'Fable' },
    { id: 'opus', name: 'Opus' },
    { id: 'sonnet', name: 'Sonnet' },
  ],
  args: ['--model', '{model}'],
}

const CLAUDE_EFFORT: HarnessChoice = {
  options: [
    { id: 'low', name: 'Low' },
    { id: 'medium', name: 'Medium' },
    { id: 'high', name: 'High' },
    { id: 'xhigh', name: 'Extra high' },
    { id: 'max', name: 'Max' },
  ],
  args: ['--effort', '{effort}'],
}

const KIRO_TOOLS = CHAT_TOOLS.map((tool) => `@${KEY}/${tool}`)

/** What Gemini CLI can do by itself, switched off: the agent works through the Superglass tools only. */
const GEMINI_OWN_TOOLS = ['run_shell_command', 'write_file', 'replace', 'read_file', 'read_many_files', 'list_directory', 'glob', 'search_file_content', 'web_fetch', 'google_web_search', 'save_memory']

/**
 * What a person is told before a picture goes to an agent that answers in plain text: the server sees none of
 * its calls, so the chat cannot show whether it looked, and nobody has tried one with a picture.
 */
const unseenPictures = (name: string): string => `${name} may answer without seeing a picture: nobody has tried it, and the chat cannot show whether it looked.`

/**
 * The recipes this server knows by itself. Of the four only Claude Code has lists to choose from: Kiro CLI,
 * Codex CLI and Gemini CLI were not installed where the lists were written (23 November 2026), and neither
 * docs/agent.md nor their recipes say how each names a model or an effort on its command line. Nothing is
 * guessed, so they offer no choice; a person who knows adds the lists in `agent.json`.
 */
export function builtinHarnesses(): HarnessRecipe[] {
  const recipes: HarnessRecipe[] = [
    {
      id: 'claude',
      name: 'Claude Code',
      program: 'claude',
      ...claudeLists(false),
      model: CLAUDE_MODEL,
      effort: CLAUDE_EFFORT,
      stdin: 'prompt',
      output: 'claude-stream-json',
      env: { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
      note: 'Install Claude Code (npm install -g @anthropic-ai/claude-code), then run "claude" once to sign in.',
      // Read on 26 November 2026 in Claude Code 2.1.332: `claude --help` names `ANTHROPIC_API_KEY` for a key.
      // `CLAUDE_CODE_USE_BEDROCK` is read by the program as a switch and stands in no help; the Region comes from
      // the server's own environment (`AWS_REGION`).
      signIn: ['login', 'key', 'bedrock'],
      keyEnv: 'ANTHROPIC_API_KEY',
      // Not read in the program's own help, which was not at hand when the list was written (6 December 2026):
      // the variable by which another program's help names a token of the same service, and, as Claude Code's
      // documentation is remembered, its own long-lived token and the key of the same models through Microsoft
      // Foundry. A name here lets a variable through to this one program, as it reached every program before
      // keys were held back, and to no other.
      moreKeyEnv: ['ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_FOUNDRY_API_KEY'],
      bedrock: { CLAUDE_CODE_USE_BEDROCK: '1' },
      inFolder: {
        ...claudeLists(true),
        note: 'Claude Code is given tools that read files and none that changes one or runs a command. This was written from its documentation: nobody has tried it with a whole turn yet.',
      },
      web: (given, inFolder) => claudeLists(inFolder, given),
    },
    {
      // Kiro CLI, headless (`kiro-cli chat --help` of 3.5): it is given the Superglass tools, its instructions and
      // what it may use through an agent profile in the chat's working folder. Only the chat's tools are
      // trusted; without someone to ask, anything else is refused. `--trust-workspace` lets the profile and
      // its MCP server load from the working folder without the "Trust this workspace?" question (the folder
      // is made by this server and holds only what it wrote). `--resume` continues the last conversation of
      // the working folder, which is this chat's.
      id: 'kiro',
      name: 'Kiro CLI',
      program: 'kiro-cli',
      args: ['chat', '--no-interactive', '--trust-workspace', '--agent', KEY, `--trust-tools=${KIRO_TOOLS.join(',')}`, '--wrap', 'never', '{prompt}'],
      resumeArgs: ['chat', '--no-interactive', '--trust-workspace', '--agent', KEY, `--trust-tools=${KIRO_TOOLS.join(',')}`, '--wrap', 'never', '--resume', '{prompt}'],
      output: 'text',
      files: [
        {
          path: `.kiro/agents/${KEY}.json`,
          json: {
            name: KEY,
            description: `The agent inside ${NAME.display}: draws and changes diagrams through the ${NAME.display} tools.`,
            prompt: '{systemPrompt}',
            mcpServers: { [KEY]: MCP_SERVER },
            tools: [`@${KEY}`],
            allowedTools: KIRO_TOOLS,
            includeMcpJson: false,
          },
        },
      ],
      note: 'Install Kiro CLI (kiro.dev), then run "kiro-cli login".',
      // Nobody was signed in to Kiro CLI where this was written: it has been started, and got as far as saying so.
      untested: "Not tried with a whole turn yet: the recipe follows kiro-cli's own help and has been run only as far as its sign-in check.",
      signedOut: { args: ['whoami'], says: 'not logged in', note: 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.' },
      // Its program was not on the machine where the ways of signing in were written (26 November 2026): no
      // variable for a key is named from memory.
      signIn: ['login'],
      // Read since in Kiro CLI's own help and documentation: a key of its own for runs without a person. The app
      // hands none over ("signIn" above); one that stands in the server's environment goes on reaching this
      // program, and no other.
      moreKeyEnv: ['KIRO_API_KEY'],
    },
    {
      // From the Codex CLI documentation. Codex always has its shell tool; the read-only sandbox is what
      // keeps it from changing files, and the Superglass MCP server is given through config overrides.
      id: 'codex',
      name: 'Codex CLI',
      program: 'codex',
      args: [
        'exec',
        '--skip-git-repo-check',
        '--sandbox',
        'read-only',
        '-c',
        `mcp_servers.${KEY}.command=${tomlWord(MCP_SERVER.command)}`,
        '-c',
        `mcp_servers.${KEY}.args=[${MCP_SERVER.args.map(tomlWord).join(', ')}]`,
        '-c',
        `mcp_servers.${KEY}.disabled_tools=${JSON.stringify(DENIED_TOOLS)}`,
        '{prompt}',
      ],
      output: 'text',
      note: 'Install Codex CLI (npm install -g @openai/codex), then run "codex login".',
      untested: true,
      // As for Kiro CLI: the program was not there to be read, so its own login is the one way named.
      signIn: ['login'],
      // Read since in Codex's own help: the variables in which a key or a token of its own travels. The fourth
      // was read in no help: the key of the same models through Azure, as Codex's documentation is remembered.
      moreKeyEnv: ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'AZURE_OPENAI_API_KEY'],
      // Its shell is its own, and no folder holds it in: it is not started in a folder of the person's.
      inFolder: false,
    },
    {
      // From the Gemini CLI documentation: the MCP server and what is switched off come from a settings file
      // in the working folder (both spellings of the tool list: it changed between versions).
      id: 'gemini',
      name: 'Gemini CLI',
      program: 'gemini',
      args: ['--allowed-mcp-server-names', KEY, '-p', '{prompt}'],
      output: 'text',
      files: [
        {
          path: '.gemini/settings.json',
          json: { mcpServers: { [KEY]: { ...MCP_SERVER, trust: true, excludeTools: DENIED_TOOLS } }, excludeTools: GEMINI_OWN_TOOLS, tools: { exclude: GEMINI_OWN_TOOLS } },
        },
      ],
      note: 'Install Gemini CLI (npm install -g @google/gemini-cli), then run "gemini" once to sign in.',
      untested: true,
      // Not read in the program's own help, which was not at hand: the variable by which another program's
      // help names a key of the same service, and a second one as Gemini CLI's documentation is remembered.
      moreKeyEnv: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    },
  ]
  return recipes.map((recipe) => (recipe.output === 'text' ? { ...recipe, pictureNote: unseenPictures(recipe.name) } : recipe))
}

export const DEFAULT_HARNESS = 'claude'

/** The variables in which a recipe's own key travels: the one the app hands a key over by (`keyEnv`), then the others its program reads (`moreKeyEnv`). */
export function ownKeyVariables(recipe: HarnessRecipe): string[] {
  return [...(recipe.keyEnv !== undefined ? [recipe.keyEnv] : []), ...(recipe.moreKeyEnv ?? [])]
}

/** The variables the built-in recipes name as the ones their keys travel in. */
export function builtinKeyVariables(): string[] {
  return builtinHarnesses().flatMap(ownKeyVariables)
}

/* --------------------------------------------------------------------- limits */

export interface AgentLimits {
  /** Longest message a person can send, in characters. */
  messageChars: number
  /** How long one turn may take, in seconds, before the agent is stopped. */
  turnSeconds: number
  /** Turns running at the same time, over all chats. */
  maxRunning: number
  /** Most output one turn may produce, in bytes, before the agent is stopped. */
  outputBytes: number
}

export const DEFAULT_LIMITS: AgentLimits = { messageChars: 20_000, turnSeconds: 600, maxRunning: 4, outputBytes: 8 * 1024 * 1024 }

const LIMIT_RANGE: Record<keyof AgentLimits, [number, number]> = {
  messageChars: [1, 200_000],
  turnSeconds: [1, 24 * 60 * 60],
  maxRunning: [1, 32],
  outputBytes: [1024, 256 * 1024 * 1024],
}

/* ----------------------------------------------------------- the config file */

export const CONFIG_FILE = 'agent.json'

export interface AgentConfig {
  /** The id of the harness used when a request names none. */
  default: string
  harnesses: HarnessRecipe[]
  limits: AgentLimits
  /** Why the config file was not used, in words. The built-in recipes still work, unless the file was named when the server started: then no agent is offered (`loadConfig`). */
  error?: string
  /**
   * The same for a reader on another computer: the file by its last part, and without the system's own words
   * for a file that cannot be read, which name its whole path. The server's own log has the whole sentence.
   */
  errorForOthers?: string
  /** The ids of the recipes that the config file wrote: every other recipe in force is the app's own. */
  written?: string[]
}

const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/
/**
 * The name of a variable: letters, digits and "_", 200 characters at the most. No name in use comes near it,
 * and a sentence that says a name back (`refuseSecrets` says it twice) stays a sentence a person can read.
 */
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,199}$/

/** True for the name of a variable (`ENV_NAME`). "_" alone is none: a shell keeps that name for itself. */
export const isVariableName = (name: string): boolean => name !== '_' && ENV_NAME.test(name)
const RECIPE_KEYS = ['id', 'name', 'program', 'args', 'resumeArgs', 'model', 'effort', 'stdin', 'output', 'files', 'env', 'versionArgs', 'note', 'signedOut', 'untested', 'signIn', 'keyEnv', 'bedrock']
/** The fields that say where a recipe's credential comes from: read from a file somebody named, never from the workspace's own. */
const CREDENTIAL_KEYS = ['signIn', 'keyEnv', 'bedrock'] as const
/** How the name of a variable ends that is taken for a key, in capitals or not. */
const KEY_ENDINGS = ['_API_KEY', '_TOKEN', '_SECRET']
/** The two ways a config file is named when the server starts: the command line's option, and the variable. */
export const NAMED_AT_START = { option: '--agent-config', variable: variableWritten('AGENT_CONFIG') } as const
/** Both, as a sentence says them. */
const NAMED_AT_START_SAID = `${NAMED_AT_START.option} or ${NAMED_AT_START.variable}`
/** Where a config file comes from: one somebody named when the server started, or the workspace's own `agent.json`. */
export type ConfigSource = 'named' | 'workspace'
/**
 * The id of an option: a program's own word for a model or an effort ("opus", "claude-opus-4-7", "gpt-5.2",
 * "us.example.model-v1:0", "opus[1m]", an ARN). It becomes an argument or an environment value as it is, so it
 * starts with a letter or a digit (never a dash: it could be read as an option) and holds no space, quote or
 * line break.
 */
const OPTION_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@+[\]-]{0,119}$/
const OPTION_ID_RULE = 'the program\'s own word for it: 1 to 120 letters, digits and . _ : / @ + [ ] -, starting with a letter or a digit'
const MOST_OPTIONS = 50

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function strings(value: unknown, what: string, most = 200): string[] {
  if (!Array.isArray(value) || value.length > most || value.some((item) => typeof item !== 'string' || item.includes('\0') || item.length > 50_000)) {
    throw new Error(`${what} must be a list of at most ${most} strings.`)
  }
  return value as string[]
}

/**
 * A name of the file that a person will read, kept as the model keeps a line (`oneLine`): without what a
 * terminal obeys and without marks that turn the direction of writing. Empty where it is no text, is longer
 * than sixty characters, or nothing is left of it.
 */
const nameRead = (name: unknown): string => (typeof name === 'string' && name.length <= 60 ? oneLine(name) : '')

/** A note of the file, the same way: at most 300 characters, on one line. Undefined where it is no such text. */
const noteRead = (note: unknown): string | undefined => (typeof note === 'string' && note.length <= 300 ? oneLine(note) : undefined)

/** The options of a list, checked: ids a program can be given as they are, names a person reads. */
function parseOptions(value: unknown, what: string): ChoiceOption[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MOST_OPTIONS) throw new Error(`${what} must be a list of 1 to ${MOST_OPTIONS} options, each { "id", "name" }.`)
  const options = value.map((item: unknown): ChoiceOption => {
    if (!isRecord(item)) throw new Error(`${what}: each option must be an object { "id", "name" }.`)
    const unknown = Object.keys(item).find((key) => key !== 'id' && key !== 'name')
    if (unknown !== undefined) throw new Error(`${what}: an option has a field this server does not know: ${show(unknown)}. The fields are id and name.`)
    const { id, name } = item
    if (typeof id !== 'string' || !OPTION_ID.test(id)) throw new Error(`${what}: an option's "id" must be ${OPTION_ID_RULE}; not ${show(id)}.`)
    if (name !== undefined && (nameRead(name) === '' || (typeof name === 'string' && /[\r\n]/.test(name)))) throw new Error(`${what}: the "name" of the option ${show(id)} must be one line of up to 60 characters.`)
    return { id, name: name === undefined ? id : nameRead(name) }
  })
  const twice = options.find((option, index) => options.findIndex((other) => other.id === option.id) !== index)
  if (twice) throw new Error(`${what}: two options have the id ${show(twice.id)}.`)
  return options
}

/** One list of a recipe (its models, or its efforts), checked. */
function parseChoice(value: unknown, kind: ChoiceKind, at: string): HarnessChoice {
  const what = `${at}: "${kind}"`
  if (!isRecord(value)) throw new Error(`${what} must be an object: { "options", "args" } or { "options", "env" }.`)
  const unknown = Object.keys(value).find((key) => !['options', 'args', 'env'].includes(key))
  if (unknown !== undefined) throw new Error(`${what} has a field this server does not know: ${show(unknown)}. The fields are options, args and env.`)
  const choice: HarnessChoice = { options: parseOptions(value.options, `${what}.options`) }
  if (value.args !== undefined) choice.args = strings(value.args, `${what}.args`, 20)
  if (value.env !== undefined) {
    const entries = isRecord(value.env) ? Object.entries(value.env) : null
    if (entries === null || entries.length > 20 || entries.some(([key, item]) => !isVariableName(key) || typeof item !== 'string' || item.includes('\0'))) {
      throw new Error(`${what}.env must map at most 20 variable names to strings.`)
    }
    choice.env = value.env as Record<string, string>
  }
  // A list that reaches the program nowhere would be a control that does nothing.
  const carried = [...(choice.args ?? []), ...Object.values(choice.env ?? {})].some((text) => text.includes(`{${kind}}`) || text.includes(`{${kind}:json}`))
  if (!carried) throw new Error(`${what} has no place for the chosen option: put {${kind}} in its "args" or in a value of its "env".`)
  return choice
}

/** A recipe's "who is signed in" command, checked. Its words are compared in lower case (`detect`). */
function parseSignedOut(value: unknown, at: string): NonNullable<HarnessRecipe['signedOut']> {
  const unknown = isRecord(value) ? Object.keys(value).find((key) => !['args', 'says', 'note'].includes(key)) : undefined
  if (unknown !== undefined) throw new Error(`${at}: "signedOut" has a field this server does not know: ${show(unknown)}. The fields are args, says and note.`)
  const note = isRecord(value) ? noteRead(value.note) : undefined
  if (!isRecord(value) || typeof value.says !== 'string' || value.says.trim() === '' || value.says.length > 200 || note === undefined) {
    throw new Error(`${at}: "signedOut" must be { "args", "says", "note" }: the arguments that ask who is signed in, words of its answer when nobody is, and the note to show then.`)
  }
  return { args: strings(value.args, `${at}: "signedOut.args"`, 10), says: value.says.toLowerCase(), note }
}

/** Where a recipe's credential comes from (`signIn`, `keyEnv`, `bedrock`), checked: a way it names has what that way needs. */
function parseCredential(value: Record<string, unknown>, at: string): Pick<HarnessRecipe, (typeof CREDENTIAL_KEYS)[number]> {
  const found: Pick<HarnessRecipe, (typeof CREDENTIAL_KEYS)[number]> = {}
  if (value.keyEnv !== undefined) {
    if (typeof value.keyEnv !== 'string' || !isVariableName(value.keyEnv)) throw new Error(`${at}: "keyEnv" must be the name of the variable its key travels in.`)
    found.keyEnv = value.keyEnv
  }
  if (value.bedrock !== undefined) {
    const entries = isRecord(value.bedrock) ? Object.entries(value.bedrock) : []
    if (entries.length === 0 || entries.length > 20 || entries.some(([key, item]) => !isVariableName(key) || typeof item !== 'string' || item.includes('\0'))) {
      throw new Error(`${at}: "bedrock" must map 1 to 20 variable names to strings: what makes the program ask Amazon Bedrock.`)
    }
    found.bedrock = value.bedrock as Record<string, string>
  }
  if (value.signIn !== undefined) {
    const ways = Array.isArray(value.signIn) ? (value.signIn as unknown[]) : []
    if (ways.length === 0 || new Set(ways).size !== ways.length || ways.some((way) => !SIGN_IN_WAYS.includes(way as SignInWay))) {
      throw new Error(`${at}: "signIn" must be a list of one or more of ${SIGN_IN_WAYS.join(', ')}, each once.`)
    }
    found.signIn = ways as SignInWay[]
  }
  if (found.signIn !== undefined && !found.signIn.includes('key') && found.keyEnv !== undefined) throw new Error(`${at}: "keyEnv" names a variable for a key, so "signIn" must name "key" too, or be left out.`)
  if (found.signIn?.includes('key') && found.keyEnv === undefined) throw new Error(`${at}: "signIn" names "key", so "keyEnv" must name the variable the key travels in.`)
  if (found.signIn?.includes('bedrock') && found.bedrock === undefined) throw new Error(`${at}: "signIn" names "bedrock", so "bedrock" must hold the variables that switch it on.`)
  return found
}

/** A variable's name as the rules hold it: in capitals, because on Windows a variable's name has no case. */
const inCapitals = (variable: string): string => variable.toUpperCase()

/** True for a variable that is taken for a key: by how its name ends (`KEY_ENDINGS`), and by nothing else. */
function namedAsKey(variable: string): boolean {
  return KEY_ENDINGS.some((ending) => inCapitals(variable).endsWith(ending))
}

/**
 * Named as a key is, and no key: a part of a cloud role's credentials. The first is the third of the three
 * variables of a role's temporary credentials; the two others (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) are
 * not named so and reach every program. The second is what a program in a container hands on to be given its
 * role's credentials; the address it asks stands under another name and reaches every program. Held back
 * alone, either would end a role that works and keep nothing from anyone.
 */
const PART_OF_A_ROLE = ['AWS_SESSION_TOKEN', 'AWS_CONTAINER_AUTHORIZATION_TOKEN']

/**
 * The test for a variable that holds a key: one named as a key is, or one that a recipe lists as its own
 * (`ownKeyVariables`): the recipes in force and the built-in ones, in force or not, since a file that takes a
 * built-in's id takes its place on the list and never its key.
 */
export function holdsKey(recipes: HarnessRecipe[]): (variable: string) => boolean {
  const listed = new Set([...builtinHarnesses(), ...recipes].flatMap(ownKeyVariables).map(inCapitals))
  return (variable) => listed.has(inCapitals(variable)) || namedAsKey(variable)
}

/**
 * An environment without the keys in it (`holdsKey`), but for the variables in `own`: those of the recipe whose
 * program it is for. What is part of a cloud role stays (`PART_OF_A_ROLE`). What is held back is said nowhere.
 */
export function withoutKeys(env: NodeJS.ProcessEnv, recipes: HarnessRecipe[] = [], own: readonly string[] = []): Record<string, string> {
  const isKey = holdsKey(recipes)
  const handed = new Set([...own, ...PART_OF_A_ROLE].map(inCapitals))
  const stays = (variable: string): boolean => handed.has(inCapitals(variable)) || !isKey(variable)
  return Object.fromEntries(Object.entries(env).flatMap(([variable, value]) => (value !== undefined && stays(variable) ? [[variable, value]] : [])))
}

/**
 * A key has no place in the workspace's own `agent.json` (docs/agent.md, safety rule 12): the file travels
 * with the diagrams. A recipe there that says where a key comes from, or that sets a variable named as a key
 * is, stops the file from being used. The sentence names the field or the variable, never a value: the
 * variable once, as a text of the file is said back (`show`). The rule goes by the name alone: a secret under
 * another name is not found by it.
 * @throws Error with that sentence
 */
function refuseSecrets(value: Record<string, unknown>, recipe: HarnessRecipe, at: string): void {
  const field = CREDENTIAL_KEYS.find((key) => value[key] !== undefined)
  if (field !== undefined) {
    throw new Error(`${at}: "${field}" says where a key comes from, and is read only from a file named with ${NAMED_AT_START_SAID} when the server starts, never from the workspace's own ${CONFIG_FILE}.`)
  }
  const variable = [recipe.env, recipe.model?.env, recipe.effort?.env].flatMap((env) => Object.keys(env ?? {})).find(namedAsKey)
  if (variable !== undefined) {
    const named = `a file named with ${NAMED_AT_START_SAID} when the server starts (the server then reads that file in place of this one)`
    // A recipe that stands in the place of a built-in one whose own list has the variable: the short road comes first.
    const builtin = builtinHarnesses().find((own) => own.id === recipe.id && ownKeyVariables(own).includes(variable))
    const takeOut =
      builtin === undefined
        ? `Take the variable out of this file, and move what this file says to ${named}.`
        : `Take the variable out of this file and set it where the server is started: the program of the built-in ${builtin.name} is handed it, and no other agent's. ` +
          `This file's own recipe "${recipe.id}" stands in the built-in one's place and is handed no key: take the recipe out too, or move what this file says to ${named}.`
    throw new Error(
      `${at} sets the variable ${show(variable)}. A variable whose name ends in ${KEY_ENDINGS.slice(0, -1).join(', ')} or ${KEY_ENDINGS.at(-1)} is taken for a key, and the workspace's own ${CONFIG_FILE} holds none: it travels with the diagrams. ` +
        `${takeOut} There a recipe may set it, or name it as its "keyEnv" and find it set where the server is started: either way it reaches the program of a recipe that names it, and no other agent's.`,
    )
  }
}

function parseRecipe(value: unknown, index: number, from: ConfigSource): HarnessRecipe {
  const where = `harnesses[${index}]`
  if (!isRecord(value)) throw new Error(`${where} must be an object.`)
  const unknown = Object.keys(value).find((key) => !RECIPE_KEYS.includes(key))
  if (unknown !== undefined) throw new Error(`${where} has a field this server does not know: ${show(unknown)}. The fields are ${RECIPE_KEYS.join(', ')}.`)
  const { id, name, program } = value
  if (typeof id !== 'string' || !ID.test(id)) throw new Error(`${where}.id must be a short name in lower-case letters, digits, "-" and "_".`)
  const at = `The harness "${id}"`
  if (name !== undefined && nameRead(name) === '') throw new Error(`${at}: "name" must be up to 60 characters.`)
  if (typeof program !== 'string' || program.trim() === '' || program.includes('\0') || program.length > 1000) throw new Error(`${at}: "program" must be the name of a program or its full path.`)
  if (/[\\/]/.test(program) && !path.isAbsolute(program)) throw new Error(`${at}: "program" must be a bare program name (looked up on the PATH) or an absolute path, not ${show(program)}.`)
  const recipe: HarnessRecipe = { id, name: name === undefined ? id : nameRead(name), program, args: strings(value.args, `${at}: "args"`), output: 'text' }
  if (value.resumeArgs !== undefined) recipe.resumeArgs = strings(value.resumeArgs, `${at}: "resumeArgs"`)
  for (const kind of CHOICES) {
    if (value[kind] !== undefined) recipe[kind] = parseChoice(value[kind], kind, at)
    const own = [...recipe.args, ...(recipe.resumeArgs ?? [])]
    if (!recipe[kind] && own.includes(ARGS_PLACE[kind])) throw new Error(`${at}: ${ARGS_PLACE[kind]} is among its arguments, but it has no "${kind}" list.`)
    // The id's own place belongs to the list: in the recipe's arguments it would be passed on as it is written.
    if (own.some((arg) => arg.includes(`{${kind}}`) || arg.includes(`{${kind}:json}`))) {
      throw new Error(`${at}: {${kind}} is a place of the "${kind}" list's own "args" and "env". In the recipe's arguments write ${ARGS_PLACE[kind]} where that list's arguments go.`)
    }
  }
  if (value.stdin !== undefined) {
    if (value.stdin !== 'prompt') throw new Error(`${at}: "stdin" can only be "prompt".`)
    recipe.stdin = 'prompt'
  }
  if (value.output !== undefined) {
    if (value.output !== 'text' && value.output !== 'claude-stream-json') throw new Error(`${at}: "output" must be "text" or "claude-stream-json".`)
    recipe.output = value.output
  }
  if (value.files !== undefined) {
    if (!Array.isArray(value.files) || value.files.length > 20) throw new Error(`${at}: "files" must be a list of at most 20 files.`)
    recipe.files = value.files.map((file: unknown) => {
      if (!isRecord(file) || typeof file.path !== 'string' || (file.text === undefined) === (file.json === undefined) || (file.text !== undefined && typeof file.text !== 'string')) {
        throw new Error(`${at}: each of "files" needs a "path" and either "text" or "json".`)
      }
      const parts = file.path.split(/[\\/]/)
      if (file.path.trim() === '' || path.isAbsolute(file.path) || parts.includes('..') || file.path.includes('\0')) {
        throw new Error(`${at}: the file ${show(file.path)} must be a path inside the chat's working folder.`)
      }
      return file.text !== undefined ? { path: file.path, text: file.text } : { path: file.path, json: file.json }
    })
  }
  if (value.env !== undefined) {
    if (!isRecord(value.env) || Object.entries(value.env).some(([key, item]) => !isVariableName(key) || typeof item !== 'string')) {
      throw new Error(`${at}: "env" must map variable names to strings.`)
    }
    recipe.env = value.env as Record<string, string>
  }
  if (value.versionArgs !== undefined) recipe.versionArgs = strings(value.versionArgs, `${at}: "versionArgs"`, 10)
  if (value.note !== undefined) {
    const note = noteRead(value.note)
    if (note === undefined) throw new Error(`${at}: "note" must be up to 300 characters.`)
    recipe.note = note
  }
  if (value.untested !== undefined) {
    const tried = typeof value.untested === 'boolean' ? value.untested : noteRead(value.untested)
    if (tried === undefined || tried === '') throw new Error(`${at}: "untested" must be true, false or one sentence of up to 300 characters on how far it was tried.`)
    if (tried !== false) recipe.untested = tried
  }
  if (value.signedOut !== undefined) recipe.signedOut = parseSignedOut(value.signedOut, at)
  if (from === 'workspace') refuseSecrets(value, recipe, at)
  else Object.assign(recipe, parseCredential(value, at))
  if (recipe.stdin !== 'prompt' && !mentions(recipe.args, 'prompt')) throw new Error(`${at} has no place for the prompt: put {prompt} in "args", or set "stdin": "prompt".`)
  if (recipe.resumeArgs && recipe.stdin !== 'prompt' && !mentions(recipe.resumeArgs, 'prompt')) throw new Error(`${at}: "resumeArgs" has no place for the prompt: put {prompt} in it.`)
  return recipe
}

/**
 * The config file's content, checked. Recipes with the id of a built-in one replace it. A file that is the
 * workspace's own (`from`, the default) may not say where a key comes from, nor set one (`refuseSecrets`).
 * @throws Error with a sentence for whoever wrote the file
 */
export function parseConfig(value: unknown, from: ConfigSource = 'workspace'): { default?: string; harnesses: HarnessRecipe[]; limits: Partial<AgentLimits>; models: Record<string, ChoiceOption[]> } {
  if (!isRecord(value)) throw new Error('It must hold an object: { "default", "harnesses", "models", "limits" }, all optional.')
  const unknown = Object.keys(value).find((key) => !['default', 'harnesses', 'models', 'limits'].includes(key))
  if (unknown !== undefined) throw new Error(`It has a field this server does not know: ${show(unknown)}. The fields are default, harnesses, models and limits.`)
  // More models for a harness that has a list of them (a built-in one, above all): its id, then the options.
  const models: Record<string, ChoiceOption[]> = {}
  if (value.models !== undefined) {
    if (!isRecord(value.models) || Object.keys(value.models).length > 40) throw new Error('"models" must be an object: the id of a harness, then the models to add to its list, each { "id", "name" }.')
    for (const [harness, list] of Object.entries(value.models)) {
      // A key is the id of a harness, and nothing else (not "__proto__", which an object would take for itself).
      if (!ID.test(harness)) throw new Error(`"models" is read by the id of a harness (lower-case letters, digits, "-" and "_"); ${show(harness)} is not one.`)
      models[harness] = parseOptions(list, `"models": the list for "${harness}"`)
    }
  }
  if (value.harnesses !== undefined && (!Array.isArray(value.harnesses) || value.harnesses.length > 40)) throw new Error('"harnesses" must be a list of at most 40 recipes.')
  const harnesses = ((value.harnesses as unknown[] | undefined) ?? []).map((recipe, index) => parseRecipe(recipe, index, from))
  const twice = harnesses.find((recipe, index) => harnesses.findIndex((other) => other.id === recipe.id) !== index)
  if (twice) throw new Error(`Two harnesses have the id "${twice.id}".`)
  const limits: Partial<AgentLimits> = {}
  if (value.limits !== undefined) {
    if (!isRecord(value.limits)) throw new Error('"limits" must be an object.')
    for (const [key, amount] of Object.entries(value.limits)) {
      if (!Object.hasOwn(LIMIT_RANGE, key)) throw new Error(`"limits" has a field this server does not know: ${show(key)}. The limits are ${Object.keys(LIMIT_RANGE).join(', ')}.`)
      const [min, max] = LIMIT_RANGE[key as keyof AgentLimits]
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < min || amount > max) throw new Error(`"limits.${key}" must be a number between ${min} and ${max}.`)
      limits[key as keyof AgentLimits] = amount
    }
  }
  if (value.default !== undefined && typeof value.default !== 'string') throw new Error('"default" must be the id of a harness.')
  return { default: value.default as string | undefined, harnesses, limits, models }
}

/**
 * A recipe with more models on its list: the ones it has, then the new ones. A model the list already has takes
 * the name given here and keeps its place.
 * @throws Error when the recipe has no list of models: there would be no way to pass one on
 */
function withModels(recipe: HarnessRecipe, more: ChoiceOption[]): HarnessRecipe {
  if (!recipe.model) throw new Error(`"models" names "${recipe.id}", which has no list of models to add to. Give it one in "harnesses": "model": { "options", "args" }.`)
  const known = new Map(more.map((option) => [option.id, option]))
  const options = [...recipe.model.options.map((option) => known.get(option.id) ?? option), ...more.filter((option) => !recipe.model?.options.some((own) => own.id === option.id))]
  if (options.length > MOST_OPTIONS) throw new Error(`"models" makes the list of "${recipe.id}" longer than ${MOST_OPTIONS} models.`)
  return { ...recipe, model: { ...recipe.model, options } }
}

/**
 * A path as written where no shell reads it (an environment variable set by a quoted export, a `.env` file or
 * a service unit): a leading `~` is the home folder, as the CLI takes `SUPERGLASS_DIR`. `~someone/…` stays as written.
 */
export function expandHome(written: string, home: string = homedir()): string {
  return written === '~' ? home : /^~[\\/]/.test(written) ? path.join(home, written.slice(2)) : written
}

/**
 * What is said of a config file that is no JSON, without the file's own text. The reader's own sentence quotes
 * what it met, and a key written without its quotation marks would be said in part: so only where the mistake
 * is goes on, where the reader says it.
 */
function notJsonSaid(error: unknown): string {
  // Where the reader knows the place its sentence ends "… at position 41 (line 3 column 20)". Its last words
  // are read one by one: no pattern is asked of a sentence that may hold a stranger's text.
  const [at, position, , lineOpens, line, column, last] = (error instanceof Error ? error.message : '').slice(-60).split(' ').slice(-7)
  const figures = (text: string | undefined): text is string => text !== undefined && text.length >= 1 && text.length <= 9 && [...text].every((letter) => letter >= '0' && letter <= '9')
  const placed = at === 'at' && position === 'position' && lineOpens === '(line' && column === 'column' && last?.endsWith(')') === true && figures(line) && figures(last.slice(0, -1))
  return placed ? `It is not valid JSON: the mistake is at line ${line}, column ${last.slice(0, -1)}.` : 'It is not valid JSON.'
}

/** What a sentence for a reader on another computer ends with: it leaves out what names a place on the machine. */
const SEEN_IN_THE_LOG = 'Whoever keeps this server sees the rest in its log.'

/**
 * The recipes and limits in force: the built-in ones, with the config file's on top when it is there and sound.
 *
 * `namedWith` is how the file was named when somebody named it (`--agent-config`, `SUPERGLASS_AGENT_CONFIG`). The
 * workspace's own `agent.json` is simply optional: absent it is nothing to say, and with a mistake it is not
 * used and the built-in recipes still work. A file somebody NAMED is meant: sound, it offers the built-in
 * recipes with its own on top, as the workspace's does, and a file that is to offer its own alone gives a
 * recipe to each built-in id. Such a file with a mistake must never bring the machine's own programs back: so
 * a named file that is not there, cannot be read or has a mistake leaves NO AGENT AT ALL, and the sentence
 * says so.
 */
export async function loadConfig(file: string | null, namedWith?: string): Promise<AgentConfig> {
  const builtin: AgentConfig = { default: DEFAULT_HARNESS, harnesses: builtinHarnesses(), limits: { ...DEFAULT_LIMITS } }
  if (file === null) return builtin
  /** The sentence of a file that is not used, under the name it is said by. */
  const said = (name: string, why: string): string =>
    namedWith === undefined ? `${name} ${why}` : `${name} ${why}${why.endsWith('.') ? '' : '.'} It was named with ${namedWith} when the server started, so this server offers no agent until that is put right.`
  /** `forOthers`: what stands in the place of `why` for a reader on another computer. */
  const notUsed = (why: string, forOthers = why): AgentConfig => ({
    ...builtin,
    ...(namedWith === undefined ? {} : { harnesses: [] }),
    error: said(file, why),
    errorForOthers: `${said(show(path.basename(file)), forOthers)} ${SEEN_IN_THE_LOG}`,
  })
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return namedWith === undefined ? builtin : notUsed('is not used: there is no such file.')
    // A folder where the file should be, as from a path that stops one step short of the file.
    if (code === 'EISDIR') return notUsed('is not used: it is a folder, not a file.')
    return notUsed(`cannot be read: ${error instanceof Error ? error.message : String(error)}`, 'cannot be read.')
  }
  let written: unknown
  try {
    written = JSON.parse(text)
  } catch (error) {
    return notUsed(`is not used: ${notJsonSaid(error)}`)
  }
  try {
    const parsed = parseConfig(written, namedWith === undefined ? 'workspace' : 'named')
    const own = new Set(parsed.harnesses.map((recipe) => recipe.id))
    const merged = [...builtin.harnesses.filter((recipe) => !own.has(recipe.id)), ...parsed.harnesses]
    const stranger = Object.keys(parsed.models).find((id) => !merged.some((recipe) => recipe.id === id))
    if (stranger !== undefined) throw new Error(`"models" names a harness that is not there: "${stranger}".`)
    const harnesses = merged.map((recipe) => (Object.hasOwn(parsed.models, recipe.id) ? withModels(recipe, parsed.models[recipe.id]) : recipe))
    if (parsed.default !== undefined && !harnesses.some((recipe) => recipe.id === parsed.default)) throw new Error(`"default" names a harness that is not there: ${show(parsed.default)}.`)
    return { default: parsed.default ?? DEFAULT_HARNESS, harnesses, limits: { ...DEFAULT_LIMITS, ...parsed.limits }, written: [...own] }
  } catch (error) {
    return notUsed(`is not used: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/* ------------------------------------------------------------------ detection */

export interface HarnessStatus {
  id: string
  name: string
  installed: boolean
  version?: string
  note?: string
  /**
   * True when the program is there and answered its recipe's "who is signed in" command with the words that mean
   * nobody is: it cannot answer until somebody signs in. The note then says how. Said apart from the note because
   * a note alone does not mean that (a recipe that was never tried has one too, and may well answer).
   */
  signedOut?: true
}

/**
 * Folders command-line tools install themselves into, looked in after the PATH (a server started by another
 * program often has a short one). The folders under the home are among them only where a home folder is known.
 */
function usualFolders(home: string): string[] {
  const ofHome = (...names: string[]): string[] => (isHome(home) ? [path.join(home, ...names)] : [])
  return process.platform === 'win32'
    ? [...ofHome('.local', 'bin'), ...ofHome('AppData', 'Roaming', 'npm')]
    : [...ofHome('.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', ...ofHome('.npm-global', 'bin'), ...ofHome('.bun', 'bin'), ...ofHome('.cargo', 'bin')]
}

async function isProgram(file: string): Promise<boolean> {
  try {
    await access(file, constants.X_OK)
    return (await stat(file)).isFile()
  } catch {
    return false
  }
}

/** The full path of a recipe's program, or null when it is not on this machine. Nothing is run. */
export async function findProgram(program: string, env: NodeJS.ProcessEnv = process.env, home: string = homedir()): Promise<string | null> {
  const names = process.platform === 'win32' && !/\.(exe|com)$/i.test(program) ? [`${program}.exe`, program] : [program]
  if (path.isAbsolute(program)) {
    for (const name of names) if (await isProgram(name)) return name
    return null
  }
  const folders = [...(env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean), ...usualFolders(home)]
  for (const folder of folders) {
    for (const name of names) {
      // A whole path, also where the PATH names a folder from where the server stands ("node_modules/.bin"): a
      // program is started from a turn's own folder, and must not be looked up from there.
      const file = path.resolve(folder, name)
      if (await isProgram(file)) return file
    }
  }
  return null
}

// oxlint-disable-next-line no-control-regex -- escape sequences are exactly what is being removed
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g

/** Text without terminal colour and cursor codes. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, '')
}

/** What a program prints when run with `args` and handed `env`: both streams, without terminal codes. Never rejects. */
function ask(file: string, args: string[], env: NodeJS.ProcessEnv): Promise<{ out: string; err: string; failed: boolean }> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 5000, maxBuffer: 64 * 1024, windowsHide: true, env }, (error, stdout, stderr) => {
      resolve({ out: stripAnsi(String(stdout)), err: stripAnsi(String(stderr)), failed: error !== null })
    })
  })
}

async function versionOf(file: string, args: string[], env: NodeJS.ProcessEnv): Promise<string | undefined> {
  const said = await ask(file, args, env)
  const line = (said.out || (said.failed ? '' : said.err))
    .split('\n')
    .map((part) => part.trim())
    .find(Boolean)
  return line ? line.slice(0, 60) : undefined
}

const UNTESTED = 'This recipe was written from the documentation and has not been tried on a real installation.'

/** The note of a recipe that was never run for a whole turn: its own sentence of how far it was tried, or the one for all. None for a tried recipe. */
export function untestedNote(recipe: HarnessRecipe): string | undefined {
  if (!recipe.untested) return undefined
  return recipe.untested === true ? UNTESTED : recipe.untested
}

/**
 * Whether a recipe's program is on this machine, and which version. Runs `<program> --version` and, for a
 * recipe that has one, its "who is signed in" command; nothing else. Both are asked with the server's
 * environment without the keys in it (`withoutKeys`; `recipes` are the recipes in force) and without the marks
 * of an agent session (`withoutSessionMarks`): no check is handed a key, and none a mark, as no turn's program
 * is. Where a variable of the recipe's own is set, a message would use that key, so who is signed in to
 * the program itself is not asked, and nobody is said to be signed out.
 */
export async function detect(recipe: HarnessRecipe, recipes: HarnessRecipe[] = [recipe]): Promise<HarnessStatus & { file: string | null }> {
  const file = await findProgram(recipe.program)
  const status: HarnessStatus & { file: string | null } = { id: recipe.id, name: recipe.name, installed: file !== null, file }
  if (file === null) {
    status.note = recipe.note ?? `"${recipe.program}" was not found on this machine.`
    return status
  }
  const handed = withoutSessionMarks(withoutKeys(process.env, recipes))
  const ownKeySet = ownKeyVariables(recipe).some((variable) => process.env[variable])
  const [version, login] = await Promise.all([
    versionOf(file, recipe.versionArgs ?? ['--version'], handed),
    recipe.signedOut && !ownKeySet ? ask(file, recipe.signedOut.args, handed) : null,
  ])
  if (version !== undefined) status.version = version
  const untested = untestedNote(recipe)
  if (untested !== undefined) status.note = untested
  if (recipe.signedOut && login && `${login.out}\n${login.err}`.toLowerCase().includes(recipe.signedOut.says)) {
    status.note = recipe.signedOut.note
    status.signedOut = true
  }
  return status
}
