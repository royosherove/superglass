import { describe, expect, it, vi } from 'vitest'
import { workedOutInSlices } from '../src/api'
import { asWanted } from '../src/api/factory'
import type { RunWanted } from '../src/api/factory'
import { OUT_OF_TIME } from '../src/api/inTurn'
import type { RunWorked } from '../src/api/readDown'
import { seeAnew } from '../src/api/testing/recordsCounted'
import type { RecordsSeen } from '../src/api/testing/recordsCounted'
import { simulate, startSimulation } from '../src/factory/engine'
import type { SimulateOptions } from '../src/factory/engine'
import { factoryDoc, scenario } from '../src/factory/engine/testkit'
import type { ArchDocument, FactoryRun, Scenario } from '../src/model/types'
import type { ExportRequestOptions } from './render'
import { factoryText } from './render'

const seen = vi.hoisted((): RecordsSeen => ({ records: [], alive: [], first: undefined }))

vi.mock('../src/factory/engine', async (actual) => (await import('../src/api/testing/recordsCounted')).withRecordsCounted(await actual<typeof import('../src/factory/engine')>(), seen))

type Text = 'results' | 'bottleneck'

/** A bound of size that the first run of a text meets early; worked out again in less detail the run is whole. */
const SMALL: SimulateOptions['limits'] = { items: 300 }

/** Two hours of a line that falls somewhat behind, with a what-if. */
function line(): { doc: ArchDocument; tried: Scenario } {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 20, workers: 3 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
  )
  const tried = scenario({ id: 'hours', name: 'Two hours', load: 'stream', clock: { lasts: 7200 }, whatIfs: [{ id: 'more', name: 'More at a', changes: [{ target: { node: 'a' }, set: { workers: 8 } }] }] })
  return { doc: { ...doc, factory: { ...doc.factory!, scenarios: [tried] } }, tried }
}

/** So often a text is asked for until one is seen whose first record was gone as its second run began. */
const TRIES = 8

/**
 * An exported text at the door of a server, its first run under `SMALL`: how many records were held as each of
 * its runs began. A record that ended at a bound is at times held a moment longer by the engine that made it,
 * whoever asked for it (about one time in eight, with no asker at all), so the text is asked for until that is
 * not so, `TRIES` times at the most. A writer that holds the record itself holds it every time.
 */
async function heldAsEachRunBegan(what: Text, options: ExportRequestOptions): Promise<number[]> {
  const { doc, tried } = line()
  for (let tries = 1; ; tries++) {
    seeAnew(seen, SMALL)
    await workedOutInSlices(() => factoryText(doc, what, tried, options))
    if (seen.alive[1] === 0 || tries === TRIES) return [...seen.alive]
  }
}

/** Works out a run that a text asked for. */
type Door = (wanted: RunWanted) => FactoryRun

/** The run worked out whole, under the bounds given. */
const whole =
  (under: Partial<SimulateOptions> = {}): Door =>
  ({ graph, scenario: of, options }) =>
    simulate(graph, of, { ...options, ...under })

/** The run worked out a minute at a time until the working time cuts it, once `seconds` of it are worked out. */
const cutAt =
  (seconds: number): Door =>
  ({ graph, scenario: of, options }) => {
    let to = 0
    const run = startSimulation(graph, of, { ...options, workingTime: { most: 0, spent: () => (to > seconds ? 1 : 0) } })
    while (!run.done) run.advance((to += 60))
    return run.run
  }

/** An exported text with its first run under `SMALL` and its run in less detail worked out by `less`: the text, and the detail of each run that it asked for. */
function textWithRuns(what: Text | 'trace', less: Door, options: ExportRequestOptions = {}, first: Door = whole({ limits: SMALL })): { text: string; asked: Array<SimulateOptions['detail']> } {
  const { doc, tried } = line()
  const asked: Array<SimulateOptions['detail']> = []
  const asking = factoryText(doc, what, tried, options)
  let step = asking.next()
  while (!step.done) {
    asked.push(step.value.options?.detail)
    step = asking.next(asWanted(step.value, (asked.length === 1 ? first : less)(step.value)))
  }
  return { text: step.value, asked }
}

describe('the records that an exported text of a run holds', () => {
  it.each<[Text, ExportRequestOptions]>([
    ['results', {}],
    ['results', { whatIf: 'More at a' }],
    ['bottleneck', {}],
    ['bottleneck', { whatIf: 'More at a' }],
  ])('are none as its run begins again in less detail, and one from then on: the %s with %o', async (what, options) => {
    const held = await heldAsEachRunBegan(what, options)
    expect(held.length).toBeGreaterThanOrEqual(2)
    expect(held).toEqual([0, 0, ...held.slice(2).map(() => 1)])
  })
})

describe('the run that an exported text is written of', () => {
  /** What the text says of the first run, which stops at `SMALL`. */
  const OF_THE_FIRST = ['Done: 194 of 300, 467 an hour', 'Stopped at its limit of 300 pieces of work and calls, on day 1.']

  it('is the run in less detail where the first ended at a bound of its size', () => {
    const { text, asked } = textWithRuns('results', whole())
    expect(asked).toEqual([undefined, 'light'])
    expect(text).toContain('Done: 955 of 1,441')
  })

  it('is the first run, in the same words at every asking, wherever the working time cut the run in less detail before it came as far', () => {
    const texts = [0, 300, 900].map((seconds) => textWithRuns('results', cutAt(seconds)))
    for (const { asked } of texts) expect(asked).toEqual([undefined, 'light'])
    for (const said of OF_THE_FIRST) expect(texts[0].text).toContain(said)
    expect(texts[0].text).not.toContain('it takes more than')
    expect(new Set(texts.map(({ text }) => text)).size).toBe(1)
  })

  it('is the run in less detail where the working time cut that one farther on than the first came', () => {
    const { text } = textWithRuns('results', cutAt(3000))
    expect(text).toContain('it takes more than')
    expect(text).not.toContain(OF_THE_FIRST[0])
  })

  it('has the working time that the first run left, whatever the reading of the first run took', async () => {
    const { doc, tried } = line()
    let now = 0
    /** The text, with a minute on the clock while its first run is read. */
    function* slowToRead(): Generator<RunWanted, string, RunWorked> {
      const asking = factoryText(doc, 'results', tried, {})
      let step = asking.next()
      while (!step.done) {
        const { down } = step.value
        const read = down && 'outgrown' in down ? down.outgrown : null
        step = asking.next(yield read ? { ...step.value, down: { outgrown: (record) => ((now += 60_000), read(record)) } } : step.value)
      }
      return step.value
    }
    seeAnew(seen, SMALL)
    expect(await workedOutInSlices(slowToRead, { clock: () => now })).toContain('Done: 955 of 1,441')
  })

  it('refuses a piece of work that the first run has not, only where the first run stands', () => {
    const work = { work: 900 }
    expect(textWithRuns('trace', whole(), work).text).toContain('900')
    expect(() => textWithRuns('trace', cutAt(0), work)).toThrow('names no piece of work of this run')
  })

  it('says only that it takes too long where the working time was spent before its first run began: no figure, and no run is asked for after it', () => {
    for (const what of ['results', 'bottleneck', 'trace'] as const) {
      const { text, asked } = textWithRuns(what, whole(), {}, cutAt(-1))
      expect(asked).toEqual([undefined])
      expect(text).toBe(`${OUT_OF_TIME}.\n`)
    }
  })
})
