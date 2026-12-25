import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lookAtPackSets } from '../src/extend/icons/packSetsHere'
import { PACK_FILE } from '../src/extend/packs/manifest'
import { startServer } from './app'
import { holdPackSetsOf, PACKS_FOLDER } from './packs'
import { diagramFile } from './workspace'

/**
 * A server on a workspace whose pack brings a shape with a picture of its own: a batch that places the shape by
 * its id says once, in its warnings, that it stands as its outline. Real files, read by the app's own reader.
 */

const ONE = '1 shape of an installed pack has a picture of its own in its pack and stands as its outline, with the size, the colours, the label and the data flow of the pack: an operation lays no picture of a pack. A person who adds the shape in the app gets its picture.'
const TWO = '2 shapes of installed packs have a picture of their own in their pack and stand as their outline, with the size, the colours, the label and the data flow of the pack: an operation lays no picture of a pack. A person who adds such a shape in the app gets its picture.'

/** The files of the made-up pack "ropery": a capstan with a picture beside its file, and a hawser with none. */
const ROPERY: Record<string, string> = {
  [`ropery/${PACK_FILE}`]: JSON.stringify({ format: 'superglass-pack', version: 1, name: 'The ropery', about: 'Made up for a row.', brings: { shapes: { contract: 1 } } }),
  'ropery/shapes/capstan.json': JSON.stringify({ name: 'Capstan', hint: 'Winds the cable in', group: 'Work and code', kind: 'cylinder' }),
  'ropery/shapes/capstan.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="#5a4632"/></svg>',
  'ropery/shapes/hawser.json': JSON.stringify({ name: 'Hawser', hint: 'Holds the ship to the quay', group: 'Work and code', kind: 'box' }),
}
const [CAPSTAN, HAWSER] = ['x-ropery.capstan', 'x-ropery.hawser']

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-outline-door-'))
})

afterAll(async () => {
  // The look of the row is of a folder that goes now: the next look of this process hands nothing of it.
  holdPackSetsOf(path.join(root, 'nowhere'))
  lookAtPackSets()
  await rm(root, { recursive: true, force: true })
})

interface Answer {
  status: number
  body: { warnings?: string[]; document?: { nodes: Record<string, { concept?: string; kind: string; artSvg?: string }> } }
}

describe('a server on a workspace whose pack brings a shape with a picture of its own', () => {
  it('says once in the warnings of a batch, of a batch that is only tried and of a new drawing made with operations that such shapes stand as their outline, and nothing where the batch places none', async () => {
    const dir = path.join(root, 'cablehouse')
    for (const [file, text] of Object.entries(ROPERY)) {
      await mkdir(path.dirname(path.join(dir, PACKS_FOLDER, file)), { recursive: true })
      await writeFile(path.join(dir, PACKS_FOLDER, file), text)
    }
    const appDir = path.join(root, 'cablehouse-app')
    await mkdir(appDir, { recursive: true })
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
    const running = await startServer({ dir, port: 0, appDir, agents: false })
    const ask = async (method: string, pathname: string, body?: unknown): Promise<Answer> => {
      const response = await fetch(running.url + pathname, { method, headers: { 'X-Superglass-Client': 'mcp', ...(body !== undefined && { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
      return { status: response.status, body: JSON.parse(await response.text()) as Answer['body'] }
    }
    const ofPacks = (answer: Answer): string[] => (answer.body.warnings ?? []).filter((warning) => warning.includes('installed pack'))
    try {
      expect(new URL(running.url).hostname).toBe('127.0.0.1')
      const made = await ask('POST', '/api/diagrams', { id: 'deck', name: 'Deck', ops: [{ op: 'addShape', concept: CAPSTAN }] })
      expect([made.status, ofPacks(made)]).toEqual([201, [ONE]])
      const tried = await ask('POST', '/api/diagrams/deck/ops?dryRun=1', { ops: [{ op: 'addShape', concept: CAPSTAN, label: 'Tried' }] })
      expect([tried.status, ofPacks(tried)]).toEqual([200, [ONE]])
      const batch = await ask('POST', '/api/diagrams/deck/ops', { ops: [{ op: 'addShape', concept: CAPSTAN, label: 'Fore' }, { op: 'addShape', concept: CAPSTAN, label: 'Aft' }, { op: 'addShape', concept: HAWSER }] })
      expect([batch.status, ofPacks(batch)]).toEqual([200, [TWO]])
      const plain = await ask('POST', '/api/diagrams/deck/ops', { ops: [{ op: 'addShape', concept: HAWSER, label: 'Spring line' }, { op: 'connect', from: 'Fore', to: 'Aft' }] })
      expect([plain.status, plain.body.warnings]).toEqual([200, []])
      const { document } = (await ask('GET', '/api/diagrams/deck')).body
      expect(Object.values(document?.nodes ?? {}).map(({ concept, kind, artSvg }) => [concept, kind, artSvg])).toEqual([[CAPSTAN, 'cylinder', undefined], [CAPSTAN, 'cylinder', undefined], [CAPSTAN, 'cylinder', undefined], [HAWSER, 'box', undefined], [HAWSER, 'box', undefined]])
      expect(await readFile(diagramFile(dir, 'deck'), 'utf8')).not.toContain('<svg')
    } finally {
      await running.close()
    }
  })
})
