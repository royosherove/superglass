import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { observatory } from '../src/api/testing/observatoryDrawing'
import { startServer } from './app'
import type { RunningServer } from './app'
import { handed, launches } from './testing/scriptOfPage'

/**
 * A script that goes into the diagram inside a shape and comes out of it, asked of the export of a server: the
 * script is read whole before a browser is asked. What reads well reaches the page as steps that name each
 * shape by its id; a going in that cannot be acted is answered 400 with the number of its step and of its view
 * command, and then no browser was started and the page was handed nothing. The saved drawing keeps its bytes.
 * The server of this file has no agents, listens on this computer alone and keeps the observatory of
 * ../src/api/testing/observatoryDrawing.ts in a folder of its own; its browser is a stand-in: no Chromium is started.
 */

vi.mock('playwright-core', async () => (await import('./testing/scriptOfPage')).standInBrowser())

const DRAWING_ID = 'observatory-at-night'

let root: string
let file: string
let saved: Buffer
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'script-inside-at-the-door-'))
  const [dir, appDir] = [path.join(root, 'ws'), path.join(root, 'app')]
  for (const made of [dir, appDir]) await mkdir(made)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  file = path.join(dir, `${DRAWING_ID}.superglass.json`)
  await writeFile(file, JSON.stringify(observatory()))
  saved = await readFile(file)
  running = await startServer({ dir, port: 0, appDir, agents: false })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** The film of a script asked of the server of this file. */
const filmAsked = (script: unknown): Promise<Response> =>
  fetch(`${running.url}/api/diagrams/${DRAWING_ID}/export`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ format: 'mp4', options: { what: 'recording', script } }) })

const ALL = { type: 'showAll' }

describe('a script that goes into the diagram inside a shape, at the export of a server', () => {
  it('is answered 400 where the shape has no diagram inside, with its step and its view command: no browser was started and the page was handed nothing', async () => {
    const answer = await filmAsked([{ at: 0, actions: [ALL] }, { at: 1, actions: [ALL, { type: 'openDiagram', shape: 'Gate' }] }])
    expect(answer.status).toBe(400)
    expect(String(((await answer.json()) as { error?: unknown }).error)).toContain('steps[1]: actions[1] (openDiagram): gate "Gate" has no sub-diagram to open.')
    expect([handed, launches]).toEqual([[], []])
  })

  it('is answered 400 where the script goes into a diagram more than 100 times, with the step and the view command of the first going in past that: no browser was started and the page was handed nothing', async () => {
    const tenTimes = Array.from({ length: 10 }, () => [{ type: 'openDiagram', shape: 'Dome' }, { type: 'closeDiagram' }]).flat()
    const answer = await filmAsked([...Array.from({ length: 10 }, (_, at) => ({ at, actions: tenTimes })), { at: 10, actions: [ALL, { type: 'openDiagram', shape: 'Dome' }] }])
    expect(answer.status).toBe(400)
    expect(String(((await answer.json()) as { error?: unknown }).error)).toContain('steps[10]: actions[1] (openDiagram): a script goes into a diagram 100 times at the most: this one goes in 101 times, and this is the first past 100.')
    expect([handed, launches]).toEqual([[], []])
  })

  it('reaches the page as steps that name the shape by its id, each step read against the diagram that the steps before it left on the stage', async () => {
    const answer = await filmAsked([
      { at: 0, actions: [ALL] },
      { at: 1, actions: [{ type: 'openDiagram', shape: 'Dome' }] },
      { at: 2, actions: [{ type: 'showOnly', shapes: ['Chair'] }] },
      { at: 3, actions: [{ type: 'closeDiagram' }] },
    ])
    expect(answer.status).toBe(200)
    expect(handed).toEqual([
      {
        ticks: 120,
        steps: [
          { tick: 0, actions: [ALL] },
          { tick: 30, actions: [{ type: 'openDiagram', shape: 'dome' }] },
          { tick: 60, actions: [{ type: 'showOnly', shapes: ['chair'] }] },
          { tick: 90, actions: [{ type: 'closeDiagram' }] },
        ],
      },
    ])
  })

  it('leaves the saved drawing with the bytes that it had', async () => {
    expect((await readFile(file)).equals(saved)).toBe(true)
  })
})
