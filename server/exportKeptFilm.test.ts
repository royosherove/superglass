import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { variableValue } from '../src/api/variables.mjs'
import { sentHeader } from '../src/api/wire.mjs'
import type { ArchDocument, CameraPose } from '../src/model/types'
import type { Take } from '../src/record/take'
import { writeTake } from '../src/record/takeWritten'
import { startServer } from './app'
import type { RunningServer } from './app'
import { keepTake } from './recordings'

/**
 * The film of a kept recording by the door of exports, in headless Chromium: the real thing, against the built
 * web app. The page that the server opens reads the recording from the server itself and films it. Skipped,
 * with the reason, where the app has not been built or Chromium cannot start.
 */

const named = variableValue(process.env, 'TEST_APP')
// The built web app: dist/, or a private build of it that SUPERGLASS_TEST_APP names, as ./export.test.ts reads it.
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
if (problem) console.warn(`\nSKIPPED the film of a kept recording in headless Chromium: ${problem}.\n`)

/** A film may take this long on a busy machine, in milliseconds. */
const FILM_MS = 180_000

const MADE = '2026-03-04T05:06:07.000Z'
const SECONDS = 5

/** The camera of the recording: where it stood at the press, then at two moments of a turn around the drawing. */
function cameraAround(drawing: ArchDocument): CameraPose[] {
  const shapes = Object.values(drawing.nodes)
  const x = shapes.reduce((sum, shape) => sum + shape.position.x, 0) / shapes.length
  const z = shapes.reduce((sum, shape) => sum + shape.position.z, 0) / shapes.length
  return [[900, 1100], [1300, 500], [1400, -100]].map(([east, south]) => ({ position: [x + east, 800, z + south], target: [x, 0, z], projection: 'perspective', zoom: 1 }))
}

/** A recording of five seconds of a drawing in the 3D view: a shape moves in four steps, a second shape comes, then the camera turns. */
function recordingOf(drawing: ArchDocument): Take {
  const [first] = Object.values(drawing.nodes)
  const moved = (by: number): ArchDocument => ({ ...drawing, nodes: { ...drawing.nodes, [first.id]: { ...first, position: { x: first.position.x + by, z: first.position.z } } } })
  const steps = [1, 2, 3, 4].map((step) => ({ ms: step * 600, is: moved(step * 60) }))
  const last = steps[steps.length - 1].is
  const came: ArchDocument = { ...last, nodes: { ...last.nodes, n_came: { ...first, id: 'n_came', label: 'Fish ladder', position: { x: first.position.x, z: first.position.z + 260 } } } }
  const [press, turning, turned] = cameraAround(drawing)
  return {
    head: { theme: 'dark', names: false },
    drawing,
    pose: press,
    look: { flat: false, projection: 'perspective' },
    states: [...steps, { ms: 3000, is: came }],
    poses: [{ ms: 3600, is: turning }, { ms: 4400, is: turned }],
    looks: [],
    length: SECONDS * 1000,
    full: false,
  }
}

describe.skipIf(problem !== null)('the film of a kept recording, made by the app in headless Chromium', () => {
  let dir: string
  let running: RunningServer
  let take: string
  /** A recording that was made on another drawing and is kept under its name. */
  let elsewhere: string

  /** Keeps a recording of a drawing as the server hands it to the page, under the name of the drawing: the name that the server gives the recording. */
  async function keptOf(id: string): Promise<string> {
    const { document } = await running.workspace.get(id)
    const written = writeTake(recordingOf(document), { made: Date.parse(MADE) })
    if (!written.ok) throw new Error(written.why)
    const listed = keepTake(dir, new TextEncoder().encode(written.text), { name: document.name, made: MADE, ms: SECONDS * 1000 })
    if (typeof listed === 'string') throw new Error(`The recording was not kept: ${listed}.`)
    return listed.take
  }

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'export-kept-film-'))
    running = await startServer({ dir, host: '127.0.0.1', port: 0, watch: false, appDir: APP, agents: false })
    await running.workspace.create({
      id: 'weir',
      name: 'Weir pool',
      ops: [
        { op: 'addShape', concept: 'gateway', label: 'Sluice' },
        { op: 'addShape', concept: 'service', label: 'Mill wheel' },
        { op: 'connect', from: 'Sluice', to: 'Mill wheel' },
        { op: 'layout' },
      ],
    })
    await running.workspace.create({ id: 'basin', name: 'Other basin', ops: [{ op: 'addShape', concept: 'service', label: 'Capstan' }] })
    // The recording is of the drawing as the server hands it to the page: the page holds a recording to its drawing by that id.
    take = await keptOf('weir')
    elsewhere = await keptOf('basin')
  })

  afterAll(async () => {
    await running.close()
    await rm(dir, { recursive: true, force: true })
  })

  async function filmed(format: string, options: Record<string, unknown> = {}): Promise<{ status: number; said: string | undefined; name: string | null; bytes: Uint8Array }> {
    const response = await fetch(`${running.url}/api/diagrams/weir/export`, { method: 'POST', body: JSON.stringify({ format, options: { what: 'recording', ...options } }) })
    const said = sentHeader(Object.fromEntries(response.headers), 'said')
    return { status: response.status, said: typeof said === 'string' ? decodeURIComponent(said) : undefined, name: response.headers.get('content-disposition'), bytes: new Uint8Array(await response.arrayBuffer()) }
  }

  const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes.slice(0, 400))
  const FILMED = (): string => `The film is of the recording ${take}, made ${MADE}, ${SECONDS}.0 s.`

  it('is a WebM of the one made last where none is named, and the answer names the recording', async () => {
    const { status, said, name, bytes } = await filmed('webm')
    expect(status, text(bytes)).toBe(200)
    expect([...bytes.slice(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3])
    expect(bytes.length).toBeGreaterThan(1000)
    expect(said).toBe(FILMED())
    expect(name).toContain('filename="Weir pool.webm"')
  }, FILM_MS)

  it('is a GIF of the recording that take names', async () => {
    const { status, said, bytes } = await filmed('gif', { take })
    expect(status, text(bytes)).toBe(200)
    expect(text(bytes.slice(0, 4))).toBe('GIF8')
    expect(said).toBe(FILMED())
  }, FILM_MS)

  it('as MP4 is the film, or the sentence of a browser that cannot write the kind', async () => {
    const { status, bytes } = await filmed('mp4')
    if (status === 200) expect(text(bytes.slice(4, 8))).toBe('ftyp')
    else expect([status, JSON.parse(new TextDecoder().decode(bytes)).error]).toEqual([500, 'The mp4 export failed: This browser cannot encode MP4. Choose WebM or GIF instead.'])
  }, FILM_MS)

  it('refuses a recording of another drawing that take names, by its kind and in its sentence alone: no film', async () => {
    const { status, said, bytes } = await filmed('webm', { take: elsewhere })
    expect([status, JSON.parse(new TextDecoder().decode(bytes)).error]).toEqual([400, 'This recording was made on another drawing, so no film was made of it: name another recording of the list of kept recordings as the take.'])
    expect(said).toBeUndefined()
  }, FILM_MS)
})
