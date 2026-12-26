import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import type { Io } from './io'
import { run } from './run'

/**
 * "view <diagram>" with nothing after the diagram prints what the page of the person shows, and last in its
 * line of the switches whether that page lets its dashes and glows move, and that every line stands where the page says so.
 */

let root: string
let running: RunningServer
const pages: AnsweringPage[] = []

async function typed(args: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: () => undefined,
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run([...args, '--server', running.url], io)
  return { code, out: out.join('\n') }
}
const switchesPrinted = (out: string): string[] => out.split('\n').filter((line) => line.startsWith('Switches of the page: '))

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'moving-printed-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Brickyard'])
  await typed(['new', 'Limekiln'])
  pages.push(await answeringPage(running.url, 'brickyard', { client: 'browser-mvprint1', shows: { appMode: 'basic', switches: { theme: 'light', waits: true, spotlight: false, moving: false } } }))
  pages.push(await answeringPage(running.url, 'limekiln', { client: 'browser-mvprint2', shows: { appMode: 'factory', switches: { theme: 'dark', waits: false, spotlight: true, moving: false, still: true } } }))
})

afterAll(async () => {
  for (const page of pages) page.close()
  await running.close()
})

describe('view with a diagram and nothing after it', () => {
  it('prints the fourth switch last in the line of the switches', async () => {
    const { code, out } = await typed(['view', 'brickyard'])
    expect(code).toBe(0)
    expect(switchesPrinted(out)).toEqual(['Switches of the page: the page is light; the spotlight while presenting is off; the page holds dashes and glows still'])
  })

  it('prints that every line stands and not why, then the switch', async () => {
    const { code, out } = await typed(['view', 'limekiln'])
    expect(code).toBe(0)
    expect(switchesPrinted(out)).toEqual([
      'Switches of the page: the page is dark; the signs for waiting work are hidden; the spotlight while presenting is on; every moving dash and pulsing glow of the page holds still now, and without that the page holds dashes and glows still',
    ])
  })
})
