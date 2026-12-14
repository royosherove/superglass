import type { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js'
import { showSome } from '../src/api/fields'

/**
 * The MCP server as the app's own chat is handed it (`--chat <names>`). An agent outside the app cannot see
 * the page, so the tools tell it to read first, to check afterwards and to look at a picture; the chat's agent
 * is told on every message what is on the stage, and a person watches it work. So for the chat the server
 * offers only the tools named, sends no instructions of its own (the chat's standing instructions are its one
 * text), and says nothing in a description that orders work nobody asked for or names a tool that is not offered.
 */

/** One sentence of a tool's description that is not for the chat, and what stands in its place (nothing: it is struck). */
export interface ChatEdit {
  tool: string
  sentence: string
  instead: string
}

export const CHAT_EDITS: readonly ChatEdit[] = [
  // Orders to read, to check or to look.
  { tool: 'get_diagram', sentence: 'Read the outline before changing a diagram you did not just make. ', instead: '' },
  { tool: 'add_shapes', sentence: ' Look at it with screenshot_diagram in "3d".', instead: '' },
  { tool: 'layout_diagram', sentence: ' and look with screenshot_diagram', instead: '' },
  { tool: 'check_diagram', sentence: ' Use it after layout_diagram and after moving things by hand, until it finds nothing.', instead: '' },
  { tool: 'screenshot_diagram', sentence: 'Use it after every round of changes. ', instead: '' },
  { tool: 'get_factory', sentence: 'Read it before changing how a factory behaves and before running a scenario. ', instead: '' },
  { tool: 'run_scenario', sentence: ', and after every change to see what the change did', instead: '' },
  // The chat's instructions ask for one batch: these two send it to apply_ops, where an agent outside is sent to add_shapes and connect_shapes first.
  { tool: 'create_diagram', sentence: 'Then add to it with add_shapes and connect_shapes.', instead: 'Then add to it with apply_ops.' },
  {
    tool: 'apply_ops',
    sentence:
      'Change a diagram with a batch of operations: the general tool, for everything add_shapes and connect_shapes do not cover (updating, moving, removing, layers, settings, sub-diagrams, saved views, movies) and for doing many things in one step.',
    instead: 'Change a diagram with a batch of operations: adding, connecting, updating, moving, removing, layers, settings, sub-diagrams, saved views, movies, and many things in one step.',
  },
]

/** A tool's description as the chat reads it. */
function chatDescription(tool: string, description: string | undefined): string | undefined {
  return CHAT_EDITS.filter((edit) => edit.tool === tool).reduce((text, edit) => text?.replace(edit.sentence, edit.instead), description)
}

/** `registerTool` as this file needs it: the name and the description are read, everything else is passed on as it came. */
type Register = (name: string, config: { description?: string }, handler: unknown) => RegisteredTool

/** What `--chat` asked of each server, and the tools the server has registered since. */
const chats = new WeakMap<McpServer, { asked: readonly string[]; there: string[] }>()

/**
 * Makes a server the chat's, before its tools are registered: from here on a tool is kept only when `names`
 * has it, with its description as the chat reads it. `names` left out: the server stays as it is, for an agent outside.
 */
export function forChat(server: McpServer, names: readonly string[] | undefined): void {
  if (names === undefined) return
  const there: string[] = []
  chats.set(server, { asked: names, there })
  const register = server.registerTool.bind(server) as unknown as Register
  const registerForChat: Register = (name, config, handler) => {
    there.push(name)
    const tool = register(name, { ...config, description: chatDescription(name, config.description) }, handler)
    // The server's own code gets back what it registered; a tool the chat is not offered is taken off the list at once.
    if (!names.includes(name)) tool.remove()
    return tool
  }
  server.registerTool = registerForChat as unknown as McpServer['registerTool']
}

/** Refuses, once a chat's server has its tools, a name `--chat` gave that is no tool of it. */
export function refuseUnknownTools(server: McpServer): void {
  const chat = chats.get(server)
  const unknown = chat?.asked.filter((name) => !chat.there.includes(name)) ?? []
  if (chat && unknown.length > 0) throw new Error(`--chat names ${showSome(unknown)}: no tool of this server is called that. The tools there are: ${chat.there.join(', ')}.`)
}

/** The fields of `set_scenario` that change one part of a scenario and leave the rest as it is. */
const PARTS = ['addStep', 'setStep', 'removeSteps', 'addWhatIf', 'removeWhatIf'] as const

export function changesPart(fields: Record<string, unknown>): boolean {
  return PARTS.some((part) => fields[part] !== undefined)
}

/**
 * `set_scenario`'s answer to the chat after a call that changed a part: what was made (`head`), and every
 * warning, among them what the scenario says can no longer happen. Not the whole scenario again, which the
 * next message's context block carries, and no order to run it.
 */
export function partAnswer(head: readonly string[], warnings: readonly string[]): string {
  return [...head, ...(warnings.length > 0 ? ['Warnings:', ...warnings.map((warning) => `- ${warning}`)] : [])].join('\n').trimEnd()
}
