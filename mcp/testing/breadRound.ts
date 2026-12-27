import { readdir } from 'node:fs/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { Backend } from '../backend'
import { createMcpServer } from '../server'

/**
 * For the rows that ask export_diagram for a file at a path: a bakery's round as the drawing, the tool on a
 * workspace folder of the row's own, and what the tool answered, part by part.
 */

export interface Answer {
  isError: boolean
  blocks: string[]
}

/** Asks export_diagram for the round, with a format and what else the row names. */
export type Asks = (asked: Record<string, unknown>) => Promise<Answer>

const shape = (id: string, concept: string, label: string, x: number, z: number, facts?: Readonly<Record<string, string>>): object => ({ op: 'addShape', id, concept, label, position: { x, z }, ...(facts ? { factory: { facts } } : {}) })

/** A bakery's round: a card, two stations and a slot, so that every kind of export has something to say. */
const ROUND: readonly object[] = [
  shape('card', 'abstract-definition', 'Bread round', 0, -300),
  shape('dough', 'abstract-station-intake', 'Dough in', 0, 0),
  shape('oven', 'abstract-station-build', 'Oven', 300, 0),
  shape('crates', 'abstract-slot', 'Crates', 0, 300, { is: 'relational-db' }),
  { op: 'connect', from: 'dough', to: 'oven' },
]

/** The three kinds of text that are no Markdown, as the tool is asked for each. */
export const KINDS: readonly Record<string, unknown>[] = [{ format: 'svg' }, { format: 'json' }, { format: 'yaml', what: 'definition' }]

/** The tool on a workspace folder, as the SDK's own client asks it; the round is drawn in the folder once. */
export async function toolOn(dir: string, { drawsTheRound }: { drawsTheRound: boolean }): Promise<{ asks: Asks; backend: Backend; close: () => Promise<void> }> {
  const backend = new Backend({ dir, port: 0, env: {} })
  const server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'bread-round-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  if (drawsTheRound) {
    const made = (await client.callTool({ name: 'create_diagram', arguments: { name: 'Bread round', ops: ROUND } })) as { isError?: boolean }
    if (made.isError === true) throw new Error('The round was not drawn.')
  }
  const asks: Asks = async (asked) => {
    const result = (await client.callTool({ name: 'export_diagram', arguments: { id: 'bread-round', ...asked } })) as { isError?: boolean; content: Array<{ text?: string }> }
    return { isError: result.isError === true, blocks: result.content.map((block) => block.text ?? '') }
  }
  const close = async (): Promise<void> => {
    await client.close()
    await server.close()
    await backend.close()
  }
  return { asks, backend, close }
}

/** Every name under a folder, sorted. */
export const listed = async (folder: string): Promise<string[]> => (await readdir(folder, { recursive: true })).sort()
