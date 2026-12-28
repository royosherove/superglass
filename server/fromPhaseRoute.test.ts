import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RunningServer } from './app'
import { startServer } from './app'

/**
 * "fromPhase" of updateShape by the route of the server: the operation writes the word of the phase and says so,
 * a dry run says the same and writes nothing, and a field that does not go with it is refused with the file as it was.
 */

let root: string
let running: RunningServer
const json = { 'content-type': 'application/json' }
const START = [
  { op: 'setPhase', name: 'Spring' }, { op: 'setPhase', name: 'Summer' },
  { op: 'addShape', id: 'press', label: 'Press', kind: 'box', position: { x: 0, z: 0 } }, { op: 'addShape', id: 'field', label: 'Field', kind: 'zone', position: { x: 0, z: 900 } },
]
const FROM_SUMMER = [{ op: 'updateShape', shape: 'Press', fromPhase: 'Summer', label: 'Still', position: { x: 60 }, size: { width: 300 }, kind: 'ellipse' }]
const REFUSED = [{ op: 'updateShape', shape: 'Press', fromPhase: 'Summer', style: { fill: 'teal' }, label: 'Still' }]
const SAID = 'The kind, size, name and place of "Still" (press) count from p2 “Summer” on. Earlier phases keep the shape as it was.'
const LATER = [{ from: 'p2', kind: 'ellipse', position: { x: 60, z: 0 }, label: 'Still', size: { width: 300 } }]

const post = async (where: string, body: unknown): Promise<{ status: number; text: string }> => {
  const response = await fetch(`${running.url}${where}`, { method: 'POST', headers: json, body: JSON.stringify(body) })
  return { status: response.status, text: await response.text() }
}
const fileOf = (id: string): Promise<Buffer> => readFile(path.join(root, 'workspace', `${id}.superglass.json`))
const pressOf = async (id: string): Promise<Record<string, unknown>> => (JSON.parse((await fileOf(id)).toString('utf8')) as { nodes: Record<string, Record<string, unknown>> }).nodes.press

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'from-phase-route-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a change from a phase on by the route of the server', () => {
  it('is said by a dry run, which writes nothing, and then written', async () => {
    const made = await post('/api/diagrams', { name: 'Orchard', id: 'orchard', ops: START })
    expect(made.status, made.text).toBe(201)
    const [before, was] = [await fileOf('orchard'), await pressOf('orchard')]
    const dry = await post('/api/diagrams/orchard/ops', { ops: FROM_SUMMER, dryRun: true })
    expect(dry.status, dry.text).toBe(200)
    expect((JSON.parse(dry.text) as { results: Array<{ say: string }> }).results[0].say).toBe(SAID)
    expect((await fileOf('orchard')).equals(before)).toBe(true)
    const done = await post('/api/diagrams/orchard/ops', { ops: FROM_SUMMER })
    expect((JSON.parse(done.text) as { results: Array<{ say: string }> }).results[0].say).toBe(SAID)
    expect(await pressOf('orchard')).toEqual({ ...was, later: LATER })
  })

  it('a field that counts in every phase is refused with 400, and the file stays the same bytes', async () => {
    const before = await fileOf('orchard')
    const refused = await post('/api/diagrams/orchard/ops', { ops: REFUSED })
    expect(refused.status).toBe(400)
    expect((JSON.parse(refused.text) as { error: string }).error).toContain('"style" counts in every phase: send "style" in an operation without "fromPhase".')
    expect((await fileOf('orchard')).equals(before)).toBe(true)
  })
})
