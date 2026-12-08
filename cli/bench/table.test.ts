import { describe, expect, it } from 'vitest'
import type { Run } from './measure'
import { readResult, spreadOf } from './result'
import type { BenchResult } from './result'
import { compareText, resultText } from './table'

const run = (more: Partial<Run> = {}): Run => ({ seconds: 4, firstAct: 2, turnSeconds: 3.9, calls: 1, answer: 'Renamed Reviewers to Code reviewers.', words: 5, done: true, differ: 0, clean: 0, model: null, effort: null, care: null, ...more })

const result = (rows: Array<[string, Run[]]>, more: Partial<BenchResult> = {}): BenchResult => ({
  bench: 1,
  at: '2026-11-27T00:00:00.000Z',
  server: 'http://127.0.0.1:4317',
  agent: { id: 'claude', name: 'Claude Code' },
  asked: {},
  asks: 'everyday',
  times: rows[0][1].length,
  page: false,
  rows: rows.map(([ask, runs]) => ({ ask, example: 'review-bottleneck', message: ask, runs })),
  looks: [0.5, 0.9, 0.7],
  ...more,
})

const row = (text: string, ask: string): string[] => (text.split('\n').find((line) => line.startsWith(ask)) ?? '').split(/ {2,}/)

describe('one run as it is printed', () => {
  it('gives seconds to one decimal, the proof as yes or no, "nothing else" as yes or the number that differ, and the model and effort or "as set up"', () => {
    const text = resultText(result([['Rename a shape', [run({ seconds: 12.34, firstAct: 3.21, calls: 6, words: 48, done: false, differ: 2, clean: 1, model: 'Opus', effort: 'High' })]], ['Make a shape orange', [run()]]]))
    expect(row(text, 'Rename a shape')).toEqual(['Rename a shape', '12.3', '3.2', '6', '48', 'no', '2', '1', 'Opus', 'High'])
    expect(row(text, 'Make a shape orange')).toEqual(['Make a shape orange', '4.0', '2.0', '1', '5', 'yes', 'yes', '0', 'as set up', 'as set up'])
  })

  it('ends with the sums, each ask counted once, and the middle look to a hundredth of a second', () => {
    const text = resultText(result([['Rename a shape', [run({ seconds: 12.34, firstAct: 3.21, calls: 6, words: 48, done: false, differ: 2, clean: 1 })]], ['Make a shape orange', [run()]]]))
    expect(row(text, 'All')).toEqual(['All', '16.3', '5.2', '7', '53', '1 of 2', '2', '1'])
    expect(text.split('\n').at(-1)).toBe('the look at Claude Code: 0.70 s')
  })

  it('with --times gives the middle value, and the least and the most where they differ', () => {
    const runs = [run({ seconds: 5, calls: 2, done: false, differ: 3 }), run({ seconds: 3 }), run({ seconds: 9, calls: 1 })]
    const text = resultText(result([['Rename a shape', runs]]))
    expect(text.split('\n')[0]).toContain('1 ask, each 3 times;')
    expect(row(resultText(result([['Rename a shape', [run({ seconds: 3.01 }), run({ seconds: 3.04 })]]])), 'Rename a shape')[1]).toBe('3.0')
    expect(row(text, 'Rename a shape')).toEqual(['Rename a shape', '5.0 (3.0 to 9.0)', '2.0', '1 (1 to 2)', '5', '2 of 3', '0 (0 to 3)', '0'])
  })

  it('says the model and the effort once over the table where every row ran with the same, and is then no wider than 100 characters', () => {
    const asks = ['Add a shape after another', 'Rename a shape', 'Move three shapes into a zone', 'Add a step to a story', 'Make a shape orange']
    const lines = resultText(result(asks.map((ask) => [ask, [run({ seconds: 123.4, firstAct: 12.3, calls: 12, words: 345 })]]))).split('\n')
    expect(lines[1]).toBe('Model: as set up; effort: as set up.')
    expect(lines[3]).toMatch(/^Ask +Seconds +First act +Calls +Words +Done +Nothing else +Clean$/)
    expect(Math.max(...lines.slice(3, 10).map((line) => line.length))).toBeLessThanOrEqual(100)
  })

  it('says that --care went unheard where no turn names a care, and nothing where one does', () => {
    const sent = (care: string | null): string => resultText(result([['Rename a shape', [run({ care })]]], { asked: { care: 'quick' } }))
    expect(sent(null)).toContain('\n--care quick was sent, but this server knows no such choice: its turns ran as they always do.\n')
    expect(sent('quick')).not.toContain('--care')
  })

  it('counts a turn that failed in no figure: the row has the others, and the failure stands under the table', () => {
    const text = resultText(result([['Rename a shape', [run({ seconds: 2 }), run({ seconds: 600, refusal: 'The agent took too long.' }), run({ seconds: 4 })]]]))
    expect(row(text, 'Rename a shape')[1]).toBe('3.0 (2.0 to 4.0)')
    expect(text).toContain('\nRename a shape: 1 of 3 turns failed: The agent took too long.\n')
  })

  it('has a dash for the first act of a turn that did nothing and for the proof of an ask that has none', () => {
    expect(row(resultText(result([['fake:hello', [run({ firstAct: null, calls: 0, done: null })]]])), 'fake:hello').slice(2, 6)).toEqual(['-', '0', '5', '-'])
  })
})

describe('two runs side by side', () => {
  const before = result([['Rename a shape', [run({ seconds: 12.3, calls: 6, words: 48, model: 'Opus' })]], ['Old ask', [run()]]])

  it('pairs the asks by name, with a dash where a run did not ask one', () => {
    const text = compareText(before, result([['Rename a shape', [run()]], ['New ask', [run()]]]), '/tmp/before.json')
    expect(row(text, 'Rename a shape')).toEqual(['Rename a shape', '12.3', '4.0', '2.0', '2.0', '6', '1', '48', '5', 'yes', 'yes', 'yes', 'yes', '0', '0'])
    expect(row(text, 'New ask').slice(1, 3)).toEqual(['-', '4.0'])
    expect(row(text, 'Old ask').slice(1, 3)).toEqual(['4.0', '-'])
  })

  it('pairs two asks of one name and example by their order, and counts both in the sums', () => {
    const twice = (first: number, second: number): BenchResult => result([['fake:add', [run({ seconds: first })]], ['fake:add', [run({ seconds: second })]]])
    const text = compareText(twice(1, 2), twice(3, 4), 'b.json').split('\n').map((line) => line.split(/ {2,}/).slice(0, 3))
    expect(text.slice(6, 9)).toEqual([['fake:add', '1.0', '3.0'], ['fake:add', '2.0', '4.0'], ['All', '3.0', '7.0']])
  })

  it('says in its head where the two differ in model and effort: a before and after is one with the same', () => {
    const after = result([['Rename a shape', [run({ effort: 'Low' })]]])
    expect(compareText(before, after, 'b.json').split('\n').slice(1, 3)).toEqual([
      'Model: as set up; effort: Low.',
      'Before: Claude Code on http://127.0.0.1:4317 at 2026-11-27T00:00:00.000Z (b.json). The two runs differ in the model (Opus, as set up before, as set up after) and in the effort (as set up before, Low after) and in the asks (1 in both runs, 1 before alone, 0 after alone): a before and after is one with the same agent, model, effort and asks.',
    ])
  })

  it('sums only the asks both runs put where one run put an ask the other did not, and is no wider than 110 characters', () => {
    const lines = compareText(before, result([['Rename a shape', [run()]], ['Move three shapes into a zone', [run()]]]), 'b.json').split('\n')
    expect(lines.find((line) => line.startsWith('In both runs'))?.split(/ {2,}/).slice(0, 3)).toEqual(['In both runs', '12.3', '4.0'])
    expect(lines.some((line) => line.startsWith('All'))).toBe(false)
    expect(lines[2]).toContain('the asks (1 in both runs, 1 before alone, 1 after alone)')
    expect(lines[5]).toMatch(/^Ask +(was +now *){7}$/)
    expect(Math.max(...lines.slice(4, 9).map((line) => line.length))).toBeLessThanOrEqual(110)
  })

  it('says a different --times, and a failed turn of the kept run as well as of this one', () => {
    const kept = result([['Rename a shape', [run(), run({ refusal: 'The agent took too long.' }), run()]]])
    const text = compareText(kept, result([['Rename a shape', [run()]]]), 'b.json')
    expect(text).toContain('The two runs differ in how often each ask was put (3 before, 1 after): a before and after is one with')
    expect(text).toContain('\nBefore, Rename a shape: 1 of 3 turns failed: The agent took too long.\n')
  })
})

describe('a kept run', () => {
  it('is read back as it was written, and anything else is not one', () => {
    const kept = result([['Rename a shape', [run()]]])
    expect(readResult(JSON.stringify(kept))).toEqual(kept)
    for (const other of ['', 'null', '[]', '{"bench":2,"rows":[],"looks":[],"agent":{"name":"x"}}', '{"bench":1}']) expect(readResult(other), other).toBeNull()
  })

  it('has for its middle value the middle of an odd count and the mean of the two middle ones of an even count', () => {
    expect(spreadOf([9, 1, 5])).toEqual({ middle: 5, least: 1, most: 9 })
    expect(spreadOf([4, 2, 10, 8])).toEqual({ middle: 6, least: 2, most: 10 })
  })
})
