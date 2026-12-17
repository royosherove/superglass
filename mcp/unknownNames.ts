import { ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { CallToolRequestSchema, ErrorCode, GetPromptRequestSchema, ListToolsRequestSchema, McpError, ReadResourceRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { didYouMean, distance, LONGEST_SHOWN, show, showSome } from '../src/api/fields'
import { TECH } from '../src/name.mjs'

/**
 * A name that the server does not know, said back: an argument that a tool does not have, a tool or a prompt
 * that is not on the list, a resource at an address that is none of the server's. The library's own sentences
 * say such a name whole and as it was sent, whatever it holds and however long it is; the ones here say it as a
 * refusal says a text (`show`), and then what is there: the arguments that the tool takes and the tools that can
 * be called, as the list of the tools names them at that moment.
 */

/** Unknown arguments, five at the most. Keys of plain letters read as the library says them. */
const unknownKeysSaid: z.core.$ZodErrorMap = (issue) =>
  issue.code === 'unrecognized_keys' ? `Unrecognized key${issue.keys.length > 1 ? 's' : ''}: ${showSome(issue.keys)}` : undefined

/**
 * Has every refusal of unknown arguments say them so. The library keeps one such map for a process: it holds
 * for every tool, for an object inside a tool's arguments, and for the library's own reading of a request.
 */
export function sayUnknownKeysShort(): void {
  z.config({ customError: unknownKeysSaid })
}

type Handler = (request: unknown, extra: unknown) => unknown
type Register = (name: string, ...rest: unknown[]) => unknown

/** What the library hands back for a thing that was registered: it may be given another name later. */
interface Registered {
  update: (updates: Record<string, unknown>) => void
}

/** Has what a registered thing is called later (`update`) told to `known`, so that it is still one of ours. */
function followed(registered: unknown, key: string, known: (value: unknown) => void): unknown {
  const thing = registered as Registered
  const update = thing.update.bind(thing)
  thing.update = (updates) => {
    known(updates[key])
    update(updates)
  }
  return registered
}

/** What a request asks for: a tool's or a prompt's name, a resource's address. */
function asked(request: unknown, key: 'name' | 'uri'): unknown {
  return (request as { params: Record<string, unknown> }).params[key]
}

/** The answer to a tool that is not on the list: the tools that are. None is offered as a guess: a near name may be a tool that removes. */
function unknownTool(name: unknown, listed: readonly Listed[]): CallToolResult {
  const text = `There is no tool called ${show(name)}. The tools here: ${listed.map((tool) => tool.name).join(', ') || 'none'}.`
  return { content: [{ type: 'text', text }], isError: true }
}

/** How the library begins its refusal of a tool's arguments. */
const ARGUMENTS_REFUSED = `MCP error ${ErrorCode.InvalidParams}: Input validation error: `
/** The most lines of such a refusal that are said: the library says one for every argument it refuses. */
const REFUSAL_LINES = 5

/** What the list of the tools hands for one tool: its name, and its arguments as the keys of `properties`. */
interface Listed {
  name: string
  inputSchema: { properties?: Record<string, unknown> }
}

/** The lines of a refusal of a tool's arguments. No lines for any other answer. */
function refusalLines(answer: CallToolResult): string[] {
  const said = answer.content[0]
  return said?.type === 'text' && said.text.startsWith(ARGUMENTS_REFUSED) ? said.text.split('\n') : []
}

/** The first lines of a refusal, the rest counted. */
function inFewLines(lines: readonly string[]): string[] {
  if (lines.length <= REFUSAL_LINES) return [...lines]
  const first = lines.slice(0, REFUSAL_LINES)
  return [...first, `And ${lines.length - first.length} more. Correct these and send again.`]
}

const quoted = (name: string): string => `"${name}"`

/** The most letters of a key that is short: such a key is two edits away from many arguments by chance. */
const SHORT_KEY = 5
/** The most arguments that a question names. */
const MOST_MEANT = 3

/** Whether two texts are one edit apart at the most: a letter more, less or other, or two neighbours swapped. */
function oneEditApart(a: string, b: string): boolean {
  if (distance(a, b) <= 1) return true
  const [s, t] = [a.toLowerCase(), b.toLowerCase()]
  const at = [...s].findIndex((letter, i) => letter !== t[i])
  return s.length === t.length && at + 1 < s.length && `${s.slice(0, at)}${s[at + 1]}${s[at]}${s.slice(at + 2)}` === t
}

/**
 * The question after a key that a tool does not have: which of its arguments may have been meant. Nothing where
 * none is near. A key made of parts ("diagram_id", "diagramId") is asked for the arguments that its parts name,
 * in the order of the list. A short key is asked for the arguments one edit away alone, and a key longer than
 * a message says back is no misspelling of an argument: it is measured against none.
 */
function meant(key: string, taken: readonly string[]): string {
  if (key.length > LONGEST_SHOWN) return ''
  const parts = key.split(/[_-]|(?=[A-Z])/).map((part) => part.toLowerCase())
  const named = taken.filter((name) => parts.includes(name.toLowerCase())).slice(0, MOST_MEANT)
  if (named.length > 0) return ` Did you mean ${named.map(quoted).join(' or ')}?`
  return didYouMean(key, key.length <= SHORT_KEY ? taken.filter((name) => oneEditApart(key, name)) : taken)
}

/**
 * What a tool takes, for a call that named a key it does not have: the question for the first such key, then
 * every argument of the tool. Nothing for a call whose keys are all the tool's.
 */
function whatIsTaken(tool: Listed, sent: Record<string, unknown>): string[] {
  const properties = tool.inputSchema.properties ?? {}
  const stranger = Object.keys(sent).find((key) => !Object.hasOwn(properties, key))
  if (stranger === undefined) return []
  const taken = Object.keys(properties)
  return [`${meant(stranger, taken)} ${tool.name} takes: ${taken.map(quoted).join(', ')}.`.trimStart()]
}

/**
 * A handler of tool calls that says what is there after a call that failed. A tool that is off the list (taken
 * off it, or given another name) is answered as one that is not there. A refusal of arguments comes in few
 * lines, the last of them what the tool takes where the call named a key it does not have. `listed` is asked
 * for a failed call alone. Any other answer as it is.
 */
const sayingWhatIsThere =
  (handler: Handler, listed: (extra: unknown) => Promise<Listed[]>): Handler =>
  async (request, extra) => {
    const answer = (await handler(request, extra)) as CallToolResult
    if (answer.isError !== true) return answer
    const { name, arguments: sent = {} } = (request as { params: { name: string; arguments?: Record<string, unknown> } }).params
    const tools = await listed(extra)
    const tool = tools.find((one) => one.name === name)
    if (tool === undefined) return unknownTool(name, tools)
    const lines = refusalLines(answer)
    return lines.length === 0 ? answer : { ...answer, content: [{ type: 'text', text: [...inFewLines(lines), ...whatIsTaken(tool, sent)].join('\n') }] }
  }

/** An address under another scheme of the declaration, as the address under the scheme that is written; anything else as it is. */
function underTheWrittenScheme(address: unknown): unknown {
  if (typeof address !== 'string') return address
  const other = TECH.mcpKey.read.find((key) => key !== TECH.mcpKey.written && address.startsWith(`${key}://`))
  return other === undefined ? address : `${TECH.mcpKey.written}${address.slice(other.length)}`
}

/**
 * Has a resource read under every scheme of the declaration: the library's reader of a resource is handed the
 * request with its address under the scheme that is written, so an address that an agent kept from another day
 * is the same resource. It comes before `sayUnknownNamesShort`, so that an address is turned before it is asked
 * whether it is one of the server's.
 */
export function readEveryScheme(server: McpServer): void {
  const set = server.server.setRequestHandler.bind(server.server) as (schema: unknown, handler: Handler) => void
  const turned = (request: unknown): unknown => {
    const { params } = request as { params: Record<string, unknown> }
    return { ...(request as object), params: { ...params, uri: underTheWrittenScheme(params.uri) } }
  }
  server.server.setRequestHandler = ((schema: unknown, handler: Handler) => {
    set(schema, schema === ReadResourceRequestSchema ? (request, extra) => handler(turned(request), extra) : handler)
  }) as McpServer['server']['setRequestHandler']
}

/**
 * Has a call of a tool, a prompt or a resource that was never registered answered here. The library sets its
 * handler of each kind when the first of the kind is registered, so this comes before any; from then on that
 * handler is asked by a name of ours alone, and answers as it always did, but for a call of a tool that failed
 * (`sayingWhatIsThere`). What a tool takes and which tools there are is read from the library's own handler of
 * the list of the tools, so a tool that is registered in any file, changed, taken off the list or given another
 * name later is said as the list says it. A tool, a prompt and a resource come by `registerTool`,
 * `registerPrompt` and `registerResource` alone: one made the library's older way (`server.tool(...)`) is not
 * known here and is answered as unknown.
 */
export function sayUnknownNamesShort(server: McpServer): void {
  const tools = new Set<string>()
  const prompts = new Set<string>()
  const addresses = new Set<string>()
  const templates: ResourceTemplate[] = []
  const named =
    (names: Set<string>) =>
    (name: unknown): void => {
      if (typeof name === 'string') names.add(name)
    }
  const placed = (at: unknown): void => {
    if (typeof at === 'string') addresses.add(at)
    if (at instanceof ResourceTemplate) templates.push(at)
  }
  /** Whether an address is one of ours, read as the library reads it. A text that is no address is none. */
  const ourAddress = (written: unknown): boolean => {
    try {
      const address = new URL(String(written)).toString()
      return addresses.has(address) || templates.some((template) => template.uriTemplate.match(address) !== null)
    } catch {
      // No address at all, or one longer than a template is matched against.
      return false
    }
  }

  const registerTool = server.registerTool.bind(server) as Register
  server.registerTool = ((name: string, ...rest: unknown[]) => {
    tools.add(name)
    return followed(registerTool(name, ...rest), 'name', named(tools))
  }) as McpServer['registerTool']
  const registerPrompt = server.registerPrompt.bind(server) as Register
  server.registerPrompt = ((name: string, ...rest: unknown[]) => {
    prompts.add(name)
    return followed(registerPrompt(name, ...rest), 'name', named(prompts))
  }) as McpServer['registerPrompt']
  const registerResource = server.registerResource.bind(server) as Register
  server.registerResource = ((name: string, at: string | ResourceTemplate, ...rest: unknown[]) => {
    placed(at)
    return followed(registerResource(name, at, ...rest), typeof at === 'string' ? 'uri' : 'template', placed)
  }) as McpServer['registerResource']

  const refused = (sentence: string): never => {
    throw new McpError(ErrorCode.InvalidParams, sentence)
  }
  /** The library's handler of the list of the tools: it sets it with its handler of calls, before any call. */
  let list: Handler = () => ({ tools: [] })
  /** The tools as the list of the tools hands them at this moment. */
  const listed = async (extra: unknown): Promise<Listed[]> => ((await list({ method: 'tools/list' }, extra)) as { tools: Listed[] }).tools
  const answered: ReadonlyArray<{ schema: unknown; ours: (request: unknown) => boolean; unknown: (request: unknown, extra: unknown) => unknown }> = [
    { schema: CallToolRequestSchema, ours: (request) => tools.has(asked(request, 'name') as string), unknown: async (request, extra) => unknownTool(asked(request, 'name'), await listed(extra)) },
    { schema: GetPromptRequestSchema, ours: (request) => prompts.has(asked(request, 'name') as string), unknown: (request) => refused(`There is no prompt called ${show(asked(request, 'name'))}.`) },
    { schema: ReadResourceRequestSchema, ours: (request) => ourAddress(asked(request, 'uri')), unknown: (request) => refused(`There is no resource at ${show(asked(request, 'uri'))}.`) },
  ]
  const set = server.server.setRequestHandler.bind(server.server) as (schema: unknown, handler: Handler) => void
  server.server.setRequestHandler = ((schema: unknown, handler: Handler) => {
    if (schema === ListToolsRequestSchema) list = handler
    const kind = answered.find((one) => one.schema === schema)
    const known = schema === CallToolRequestSchema ? sayingWhatIsThere(handler, listed) : handler
    set(schema, kind ? (request, extra) => (kind.ours(request) ? known(request, extra) : kind.unknown(request, extra)) : handler)
  }) as McpServer['server']['setRequestHandler']
}
