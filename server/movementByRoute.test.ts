import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PIER, ROPE_MARCHES, ROPE_STANDS, ropeAnswer, roped, ropeRefusal } from '../src/api/testing/movementAtTheDoors'
import { startServer } from './app'
import type { RunningServer } from './app'
import { diagramFile } from './workspace'

/**
 * How the line of a connector moves through the route of the server that takes operations: a server with no
 * agents on a free port against a throwaway workspace, asked over HTTP as a tool and the command line ask it.
 */

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'movement-by-route-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  await running.workspace.create({ id: 'pier', name: 'Pier', ops: PIER })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function ops(...list: unknown[]): Promise<{ status: number; body: any }> {
  const response = await fetch(`${running.url}/api/diagrams/pier/ops`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'mcp' }, body: JSON.stringify({ ops: list }) })
  return { status: response.status, body: await response.json() }
}

const outline = async (): Promise<string> => (await fetch(`${running.url}/api/diagrams/pier/outline`)).text()

describe('how the line of a connector moves, through the route of operations', () => {
  it('lays march, answers as the operation answers, and the outline reads the line back', async () => {
    const laid = await ops(roped('march'))
    expect(laid.status).toBe(200)
    expect(laid.body.warnings).toEqual(ropeAnswer('march'))
    expect(await outline()).toContain(ROPE_MARCHES)
  })

  it('takes the word off by still, and the file holds no word', async () => {
    const stilled = await ops(roped('still'))
    expect([stilled.status, stilled.body.warnings]).toEqual([200, []])
    expect(await outline()).toContain(`${ROPE_STANDS}\n`)
    expect(await readFile(diagramFile(dir, 'pier'), 'utf8')).not.toContain('animate')
  })

  it('refuses the word in capitals in the sentence of the operation, and the file stays', async () => {
    const before = await readFile(diagramFile(dir, 'pier'), 'utf8')
    const refused = await ops(roped('MARCH'))
    expect(refused.status).toBe(400)
    expect(JSON.stringify(refused.body)).toContain(JSON.stringify(ropeRefusal('MARCH')).slice(1, -1))
    expect(await readFile(diagramFile(dir, 'pier'), 'utf8')).toBe(before)
  })
})
