import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../engine'
import { busyLine } from '../engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../engine/testkit'
import { sayRun } from './say'
import type { SayContext } from './say'
import { listRows, traceOf } from './trace'
import type { TraceRow } from './trace'
import { workOf } from './work'
import type { WorkRow } from './work'
import { traceText } from './text'

/*
 * The trace as text (docs/design/ai-factory-observe.md, section 9, the first row of its table), in the form the
 * first wave's callers hand their sentences and rows to. The specification's form (11.5: it reads the run
 * itself) is held in index.test.ts, on the engine's fixtures.
 */

/** Failures first, as the dock lists all work (11.3): failed, then still open, then done, then dropped, and within each the longest first. */
function failuresFirst(work: readonly WorkRow[]): WorkRow[] {
  const rank = (row: WorkRow): number => (row.fate === 'failed' ? 0 : row.fate === 'open' ? 1 : row.fate === 'done' ? 2 : 3)
  return work.slice().sort((a, b) => rank(a) - rank(b) || b.took - a.took || a.number - b.number)
}

/** A request goes through an agent with a diagram inside: its loop reads memory, calls a model three times through a gateway, writes memory; then a guardrail. */
function agentWithAnInside() {
  const doc = factoryDoc(
    [
      { id: 'src', role: 'source', by: 'system', makes: 'request', label: 'Chat message' },
      { id: 'door', by: 'agent', workers: 1, inside: 'inner', label: 'Chief of staff' },
      { id: 'out', by: 'system', label: 'Production' },
    ],
    [
      { id: 'e1', from: 'src', to: 'door' },
      { id: 'e2', from: 'door', to: 'out' },
    ],
    {
      inner: {
        shapes: [
          { id: 'loop', by: 'agent', takes: 40, label: 'Agent loop' },
          { id: 'mem', by: 'system', takes: 0.25, label: 'Long-term memory' },
          { id: 'gw', by: 'system', takes: 0.05, label: 'LLM gateway' },
          { id: 'model', by: 'system', takes: 8, cost: 0.03, tokens: 4000, label: 'Bedrock' },
          { id: 'guard', by: 'code', takes: 2, label: 'Guardrail' },
        ],
        connectors: [
          { id: 'ie', from: 'loop', to: 'guard' },
          { id: 'c1', from: 'loop', to: 'mem', role: 'call', carries: 'context' },
          { id: 'c2', from: 'loop', to: 'gw', role: 'call', carries: 'model-call', times: 3 },
          { id: 'c3', from: 'gw', to: 'model', role: 'call', carries: 'model-call' },
          { id: 'c4', from: 'loop', to: 'mem', role: 'call', carries: 'memory' },
        ],
      },
    },
  )
  const graph = readFactory(doc)
  const run = simulate(graph, scenario())
  const work = workOf(run, graph, doc)
  const ctx: SayContext = { doc, run, graph, workName: () => work[0].name }
  return { doc, graph, run, work, ctx }
}

describe('traceText', () => {
  it('a trace with rows five deep: the sentence, what is worth a look, then a line a row, nested as the rows are', () => {
    const { run, graph, ctx } = agentWithAnInside()
    const trace = traceOf(run, graph, readRun(run, graph), 0)
    const rows = listRows(trace, () => true)
    expect(Math.max(...rows.map((row) => row.depth))).toBeGreaterThanOrEqual(3)
    const text = traceText({ run: sayRun(run, ctx), findings: ['Agent loop took longest: 64 s, 97% of the 66 s.', 'Nothing waited.'], rows })
    expect(text).toBe(
      [
        '1 piece of work, done in 1.1 min. $0.09, 12k tokens.',
        '',
        'Worth a look',
        '- Agent loop took longest: 64 s, 97% of the 66 s.',
        '- Nothing waited.',
        '',
        'Trace',
        '- Request 1: done, 1.1 min, $0.09, 12k tokens',
        `  - Chat message: ${rows[1].outcome === undefined ? '' : `${rows[1].outcome}, `}0 s`,
        '  - Chief of staff: done, 1.1 min, $0.09, 12k tokens',
        '    - Agent loop: done, 1.1 min, $0.09, 12k tokens',
        '      - Long-term memory: done, 0.25 s',
        '      - LLM gateway ×3: 3 done, 24 s, $0.09, 12k tokens',
        '        - Bedrock ×3: 3 done, 24 s, $0.09, 12k tokens',
        '      - Long-term memory: done, 0.25 s',
        '    - Guardrail: done, 2 s',
        '  - Production: done, 0 s',
        '',
      ].join('\n'),
    )
    // Plain text: no tabs, no trailing spaces, no markup beyond the dash of a list, one line a row.
    expect(text).not.toMatch(/\t| \n|[*_#`|]/)
    expect(text.split('\n').filter((one) => /^ *- /.test(one))).toHaveLength(rows.length + 2)
    // A column that has nothing to say is left out: never a nought of money.
    expect(text).not.toMatch(/\$0(?![.\d])/)
  })

  it('unfolded, every call has its line under the row that made it', () => {
    const { run, graph, ctx } = agentWithAnInside()
    const rows = listRows(traceOf(run, graph, readRun(run, graph), 0, { fold: false }), () => true)
    const text = traceText({ run: sayRun(run, ctx), findings: [], rows })
    expect(text).not.toContain('Worth a look')
    expect(text.split('\n').filter((one) => one.startsWith('      - LLM gateway: done, '))).toHaveLength(3)
    expect(text.split('\n').filter((one) => one.startsWith('        - Bedrock: done, 8 s, $0.03, 4k tokens'))).toHaveLength(3)
    expect(text.startsWith('1 piece of work, done in 1.1 min. $0.09, 12k tokens.\n\nTrace\n- Request 1: ')).toBe(true)
  })

  it('what the chips of the dock say is in the name: a fold, a lap, a part, a unit in use', () => {
    // Rows written by hand, and they stay so: this form is given rows and reads no run, and one small list has
    // every chip at once (a lap, a part, a unit, a fold of which one call timed out), which no one run has.
    const row = (input: Partial<TraceRow>): TraceRow => ({
      id: 'v0:x:1',
      type: 'visit',
      parent: 'c0',
      children: [],
      depth: 1,
      case: 0,
      item: 0,
      station: 'x',
      cameBy: null,
      lap: 1,
      call: false,
      kind: 'pull-request',
      title: 'CI pipeline',
      name: 'execute_step CI pipeline',
      start: 0,
      end: 540,
      segments: [{ kind: 'work', start: 0, end: 540 }],
      waited: 0,
      held: 0,
      worked: 540,
      cost: 0,
      tokens: 0,
      costAll: 0,
      tokensAll: 0,
      recorded: false,
      spans: [],
      ...input,
    })
    const rows = [
      row({ id: 'c0', type: 'work', parent: null, depth: 0, title: 'Pull request 27', start: 0, end: 2580, outcome: 'failed', costAll: 2.04, tokensAll: 144000 }),
      row({ lap: 2, outcome: 'failed' }),
      row({ part: [2, 3], title: 'Security review', outcome: 'objected' }),
      row({ type: 'uses', depth: 2, title: 'Cloud computer', end: 960, costAll: 0.13 }),
      row({
        type: 'fold',
        depth: 2,
        call: true,
        title: 'LLM gateway',
        count: 8,
        outcomes: { done: 7, timedOut: 1 },
        start: 0,
        end: 5000,
        segments: Array.from({ length: 8 }, (_unused, index) => ({ kind: 'work' as const, start: index * 600, end: index * 600 + 97.5 })),
        costAll: 0.24,
      }),
      row({ title: 'Reviewer', outcome: undefined, end: 0, segments: [] }),
    ]
    expect(traceText({ run: '', findings: [' '], rows })).toBe(
      [
        'Trace',
        '- Pull request 27: failed, 43 min, $2.04, 144k tokens',
        '  - CI pipeline, lap 2: failed, 9 min',
        '  - Security review, part 2 of 3: objected, 9 min',
        '    - Cloud computer in use: 16 min, $0.13',
        '    - LLM gateway ×8: 7 done, 1 timed out, 13 min, $0.24',
        '  - Reviewer: 0 s',
        '',
      ].join('\n'),
    )
  })

  it('the list of all work: a line a piece of work, in the order it is given', () => {
    const doc = factoryDoc(
      [
        { id: 'src', role: 'source', by: 'system', makes: 'task', every: 100 },
        { id: 'agent', by: 'agent', workers: 1, takes: 100, cost: 1, tokens: 10, makes: 'pull-request' },
        { id: 'ci', by: 'code', workers: 1, takes: 150, outcomes: { passed: 0.5, failed: 0.5 } },
        { id: 'out', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'ci' },
        { id: 'e3', from: 'ci', to: 'out', on: 'passed' },
      ],
    )
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 0.5 * HOUR } }))
    const work: WorkRow[] = failuresFirst(workOf(run, graph, doc))
    const text = traceText({ run: sayRun(run, { doc, run, graph, workName: () => '' }), findings: [], rows: work })
    const lines = text.trimEnd().split('\n')
    expect(lines[0]).toMatch(/^\d+ pieces of work in 30 min: /)
    expect(lines[1]).toBe('')
    expect(lines[2]).toBe('Work')
    expect(lines.slice(3)).toHaveLength(work.length)
    expect(lines[3]).toMatch(/^- Pull request \d+: failed, \d+(\.\d)? min, \$1, 10 tokens$/)
    expect(lines[lines.length - 1]).toMatch(/^- (Task|Pull request) \d+: (done|still open), /)
    work.forEach((one, index) => expect(lines[3 + index].startsWith(`- ${one.name}: `)).toBe(true))
    // Work that is still in the factory reads as the view says it, never as the record's word for it.
    const open = work.filter((one) => one.fate === 'open')
    expect(open.length).toBeGreaterThan(0)
    expect(lines.filter((line) => /: still open, /.test(line))).toHaveLength(open.length)
    expect(text).not.toMatch(/: open\b/)

    // With the names of the shapes handed in, a line says where the work ended, as the dock's Ended column does.
    const where = (id: string): string | undefined => ({ agent: 'Coding agent', ci: 'CI pipeline', out: 'Production' })[id]
    const placed = traceText({ run: '', findings: [], rows: work, where }).trimEnd().split('\n')
    expect(placed[0]).toBe('Work')
    expect(placed[1]).toMatch(/^- Pull request \d+: failed at CI pipeline, \d+(\.\d)? min, \$1, 10 tokens$/)
    work.forEach((one, index) => {
      const how = one.fate === 'open' ? 'still open' : one.outcome
      expect(placed[1 + index].startsWith(`- ${one.name}: ${how} at ${where(one.endedAt as string)}, `)).toBe(true)
    })
    expect(placed.some((line) => /: still open at (Coding agent|CI pipeline), /.test(line))).toBe(true)
    expect(placed.some((line) => /: done at Production, /.test(line))).toBe(true)
    // A shape nobody has a name for, and a piece of work that left no trace at any shape: how it ended, and no more.
    expect(traceText({ run: '', findings: [], rows: work.slice(0, 1), where: () => undefined })).toBe(`Work\n${lines[3]}\n`)
    expect(traceText({ run: '', findings: [], rows: [{ ...work[0], endedAt: null }], where })).toBe(`Work\n${lines[3]}\n`)
  })

  it('a name or a sentence typed on two lines is one line of the text', () => {
    // Rows written by hand, and they stay so: names with line breaks and tabs in them, and a row with no name at all.
    const row = (input: Partial<TraceRow>): TraceRow => ({ id: 'v0:x:1', type: 'visit', parent: 'c0', children: [], depth: 1, case: 0, item: 0, station: 'x', cameBy: null, lap: 1, call: false, kind: 'task', title: 'Step', name: 'step', start: 0, end: 60, segments: [], waited: 0, held: 0, worked: 60, cost: 0, tokens: 0, costAll: 0, tokensAll: 0, recorded: false, spans: [], ...input })
    const rows = [row({ id: 'c0', type: 'work', parent: null, depth: 0, title: 'Tax form\n1040', outcome: 'done' }), row({ title: 'Two-line\r\n  label', outcome: 'done' }), row({ title: ' \t ', name: 'run\tstep', outcome: 'failed' }), row({ title: '', name: '' })]
    const text = traceText({ run: 'One piece of work,\ndone in 1 min.', findings: ['First line\nsecond line.', ' \n '], rows })
    expect(text).toBe(['One piece of work, done in 1 min.', '', 'Worth a look', '- First line second line.', '', 'Trace', '- Tax form 1040: done, 1 min', '  - Two-line label: done, 1 min', '  - run step: failed, 1 min', '  - A step: 1 min', ''].join('\n'))
    expect(text.split('\n').filter((line) => /^ *- /.test(line))).toHaveLength(rows.length + 1)
    const work: WorkRow = { case: 0, number: 1, name: 'Tax form\n1040', kind: 'task', fate: 'done', outcome: 'done', endedAt: 'x', born: 0, ended: 60, took: 60, waited: 0, cost: 0, tokens: 0, laps: 1, touches: 0, calls: 0, has: { failure: false, wait: false, person: false, call: false, memory: false }, segments: [] }
    expect(traceText({ run: '', findings: [], rows: [work], where: () => 'Client\nfolder' })).toBe('Work\n- Tax form 1040: done at Client folder, 1 min\n')
    // A name that ends with a mark of its own is followed by no colon.
    expect(traceText({ run: '', findings: [], rows: [row({ id: 'c0', type: 'work', parent: null, depth: 0, title: 'Where are we on the Acme close?', outcome: 'done' }), row({ title: 'Lead agent', outcome: 'done' })] })).toBe('Trace\n- Where are we on the Acme close? done, 1 min\n  - Lead agent: done, 1 min\n')
  })

  it('says only what it is given', () => {
    expect(traceText({ run: '', findings: [], rows: [] })).toBe('')
    expect(traceText({ run: 'No work entered.', findings: [], rows: [] })).toBe('No work entered.\n')
    expect(traceText({ run: 'One.', findings: ['Two.'], rows: [] })).toBe('One.\n\nWorth a look\n- Two.\n')
  })
})

describe('traceText is quick', () => {
  it('writes the list of all work of a working week, and the longest trace in it', () => {
    const spec = busyLine()
    const doc = factoryDoc(spec.shapes, spec.connectors)
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
    const work = failuresFirst(workOf(run, graph, doc))
    const longest = work.reduce((most, one) => (one.calls > most.calls ? one : most), work[0])
    const rows = [...traceOf(run, graph, readRun(run, graph), longest.case, { fold: false }).rows.values()]
    const where = (id: string): string | undefined => graph.stations.get(id)?.label
    const median = (write: () => string): [number, number] => {
      write() // once to warm up
      const times: number[] = []
      let lines = 0
      for (let i = 0; i < 7; i++) {
        const started = performance.now()
        lines = write().split('\n').length
        times.push(performance.now() - started)
      }
      times.sort((a, b) => a - b)
      return [times[3], lines]
    }
    const [list, listed] = median(() => traceText({ run: 'A week.', findings: [], rows: work, where }))
    const [one, traced] = median(() => traceText({ run: 'One.', findings: [], rows }))
    console.info(`traceText, a working week of busyLine: ${work.length} pieces of work ${list.toFixed(2)} ms; a trace of ${rows.length} rows ${one.toFixed(2)} ms (medians of 7)`)
    expect(listed).toBe(work.length + 4)
    expect(traced).toBe(rows.length + 4)
    // Loose bounds: many others share this machine.
    expect(list).toBeLessThan(200)
    expect(one).toBeLessThan(200)
  })
})
