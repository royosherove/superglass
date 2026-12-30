import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { variableValue } from '../src/api/variables.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * Exports that the app itself renders, in headless Chromium: the real thing, against the built web app.
 * Skipped, with the reason, where the app has not been built or Chromium cannot start.
 */

const named = variableValue(process.env, 'TEST_APP')
// The built web app: dist/, or a private build of it that SUPERGLASS_TEST_APP names (a folder made with
// `npx vite build --outDir <folder>`), so that these run where the shared dist/ is not built or is not to be rebuilt.
const APP = named ? path.resolve(named) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')

async function whyNot(): Promise<string | null> {
  if (!existsSync(path.join(APP, 'index.html'))) return 'the web app has not been built (run "npm run build" first)'
  try {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ headless: true })
    await browser.close()
    return null
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error)).split('\n')[0]
    return `headless Chromium cannot start (${reason}); install it with "npx playwright-core install chromium"`
  }
}

const problem = await whyNot()
if (problem) console.warn(`\nSKIPPED the headless export tests: ${problem}.\n`)

describe.skipIf(problem !== null)('exports rendered by the app in headless Chromium', () => {
  let dir: string
  let running: RunningServer

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'arch3d-export-'))
    running = await startServer({ dir, port: 0, watch: false, appDir: APP })
    await running.workspace.create({
      id: 'pictured',
      name: 'Pictured',
      ops: [
        { op: 'addLayer', name: 'Data', where: 'below' },
        { op: 'addShape', concept: 'gateway', label: 'API' },
        { op: 'addShape', concept: 'service', label: 'Orders' },
        { op: 'addShape', concept: 'database', label: 'Orders DB', layer: 'Data' },
        { op: 'connect', from: 'API', to: 'Orders' },
        { op: 'connect', from: 'Orders', to: 'Orders DB' },
        { op: 'layout' },
        { op: 'saveView', name: 'From the front', look: 'front' },
      ],
    })
    // A factory that runs, for a picture of a run: a line of four, and a scenario with a load and a what-if.
    await running.workspace.create({
      id: 'line',
      name: 'Line',
      ops: [
        { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
        { op: 'addShape', concept: 'claude-code', label: 'Coding agent' },
        { op: 'addShape', concept: 'reviewer', label: 'Reviewer' },
        { op: 'addShape', concept: 'pull-request', label: 'Merged' },
        { op: 'connect', from: 'Ticket', to: 'Coding agent' },
        { op: 'connect', from: 'Coding agent', to: 'Reviewer' },
        { op: 'connect', from: 'Reviewer', to: 'Merged' },
        { op: 'layout' },
        { op: 'setScenario', scenario: 'A busy day', load: 'stream', clock: { lasts: 28_800 }, whatIfs: [{ name: 'Two reviewers', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }] },
      ],
    })
  })

  afterAll(async () => {
    await running.close()
    await rm(dir, { recursive: true, force: true })
  })

  async function exported(body: unknown): Promise<{ status: number; headers: Headers; bytes: Uint8Array }> {
    const response = await fetch(`${running.url}/api/diagrams/pictured/export`, { method: 'POST', body: JSON.stringify(body) })
    return { status: response.status, headers: response.headers, bytes: new Uint8Array(await response.arrayBuffer()) }
  }

  /** Width and height from a PNG's header. */
  function pngSize(bytes: Uint8Array): [number, number] {
    const view = new DataView(bytes.buffer, bytes.byteOffset)
    expect([...bytes.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    return [view.getUint32(16), view.getUint32(20)]
  }

  it('renders a PNG of the 3D view, at twice the stage size by default', async () => {
    const { status, headers, bytes } = await exported({ format: 'png' })
    expect(status, new TextDecoder().decode(bytes.slice(0, 300))).toBe(200)
    expect(headers.get('content-type')).toBe('image/png')
    expect(headers.get('content-disposition')).toContain('filename="Pictured.png"')
    expect(headers.get('x-superglass-renderer')).toBe('browser')
    expect(pngSize(bytes)).toEqual([3200, 2000])
    // A picture with a diagram in it does not compress to nothing.
    expect(bytes.length).toBeGreaterThan(30_000)
  }, 120_000)

  it('takes a size, a mode and a view (a preset or a saved one), reusing the browser', async () => {
    const flat = await exported({ format: 'png', options: { mode: '2d', viewport: { width: 800, height: 500 }, scale: 1 } })
    expect(flat.status).toBe(200)
    expect(pngSize(flat.bytes)).toEqual([800, 500])
    const front = await exported({ format: 'png', options: { view: 'From the front', width: 640, height: 360 } })
    expect(front.status).toBe(200)
    expect(pngSize(front.bytes)).toEqual([640, 360])
    const jpeg = await exported({ format: 'jpeg', options: { view: 'top', scale: 1 } })
    expect(jpeg.headers.get('content-type')).toBe('image/jpeg')
    expect([...jpeg.bytes.slice(0, 2)]).toEqual([0xff, 0xd8])
    const unknown = await exported({ format: 'png', options: { view: 'sideways' } })
    expect(unknown.status).toBe(400)
    expect(JSON.parse(new TextDecoder().decode(unknown.bytes)).error).toMatch(/There is no camera or saved view called "sideways" in this diagram\. Use iso, top, front, side, clearest or a saved view: "From the front"\./)
  }, 180_000)

  it('pictures a run with everything in it: the part, a what-if, a lens and a piece of work to follow', async () => {
    const pictured = async (options: Record<string, unknown>): Promise<{ status: number; bytes: Uint8Array }> => {
      const response = await fetch(`${running.url}/api/diagrams/line/export`, { method: 'POST', body: JSON.stringify({ format: 'png', options: { scenario: 'A busy day', width: 800, height: 500, ...options } }) })
      return { status: response.status, bytes: new Uint8Array(await response.arrayBuffer()) }
    }
    const said = (bytes: Uint8Array): string => new TextDecoder().decode(bytes.slice(0, 400))
    const plain = await pictured({ part: 'load', time: 7200 })
    expect(plain.status, said(plain.bytes)).toBe(200)
    expect(pngSize(plain.bytes)).toEqual([800, 500])
    const dressed = await pictured({ part: 'load', time: 7200, whatIf: 'Two reviewers', lens: 'by', work: 'slowest' })
    expect(dressed.status, said(dressed.bytes)).toBe(200)
    expect(pngSize(dressed.bytes)).toEqual([800, 500])
    // The what-if, the lens with its legend and the followed piece of work are in the scene: another picture.
    expect(Buffer.from(dressed.bytes).equals(Buffer.from(plain.bytes))).toBe(false)
    // The lead at a step, in Story, with its caption; a step of the lead that is not there never reaches the browser.
    const step = await pictured({ part: 'lead', beat: 1, lens: 'memory' })
    expect(step.status, said(step.bytes)).toBe(200)
    const past = await pictured({ part: 'lead', beat: 50 })
    expect(past.status).toBe(400)
    expect(JSON.parse(new TextDecoder().decode(past.bytes)).error).toContain('is not a step of "A busy day"')
  }, 240_000)

  it('renders the formats that need a real browser: PDF and GLB', async () => {
    const pdf = await exported({ format: 'pdf' })
    expect(pdf.status, new TextDecoder().decode(pdf.bytes.slice(0, 300))).toBe(200)
    expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe('%PDF-')
    const glb = await exported({ format: 'glb' })
    expect(glb.status, new TextDecoder().decode(glb.bytes.slice(0, 300))).toBe(200)
    expect(new TextDecoder().decode(glb.bytes.slice(0, 4))).toBe('glTF')
  }, 180_000)

  it('puts several diagrams into one PNG, with a place for one that is not there', async () => {
    const response = await fetch(`${running.url}/api/sheet`, { method: 'POST', body: JSON.stringify({ of: [{ id: 'pictured' }, { id: 'nowhere' }, { id: 'line' }] }) })
    const { png, width, height, cells } = await response.json()
    expect(response.status, JSON.stringify(cells)).toBe(200)
    expect(cells.map(({ ok }: { ok: boolean }) => ok)).toEqual([true, false, true])
    expect(pngSize(new Uint8Array(Buffer.from(png, 'base64')))).toEqual([width, height])
  }, 180_000)
})
