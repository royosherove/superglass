import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BAND_IN_MONO, bandRefusal, CABLE_AS_USUAL, CABLE_IN_MONO, cabled, cableRefusal, FERRY } from '../src/api/testing/labelFontAtTheDoors'
import { startServer } from './app'
import type { RunningServer } from './app'
import { diagramFile } from './workspace'

/**
 * The font of the label of a connector through the route of the server that takes operations: a server with no
 * agents on a free port against a throwaway workspace, asked over HTTP as a tool and the command line ask it.
 */

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'label-font-by-route-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  await running.workspace.create({ id: 'ferry', name: 'Ferry', ops: FERRY })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function ops(...list: unknown[]): Promise<{ status: number; body: any }> {
  const response = await fetch(`${running.url}/api/diagrams/ferry/ops`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'mcp' }, body: JSON.stringify({ ops: list }) })
  return { status: response.status, body: await response.json() }
}

const outline = async (): Promise<string> => (await fetch(`${running.url}/api/diagrams/ferry/outline`)).text()
const saved = (): Promise<string> => readFile(diagramFile(dir, 'ferry'), 'utf8')

describe('the font of the label of a connector, through the route of operations', () => {
  it('sets mono, and the outline reads the line back', async () => {
    const set = await ops(cabled('mono'))
    expect([set.status, set.body.warnings]).toEqual([200, []])
    expect(await outline()).toContain(CABLE_IN_MONO)
  })

  it('takes the word back by none, and the file holds no word', async () => {
    const back = await ops(cabled('none'))
    expect([back.status, back.body.warnings]).toEqual([200, []])
    expect(await outline()).toContain(`${CABLE_AS_USUAL}\n`)
    expect(await saved()).not.toContain('"font"')
  })

  it('refuses the word in capitals and the word on a band in the sentences of the operation, and the file stays', async () => {
    const before = await saved()
    const [wrong, band] = [await ops(cabled('MONO')), await ops(BAND_IN_MONO)]
    expect([wrong.status, band.status]).toEqual([400, 400])
    expect(JSON.stringify(wrong.body)).toContain(JSON.stringify(cableRefusal('MONO')).slice(1, -1))
    expect(JSON.stringify(band.body)).toContain(JSON.stringify(bandRefusal()).slice(1, -1))
    expect(await saved()).toBe(before)
  })
})
