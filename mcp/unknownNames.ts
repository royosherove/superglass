import { ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { CallToolRequestSchema, ErrorCode, GetPromptRequestSchema, McpError, ReadResourceRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { show, showSome } from '../src/api/fields'
import { TECH } from '../src/name.mjs'

/**
 * A name that the server does not know, said back: an argument that a tool does not have, a tool or a prompt
 * that is not on the list, a resource at an address that is none of the server's. The library's own sentences
 * say such a name whole and as it was sent, whatever it holds and however long it is; the ones here say it as a
 * refusal says a text (`show`).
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

function unknownTool(name: unknown): CallToolResult {
  return { content: [{ type: 'text', text: `There is no tool called ${show(name)}.` }], isError: true }
}

/** How the library begins its refusal of a tool's arguments. */
const ARGUMENTS_REFUSED = `MCP error ${ErrorCode.InvalidParams}: Input validation error: `
/** The most lines of such a refusal that are said: the library says one for every argument it refuses. */
const REFUSAL_LINES = 5

/** A refusal of a tool's arguments in its first lines, the rest counted. Any other answer as it is. */
function refusalInFewLines(answer: CallToolResult): CallToolResult {
  const said = answer.isError === true ? answer.content[0] : undefined
  if (said?.type !== 'text' || !said.text.startsWith(ARGUMENTS_REFUSED)) return answer
  const lines = said.text.split('\n')
  if (lines.length <= REFUSAL_LINES) return answer
  const first = lines.slice(0, REFUSAL_LINES)
  return { ...answer, content: [{ ...said, text: [...first, `And ${lines.length - first.length} more. Correct these and send again.`].join('\n') }] }
}

/** A handler of tool calls whose refusal of arguments comes in few lines. */
const refusingInFewLines =
  (handler: Handler): Handler =>
  async (request, extra) =>
    refusalInFewLines((await handler(request, extra)) as CallToolResult)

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
 * handler is asked by a name of ours alone, and answers as it always did, but for a tool's refusal of arguments
 * in many lines (`refusalInFewLines`): for one that was taken off the list too. A tool, a prompt and a resource come by `registerTool`, `registerPrompt` and `registerResource` alone:
 * one made the library's older way (`server.tool(...)`) is not known here and is answered as unknown.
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
  const answered: ReadonlyArray<{ schema: unknown; ours: (request: unknown) => boolean; unknown: (request: unknown) => unknown }> = [
    { schema: CallToolRequestSchema, ours: (request) => tools.has(asked(request, 'name') as string), unknown: (request) => unknownTool(asked(request, 'name')) },
    { schema: GetPromptRequestSchema, ours: (request) => prompts.has(asked(request, 'name') as string), unknown: (request) => refused(`There is no prompt called ${show(asked(request, 'name'))}.`) },
    { schema: ReadResourceRequestSchema, ours: (request) => ourAddress(asked(request, 'uri')), unknown: (request) => refused(`There is no resource at ${show(asked(request, 'uri'))}.`) },
  ]
  const set = server.server.setRequestHandler.bind(server.server) as (schema: unknown, handler: Handler) => void
  server.server.setRequestHandler = ((schema: unknown, handler: Handler) => {
    const kind = answered.find((one) => one.schema === schema)
    const known = schema === CallToolRequestSchema ? refusingInFewLines(handler) : handler
    set(schema, kind ? (request, extra) => (kind.ours(request) ? known(request, extra) : kind.unknown(request)) : handler)
  }) as McpServer['server']['setRequestHandler']
}
