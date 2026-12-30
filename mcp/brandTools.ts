import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import type { ArchClient } from '../cli/client'
import { ServerOlder } from '../cli/client'
import type { BrandRemoved, BrandSaved, BrandShown, BrandsListed } from '../server/brandDoor'
import { isRecord } from '../src/api/fields'
import { BRAND_FORMAT, BRAND_LIMITS, BRAND_VERSION } from '../src/look/brandRead'
import type { Backend } from './backend'

/**
 * The brands of the workspace through the tools: `get_catalogue` lists them and shows one (`brandsText`), and
 * `save_brand` keeps one or removes it. Each asks the server's routes under `/api/brands` and answers their words.
 */

/** One question to the routes of the brands: its answer, or its refusal in the words of the server. */
async function asked<T>(client: ArchClient, method: string, address: string, body?: unknown): Promise<T> {
  const { status, body: answer } = await client.request(method, address, body)
  if (status >= 200 && status < 300) return answer as T
  const said = isRecord(answer) && typeof answer.error === 'string' ? answer.error : `The server answered with ${status}.`
  // A server that knows no brands says that there is no such address.
  if (status === 404 && !/^There is no (brand|diagram) /.test(said)) throw new ServerOlder(client.url, '"brand"')
  throw new Error(said)
}

const at = (id: string): string => `/api/brands/${encodeURIComponent(id)}`

/** Every brand of the workspace, a line each; with an id that brand, as JSON. */
export async function brandsText(client: ArchClient, id?: string): Promise<string> {
  return (await (id === undefined ? asked<BrandsListed>(client, 'GET', '/api/brands') : asked<BrandShown>(client, 'GET', at(id)))).text
}

/** What the keys of `get_catalogue` and `create_diagram` say of brands. */
export const BRANDS = Object.freeze({
  list: 'true lists the brands that this workspace keeps: each id with its name, its colours and its rules. Give nothing else with it.',
  one: 'One brand of the workspace by its id, as JSON, as its file has it. Give nothing else with it.',
  alone: (other: string): string => `"brand" gives one brand and "brands" lists them: ${other === 'brand' ? 'give one of the two' : `leave "${other}" out`}.`,
  onNew: 'The id of a brand of the workspace (get_catalogue {"brands": true}): laid on the new diagram when everything is drawn. It goes with every way to make one.',
})

/** Runs `action` on the diagram that an argument names, by id or by name. */
type OnDiagram = <T>(written: string, action: (client: ArchClient, id: string) => Promise<T>) => Promise<T>

export function registerBrandTools(server: McpServer, backend: Backend, onDiagram: OnDiagram): void {
  server.registerTool(
    'save_brand',
    {
      title: 'Keep a brand',
      description:
        'Keep the look of a company in the workspace, under an id, so that several diagrams wear the same: colours, lines, corners, background, and rules that say which shapes wear them. ' +
        'The short way: make ONE diagram look right, look at it in 2D and in 3D, then save_brand with "from": its id. The answer says what was taken and what was left. ' +
        'Then lay it on each diagram with apply_ops [{ "op": "setSettings", "brand": "<id>" }], or make a diagram in it with create_diagram and "brand". ' +
        'The parts of a brand: get_catalogue with "operation": "setSettings". The answer says every fault at once.',
      inputSchema: z.strictObject({
        id: z.string().min(1).max(200).describe('The id to keep it under, such as "crumb": lower-case letters, digits, "-" and "_".'),
        brand: z.looseObject({}).optional().describe(`The whole brand: { "format": "${BRAND_FORMAT}", "version": ${BRAND_VERSION}, "name": "...", "settings", "shapes", "connectors", "layers" }.`),
        from: z.string().min(1).max(4000).optional().describe('A diagram that looks right, by its id or name: the brand is taken out of it. Give this or "brand".'),
        name: z.string().min(1).max(BRAND_LIMITS.name).optional().describe('With "from": what the brand is called. Default: the name of the diagram.'),
        logo: z.string().min(1).max(BRAND_LIMITS.bytes).optional().describe('With "from": the logo of the brand, as SVG text. A shape takes it with "artSvg": "brand:logo". In "brand" it is "pictures": { "logo": "<svg …>" }.'),
        replace: z.boolean().optional().describe('true puts it in the place of a brand that has this id, with no undo; without it that brand stays and the call is refused. The answer names the diagrams that wear the earlier one: lay it on each again.'),
        remove: z.boolean().optional().describe('true removes the brand of this id for good, instead of keeping one: only when the user asked for it. Diagrams that wear it keep their look. Give nothing but "id" with it.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, brand, from, name, logo, replace, remove }): Promise<CallToolResult> => {
      if (remove && [brand, from, name, logo, replace].some((other) => other !== undefined)) throw new Error('"remove": true goes with "id" and nothing else.')
      if (!remove && (brand === undefined) === (from === undefined)) throw new Error('Give one of the two: "from", a diagram to take the brand from, or "brand", the whole brand as an object.')
      if (name !== undefined && from === undefined) throw new Error('"name" goes with "from": a brand that is sent says its own name.')
      if (logo !== undefined && from === undefined) throw new Error('"logo" goes with "from": a brand that is sent has it in "pictures".')
      const keep = async (client: ArchClient, body: unknown): Promise<string> => {
        const { text, warnings } = await asked<BrandSaved>(client, 'PUT', `${at(id)}${replace ? '?replace=true' : ''}`, body)
        return [text, ...(warnings.length > 0 ? ['', 'Warnings:', ...warnings.map((warning) => `- ${warning}`)] : [])].join('\n')
      }
      const said =
        from === undefined
          ? await backend.call(async (client) => (remove ? (await asked<BrandRemoved>(client, 'DELETE', at(id))).text : keep(client, brand)))
          : await onDiagram(from, async (client, diagram) => {
              // Asked first, so that a name that is no diagram's is said as every tool says it.
              await client.get(diagram)
              return keep(client, { from: diagram, ...(name !== undefined && { name }), ...(logo !== undefined && { logo }) })
            })
      return { content: [{ type: 'text', text: said }] }
    },
  )
}
