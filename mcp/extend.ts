import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { ArchClient } from '../cli/client'
import { diagramIdOn, extensionsOn } from '../cli/commands/extend'
import { AGENT_LABEL } from '../src/api/agentLabel.mjs'
import { getExtensions, notMadeByTools, removeExtension, setExtension, tryOutExtension } from '../src/api/extensions'
import type { ExtensionsPort, Said } from '../src/api/extensions'
import { quotedName } from '../src/api/traces'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { EXTENSION_FORMAT } from '../src/extend/format'
import type { Backend } from './backend'

/**
 * The four tools an agent extends the app with: what can be added and each kind's contract, a try that keeps
 * nothing, an offer (or a change, or a switch), and taking one out.
 *
 * An extension is data that the app reads, never a program. NO TOOL ADDS ONE FOR THE PERSON: what `set_extension`
 * sends is kept as offered, and the button on its card in the app is the person's. These tools always ask under
 * the agent's label, whoever started the MCP server, and the server refuses that label to accept.
 *
 * Every word an answer says is made in `src/api/extensions.ts`, as the command line's are.
 */

const extensionId = z.string().min(1).max(200).describe('The id of an extension: "x-" and then lower-case letters, digits and hyphens, such as "x-costs". get_extensions lists them.')

const extensionObject = z
  .looseObject({})
  .describe(`The whole extension, as the kind's contract says: { "format": "${EXTENSION_FORMAT}", "version": 1, "id": "x-...", "kind", "contract", "name" (24 characters at most), "about" (one sentence), "content" }.`)

/** A refusal is the tool's failure, in the sentences the shelf and the door say. */
function answer(said: Said): CallToolResult {
  if (!said.ok) throw new Error(said.text)
  return { content: [{ type: 'text', text: said.text }] }
}

/** The shelf of the server a client talks to, asked as an agent whatever label that client has. */
function asAgent(client: ArchClient): ExtensionsPort {
  return extensionsOn(new ArchClient(client.url, AGENT_LABEL))
}

/** A view that was added as a tool's sentence names it: its name, in quotes; its id where the shelf does not have it. */
export async function addedViewNamed(client: ArchClient, id: string): Promise<string> {
  const kept = await asAgent(client).read(id)
  return 'ok' in kept ? id : quotedName(kept.name)
}

export function registerExtensionTools(server: McpServer, backend: Backend): void {
  registerBuiltInKinds()
  const onShelf = (action: (port: ExtensionsPort, client: ArchClient) => Promise<Said>): Promise<CallToolResult> =>
    backend.call(async (client) => answer(await action(asAgent(client), client)))

  server.registerTool(
    'get_extensions',
    {
      title: 'What can be added to the app',
      description:
        `Read what the app itself can be extended with. With nothing: the kinds that can be added (each with the sentence a person would say for one), what is built in, what is added and what is offered; the list ends with what no tool makes (${notMadeByTools().map((row) => row.name.toLowerCase()).join(', ')}) and where its steps are. With "kind": that kind's contract in full, with an example; read it before you write an extension. With "id": one extension as it is kept, as JSON.`,
      inputSchema: z.strictObject({
        kind: z.string().min(1).max(40).optional().describe('A kind, such as "view": answers its contract in full with an example.'),
        id: extensionId.optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ kind, id }) => onShelf((port) => getExtensions(port, { kind, id }, 'tool')),
  )

  server.registerTool(
    'try_extension',
    {
      title: 'Try an extension',
      description:
        'Check an extension you wrote, and keep nothing. Answers "It passes." and, with "diagram", what it would show on that diagram\'s run, as text; or every fault at once, each in a sentence that names the field and what is allowed. Mend what the sentences say and try again until it passes and shows what was asked.',
      inputSchema: z.strictObject({
        extension: extensionObject,
        diagram: z.string().min(1).max(200).optional().describe('A diagram to read what the extension would show there: its id or its name.'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ extension, diagram }) => onShelf(async (port, client) => tryOutExtension(port, extension, diagram === undefined ? undefined : await diagramIdOn(client, diagram))),
  )

  server.registerTool(
    'set_extension',
    {
      title: 'Offer, change or switch an extension',
      description:
        'With "extension": offer a new extension, or change one that is there (the same "id"). A new one is kept as OFFERED and shows nowhere: the person sees a card in the app and adds it with its button, which no tool can press; tell them so. A change to one the person already added shows at once, and they can put it back. With "id" and "on": switch one on or off. Try it first (try_extension).',
      inputSchema: z.strictObject({
        extension: extensionObject.optional(),
        id: extensionId.optional(),
        on: z.boolean().optional().describe('With "id": true switches it on, false switches it off.'),
        merge: z.boolean().optional().describe('With "extension", where the kind can: lay what is sent over what is kept, in place of replacing it.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ extension, id, on, merge }) => onShelf((port) => setExtension(port, { extension, id, on, merge }, 'tool')),
  )

  server.registerTool(
    'remove_extension',
    {
      title: 'Take out an extension',
      description: 'Take an extension out of the app, whether it was added or only offered. The person can put it back in File, Extensions. What is built in cannot be taken out.',
      inputSchema: z.strictObject({ id: extensionId }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async ({ id }) => onShelf((port) => removeExtension(port, id)),
  )
}
