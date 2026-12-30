import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { loadSample } from '../src/samples'
import { Exporter, PAGE_ARRIVES_WITHIN_MS, PAGE_LOOKS_AT_LEAST, settleOfJob, waitedOutSaid } from './render'
import type { ExportRequestOptions } from './render'

/**
 * The page of a picture took it 0.7 s by the clock after the drawing was laid. On a busy machine that was before
 * the label font had come: the picture lacked the layers' name tabs and had names elsewhere than the next picture
 * of the same drawing. Held here without Chromium: the browser is a stand-in that RUNS the exporter's own function
 * against a stand-in of the app's window, whose stage says whether it has arrived as each row tells it to.
 */

// `arrived`: what the stage answers, reading by reading (its last answer stands for every later reading); null: a build that cannot say.
// `helps`: the page can also bring its stage to rest, and is asked by that; `asked`: by which of the two each reading was.
// `opened`: the address that the page of the picture was opened at.
// `readings`: how often it was asked; `takenAt`: the clock's milliseconds since the row began when the picture was taken.
const page = vi.hoisted(() => ({ arrived: [true] as boolean[] | null, helps: true, asked: new Set<string>(), opened: '', lookTakes: 0, readings: 0, takenAt: null as number | null, began: 0 }))

vi.mock('playwright-core', () => {
  const answerOf = (name: string) => (): boolean => {
    page.asked.add(name)
    // A look at a busy page: the clock has gone on by the time it is answered.
    if (page.lookTakes > 0) vi.setSystemTime(Date.now() + page.lookTakes)
    const answers = page.arrived!
    return answers[Math.min(page.readings++, answers.length - 1)]
  }
  const app = (): unknown => ({
    useDoc: { getState: () => ({ setDocument: () => undefined }) },
    bridge: { root: {}, camera: null },
    exportApi: {
      exportDiagram: async () => {
        page.takenAt = Date.now() - page.began
        return { blob: new Blob(['picture']), filename: 'picture.png' }
      },
      ...(page.arrived ? { stageHasArrived: answerOf('stageHasArrived') } : {}),
      ...(page.arrived && page.helps ? { bringStageToRest: answerOf('bringStageToRest') } : {}),
    },
  })
  const standIn = {
    on: () => undefined,
    goto: async (address: string) => void (page.opened = address),
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the picture.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: unknown) => {
      if (job === undefined) return undefined
      vi.stubGlobal('window', { __app: app() })
      return inPage(job).finally(() => vi.unstubAllGlobals())
    },
  }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

/** A picture through the exporter's own door, with the clock run on until it is made: its bytes as text, and what whoever asked is told with it. */
async function pictured(options: ExportRequestOptions = {}, within = PAGE_ARRIVES_WITHIN_MS + 1_000): Promise<{ bytes: string; said: string | undefined }> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  page.began = Date.now()
  const made = exporter.export(createDocument('Pictured'), 'png', options).finally(() => exporter.close())
  await vi.advanceTimersByTimeAsync(within)
  const file = await made
  return { bytes: new TextDecoder().decode(file.bytes), said: file.said }
}

/** What every row is answered: the picture's bytes, and no word to whoever asked. */
const PICTURE = { bytes: 'picture', said: undefined }

/** The 0.1 s that the page gives the drawing to be laid, before it waits for anything. */
const LAID_AFTER = 100

let logged: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.useFakeTimers()
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  page.arrived = [true]
  page.helps = true
  page.asked.clear()
  page.opened = ''
  page.lookTakes = 0
  page.readings = 0
  page.takenAt = null
})

afterEach(() => {
  vi.useRealTimers()
  logged.mockRestore()
})

describe('the page of a picture is waited for until its stage has arrived, not for a time by the clock', () => {
  it('takes the picture after two readings in a row that say the stage has arrived, however long it was still arriving', async () => {
    page.arrived = [false, false, true, false, true, true]
    expect(await pictured()).toEqual(PICTURE)
    expect(page.readings).toBe(6)
    expect(page.takenAt).toBe(LAID_AFTER + 6 * 50)
    expect(logged).not.toHaveBeenCalled()
  })

  it('asks the page to bring its stage to rest, and only whether it has arrived where its build is from before that', async () => {
    expect(await pictured()).toEqual(PICTURE)
    expect([...page.asked]).toEqual(['bringStageToRest'])
    page.asked.clear()
    page.helps = false
    expect(await pictured()).toEqual(PICTURE)
    expect([...page.asked]).toEqual(['stageHasArrived'])
  })

  it('opens the page on the smallest example, never on the drawing of a first run', async () => {
    await pictured()
    const example = new URL(page.opened).searchParams.get('sample')
    expect(example).toBe('tiny')
    expect(Object.keys(loadSample(example!)!.nodes)).toHaveLength(3)
  })

  it('takes it a tenth of a second after the drawing is laid where nothing is arriving', async () => {
    expect(await pictured()).toEqual(PICTURE)
    expect(page.takenAt).toBe(LAID_AFTER + 2 * 50)
  })

  it('takes it as the stage stands once eight seconds have passed, and says so in the log alone', async () => {
    page.arrived = [false]
    expect(await pictured()).toEqual(PICTURE)
    expect(page.takenAt).toBe(LAID_AFTER + PAGE_ARRIVES_WITHIN_MS)
    expect(logged.mock.calls).toEqual([[waitedOutSaid('png')]])
    expect(waitedOutSaid('png')).toBe('Export: the page had not come to rest after 8 seconds, so the png was made of the drawing as it stood.')
  })

  it('gives a page whose every look takes a second its forty looks, where the time alone would be over after eight', async () => {
    page.arrived = [...Array<boolean>(20).fill(false), true]
    page.lookTakes = 1_000
    expect(await pictured({}, 60_000)).toEqual(PICTURE)
    expect(page.readings).toBe(22)
    page.arrived = [false]
    page.readings = 0
    expect(await pictured({}, 60_000)).toEqual(PICTURE)
    expect(page.readings).toBe(PAGE_LOOKS_AT_LEAST)
    expect(logged.mock.calls).toEqual([[waitedOutSaid('png')]])
  })

  it('gives a request that names "settle" that many milliseconds by the clock and does not ask the stage', async () => {
    page.arrived = [false]
    expect(await pictured({ settle: 1_500 })).toEqual(PICTURE)
    expect(page.takenAt).toBe(LAID_AFTER + 1_500)
    expect(await pictured({ settle: 0 })).toEqual(PICTURE)
    // A timer of nought: sooner than a first reading of the stage could be.
    expect(page.takenAt).toBeLessThan(LAID_AFTER + 50)
    expect(page.readings).toBe(0)
    expect(logged).not.toHaveBeenCalled()
  })

  it('waits 0.7 s by the clock on a page of an older build, which cannot say whether its stage has arrived', async () => {
    page.arrived = null
    expect(await pictured()).toEqual(PICTURE)
    expect(page.takenAt).toBe(LAID_AFTER + 700)
    expect(logged).not.toHaveBeenCalled()
  })

  it('reads "settle" as a time only where it is a number from nought on, ten seconds at the most', () => {
    const untilArrived = { atMost: PAGE_ARRIVES_WITHIN_MS, looks: PAGE_LOOKS_AT_LEAST, older: 700 }
    expect(PAGE_ARRIVES_WITHIN_MS).toBe(8_000)
    expect([undefined, null, '700', -1, Number.NaN].map(settleOfJob)).toEqual([untilArrived, untilArrived, untilArrived, untilArrived, untilArrived])
    expect([0, 700, 10_000, 60_000].map(settleOfJob)).toEqual([0, 700, 10_000, 10_000])
  })
})
