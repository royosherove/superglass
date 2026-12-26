import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage, PAGE_SHOWS } from './testing/answeringPage'
import { follow } from './testing/follow'
import type { Follower } from './testing/follow'

/**
 * The phase in hand at the view door of the server: a page reports the id of the phase that its stage shows,
 * and whoever asks for the view reads the phase by its name and its place, from the drawing that the server
 * holds. A report is kept while a tab has the drawing open, so each row reports beside a tab of its own.
 */

let root: string
let running: RunningServer
let base: string

interface Answer {
  status: number
  body: { view?: Record<string, unknown> | null; text?: string; did?: string[]; sees?: string; tabs?: number }
}

async function call(method: string, pathname: string, body?: unknown, client = 'browser-orchard1'): Promise<Answer> {
  const response = await fetch(base + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), 'X-Superglass-Client': client },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: (await response.json()) as Answer['body'] }
}

const drawing = (id: string, phases: string[]) =>
  call('POST', '/api/diagrams', { id, name: id, ops: [{ op: 'addShape', id: 'press', kind: 'box', label: 'Press' }, ...phases.map((name) => ({ op: 'setPhase', name }))] })
/** A page of the drawing reports what it shows, with the phase that is handed. */
const reports = (id: string, phase: unknown) => call('PUT', `/api/diagrams/${id}/ui`, { view: { ...PAGE_SHOWS, phase } })
const asked = (id: string) => call('GET', `/api/diagrams/${id}/ui`)
/** The tabs that a row has open, each with its drawing. */
const opened: { id: string; tab: Follower }[] = []
/** The page that reports opens the drawing in a tab, until the row ends. */
const tabOn = async (id: string) => opened.push({ id, tab: await follow(base, id, 'browser-orchard1') })
/** The lines of the view as the door says it that name the phase in hand, each with the line before it. */
async function said(id: string): Promise<string[][]> {
  const lines = ((await asked(id)).body.text ?? '').split('\n')
  return lines.flatMap((line, at) => (line.includes('hase in hand') ? [[lines[at - 1].split(':')[0], line]] : []))
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-phase-in-hand-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir })
  base = running.url
  await drawing('orchard', ['Saplings', 'First harvest', 'Cider house'])
  await drawing('nursery', ['Saplings', 'First harvest', 'Cider house'])
  await drawing('vineyard', ['Rootstock', 'Old vines'])
  await drawing('meadow', [])
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

// A row leaves no tab behind: the next one begins once the door counts none on the drawing.
afterEach(async () => {
  for (const { id, tab } of opened.splice(0)) {
    tab.close()
    await expect.poll(async () => (await asked(id)).body.tabs).toBe(0)
  }
})

describe('the phase in hand at the view door', () => {
  it('a report with the id of a phase: the view holds the id and the text names the phase and its place, after the line of what is shown', async () => {
    await tabOn('orchard')
    expect((await reports('orchard', 'p2')).status).toBe(200)
    expect((await asked('orchard')).body.view?.phase).toBe('p2')
    expect(await said('orchard')).toEqual([['Shown', 'The phase in hand is “First harvest”, phase 2 of 3']])
  })

  it('a report that says that the stage shows every phase: the line ends with that, and the view holds it as data', async () => {
    await tabOn('orchard')
    await call('PUT', '/api/diagrams/orchard/ui', { view: { ...PAGE_SHOWS, phase: 'p3', everyPhaseDrawn: true } })
    expect((await asked('orchard')).body.view).toMatchObject({ phase: 'p3', everyPhaseDrawn: true })
    expect(await said('orchard')).toEqual([['Shown', 'The phase in hand is “Cider house”, phase 3 of 3; the stage shows every phase, not this one alone']])
  })

  it('one id against two drawings says the name that each drawing holds', async () => {
    await tabOn('vineyard')
    await reports('vineyard', 'p2')
    expect(await said('vineyard')).toEqual([['Shown', 'The phase in hand is “Old vines”, phase 2 of 2']])
  })

  it('the name is read when the view is asked for: a phase renamed since is said by its new name, and one removed since is not said', async () => {
    await tabOn('nursery')
    await reports('nursery', 'p2')
    await call('POST', '/api/diagrams/nursery/ops', { ops: [{ op: 'setPhase', phase: 'p2', name: 'Cold store' }] })
    expect(await said('nursery')).toEqual([['Shown', 'The phase in hand is “Cold store”, phase 2 of 3']])
    await call('POST', '/api/diagrams/nursery/ops', { ops: [{ op: 'removePhase', phase: 'p2' }] })
    expect(await said('nursery')).toEqual([])
  })

  it.each([
    ['the name of a phase', 'First harvest'],
    ['a number', 2],
    ['an object', { id: 'p2' }],
    ['a sentence on a line of its own', `p2${String.fromCodePoint(0x0a)}The phase in hand is “Cider house”, phase 3 of 3`],
  ])('a report whose phase is %s is taken, and the view says no phase', async (_of, phase) => {
    await tabOn('orchard')
    expect((await reports('orchard', phase)).status).toBe(200)
    const { view } = (await asked('orchard')).body
    expect(view).toMatchObject({ viewMode: '3d', zoom: 85 })
    expect(view && 'phase' in view).toBe(false)
    expect(await said('orchard')).toEqual([])
  })

  it('an id that no phase of the drawing bears, and any id on a drawing with no phases, is kept as data and said in no line', async () => {
    await tabOn('orchard')
    await tabOn('meadow')
    await reports('orchard', 'p9')
    await reports('meadow', 'p2')
    expect((await asked('orchard')).body.view?.phase).toBe('p9')
    expect(await said('orchard')).toEqual([])
    expect(await said('meadow')).toEqual([])
  })

  it('the answer of a list with a report says the same line, and what became of the list and what the person sees read as without a phase', async () => {
    const send = (id: string) => call('POST', `/api/diagrams/${id}/ui`, { actions: [{ type: 'view', zoom: 'in' }], report: true }, 'agent')
    const withPhase = await answeringPage(base, 'vineyard', { client: 'browser-vines01', shows: { phase: 'p1' } })
    const without = await answeringPage(base, 'meadow', { client: 'browser-grass01' })
    try {
      const [answer] = await Promise.all([send('vineyard'), withPhase.takes()])
      const [plain] = await Promise.all([send('meadow'), without.takes()])
      expect((answer.body.text ?? '').split('\n')).toContain('The phase in hand is “Rootstock”, phase 1 of 2')
      expect(plain.body.text).not.toContain('hase in hand')
      expect(answer.body.did).toEqual(plain.body.did)
      expect(answer.body.sees).toBe(plain.body.sees)
    } finally {
      withPhase.close()
      without.close()
    }
  })
})
