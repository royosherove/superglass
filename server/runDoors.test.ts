import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { LINE_FULL, LINE_HOLDS, placeInLine, REQUEST_SECONDS } from '../src/api/inTurn'
import type { Place } from '../src/api/inTurn'
import type { UiAction } from '../src/api/view'
import { DAY, factoryDoc, scenario } from '../src/factory/engine/testkit'
import type { ArchDocument } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { followedAfter, startServer } from './app'
import type { RunningServer } from './app'
import { Exporter, RUN_NOT_HELD } from './render'
import type { ExportRequestOptions } from './render'

/**
 * The doors beside `POST …/runs` that work a run out: a picture that is asked at a step of a run, a playback
 * action that is held against a run, and a text of a run. Each takes a place in the line of runs and is worked
 * out a slice at a time against the working time of its request; an export that asks no run takes no place.
 */

let root: string
let running: RunningServer

const post = (pathname: string, body: unknown, signal?: AbortSignal): Promise<Response> =>
  fetch(running.url + pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...(signal ? { signal } : {}) })

/** A line with a source that sends every `every` seconds over a whole day. */
function dayOf(every: number): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 10, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
  )
  doc.factory = { ...doc.factory!, scenarios: [scenario({ id: 'day', name: 'A day', load: 'stream', clock: { lasts: DAY } })] }
  return doc
}

/** Far more work than the line can take: its run is heavy. */
const pilesUp = dayOf(0.0864)
/** A run that is whole in a moment. */
const keepsUp = dayOf(60)

const PICTURE_AT_STEP = { format: 'png', options: { part: 'load', beat: 3 } }
const PLAYBACK_AT_STEP = { actions: [{ type: 'factory', part: 'load' }, { type: 'playback', do: 'seek', beat: 3 }] }
const TEXT_OF_RUN = { format: 'md', options: { what: 'results' } }
/** How many small requests are answered beside two heavy runs at the least, where the runs are worked out in slices. */
const SMALL_ASKED_BESIDE = 12
/** A step far past the last of any run here. */
const NO_SUCH_STEP = 999_999

/** A place whose working time is spent the first time it is counted. */
function placeOutOfTime(): Place {
  let now = 0
  return placeInLine(() => false, () => (now += (REQUEST_SECONDS + 1) * 1000))
}

/** Fills the line of runs with askers that do not read; `free` lets them go. */
async function lineFull(): Promise<{ free: () => Promise<void> }> {
  const hung = new AbortController()
  const asked = Array.from({ length: LINE_HOLDS + 8 }, () => post('/api/diagrams/piles-up/runs', {}, hung.signal).then((answer) => answer.status, () => null))
  await Promise.any(asked.map(async (one) => {
    if ((await one) !== 503) throw new Error('This one was answered or hung up.')
  }))
  return {
    free: async () => {
      hung.abort()
      await Promise.all(asked)
    },
  }
}

type Told = { status: number; again: string | null; error?: string }
const told = async (answer: Response): Promise<Told> => ({ status: answer.status, again: answer.headers.get('retry-after'), error: ((await answer.json()) as { error?: string }).error })
const ASK_AGAIN: Told = { status: 503, again: '5', error: LINE_FULL }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'server-run-doors-'))
  const dir = path.join(root, 'ws')
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'piles-up.superglass.json'), serializeDocument(pilesUp))
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the doors that work a run out, beside the line of runs', () => {
  it.each([
    ['a picture at a step of a run', '/api/diagrams/piles-up/export', PICTURE_AT_STEP],
    ['a playback action at a step of a run', '/api/diagrams/piles-up/ui', PLAYBACK_AT_STEP],
  ])('works the run of %s out a slice at a time: small requests asked one after another beside two of them are answered meanwhile', async (_name, door, body) => {
    let heavyAnswered = false
    const heavy = Promise.all(Array.from({ length: 2 }, () => post(door, body).then((answer) => answer.text()))).then(() => (heavyAnswered = true))
    let meanwhile = 0
    while (!heavyAnswered) {
      await (await fetch(`${running.url}/api/diagrams`)).text()
      if (!heavyAnswered) meanwhile++
    }
    await heavy
    // A small request is answered after every slice of a run.
    expect(meanwhile).toBeGreaterThanOrEqual(SMALL_ASKED_BESIDE)
  })

  it('tells a picture at a step, a playback action at a step and a text of a run to ask again while the line is full, and reads no drawing for them', async () => {
    const line = await lineFull()
    const read = vi.spyOn(running.workspace, 'get')
    try {
      const texts = await Promise.all(Array.from({ length: 40 }, () => post('/api/diagrams/piles-up/export', TEXT_OF_RUN).then(told)))
      const picture = await post('/api/diagrams/piles-up/export', PICTURE_AT_STEP).then(told)
      expect([...texts, picture]).toEqual(Array.from({ length: 41 }, () => ASK_AGAIN))
      expect(read).not.toHaveBeenCalled()
      expect(await post('/api/diagrams/piles-up/ui', PLAYBACK_AT_STEP).then(told)).toEqual(ASK_AGAIN)
    } finally {
      read.mockRestore()
      await line.free()
    }
  })

  it('answers forty exports that ask no run while the line is full', async () => {
    const line = await lineFull()
    try {
      const plain = await Promise.all(Array.from({ length: 40 }, () => post('/api/diagrams/piles-up/export', { format: 'svg' }).then((answer) => answer.text().then(() => answer.status))))
      expect(plain).toEqual(Array.from({ length: 40 }, () => 200))
    } finally {
      await line.free()
    }
  })

  it('gives the place of a picture back: one more than the line holds, one after another, and then a run', async () => {
    for (let asked = 0; asked <= LINE_HOLDS; asked++) {
      // No web app is built here: each is told so once its run was held against the step, and none that the line is full.
      const picture = await post('/api/diagrams/piles-up/export', { format: 'png', options: { beat: 1 } }).then(told)
      expect([picture.status, picture.again]).toEqual([503, null])
    }
    expect((await post('/api/diagrams/piles-up/runs', { part: 'lead' })).status).toBe(200)
  })
})

describe('a step asked of a run that the working time of the request does not reach', () => {
  const atNoSuchStep: UiAction[] = [{ type: 'factory', part: 'load' }, { type: 'playback', do: 'seek', beat: NO_SUCH_STEP }]

  it('refuses a step that a whole run does not have, at both doors', async () => {
    await expect(followedAfter(keepsUp, atNoSuchStep, undefined, placeInLine)).rejects.toThrow(`"beat" ${NO_SUCH_STEP} is not a step of`)
    await expect(new Exporter({ appUrl: () => null }).export(keepsUp, 'png', { part: 'load', beat: NO_SUCH_STEP })).rejects.toThrow(`"options.beat" ${NO_SUCH_STEP} is not a step of`)
  })

  it('lets a playback action through with one sentence, and counts no step of the run', async () => {
    expect(await followedAfter(keepsUp, atNoSuchStep, undefined, placeOutOfTime)).toEqual({ note: RUN_NOT_HELD })
  })

  it('makes the picture with the same sentence, and counts no step of the run', async () => {
    const exporter = new Exporter({ appUrl: () => null })
    const drawn = vi.spyOn(exporter as unknown as { inBrowser: () => Promise<Uint8Array> }, 'inBrowser').mockResolvedValue(new Uint8Array([1]))
    const place = placeOutOfTime()
    try {
      const file = await exporter.export(keepsUp, 'png', { part: 'load', beat: NO_SUCH_STEP }, undefined, place)
      expect([file.said, drawn.mock.calls.length]).toEqual([RUN_NOT_HELD, 1])
    } finally {
      place.leave()
    }
  })

  it('says how long the working time is', () => {
    expect(RUN_NOT_HELD).toContain(`more than ${REQUEST_SECONDS} seconds`)
  })
})

describe('a step asked of a run that ends at a bound of its size', () => {
  const atNoSuchStep: UiAction[] = [{ type: 'factory', part: 'load' }, { type: 'playback', do: 'seek', beat: NO_SUCH_STEP }]
  const ENDED_EARLY = 'This run stopped at its limit of 125,000 pieces of work and calls under way at once, so the step and the piece of work that were asked for were not checked against it.'
  /** A place whose working time is never spent: its clock stands still. */
  const placeWithTime = (): Place => placeInLine(() => false, () => 0)

  it('lets a playback action through with one sentence that names the bound, and counts no step of the run', async () => {
    expect(await followedAfter(pilesUp, atNoSuchStep, undefined, placeWithTime)).toEqual({ note: ENDED_EARLY })
  })

  it('makes the picture with the same sentence, and counts no step of the run', async () => {
    const exporter = new Exporter({ appUrl: () => null })
    const drawn = vi.spyOn(exporter as unknown as { inBrowser: () => Promise<Uint8Array> }, 'inBrowser').mockResolvedValue(new Uint8Array([1]))
    const place = placeWithTime()
    try {
      const file = await exporter.export(pilesUp, 'png', { part: 'load', beat: NO_SUCH_STEP }, undefined, place)
      expect([file.said, drawn.mock.calls.length]).toEqual([ENDED_EARLY, 1])
    } finally {
      place.leave()
    }
  })
})

describe('a text of a run whose asker holds a place in the line of runs', () => {
  const RESULTS: ExportRequestOptions = { what: 'results' }

  it('reads the diagram of each in its turn: the second is read once the first is written', async () => {
    const exporter = new Exporter({ appUrl: () => null })
    const order: string[] = []
    const asked = (name: string): Promise<unknown> => {
      const place = placeInLine()
      const read = async (): Promise<ArchDocument> => (order.push(`read ${name}`), keepsUp)
      return exporter.exportInTurn(read, 'md', RESULTS, place).then(() => order.push(`written ${name}`)).finally(() => place.leave())
    }
    await Promise.all([asked('first'), asked('second')])
    expect(order).toEqual(['read first', 'written first', 'read second', 'written second'])
  })

  it('writes the text that an export of the diagram in hand writes', async () => {
    const exporter = new Exporter({ appUrl: () => null })
    const place = placeInLine()
    try {
      const inTurn = await exporter.exportInTurn(async () => keepsUp, 'md', RESULTS, place)
      expect(inTurn).toEqual(await exporter.export(keepsUp, 'md', RESULTS))
      expect(new TextDecoder().decode(inTurn.bytes)).toContain('A day')
    } finally {
      place.leave()
    }
  })

  it('answers a diagram that is not there as before, and gives the place back: one more than the line holds, then a run', async () => {
    for (let asked = 0; asked <= LINE_HOLDS; asked++) expect((await post('/api/diagrams/no-such-diagram/export', TEXT_OF_RUN).then(told)).status).toBe(404)
    expect((await post('/api/diagrams/piles-up/runs', { part: 'lead' })).status).toBe(200)
  })
})

describe('a connection that a client keeps open', () => {
  it('stays open through a silence of four working times of a request at the least', () => {
    expect(running.server.keepAliveTimeout).toBeGreaterThanOrEqual(4 * REQUEST_SECONDS * 1000)
  })
})
