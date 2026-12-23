import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { viewCommand } from './commands/view'
import type { Io } from './io'
import { run } from './run'

/** The phase in hand as the command `view` says it with nothing after the diagram, and as its --json holds it. */

let root: string
let running: RunningServer
const pages: AnsweringPage[] = []

async function command(args: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: () => {},
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run([...args, '--server', running.url], io)
  return { code, out: out.join('\n') }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-phase-in-hand-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  for (const [id, phases] of [['orchard', ['Saplings', 'First harvest', 'Cider house']], ['meadow', []]] as const) {
    const ops = [{ op: 'addShape', id: 'press', kind: 'box', label: 'Press' }, ...phases.map((name) => ({ op: 'setPhase', name }))]
    await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, name: id, ops }) })
  }
  pages.push(await answeringPage(running.url, 'orchard', { client: 'browser-orchard3', shows: { phase: 'p2' } }), await answeringPage(running.url, 'meadow', { client: 'browser-meadow03', shows: { phase: 'p2' } }))
})

afterAll(async () => {
  for (const page of pages) page.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the phase in hand as the command view says it', () => {
  it('with nothing after the diagram it prints the phase and its place, and --json holds the id of the phase in the view', async () => {
    const plain = await command(['view', 'orchard'])
    expect(plain.code).toBe(0)
    expect(plain.out.split('\n')).toContain('The phase in hand is “First harvest”, phase 2 of 3')
    const json = await command(['view', 'orchard', '--json'])
    expect(json.code).toBe(0)
    expect((JSON.parse(json.out) as { view: { phase?: string } }).view.phase).toBe('p2')
  })

  it('on a drawing with no phases it prints no such line', async () => {
    const plain = await command(['view', 'meadow'])
    expect(plain.code).toBe(0)
    expect(plain.out).not.toContain('hase in hand')
  })

  it('its help names the phase in hand', () => {
    expect(viewCommand.help).toContain('the phase in hand')
  })
})
