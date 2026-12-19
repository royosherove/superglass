import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { factoryDoc, scenario } from '../src/factory/engine/testkit'
import type { RunningServer } from '../server'
import { runWritten } from './commands/factory'
import { viewActions } from './commands/view'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * The factory commands of the command line (docs/design/ai-factory-core.md, 7.5), run in-process: the worked
 * example of the agent skill on a workspace folder, on a file of its own, and against a running server.
 */

let root: string
let dir: string
const OPS = path.resolve(__dirname, '../skills/superglass/examples/ticket-line.ops.json')
const STORY = path.resolve(__dirname, '../skills/superglass/examples/ticket-line.scenario.json')

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

async function arch3d(args: string[], options: { stdin?: string; env?: NodeJS.ProcessEnv } = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => options.stdin ?? '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...options.env },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-factory-'))
  dir = path.join(root, 'ws')
  await mkdir(dir, { recursive: true })
  expect((await arch3d(['new', 'Ticket line', '--from-ops', OPS, '--dir', dir])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('superglass factory', () => {
  it('says how the diagram will run, and what is left to fix', async () => {
    const ran = await arch3d(['factory', 'ticket-line', '--dir', dir])
    expect(ran.code).toBe(EXIT.ok)
    const json = (await arch3d(['factory', 'ticket-line', '--dir', dir, '--json'])).json()
    expect(json.id).toBe('ticket-line')
    expect(json.shapes).toHaveLength(5)
    expect(json.connectors).toHaveLength(6)
    // What is printed is the API's text, whole: the parts, and what is left to fix with its fixes by name.
    expect(ran.out).toBe(json.text.trimEnd())
    expect(ran.out).toContain('n4 "Reviewer" [reviewer]: a person')
    expect(json.problems[0]).toMatchObject({ level: 'warning', group: 'Worth fixing', code: 'badEndsHere' })
    expect(ran.out).toContain('To fix (1 worth fixing):')
    for (const fix of json.problems[0].fixes) expect(ran.out).toContain(`"${fix}"`)
  })

  it('exits 3 for a diagram that is not there', async () => {
    expect((await arch3d(['factory', 'nope', '--dir', dir])).code).toBe(EXIT.notFound)
  })
})

describe('superglass scenario and scenarios', () => {
  it('sets a scenario from a JSON file and shows it with its steps numbered', async () => {
    const set = await arch3d(['scenario', 'ticket-line', 'Ticket to merged pull request', '--from', STORY, '--dir', dir])
    expect(set.code).toBe(EXIT.ok)
    expect(set.out).toContain('Made scenario s1 in')
    expect(set.out).toContain('    3. n3 "CI" -> n2 "Coding agent" (e4): CI is red: the change goes back to the agent.')
    expect(set.out).toContain('Run it with: npx superglass run "ticket-line" "Ticket to merged pull request"')
    const shown = await arch3d(['scenario', 'ticket-line', 'ticket to merged pull request', '--dir', dir])
    expect(shown.code).toBe(EXIT.ok)
    expect(shown.out).toContain('Scenario "Ticket to merged pull request" (s1): one piece of work')
    expect(shown.out).toMatch(/ {4}- Merged within two hours \(lead time under 2 h\)/i)
    expect((await arch3d(['scenario', 'ticket-line', 's1', '--dir', dir, '--json'])).json().scenario).toMatchObject({ id: 's1', builtIn: false, problems: [] })
  })

  it('takes the JSON from standard input, a bare list as the steps, and reports a step that cannot happen', async () => {
    const set = await arch3d(['scenario', 'ticket-line', 'Jump', '--from', '-', '--dir', dir], { stdin: JSON.stringify(['Ticket -> Coding agent', { hop: 'approved', say: 'Out.' }]) })
    expect(set.code).toBe(EXIT.ok)
    expect(set.out).toContain('Made scenario s2')
    expect(set.out).toMatch(/Cannot happen on the drawing as it is:\n {4}- Step 2 /)
    const dry = await arch3d(['scenario', 'ticket-line', 'Jump', '--remove', '--dry-run', '--dir', dir])
    expect(dry.out).toContain('Dry run: nothing was changed. Removed scenario s2')
  })

  it('refuses a step on a connector that is not there (exit 4), and JSON it cannot read (exit 2)', async () => {
    const refused = await arch3d(['scenario', 'ticket-line', 'Wrong', '--from', '-', '--dir', dir], { stdin: '{"steps":["Ticket -> CI"]}' })
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('no connector goes from "Ticket" (n1) to "CI" (n3).')
    expect((await arch3d(['scenario', 'ticket-line', 'Wrong', '--from', '-', '--dir', dir], { stdin: '{steps' })).code).toBe(EXIT.usage)
    expect((await arch3d(['scenario', 'ticket-line', 'Wrong', '--from', STORY, '--remove', '--dir', dir])).code).toBe(EXIT.usage)
    // One mistake, one code: a scenario that is not there is refused (4), as "run" and "view … scenario" answer it; 3 is for a diagram that is not there.
    const missing = await arch3d(['scenario', 'ticket-line', 'Nope', '--dir', dir])
    expect(missing.code).toBe(EXIT.refused)
    expect((await arch3d(['run', 'ticket-line', 'Nope', '--dir', dir])).code).toBe(EXIT.refused)
    expect((await arch3d(['scenario', 'ticket-line', 'Nope', '--remove', '--dir', dir])).code).toBe(EXIT.refused)
    expect((await arch3d(['scenario', 'nope', 'Nope', '--dir', dir])).code).toBe(EXIT.notFound)
    expect(missing.err).toContain('Scenarios: "Ticket to merged pull request" (s1), "Jump" (s2), "A working day" (builtin:day).')
  })

  it('names a new scenario in the line to copy only where a shell hands the name on as it is: else the line leaves a place for it', async () => {
    // Typed beside the folder the command runs in, so that the line reads the same on every machine.
    const file = 'named.superglass.json'
    expect((await arch3d(['new', 'Named', '--file', file, '--from-ops', OPS])).code).toBe(EXIT.ok)
    const toCopy = async (typed: string): Promise<string> => {
      const set = await arch3d(['scenario', file, '--add-step', 'x', '--', typed])
      expect(set.code).toBe(EXIT.ok)
      // oxlint-disable-next-line no-control-regex -- checking that no control character is said
      expect(set.out).not.toMatch(/[\u007f-\u009f]/)
      return set.out.split('\n').find((line) => line.startsWith('Run it with: ')) ?? ''
    }
    expect(await toCopy('--keep=x')).toBe(`Run it with: npx superglass run "${file}" <the name of the scenario>`)
    expect(await toCopy("The reviewer's day (2)")).toBe(`Run it with: npx superglass run "${file}" "The reviewer's day (2)"`)
    expect(await toCopy('d'.repeat(60))).toBe(`Run it with: npx superglass run "${file}" "${'d'.repeat(60)}"`)
    expect(await toCopy('d'.repeat(61))).toBe(`Run it with: npx superglass run "${file}" <the name of the scenario>`)
    expect(await toCopy(`Pay\u009b2J\u0085${'x'.repeat(150)}`)).toBe(`Run it with: npx superglass run "${file}" <the name of the scenario>`)
    expect(await toCopy('Pay\u202ements')).toBe(`Run it with: npx superglass run "${file}" <the name of the scenario>`)
    // What a shell or the command itself would read as something else than a name.
    for (const read of ['The "big" day', 'Cost in $HOME', 'Day $(x)', 'Day `x`', 'Back\\slash', 'All done!', '100%']) expect(await toCopy(read), read).toBe(`Run it with: npx superglass run "${file}" <the name of the scenario>`)
  })

  it('names the scenarios that are there by the first five, each as a message says a text, and says how many more there are', async () => {
    const file = path.join(root, 'many.superglass.json')
    expect((await arch3d(['new', 'Many', '--file', file, '--from-ops', OPS])).code).toBe(EXIT.ok)
    for (const name of ['One', `Pay\u202ements ${'x'.repeat(70)}`, 'Three', 'Four', 'Five', 'Six', 'Seven']) expect((await arch3d(['scenario', file, name, '--add-step', 'x'])).code).toBe(EXIT.ok)
    const missing = await arch3d(['scenario', file, 'Nope'])
    expect(missing.code).toBe(EXIT.refused)
    expect(missing.err).toContain(`Scenarios: "One" (s1), "Pay\\u202ements ${'x'.repeat(50)}…" (s2), "Three" (s3), "Four" (s4), "Five" (s5) and 3 more.`)
  })

  it('lists them, its own first, and removes one', async () => {
    const listed = await arch3d(['scenarios', 'ticket-line', '--dir', dir])
    expect(listed.out).toContain('2 scenarios of its own, and the one every diagram has:')
    expect(listed.out).toContain('  "Ticket to merged pull request" (s1): one piece of work, 6 steps, 1 expectation')
    expect(listed.out).toContain('  "Jump" (s2): one piece of work, 2 steps, 1 that cannot happen')
    expect(listed.out).toContain('  "A working day" (builtin:day, built in): a stream for a working day')
    const removed = await arch3d(['scenario', 'ticket-line', 'Jump', '--remove', '--dir', dir])
    expect(removed.code).toBe(EXIT.ok)
    expect(removed.out).toContain('Removed scenario s2')
    expect((await arch3d(['scenarios', 'ticket-line', '--dir', dir, '--json'])).json().scenarios.map((scenario: { id: string }) => scenario.id)).toEqual(['s1', 'builtin:day'])
  })
})

describe('superglass run', () => {
  it('runs the first scenario and prints a scorecard that makes sense', async () => {
    const ran = await arch3d(['run', 'ticket-line', '--dir', dir])
    expect(ran.code).toBe(EXIT.ok)
    // One piece of work, told: the headline the strip shows first, and that it is simulated last.
    const json = (await arch3d(['run', 'ticket-line', '--dir', dir, '--json'])).json()
    expect(json).toMatchObject({ part: 'lead', headline: 'Done in 1.2 h, $1.80', totals: { started: 1, done: 1, cost: 1.8, tokens: 120_000 } })
    expect(json.checks).toEqual([{ say: 'Merged within two hours', value: json.totals.leadTime.typical, passed: true }])
    expect(ran.out).toBe(json.text.trimEnd())
    expect(ran.out.split('\n')[0]).toBe('Done in 1.2 h, $1.80')
    expect(ran.out.split('\n').at(-1)).toMatch(/^Simulated in Superglass, run 1\./)
  })

  it('takes a scenario, a seed, as drawn, keeps a run and compares a later one with it, and traces a piece of work', async () => {
    const kept = await arch3d(['run', 'ticket-line', 'A working day', '--keep', 'baseline', '--dir', dir])
    expect(kept.code).toBe(EXIT.ok)
    expect(kept.out).toContain('Reviewer')
    expect(kept.out).toContain('Kept as "baseline"')
    const file = JSON.parse(await readFile(path.join(dir, 'ticket-line.superglass.json'), 'utf8'))
    expect(file.factory.kept.map((entry: { name: string }) => entry.name)).toEqual(['baseline'])
    const compared = await arch3d(['run', 'ticket-line', 'a working day', '--seed', '7', '--compare', 'baseline', '--trace', 'first', '--dir', dir])
    expect(compared.code).toBe(EXIT.ok)
    expect(compared.out).toContain('Simulated in Superglass, run 7.')
    expect(compared.out).toMatch(/Compared with the kept run "baseline":\n {2}- done: \d+ in this run, \d+ there/)
    const drawn = await arch3d(['run', 'ticket-line', 'A working day', '--as-drawn', '--compare', 'as-drawn', '--dir', dir])
    expect(drawn.code).toBe(EXIT.refused)
    expect(drawn.err).toContain('already the factory as drawn')
    const json = (await arch3d(['run', 'ticket-line', 'A working day', '--compare', 'as-drawn', '--dir', dir, '--json'])).json()
    expect(json).toMatchObject({ id: 'ticket-line', scenario: { id: 'builtin:day' }, seed: 1, stopped: 'timeUp', comparison: { with: 'the factory as drawn' } })
    expect(json.totals.started).toBeGreaterThan(1)
  })

  it('exits 4 when a check of the scenario failed, and for a scenario that is not there; 2 for a seed that is not a number', async () => {
    await arch3d(['scenario', 'ticket-line', 'Strict', '--from', '-', '--dir', dir], { stdin: JSON.stringify({ expects: [{ measure: 'cost', is: 'under', value: 0.5, say: 'Under half a dollar' }] }) })
    const failed = await arch3d(['run', 'ticket-line', 'Strict', '--dir', dir])
    expect(failed.code).toBe(EXIT.refused)
    expect(failed.out).toContain('Under half a dollar')
    expect((await arch3d(['run', 'ticket-line', 'Strict', '--dir', dir, '--json'])).json().checks).toEqual([{ say: 'Under half a dollar', value: 0.9, passed: false }])
    await arch3d(['scenario', 'ticket-line', 'Strict', '--remove', '--dir', dir])
    const unknown = await arch3d(['run', 'ticket-line', 'Nope', '--dir', dir])
    expect(unknown.code).toBe(EXIT.refused)
    expect(unknown.err).toContain('"scenario" "Nope" is not the id or the name of a scenario of this diagram.')
    expect((await arch3d(['run', 'ticket-line', '--seed', 'lucky', '--dir', dir])).code).toBe(EXIT.usage)
  })

  it('refuses --what-if= and --keep= with nothing after the sign, and of two wrong flags the one that is read first: --part, then --lucks, --keep, --trace, --at', async () => {
    const refusal = async (...flags: string[]): Promise<string> => {
      const ran = await arch3d(['run', 'ticket-line', ...flags, '--dir', dir])
      expect(ran.code).toBe(EXIT.usage)
      expect(ran.out).toBe('')
      return ran.err
    }
    const said = (sentence: string): string => `superglass: ${sentence}\nRun "npx superglass run --help" for its options.`
    expect(await refusal('--what-if=')).toBe(said("--what-if needs the name of one of the scenario's what-ifs, or none."))
    expect(await refusal('--keep=')).toBe(said('--keep needs a name to keep the run under.'))
    // Each pair is typed with the flag that is read later in front: the answer goes by the order of reading, not of typing.
    expect(await refusal('--lucks', 'x', '--part', 'x')).toBe(said('--part must be one of lead, load; got "x".'))
    expect(await refusal('--keep=', '--lucks', 'x')).toBe(said('--lucks must be a whole number from 2 to 200, not "x".'))
    expect(await refusal('--trace', 'x', '--keep=')).toBe(said('--keep needs a name to keep the run under.'))
    expect(await refusal('--at', 'x', '--trace', 'x')).toBe(said('--trace must be one of lead, slowest, costliest, failed, or the number of a piece of work; got "x".'))
    expect(await refusal('--at', 'x')).toBe(said('--at must be a moment of the run in seconds (0 or more), or worst; got "x".'))
  })

  it('reads the flags of run into the request with no diagram opened: none stays none, a moment is the word worst or a number of seconds, and a count of lucks that is no whole number is refused', () => {
    const flags = (values: Parameters<typeof runWritten>[0]['values']): Parameters<typeof runWritten>[0] => ({ values, positionals: ['ticket-line'] })
    expect(runWritten(flags({}), undefined)).toEqual({})
    expect(runWritten(flags({ 'what-if': 'none' }), 'Strict')).toEqual({ scenario: 'Strict', whatIf: 'none' })
    expect(runWritten(flags({ at: 'worst' }), undefined)).toEqual({ at: 'worst' })
    expect(runWritten(flags({ at: '90' }), undefined)).toEqual({ at: 90 })
    expect(() => runWritten(flags({ lucks: '2.5' }), undefined)).toThrow(/^--lucks must be a whole number from 2 to 200, not "2\.5"\.$/)
  })

  it('exits 4 where the run ended too big and the scenario has a check: the check is not judged, and the text says where the run stopped', async () => {
    // Work arrives a hundred times a second at a shape that takes a day for each: the run ends at the count of work under way.
    const drawn = factoryDoc(
      [{ id: 'in', role: 'source', every: 0.01 }, { id: 'a', takes: 86_400, workers: 1 }, { id: 'end' }],
      [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'end' }],
    )
    const checked = scenario({ id: 'flood', name: 'A flood', load: 'stream', clock: { lasts: 7200 }, expects: [{ measure: 'done', is: 'under', value: 10, say: 'Fewer than ten done' }] })
    const file = path.join(root, 'flood.superglass.json')
    await writeFile(file, JSON.stringify({ ...drawn, factory: { ...drawn.factory!, scenarios: [checked] } }))
    const ran = await arch3d(['run', file, 'A flood'])
    expect(ran.code).toBe(EXIT.refused)
    const why = 'This run stopped at its limit of 125,000 pieces of work and calls under way at once.'
    expect(ran.out).toContain('- Fewer than ten done: not checked\n')
    expect(ran.out).toContain(`Not checked: t${why.slice(1)}`)
    expect(ran.out).not.toMatch(/\((not )?met\)/)
    const json = (await arch3d(['run', file, 'A flood', '--json'])).json()
    expect([json.stopped, json.checks, json.notChecked]).toEqual(['tooBig', [{ say: 'Fewer than ten done', value: null, passed: null }], { why }])
  })

  it('works on a file of its own, with no workspace and no server', async () => {
    const file = path.join(root, 'line.superglass.json')
    expect((await arch3d(['new', 'Line', '--file', file, '--from-ops', OPS])).code).toBe(EXIT.ok)
    expect((await arch3d(['scenario', file, 'Story', '--from', STORY])).code).toBe(EXIT.ok)
    const ran = await arch3d(['run', file, 'Story', '--keep', 'first try'])
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out.split('\n')[0]).toBe('Done in 1.2 h, $1.80')
    expect(JSON.parse(await readFile(file, 'utf8')).factory.kept[0].name).toBe('first try')
    expect((await arch3d(['factory', file])).out).toContain('To fix (')
  })

  it('undo takes a change back and leaves a run that was kept after it, in a workspace folder and in a file of its own', async () => {
    const change = path.join(root, 'three-reviewers.ops.json')
    await writeFile(change, JSON.stringify([{ op: 'updateShape', shape: 'Reviewer', factory: { workers: 3 } }]))
    const own = path.join(root, 'undo-own.superglass.json')
    expect((await arch3d(['new', 'Undo own', '--file', own, '--from-ops', OPS])).code).toBe(EXIT.ok)
    expect((await arch3d(['new', 'Undo line', '--from-ops', OPS, '--dir', dir])).code).toBe(EXIT.ok)
    const places: Array<{ diagram: string; where: string[]; file: string }> = [
      { diagram: 'undo-line', where: ['--dir', dir], file: path.join(dir, 'undo-line.superglass.json') },
      { diagram: own, where: [], file: own },
    ]
    for (const { diagram, where, file } of places) {
      expect((await arch3d(['apply', diagram, change, ...where])).code).toBe(EXIT.ok)
      expect((await arch3d(['run', diagram, '--keep', 'baseline', ...where])).code).toBe(EXIT.ok)
      expect(JSON.parse(await readFile(file, 'utf8')).nodes.n4.factory).toEqual({ takes: 1800, workers: 3 })
      expect((await arch3d(['undo', diagram, ...where])).code).toBe(EXIT.ok)
      const after = JSON.parse(await readFile(file, 'utf8'))
      // The design change is gone; the record of what was seen is not.
      expect(after.nodes.n4.factory).toEqual({ takes: 1800 })
      expect(after.factory.kept.map((entry: { name: string }) => entry.name)).toEqual(['baseline'])
      const compared = await arch3d(['run', diagram, '--compare', 'baseline', ...where])
      expect(compared.code).toBe(EXIT.ok)
      expect(compared.out).toContain('Compared with the kept run "baseline" (the factory or the scenario has changed since it was kept):')
    }
  })
})

describe('superglass check', () => {
  it('adds what would not work in a run to what it says about the picture, and exits by the picture alone', async () => {
    const checked = await arch3d(['check', 'ticket-line', '--dir', dir])
    expect(checked.code).toBe(EXIT.ok)
    expect(checked.out).toMatch(/^Nothing to fix:/)
    // After the picture: what is left to fix as a factory, as Build lists it, with the fixes by name.
    // (How many there are is the list's own: what the drawing leaves to fix, then what its scenarios do.)
    expect(checked.out).toMatch(/\n\nAs a factory, to fix \(\d+ worth fixing\):\n {2}1\. Worth fixing: .*\(badEndsHere\)\n {5}Fixes: "/)
    const json = (await arch3d(['check', 'ticket-line', '--dir', dir, '--json'])).json()
    expect(json.findings).toEqual([])
    expect(json.factory[0]).toMatchObject({ level: 'warning', group: 'Worth fixing', code: 'badEndsHere' })
    expect(json.factory).toEqual((await arch3d(['factory', 'ticket-line', '--dir', dir, '--json'])).json().problems)
  })

  it('says nothing more for a diagram with nothing in the way of a run', async () => {
    const file = path.join(root, 'two.superglass.json')
    await writeFile(path.join(root, 'two.ops.json'), JSON.stringify([{ op: 'addShape', concept: 'new-ticket', label: 'Ticket' }, { op: 'addShape', concept: 'claude-code', label: 'Agent' }, { op: 'connect', from: 'Ticket', to: 'Agent' }, { op: 'layout' }]))
    await arch3d(['new', 'Two', '--file', file, '--from-ops', path.join(root, 'two.ops.json')])
    const checked = await arch3d(['check', file])
    expect(checked.out).not.toContain('As a factory, to fix')
  })
})

describe('superglass view … scenario', () => {
  it('turns the command line into the two view actions, steps counted from 1', () => {
    expect(viewActions('scenario', ['Ticket to merged pull request'])).toEqual([{ type: 'factory', mode: 'factory', scenario: 'Ticket to merged pull request' }])
    expect(viewActions('scenario', ['s1'], { view: 'story', play: true })).toEqual([{ type: 'factory', mode: 'factory', view: 'story', scenario: 's1' }, { type: 'playback', do: 'play' }])
    expect(viewActions('scenario', ['s1'], { view: 'simulate', beat: 4 })).toEqual([{ type: 'factory', mode: 'factory', view: 'simulate', scenario: 's1' }, { type: 'playback', do: 'pause', beat: 3 }])
    expect(() => viewActions('scenario', [])).toThrow(/needs one scenario/)
    expect(() => viewActions('scenario', ['s1'], { view: 'watch' })).toThrow(/--view must be one of build, story, simulate, observe/)
    expect(() => viewActions('scenario', ['s1'], { play: true, beat: 2 })).toThrow(/either --play or --beat/)
  })

  describe('against a running server', () => {
    let running: RunningServer

    beforeAll(async () => {
      const appDir = path.join(root, 'app')
      await mkdir(appDir, { recursive: true })
      await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
      running = await startServer({ dir, port: 0, appDir })
    })

    afterAll(async () => {
      await running.close()
    })

    it('the factory commands talk to the server, and a kept run is a new revision there', async () => {
      const server = ['--server', running.url]
      expect((await arch3d(['factory', 'ticket-line', ...server])).out).toContain('To fix (')
      expect((await arch3d(['scenarios', 'ticket-line', ...server])).out).toContain('"Ticket to merged pull request" (s1)')
      const before = (await arch3d(['show', 'ticket-line', ...server, '--json'])).json().revision
      const ran = await arch3d(['run', 'ticket-line', 'A working day', '--keep', 'on the server', ...server, '--json'])
      expect(ran.code).toBe(EXIT.ok)
      expect(ran.json().revision).toBe(before + 1)
      expect(ran.json().kept.name).toBe('on the server')
    })

    it('view scenario is sent to the tabs; with none open it says nobody saw it and exits 5', async () => {
      const sent = await arch3d(['view', 'ticket-line', 'scenario', 'Ticket to merged pull request', '--view', 'story', '--play', '--server', running.url, '--json'])
      expect(sent.code).toBe(EXIT.unavailable)
      expect(sent.json().actions).toEqual([{ type: 'factory', mode: 'factory', view: 'story', scenario: 's1' }, { type: 'playback', do: 'play' }])
      const unknown = await arch3d(['view', 'ticket-line', 'scenario', 'Nope', '--server', running.url])
      expect(unknown.code).toBe(EXIT.refused)
      expect(unknown.err).toContain('"scenario" "Nope" is not the id or the name of a scenario of this diagram.')
    })
  })
})
