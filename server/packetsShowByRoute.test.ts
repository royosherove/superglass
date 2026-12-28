import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PACKETS_SHOW } from '../src/api/packetsShow'
import { startServer } from './app'
import type { RunningServer } from './app'
import { diagramFile } from './workspace'

/** The route that takes operations answers what a batch says of where packets show: a server with no agents on a free port. */

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'packets-by-route-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, agents: false })
  await running.workspace.create({ id: 'mill', name: 'Mill', ops: [{ op: 'addShape', id: 'wheel', label: 'Wheel' }, { op: 'addShape', id: 'stone', label: 'Stone' }, { op: 'connect', id: 'axle', from: 'wheel', to: 'stone' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function send(body: object): Promise<{ status: number; warnings: string[] }> {
  const response = await fetch(`${running.url}/api/diagrams/mill/ops`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'mcp' }, body: JSON.stringify(body) })
  const { warnings } = (await response.json()) as { warnings: string[] }
  return { status: response.status, warnings }
}

const bytes = (): Promise<string> => readFile(diagramFile(path.join(root, 'workspace'), 'mill'), 'utf8')

describe('the route of operations, where packets show', () => {
  it('answers it once among the warnings, in a dry run too, which writes nothing', async () => {
    const ops = [{ op: 'updateConnector', connector: 'axle', flow: { size: 9 } }, { op: 'updateShape', shape: 'wheel', flow: { rate: 2 } }]
    const before = await bytes()
    expect(await send({ ops, dryRun: true })).toEqual({ status: 200, warnings: [PACKETS_SHOW] })
    expect(await bytes()).toBe(before)
    expect(await send({ ops })).toEqual({ status: 200, warnings: [PACKETS_SHOW] })
  })

  it('answers nothing of it for a batch that sets no word of the data flow', async () => {
    expect(await send({ ops: [{ op: 'updateConnector', connector: 'axle', label: 'turns' }] })).toEqual({ status: 200, warnings: [] })
  })
})
