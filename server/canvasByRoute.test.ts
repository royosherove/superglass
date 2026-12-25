import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { canvasGradientSays } from '../src/look/words'
import { startServer } from './app'
import type { RunningServer } from './app'
import { diagramFile } from './workspace'

/**
 * A gradient of the canvas through the route of the server that takes operations: a server with no agents on a
 * free port against a throwaway workspace, asked over HTTP as a tool and the command line ask it.
 */

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'canvas-by-route-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  await running.workspace.create({ id: 'harbour', name: 'Harbour', ops: [{ op: 'setSettings', background: '#e8eef4' }, { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function settings(fields: object): Promise<{ status: number; body: any }> {
  const response = await fetch(`${running.url}/api/diagrams/harbour/ops`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'mcp' }, body: JSON.stringify({ ops: [{ op: 'setSettings', ...fields }] }) })
  return { status: response.status, body: await response.json() }
}

const file = (): Promise<string> => readFile(diagramFile(dir, 'harbour'), 'utf8')
const kept = async (): Promise<any> => JSON.parse(await file()).settings
/** The settings of the drawing as the server hands the document back. */
const handedBack = async (): Promise<any> => (await (await fetch(`${running.url}/api/diagrams/harbour`)).json()).document.settings
const runWords = (held: any): unknown[] => [held.backgroundFrom, held.backgroundTo, held.backgroundDirection]

describe('a gradient of the canvas, through the route of operations', () => {
  it('lays the two colours in a direction: the document that comes back holds the three words, and the answer names the canvas colour between them', async () => {
    const laid = await settings({ backgroundFrom: 'paper', backgroundTo: '#0B3C5D', backgroundDirection: 'right' })
    expect(laid.status).toBe(200)
    expect(runWords(await handedBack())).toEqual(['#f3f5f9', '#0B3C5D', 'right'])
    expect(runWords(await kept())).toEqual(['#f3f5f9', '#0B3C5D', 'right'])
    expect(JSON.stringify(laid.body)).toContain(JSON.stringify(canvasGradientSays.laid((await kept()).background)).slice(1, -1))
  })

  it('turns it downward by the direction alone, and the file says the usual direction by no word', async () => {
    expect((await settings({ backgroundDirection: 'down' })).status).toBe(200)
    expect(runWords(await kept())).toEqual(['#f3f5f9', '#0B3C5D', undefined])
  })

  it('refuses a direction that is none in a fixed sentence, and the file stays', async () => {
    const before = await file()
    const refused = await settings({ backgroundDirection: 'sideways' })
    expect(refused.status).toBe(400)
    expect(JSON.stringify(refused.body)).toContain(JSON.stringify(canvasGradientSays.noDirection).slice(1, -1))
    expect(JSON.stringify(refused.body)).not.toContain('sideways')
    expect(await file()).toBe(before)
  })

  it('takes it off by null, and the canvas has its first colour again', async () => {
    expect((await settings({ backgroundTo: null })).status).toBe(200)
    const held = await kept()
    expect(runWords(held)).toEqual([undefined, undefined, undefined])
    expect(held.background).toBe('#f3f5f9')
  })

  it('under the look Dark it waits in the words of the command of a person, and the file stays', async () => {
    expect((await settings({ palette: 'dark' })).status).toBe(200)
    const before = await file()
    const refused = await settings({ backgroundFrom: 'paper', backgroundTo: '#0B3C5D' })
    expect(refused.status).toBe(400)
    expect(JSON.stringify(refused.body)).toContain(JSON.stringify(canvasGradientSays.waits('dark')).slice(1, -1))
    expect(await file()).toBe(before)
  })
})
