import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { applyOps, createFromOps, FACTORY_LENS_IDS } from '../src/api'
import { toFixText } from './commands/diagrams'
import { inFlags } from './commands/factory'
import { optionsInFlags } from './commands/output'
import { interfaceRefused, presentInWords, scenarioActions, scenarioRefusalInFlags, viewActions, workNamed } from './commands/view'
import { EXIT } from './errors'
import { noSuchStep, resultLine } from './format'
import type { Io } from './io'
import { COMMANDS, run } from './run'

/**
 * What the specification adds to the command line (docs/design/ai-factory-spec.md, 12.3 and 13), run in-process
 * on the worked example of the agent skill: a run by its part and with a what-if, the one view command, what
 * is exported besides the diagram, and what the commands say of findings and of the new operations.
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

async function arch3d(args: string[], options: { stdin?: string } = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => options.stdin ?? '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

const BUSY = { load: 'stream', clock: { lasts: 28_800 }, whatIfs: [{ name: 'Two reviewers', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }] }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-surface-'))
  dir = path.join(root, 'ws')
  await mkdir(dir, { recursive: true })
  expect((await arch3d(['new', 'Ticket line', '--from-ops', OPS, '--dir', dir])).code).toBe(EXIT.ok)
  expect((await arch3d(['scenario', 'ticket-line', 'Ticket to merged pull request', '--from', STORY, '--dir', dir])).code).toBe(EXIT.ok)
  expect((await arch3d(['scenario', 'ticket-line', 'A busy day', '--from', '-', '--dir', dir], { stdin: JSON.stringify(BUSY) })).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('superglass run: a part, a what-if, a comparison, a trace', () => {
  it('runs the lead or the load and prints the headline first', async () => {
    const lead = (await arch3d(['run', 'ticket-line', 'A busy day', '--part', 'lead', '--dir', dir, '--json'])).json()
    const load = (await arch3d(['run', 'ticket-line', 'A busy day', '--part', 'load', '--dir', dir, '--json'])).json()
    expect(lead.part).toBe('lead')
    expect(lead.totals.started).toBe(1)
    expect(load.part).toBe('load')
    expect(load.totals.started).toBeGreaterThan(1)
    const printed = await arch3d(['run', 'ticket-line', 'A busy day', '--part', 'load', '--dir', dir])
    expect(printed.code).toBe(EXIT.ok)
    expect(printed.out.split('\n')[0]).toBe(load.headline)
    // The lead twice is the same line, and the same as a file of its own gives.
    const again = await arch3d(['run', 'ticket-line', 'A busy day', '--part', 'lead', '--dir', dir])
    expect(again.out.split('\n')[0]).toBe(lead.headline)
    expect((await arch3d(['run', path.join(dir, 'ticket-line.superglass.json'), 'A busy day', '--part', 'lead'])).out.split('\n')[0]).toBe(lead.headline)
  })

  it('runs with a what-if, named before the headline, and sets it beside the run without it', async () => {
    const tried = await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'Two reviewers', '--compare', 'no-what-if', '--dir', dir])
    expect(tried.code).toBe(EXIT.ok)
    expect(tried.out.split('\n')[0]).toMatch(/^What if: Two reviewers · /)
    const json = (await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'Two reviewers', '--compare', 'no-what-if', '--dir', dir, '--json'])).json()
    expect(json).toMatchObject({ part: 'load', whatIf: 'Two reviewers', comparison: { what: 'noWhatIf' } })
    expect(tried.out.split('\n')[0]).toBe(`What if: Two reviewers · ${json.headline}`)
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'none', '--dir', dir, '--json'])).json().whatIf).toBeNull()
  })

  it('a what-if is set beside the same run without it unasked, as the stage does: the verdict is the card\'s', async () => {
    const asked = await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'Two reviewers', '--compare', 'no-what-if', '--dir', dir])
    const unasked = await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'Two reviewers', '--dir', dir])
    expect(unasked.code).toBe(EXIT.ok)
    expect(unasked.out).toBe(asked.out)
    expect(unasked.out).toContain('Compared with no what-if.')
    expect(unasked.out).toMatch(/\(was /)
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'Two reviewers', '--dir', dir, '--json'])).json().comparison.what).toBe('noWhatIf')
    // Another comparison that was asked for stands; no what-if, and the factory as drawn, are compared with nothing unasked.
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'Two reviewers', '--compare', 'as-drawn', '--dir', dir, '--json'])).json().comparison.what).toBe('asDrawn')
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'none', '--dir', dir, '--json'])).json().comparison).toBeUndefined()
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--dir', dir, '--json'])).json().comparison).toBeUndefined()
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--as-drawn', '--dir', dir, '--json'])).json().comparison).toBeUndefined()
  })

  it('a what-if that is not there exits 4 with the names that are; a part or a trace that is not one exits 2', async () => {
    const missing = await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'Three reviewers', '--dir', dir])
    expect(missing.code).toBe(EXIT.refused)
    expect(missing.err).toContain('"Two reviewers"')
    const part = await arch3d(['run', 'ticket-line', '--part', 'both', '--dir', dir])
    expect(part.code).toBe(EXIT.usage)
    expect(part.err).toContain('--part must be one of lead, load; got "both".')
    const trace = await arch3d(['run', 'ticket-line', '--trace', 'quickest', '--dir', dir])
    expect(trace.code).toBe(EXIT.usage)
    expect(trace.err).toContain('--trace must be one of lead, slowest, costliest, failed, or the number of a piece of work; got "quickest".')
    for (const which of ['lead', 'slowest', 'costliest', 'failed', 'first', '1']) {
      expect((await arch3d(['run', 'ticket-line', 'A busy day', '--trace', which, '--dir', dir])).code).toBe(EXIT.ok)
    }
  })

  it('a refusal is said with the flags that were typed, and a value that is not one points at the command\'s own help', async () => {
    const compare = await arch3d(['run', 'ticket-line', 'A busy day', '--compare', 'best', '--dir', dir])
    expect(compare.code).toBe(EXIT.refused)
    expect(compare.err).toBe('superglass: --compare "best" is not as-drawn, no-what-if, the name of a what-if of this scenario or the name of a kept run. What-ifs of "A busy day": "Two reviewers". No run has been kept in this diagram yet: keep one with --keep <a name>.')
    const both = await arch3d(['run', 'ticket-line', 'A busy day', '--as-drawn', '--what-if', 'Two reviewers', '--dir', dir])
    expect(both.code).toBe(EXIT.refused)
    expect(both.err).toBe('superglass: --as-drawn leaves out the scenario\'s changes and every what-if, so a run as drawn has no what-if: give --as-drawn or --what-if "Two reviewers", not both. To see the two side by side, give --what-if with --compare as-drawn.')
    // Every refusal of a run the one reader has, on a folder and on a file: none names a field of the API.
    const file = path.join(dir, 'ticket-line.superglass.json')
    const refused = [
      ['--compare', 'no-what-if'],
      ['--as-drawn', '--compare', 'as-drawn'],
      ['--as-drawn', '--compare', 'no-what-if'],
      ['--as-drawn', '--compare', 'Two reviewers'],
      ['--what-if', 'Two reviewers', '--compare', 'Two reviewers'],
      ['--what-if', 'Three reviewers'],
      ['--trace', '0'],
      ['--seed', '90071992547409930'],
    ]
    for (const flags of refused) {
      for (const where of [['ticket-line', 'A busy day', '--dir', dir], [file, 'A busy day']]) {
        const ran = await arch3d(['run', ...where, ...flags])
        expect([flags, ran.code]).toEqual([flags, EXIT.refused])
        expect(ran.err).not.toMatch(/"(asDrawn|noWhatIf|whatIf|compare|keep|trace|seed|part)"|\b[Ss]end /)
        expect(ran.err).toMatch(/--(compare|as-drawn|what-if|trace|seed)\b/)
      }
    }
    expect((await arch3d(['run', 'ticket-line', 'Nope', '--dir', dir])).err).toContain('superglass: "scenario" "Nope" is not the id or the name of a scenario of this diagram.')
    expect(inFlags('This run has no what-if, so "compare": "noWhatIf" would compare it with itself. Send "whatIf" too (What-ifs of "X": "A".), or compare with "asDrawn" or a kept run.')).toBe(
      'This run has no what-if, so --compare no-what-if would compare it with itself. Give --what-if too (What-ifs of "X": "A".), or compare with as-drawn or a kept run.',
    )
    // A value that is not one: the help that applies is the command's own.
    for (const [args, command] of [
      [['run', 'ticket-line', '--part', 'both', '--dir', dir], 'run'],
      [['run', 'ticket-line', '--seed', 'x', '--dir', dir], 'run'],
      [['run', 'ticket-line', '--trace', 'quickest', '--dir', dir], 'run'],
      [['export', 'ticket-line', '--what', 'scorecard', '--format', 'md', '--dir', dir], 'export'],
      [['export', 'ticket-line', '--lens', 'heat', '--format', 'png', '--dir', dir], 'export'],
    ] as const) {
      const ran = await arch3d([...args])
      expect([args, ran.code]).toEqual([args, EXIT.usage])
      expect(ran.err).toContain(`Run "npx superglass ${command} --help" for its options.`)
      expect(ran.err).not.toContain('for the commands')
    }
  })

  it('the help names every flag, and says what a lead and a load are', async () => {
    const help = (await arch3d(['run', '--help'])).out
    for (const flag of ['--part <part>', '--what-if <name>', '--compare <what>', '--trace <which>', '--seed <n>', '--lucks <n>', '--as-drawn', '--keep <name>']) expect(help).toContain(flag)
    expect(help).toContain('no-what-if')
    expect(help).toContain('The first line is the headline the app\'s strip shows')
    expect(help).toContain('The result is simulated.')
  })
})

describe('superglass scenario and scenarios', () => {
  it('the help says how a story goes inside a shape, and that one that stays outside lets the inside run by itself', async () => {
    const help = (await arch3d(['scenario', '--help'])).out
    expect(help).toContain('A story goes inside a shape along the connectors of its inner diagram: say "diagram" on the step or on the')
    expect(help).toContain('or nothing when its shapes are in one diagram only')
    expect(help).toContain('that stays outside a shape lets the inside run by itself.')
    for (const field of ['"whatIfs"', '"preset"', '"label"', '"title"', '"notes"', '"shows"']) expect(help).toContain(field)
  })

  it('lists the one built-in scenario, and a scenario\'s what-ifs', async () => {
    const listed = await arch3d(['scenarios', 'ticket-line', '--dir', dir])
    expect(listed.out).toContain('2 scenarios of its own, and the one every diagram has:')
    // What a scenario sends is said as the app says a load.
    expect(listed.out).toContain('  "A busy day" (s2): a stream for a working day, 1 what-if')
    expect(listed.out).toContain('  "A working day" (builtin:day, built in): a stream for a working day')
    expect(listed.out).toContain('  "Ticket to merged pull request" (s1): one piece of work, 6 steps')
  })
})

describe('superglass view … scenario: the one view command', () => {
  it('turns every option into the fields of the two view actions', () => {
    expect(viewActions('scenario', ['Month-end close'], { view: 'observe', part: 'load', whatIf: 'A second reviewer', lens: 'memory', work: 'slowest', pick: 'Inbox', present: true })).toEqual([
      { type: 'factory', mode: 'factory', view: 'observe', scenario: 'Month-end close', part: 'load', whatIf: 'A second reviewer', lens: 'memory', present: true },
      { type: 'playback', do: 'pause', follow: 'slowest', pick: 'Inbox' },
    ])
    // No what-if is null; a number is a piece of work; "first" is the lead; a moment instead of a step; playing does not pause.
    expect(viewActions('scenario', ['s1'], { whatIf: 'None', work: '27', time: 90 })).toEqual([{ type: 'factory', mode: 'factory', scenario: 's1', whatIf: null }, { type: 'playback', do: 'pause', time: 90, follow: 27 }])
    expect(viewActions('scenario', ['s1'], { work: 'first', play: true })).toEqual([{ type: 'factory', mode: 'factory', scenario: 's1' }, { type: 'playback', do: 'play', follow: 'lead' }])
    expect(viewActions('scenario', ['s1'], { present: false })).toEqual([{ type: 'factory', mode: 'factory', scenario: 's1', present: false }])
    // With no scenario named (the MCP tool's way) the tab keeps the one it has in hand.
    expect(scenarioActions({ lens: 'people' })).toEqual([{ type: 'factory', mode: 'factory', lens: 'people' }])
    expect(workNamed('Costliest')).toBe('costliest')
    expect(workNamed('quickest')).toBeUndefined()
  })

  it('sends no interface where nothing but presenting or a slide is asked, the interface that is asked, and AI factory as before for everything else', () => {
    expect(scenarioActions({ present: true })).toEqual([{ type: 'factory', present: true }])
    expect(scenarioActions({ slide: 'next' })).toEqual([{ type: 'factory', slide: 'next' }])
    expect(scenarioActions({ present: true, slide: 3 })).toEqual([{ type: 'factory', present: true, slide: 3 }])
    expect(scenarioActions({ present: true, interface: 'basic' })).toEqual([{ type: 'factory', mode: 'basic', present: true }])
    expect(scenarioActions({ interface: 'factory', slide: 'first' })).toEqual([{ type: 'factory', mode: 'factory', slide: 'first' }])
    expect(scenarioActions({ present: true, lens: 'people' })).toEqual([{ type: 'factory', mode: 'factory', lens: 'people', present: true }])
    expect(scenarioActions({ present: true, play: true })[0]).toEqual({ type: 'factory', mode: 'factory', present: true })
    expect(scenarioActions({})).toEqual([{ type: 'factory', mode: 'factory' }])
    // "basic" beside what belongs to AI factory is refused in one sentence that names both
    expect(interfaceRefused({ interface: 'basic', view: 'story' })).toBe('"interface": "basic" does not go with "view": a scenario, a view, a part, a what-if, a lens, a step, a moment, a piece of work and a shape to point at belong to AI factory. Leave one of the two out.')
    expect(interfaceRefused({ interface: 'basic', pick: 'Reviewer' })).toContain('does not go with "pick"')
    expect(interfaceRefused({ interface: 'basic', present: true, slide: 2 })).toBeNull()
    expect(interfaceRefused({ interface: 'factory', view: 'story' })).toBeNull()
  })

  it('the verb present starts a presentation where the tab is, turns a slide by one word more, and ends it; the word after present is read in any capitals', () => {
    expect(viewActions('present', [])).toEqual([{ type: 'factory', present: true }])
    expect(viewActions('present', ['next'])).toEqual([{ type: 'factory', slide: 'next' }])
    expect(viewActions('present', ['Back'])).toEqual([{ type: 'factory', slide: 'back' }])
    expect(viewActions('present', ['NEXT'])).toEqual([{ type: 'factory', slide: 'next' }])
    expect(viewActions('present', ['First'])).toEqual([{ type: 'factory', slide: 'first' }])
    expect(viewActions('present', ['END'])).toEqual([{ type: 'factory', present: false }])
    expect(viewActions('present', ['first'])).toEqual([{ type: 'factory', slide: 'first' }])
    expect(viewActions('present', ['3'])).toEqual([{ type: 'factory', slide: 3 }])
    expect(viewActions('present', ['end'])).toEqual([{ type: 'factory', present: false }])
    expect(viewActions('present', [], { interface: 'basic' })).toEqual([{ type: 'factory', mode: 'basic', present: true }])
    const takes = '"view present" takes nothing after it (start presenting), one of next, back, first or the number of a slide from 1 to 1000 (turn the slide), or end (stop presenting), not '
    for (const none of ['last', '0', '1.5', '1001', '-1']) expect(() => viewActions('present', [none])).toThrow(`${takes}"${none}".`)
    expect(() => viewActions('present', ['next', 'next'])).toThrow(takes)
    expect(() => viewActions('present', [], { interface: 'simple' })).toThrow('--interface must be one of factory, basic, not "simple".')
    expect(() => viewActions('scenario', ['s1'], { interface: 'basic' })).toThrow('--interface goes with present')
    // What a page says of a slide names the fields of the action: whoever typed words is told the words.
    expect(presentInWords('No presentation runs on this tab, so no slide was turned. "present": true starts one.')).toMatch(/so no slide was turned\. ".+ view <diagram> present" starts one\.$/)
    expect(presentInWords('This is the last slide (view 3 of 3): nothing was turned. "slide": "first" goes back to the start.')).toBe('This is the last slide (view 3 of 3): nothing was turned. "present first" goes back to the start.')
  })

  it('refuses a part, a lens and a piece of work that are not one, saying what would have been accepted', () => {
    expect(() => viewActions('scenario', ['s1'], { part: 'both' })).toThrow('--part must be one of lead, load, not "both".')
    expect(() => viewActions('scenario', ['s1'], { lens: 'heat' })).toThrow(`--lens must be one of ${FACTORY_LENS_IDS.join(', ')}, not "heat".`)
    expect(() => viewActions('scenario', ['s1'], { work: 'quickest' })).toThrow('--work must be one of lead, slowest, costliest, failed, the number of a piece of work, or none (stop following), not "quickest".')
    expect(() => viewActions('scenario', ['s1'], { beat: 2, time: 30 })).toThrow('Give either --beat (a step) or --time (a moment), not both.')
  })

  it('the help names every option of the scenario verb, and every lens', async () => {
    const help = (await arch3d(['view', '--help'])).out
    for (const flag of ['--view <view>', '--part <part>', '--what-if <name>', '--lens <lens>', '--play', '--beat <n>', '--time <seconds>', '--work <which>', '--speed <speed>', '--pick <shape>', '--present']) expect(help).toContain(flag)
    for (const lens of FACTORY_LENS_IDS) expect(help).toMatch(new RegExp(`[ ,]${lens}[,\\n]`))
    // The verb that presents, its words and its option, each in a line.
    expect(help).toContain('  present [next|back|first|<n>|end]')
    expect(help).toContain('  --interface <which>')
  })

  it.each(['docs/cli.md', 'docs/mcp.md', 'docs/api.md', 'skills/superglass/factories.md'])('%s names every lens where it lists the lenses', async (file) => {
    const lines = (await readFile(path.resolve(__dirname, '..', file), 'utf8')).split('\n')
    // A list of the lenses is found by the one lens that is no everyday word; the skill's list runs over two lines.
    const at = lines.findIndex((line) => /[`"]unattended[`"]/.test(line))
    const list = `${lines[at - 1]} ${lines[at]}`
    for (const lens of FACTORY_LENS_IDS) expect(list, lens).toMatch(new RegExp(`[\`"]${lens}[\`"]`))
  })

  it('docs/cli.md has a row for every command of "Factories and scenarios"', async () => {
    const page = await readFile(path.resolve(__dirname, '../docs/cli.md'), 'utf8')
    for (const command of COMMANDS.filter((one) => one.group === 'Factory')) expect(page, command.name).toMatch(new RegExp(`^\\| \`superglass ${command.name}[ \`]`, 'm'))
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

    it('sends the checked actions: the scenario and the what-if by id, the shape by id', async () => {
      const sent = await arch3d(['view', 'ticket-line', 'scenario', 'A busy day', '--view', 'observe', '--part', 'load', '--what-if', 'Two reviewers', '--lens', 'people', '--work', 'slowest', '--pick', 'Reviewer', '--present', '--server', running.url, '--json'])
      // Nobody has the diagram open here: the actions were read, and nobody saw them.
      expect(sent.code).toBe(EXIT.unavailable)
      const document = JSON.parse(await readFile(path.join(dir, 'ticket-line.superglass.json'), 'utf8'))
      const busy = document.factory.scenarios.find((scenario: { name: string }) => scenario.name === 'A busy day')
      expect(sent.json().actions).toEqual([
        { type: 'factory', mode: 'factory', view: 'observe', scenario: busy.id, part: 'load', whatIf: busy.whatIfs[0].id, lens: 'people', present: true },
        { type: 'playback', do: 'pause', follow: 'slowest', pick: 'n4' },
      ])
      const whatIf = await arch3d(['view', 'ticket-line', 'scenario', 'A busy day', '--what-if', 'Three reviewers', '--server', running.url])
      expect(whatIf.code).toBe(EXIT.refused)
      expect(whatIf.err).toContain('Two reviewers')
      const pick = await arch3d(['view', 'ticket-line', 'scenario', 'A busy day', '--pick', 'Nobody', '--server', running.url])
      expect(pick.code).toBe(EXIT.refused)
      // In the words of whoever asked: the option, where the server names the action and its field.
      expect(whatIf.err).toMatch(/^superglass: --what-if "Three reviewers" is not the name or the id of a what-if of the scenario "A busy day"/)
      expect(whatIf.err).toMatch(/; none takes the what-if off\.$/)
      expect(pick.err).toMatch(/^superglass: --pick "Nobody" is not the id or the label of a shape/)
      expect(scenarioRefusalInFlags('actions[1] (playback): "follow" 9 names no piece of work of this run to follow.')).toBe('--work 9 names no piece of work of this run to follow.')
      const tour = await arch3d(['view', 'ticket-line', 'scenario', 'Ticket to merged pull request', '--part', 'load', '--server', running.url])
      expect(tour.code).toBe(EXIT.refused)
      expect(tour.err).toMatch(/^superglass: --part: the scenario "Ticket to merged pull request" \(\w+\) has no load/)
    })

    it('a piece of work the run does not have is refused in the command line\'s words; a step is counted on the piece of work that is followed', async () => {
      const missing = await arch3d(['view', 'ticket-line', 'scenario', 'A busy day', '--view', 'observe', '--part', 'load', '--work', '100000', '--server', running.url])
      expect(missing.code).toBe(EXIT.refused)
      expect(missing.err).toMatch(/^superglass: --work 100000 names no piece of work of this run to follow\. There is no piece of work number 100000 in this run: they are numbered 1 to \d+, in the order they entered\.$/)
      // Which piece of work that is, is the run's to say: the answer names it.
      const second = (await arch3d(['view', 'ticket-line', 'scenario', 'A busy day', '--view', 'observe', '--part', 'load', '--work', '2', '--server', running.url, '--json'])).json()
      expect(typeof second.following).toBe('string')
      const past = await arch3d(['view', 'ticket-line', 'scenario', 'A busy day', '--view', 'observe', '--part', 'load', '--work', '2', '--beat', '99', '--server', running.url])
      expect(past.code).toBe(EXIT.refused)
      expect(past.err).toMatch(new RegExp(`^superglass: --beat 99 is not a step of "A busy day": ${JSON.stringify(second.following)} is followed, and the steps are then its own hops: \\d+ of them, and --beat numbers them from 1 to \\d+\\.$`))
      const picture = await arch3d(['screenshot', 'ticket-line', '--scenario', 'A busy day', '--part', 'load', '--work', '2', '--beat', '99', '--server', running.url])
      expect(picture.code).toBe(EXIT.refused)
      expect(picture.err).toContain(`${JSON.stringify(second.following)} is followed, and the steps are then its own hops:`)
      // A value that is not one points at the help of "view", as the other commands' do at theirs.
      const zero = await arch3d(['view', 'ticket-line', 'scenario', 'A busy day', '--beat', '0', '--server', running.url])
      expect(zero.code).toBe(EXIT.usage)
      expect(zero.err).toContain('--beat must be at least 1, not 0.\nRun "npx superglass view --help" for its options.')
      expect(noSuchStep('--beat', 9, 7, '"One"', '', 'Task 7')).toBe('--beat 9 is not a step of "One": "Task 7" is followed, and the steps are then its own hops: 7 of them, and --beat numbers them from 1 to 7.')
    })

    it('a step that is not there is refused in the command line\'s numbering, with how many there are', async () => {
      const past = await arch3d(['view', 'ticket-line', 'scenario', 'Ticket to merged pull request', '--beat', '7', '--server', running.url])
      expect(past.code).toBe(EXIT.refused)
      expect(past.err).toContain('--beat 7 is not a step of "Ticket to merged pull request": its run has 6 steps, and --beat numbers them from 1 to 6.')
      expect((await arch3d(['view', 'ticket-line', 'scenario', 'Ticket to merged pull request', '--beat', '6', '--server', running.url])).code).toBe(EXIT.unavailable)
      expect(noSuchStep('"beat"', 3, 0, 'the first scenario', ' Leave "beat" out.')).toBe('"beat" 3 is not a step of the first scenario: no work travels in its run, so it has no steps. Leave "beat" out.')
      expect(noSuchStep('--beat', 2, 1, '"One"')).toBe('--beat 2 is not a step of "One": its run has 1 step, and --beat numbers them from 1.')
    })
  })
})

describe('superglass export --what', () => {
  it('writes the four as Markdown with no browser and no server: to a file named after the scenario, or to standard output', async () => {
    const factory = await arch3d(['export', 'ticket-line', '--what', 'factory', '--format', 'md', '--out', '-', '--dir', dir])
    expect(factory.code).toBe(EXIT.ok)
    // Standard output gets the bytes of the file: the factory as text in one fenced block of plain text.
    const fence = '`'.repeat(3)
    expect(factory.out).toBe(`${fence}text\n${(await arch3d(['factory', 'ticket-line', '--dir', dir, '--json'])).json().text}${fence}\n`)
    const story = await arch3d(['export', 'ticket-line', '--what', 'story', '--scenario', 'Ticket to merged pull request', '--format', 'md', '--dir', dir, '--json'])
    expect(story.code).toBe(EXIT.ok)
    expect(story.json()).toMatchObject({ format: 'md', mime: 'text/markdown', renderer: 'node', out: path.join(root, 'Ticket line - Ticket to merged pull request.md') })
    // The format follows from the file's name; the part, the what-if and the piece of work go with the run.
    const results = await arch3d(['export', 'ticket-line', '--what', 'results', '--scenario', 'A busy day', '--what-if', 'Two reviewers', '--out', path.join(root, 'results.md'), '--dir', dir])
    expect(results.code).toBe(EXIT.ok)
    const trace = await arch3d(['export', 'ticket-line', '--what', 'trace', '--scenario', 'A busy day', '--part', 'lead', '--work', 'lead', '--format', 'md', '--out', '-', '--dir', dir])
    expect(trace.code).toBe(EXIT.ok)
    const missing = await arch3d(['export', 'ticket-line', '--what', 'results', '--scenario', 'A busy day', '--what-if', 'Nope', '--format', 'md', '--out', '-', '--dir', dir])
    expect(missing.code).toBe(EXIT.refused)
    // In the words of whoever asked: the flag that was typed, where the exporter names the API's option.
    expect(missing.err).toBe('superglass: --what-if "Nope" is not a what-if of "A busy day". Its what-ifs: "Two reviewers".')
    const noWork = await arch3d(['export', 'ticket-line', '--what', 'trace', '--scenario', 'A busy day', '--work', '100000', '--format', 'md', '--out', '-', '--dir', dir])
    expect(noWork.code).toBe(EXIT.refused)
    expect(noWork.err).toMatch(/^superglass: --work 100000 names no piece of work of this run\. There is no piece of work number 100000 in this run: they are numbered 1 to \d+, in the order they entered\.$/)
    expect((await arch3d(['export', 'ticket-line', '--what', 'results', '--scenario', 'Nope', '--format', 'md', '--out', '-', '--dir', dir])).err).toContain('superglass: --scenario "Nope" is not the id or the name of a scenario of this diagram.')
    expect(optionsInFlags('Give either "options.beat" (a step) or "options.time" (a moment), not both.', 'export')).toBe('Give either --beat (a step) or --time (a moment), not both.')
  })

  it('says what a deck without titles is refused for with the flags that were typed', () => {
    const refused = 'A deck without its title slide has no place for the picture of the view: leave "options.includeView" out, or "options.slideTitles".'
    expect(optionsInFlags(refused, 'export')).toBe('A deck without its title slide has no place for the picture of the view: leave --include-view out, or --option slideTitles.')
  })

  it('says an option of a picture, of a file of pages or of a video by its flag, and by its key where the command has no such flag', () => {
    const BY_KEY = (key: string): string => `--option ${key}`
    const flags: ReadonlyArray<readonly [key: string, inExport: string, inScreenshot: string]> = [
      ['view', '--camera', '--camera'],
      ['mode', '--view', '--view'],
      ['layersApart', '--layers-apart', '--layers-apart'],
      ['width', '--width', '--width'],
      ['height', '--height', '--height'],
      ['scale', '--scale', '--scale'],
      ['background', '--background', '--background'],
      ['theme', '--theme', '--theme'],
      ['diagram', '--in', '--in'],
      ['includeSubDiagrams', '--include-inside', BY_KEY('includeSubDiagrams')],
      ['perLayer', '--per-layer', BY_KEY('perLayer')],
      ['duration', '--duration', BY_KEY('duration')],
      ['fps', '--fps', BY_KEY('fps')],
      ['layerNames', BY_KEY('layerNames'), BY_KEY('layerNames')],
      ['sheets', BY_KEY('sheets'), BY_KEY('sheets')],
      ['base', BY_KEY('base'), BY_KEY('base')],
    ]
    expect(flags).toHaveLength(16)
    for (const [key, inExport, inScreenshot] of flags) {
      const refused = `A tin whistle takes no "options.${key}": leave "options.${key}" out.`
      const typedAs = (flag: string): string => `A tin whistle takes no ${flag}: leave ${flag} out.`
      expect([key, optionsInFlags(refused, 'export'), optionsInFlags(refused, 'screenshot')]).toEqual([key, typedAs(inExport), typedAs(inScreenshot)])
    }
  })

  it('writes the design document as text with no browser and no server: to a file named as the app names it, or to standard output; an option of a run is refused by its flag', async () => {
    const named = await arch3d(['export', 'ticket-line', '--what', 'document', '--format', 'md', '--dir', dir, '--json'])
    expect(named.code).toBe(EXIT.ok)
    expect(named.json()).toMatchObject({ format: 'md', mime: 'text/markdown', renderer: 'node', out: path.join(root, 'Ticket line - design document.md') })
    const printed = await arch3d(['export', 'ticket-line', '--what', 'document', '--format', 'md', '--out', '-', '--dir', dir])
    expect(printed.code).toBe(EXIT.ok)
    expect(printed.out.split('\n').slice(0, 3)).toEqual(['# Ticket line', '', expect.stringMatching(/^Design document, \d+ \w+ \d{4}\.$/)])
    const ofARun = await arch3d(['export', 'ticket-line', '--what', 'document', '--scenario', 'A busy day', '--format', 'md', '--out', '-', '--dir', dir])
    expect(ofARun.code).toBe(EXIT.refused)
    expect(ofARun.err).toBe('superglass: The design document tells every scenario of the drawing, each as the document runs it: leave --scenario out.')
  })

  it('refuses the design document of a drawing that would take more than one request works out, in the sentence that says where it is still made', async () => {
    expect((await arch3d(['new', 'Heavy load', '--from-ops', OPS, '--dir', dir])).code).toBe(EXIT.ok)
    expect((await arch3d(['scenario', 'heavy-load', 'Twenty thousand at once', '--from', '-', '--dir', dir], { stdin: JSON.stringify({ load: 'one', starts: [{ at: 'Ticket', count: 20_000 }] }) })).code).toBe(EXIT.ok)
    const refused = await arch3d(['export', 'heavy-load', '--what', 'document', '--format', 'md', '--out', '-', '--dir', dir])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.out).toBe('')
    expect(refused.err).toMatch(/: The design document of this drawing would take [\d,]+ pieces of work, .*; one request works out 20,000 at the most\. In the app, File > "Save the design document" makes it in the browser\.$/)
  })

  it('refuses another option beside the design document, by its flag where the command line turns one', async () => {
    const withAMovie = await arch3d(['export', 'ticket-line', '--what', 'document', '--movie', 'Launch film', '--format', 'md', '--out', '-', '--dir', dir])
    expect(withAMovie.code).toBe(EXIT.refused)
    expect(withAMovie.err).toContain('The design document tells the whole drawing as text, every layer and every diagram inside it, and takes no option: leave --movie out.')
    const withAView = await arch3d(['export', 'ticket-line', '--what', 'document', '--view', '2d', '--format', 'md', '--out', '-', '--dir', dir])
    expect(withAView.code).toBe(EXIT.refused)
    expect(withAView.err).toContain('and takes no option: leave --view out.')
  })

  it('a format that entry does not have, Markdown of the diagram and a word that is not one are usage errors that say what there is', async () => {
    const picture = await arch3d(['export', 'ticket-line', '--what', 'trace', '--format', 'png', '--dir', dir])
    expect(picture.code).toBe(EXIT.usage)
    expect(picture.err).toContain('--what trace: The trace is exported as md, not as png.')
    const bare = await arch3d(['export', 'ticket-line', '--format', 'md', '--dir', dir])
    expect(bare.code).toBe(EXIT.usage)
    expect(bare.err).toContain('say what to export, one of story, results, trace, factory, bottleneck or document. The diagram itself is exported as json, svg, pptx, pdf, png, jpeg, webp, mp4, webm, gif or glb. As in: --what story --format md.')
    const diagram = await arch3d(['export', 'ticket-line', '--what', 'diagram', '--format', 'md', '--dir', dir])
    expect(diagram.code).toBe(EXIT.usage)
    const unknown = await arch3d(['export', 'ticket-line', '--what', 'scorecard', '--format', 'md', '--dir', dir])
    expect(unknown.code).toBe(EXIT.usage)
    expect(unknown.err).toContain('--what must be one of diagram, story, results, trace, factory, bottleneck, movie, document, recording, definition; got "scorecard".')
    const story = await arch3d(['export', 'ticket-line', '--what', 'story', '--format', 'svg', '--dir', dir])
    expect(story.err).toContain('--what story: The story is exported as mp4, webm, gif, pptx, pdf or md, not as svg.')
    // A lens or a part that is not one is said before anything is asked of an exporter.
    expect((await arch3d(['screenshot', 'ticket-line', '--scenario', 'A busy day', '--lens', 'heat', '--dir', dir])).code).toBe(EXIT.usage)
    expect((await arch3d(['screenshot', 'ticket-line', '--scenario', 'A busy day', '--part', 'both', '--dir', dir])).code).toBe(EXIT.usage)
    expect((await arch3d(['screenshot', 'ticket-line', '--scenario', 'A busy day', '--work', 'quickest', '--dir', dir])).code).toBe(EXIT.usage)
  })

  it('the help of export and of screenshot names what can be exported and the run options', async () => {
    const help = (await arch3d(['export', '--help'])).out
    for (const text of ['--what <what>', '--what story', '--what results', '--what trace', '--what factory', '--what bottleneck', '--scenario <name>', '--part <part>', '--what-if <name>', '--lens <lens>', '--work <which>', '--beat <n>', '--time <seconds>', 'md']) expect(help).toContain(text)
    const shot = (await arch3d(['screenshot', '--help'])).out
    for (const text of ['--scenario <name>', '--part <part>', '--what-if <name>', '--lens <lens>', '--work <which>', '--beat <n>', '--time <seconds>']) expect(shot).toContain(text)
  })
})

describe('what work waits for, and the view Bottleneck, on the command line (ai-factory-toc.md, T8.2)', () => {
  it('superglass run --plays --at --prove asks the three of the API, and prints what the one function says', async () => {
    const plain = (await arch3d(['run', 'ticket-line', 'A busy day', '--dir', dir, '--json'])).json()
    for (const key of ['plays', 'waiting', 'trials']) expect(key in plain, key).toBe(false)
    const asked = await arch3d(['run', 'ticket-line', 'A busy day', '--plays', '--at', 'worst', '--prove', '--dir', dir, '--json'])
    expect(asked.code).toBe(EXIT.ok)
    const report = asked.json()
    for (const key of ['plays', 'waiting', 'trials']) expect(Array.isArray(report[key]), key).toBe(true)
    expect(report.totals).toEqual(plain.totals)
    // Printed: the text of that very answer, with the headline first and the line that says it is simulated last.
    const printed = await arch3d(['run', 'ticket-line', 'A busy day', '--plays', '--at', 'worst', '--prove', '--dir', dir])
    expect(printed.out).toBe(report.text.trimEnd())
    expect(printed.out.split('\n')[0]).toBe(report.headline)
    expect(printed.out.split('\n').pop()).toMatch(/^Simulated in Superglass, run/)
    // What was tried so far names the scenario's what-if: with --plays each is worked out.
    expect(printed.out).toContain('Two reviewers')
    // A moment in seconds; what is neither seconds nor the word is a usage error that says what is taken.
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--at', '3600', '--dir', dir, '--json'])).json().waiting).toEqual(expect.any(Array))
    const moment = await arch3d(['run', 'ticket-line', 'A busy day', '--at', 'now', '--dir', dir])
    expect(moment.code).toBe(EXIT.usage)
    expect(moment.err).toContain('--at must be a moment of the run in seconds (0 or more), or worst; got "now".')
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--at', '-5', '--dir', dir])).code).toBe(EXIT.usage)
    // A refusal is said with the flags that were typed.
    const drawn = await arch3d(['run', 'ticket-line', 'A busy day', '--as-drawn', '--plays', '--dir', dir])
    expect(drawn.code).toBe(EXIT.refused)
    expect(drawn.err).toBe('superglass: --plays tries things on the scenario, with its own changes in force, and --as-drawn leaves those out: give one of the two.')
    expect(inFlags('"at" must be a moment of the run in seconds (0 or more) or "worst", not -1.')).toBe('--at must be a moment of the run in seconds (0 or more) or "worst", not -1.')
    const help = (await arch3d(['run', '--help'])).out
    for (const text of ['--plays', '--at <moment>', '--prove', 'bottleneck, plays,', '"addWhatIf"']) expect(help).toContain(text)
  })

  it('superglass scenario --from takes "addWhatIf": one what-if more, the others left alone; a line of a run\'s text as it is', async () => {
    const add = (addWhatIf: unknown): Promise<Ran> => arch3d(['scenario', 'ticket-line', 'A busy day', '--from', '-', '--dir', dir, '--json'], { stdin: JSON.stringify({ addWhatIf }) })
    expect((await add({ name: 'Three reviewers', play: 'oneMore', changes: [{ shape: 'Reviewer', set: { workers: 3 } }] })).code).toBe(EXIT.ok)
    expect((await add({ shape: 'Reviewer', set: { takes: 600 }, play: 'not.in.the.playbook', name: 'Ten minutes each' })).code).toBe(EXIT.ok)
    const scenarios = (await arch3d(['scenarios', 'ticket-line', '--dir', dir, '--json'])).json().scenarios
    const busy = scenarios.find((one: { name: string }) => one.name === 'A busy day')
    expect(busy.whatIfs.map((one: { name: string; by?: string; play?: string }) => [one.name, one.by ?? null, one.play ?? null])).toEqual([
      ['Two reviewers', null, null],
      ['Three reviewers', 'agent', 'oneMore'],
      ['Ten minutes each', 'agent', 'not.in.the.playbook'],
    ])
    expect((await arch3d(['run', 'ticket-line', 'A busy day', '--what-if', 'Three reviewers', '--dir', dir])).code).toBe(EXIT.ok)
    const both = await arch3d(['scenario', 'ticket-line', 'A busy day', '--from', '-', '--dir', dir], { stdin: JSON.stringify({ whatIfs: [], addWhatIf: { name: 'Other', changes: [] } }) })
    expect(both.code).toBe(EXIT.refused)
    expect(both.err).toContain('"addWhatIf" adds one what-if and leaves the others as they are, and "whatIfs" gives the whole list anew: send one of the two.')
    // As it was, for the tests after this one.
    expect((await arch3d(['undo', 'ticket-line', '--dir', dir])).code).toBe(EXIT.ok)
    expect((await arch3d(['undo', 'ticket-line', '--dir', dir])).code).toBe(EXIT.ok)
    const help = (await arch3d(['scenario', '--help'])).out
    for (const text of ['"addWhatIf"', 'the whole list anew']) expect(help).toContain(text)
    // The vocabulary a reader of "superglass apply --help" is given names the field, and what a full scenario answers.
    const apply = (await arch3d(['apply', '--help', 'all'])).out
    for (const text of ['addWhatIf {name, about, play', 'a scenario that holds 24 takes no more']) expect(apply).toContain(text)
  })

  it('superglass export --what bottleneck writes the Markdown of its one writer, for a person', async () => {
    const written = await arch3d(['export', 'ticket-line', '--what', 'bottleneck', '--scenario', 'A busy day', '--format', 'md', '--dir', dir, '--json'])
    expect(written.code).toBe(EXIT.ok)
    expect(written.json()).toMatchObject({ format: 'md', mime: 'text/markdown', renderer: 'node', out: path.join(root, 'Ticket line - A busy day - bottleneck.md') })
    const words = await readFile(path.join(root, 'Ticket line - A busy day - bottleneck.md'), 'utf8')
    // The file is one fenced block of plain text around what the writer says, from its first line to its last.
    const fence = '`'.repeat(3)
    const lines = words.split('\n')
    expect(lines.slice(0, 2)).toEqual([`${fence}text`, expect.stringMatching(/^Scenario: A busy day, /)])
    expect(lines.slice(-3)).toEqual([expect.stringMatching(/^Simulated in Superglass, run \d+\.$/), fence, ''])
    expect(words).not.toMatch(/\{"|\d s in\)/)
    // The format follows from the file's name, as for every entry; and a picture of it is not one.
    expect((await arch3d(['export', 'ticket-line', '--what', 'bottleneck', '--scenario', 'A busy day', '--what-if', 'Two reviewers', '--out', path.join(root, 'tried.md'), '--dir', dir])).code).toBe(EXIT.ok)
    expect(await readFile(path.join(root, 'tried.md'), 'utf8')).toContain('What if: Two reviewers')
    const picture = await arch3d(['export', 'ticket-line', '--what', 'bottleneck', '--format', 'png', '--dir', dir])
    expect(picture.code).toBe(EXIT.usage)
    expect(picture.err).toContain('--what bottleneck: The bottleneck is exported as md, not as png.')
  })

  it('superglass view … scenario --view bottleneck takes the fifth view by its id', async () => {
    expect(viewActions('scenario', ['A busy day'], { view: 'bottleneck', whatIf: 'Two reviewers', time: 7200, pick: 'Reviewer' })).toEqual([
      { type: 'factory', mode: 'factory', view: 'bottleneck', scenario: 'A busy day', whatIf: 'Two reviewers' },
      { type: 'playback', do: 'pause', time: 7200, pick: 'Reviewer' },
    ])
    const help = (await arch3d(['view', '--help'])).out
    expect(help).toContain('--view <view>          with scenario: build, story, simulate, observe, bottleneck, movie or phases')
    expect(() => viewActions('scenario', ['A busy day'], { view: 'constraint' })).toThrow('--view must be one of build, story, simulate, observe, bottleneck, movie, phases, not "constraint".')
  })
})

describe('what the commands say of findings and of the new operations', () => {
  it('superglass check lists what is left to fix as a factory by its group, with the fixes by name', async () => {
    expect(toFixText([])).toBe('')
    expect(
      toFixText([
        { level: 'error', group: 'Will not run', code: 'noEntry', say: 'Nothing starts  work here.', fixes: ['Add a source'] },
        { level: 'warning', group: 'Worth fixing', code: 'softOutcomeLost', say: 'Reviewer can send work back as changed.', fixes: ['Send changed work back to Coding agent', 'Mark as intended'] },
        { level: 'hint', group: 'Ideas', code: 'badEndsHere', say: 'Failed work ends at CI.', fixes: [] },
      ]),
    ).toBe(
      '\n\nAs a factory, to fix (1 will not run, 1 worth fixing, 1 idea):\n' +
        '  1. Will not run: Nothing starts work here. (noEntry)\n' +
        '     Fixes: "Add a source"\n' +
        '  2. Worth fixing: Reviewer can send work back as changed. (softOutcomeLost)\n' +
        '     Fixes: "Send changed work back to Coding agent" · "Mark as intended"\n' +
        '  3. Ideas: Failed work ends at CI. (badEndsHere)',
    )
    // On the example: what the command adds is the list of the factory's own report, finding for finding.
    const checked = await arch3d(['check', 'ticket-line', '--dir', dir])
    const json = (await arch3d(['check', 'ticket-line', '--dir', dir, '--json'])).json()
    const report = (await arch3d(['factory', 'ticket-line', '--dir', dir, '--json'])).json()
    expect(json.factory).toEqual(report.problems)
    expect(checked.out.endsWith(toFixText(report.problems))).toBe(true)
    for (const problem of report.problems) for (const fix of problem.fixes) expect(checked.out).toContain(JSON.stringify(fix))
  })

  it('merged layers and an adopted what-if are said in the operation\'s own sentence', async () => {
    const { doc } = createFromOps('Lines', [{ op: 'addLayer', name: 'Data' }, { op: 'addShape', label: 'A' }, { op: 'addShape', label: 'B', layer: 'Data' }])
    const merged = applyOps(doc, [{ op: 'mergeLayers', layers: ['Data', 'l1'] }]).results[0]
    expect(merged.say).toBeTruthy()
    expect(resultLine(merged)).toBe(merged.say?.replace(/\.$/, ''))
    expect(resultLine(merged)).toMatch(/^Merged 2 layers into /)
    expect(resultLine({ op: 'mergeLayers', id: 'l2', removedLayers: ['l1'], ids: ['n1'] })).toBe('merged 2 layers into l2 (1 shape moved)')
    expect(resultLine({ op: 'adoptWhatIf', id: 's1', ids: ['n4'] })).toBe('wrote the what-if into the drawing (n4)')
    // A wrap says what it did in its own sentence too.
    const wrap = applyOps(doc, [{ op: 'wrapShapes', shapes: ['A', 'B'], concept: 'step', label: 'Both' }]).results[0]
    expect(resultLine(wrap)).toBe(wrap.say?.replace(/\.$/, ''))
    expect(resultLine(wrap)).toMatch(/^Wrapped 2 shapes in "Both" /)
    expect(resultLine({ op: 'wrapShapes', id: 'n3', ids: ['n1', 'n2'] })).toBe('wrapped 2 shapes in n3')
    // So does a connector that says which shape inside it goes in at, and an unwrap.
    const inside = applyOps(doc, [{ op: 'wrapShapes', shapes: ['A', 'B'], concept: 'step', label: 'Both' }, { op: 'addShape', label: 'C' }, { op: 'connect', from: 'C', to: 'Both', toInside: 'A' }])
    expect(resultLine(inside.results[2])).toBe('Connected "C" to "Both" (e1); it goes in at "A"')
    const unwrap = applyOps(inside.doc, [{ op: 'unwrapShape', shape: 'Both' }]).results[0]
    expect(resultLine(unwrap)).toBe(unwrap.say?.replace(/\.$/, ''))
    expect(resultLine(unwrap)).toMatch(/^Unwrapped “Both” \(n3\): 2 shapes /)
    expect(resultLine({ op: 'unwrapShape', ids: ['n1', 'n2'] })).toBe('unwrapped 2 shapes')
    expect(resultLine({ op: 'moveInto', id: 'n3', ids: ['n1', 'n2'] })).toBe('moved 2 shapes into the diagram inside n3')
    // Through the command line, on the example: the layers pane's merge as an operation, and one undo.
    const file = path.join(root, 'merge.superglass.json')
    await writeFile(path.join(root, 'merge.ops.json'), JSON.stringify([{ op: 'addLayer', name: 'Data' }, { op: 'addShape', label: 'A' }, { op: 'addShape', label: 'B', layer: 'Data' }]))
    expect((await arch3d(['new', 'Merge', '--file', file, '--from-ops', path.join(root, 'merge.ops.json')])).code).toBe(EXIT.ok)
    await writeFile(path.join(root, 'merge.json'), JSON.stringify([{ op: 'mergeLayers', layers: ['Data', 'l1'] }]))
    const applied = await arch3d(['apply', file, path.join(root, 'merge.json')])
    expect(applied.code).toBe(EXIT.ok)
    expect(applied.out).toMatch(/Merged 2 layers into /)
    expect(JSON.parse(await readFile(file, 'utf8')).layers).toHaveLength(1)
    const refused = await arch3d(['apply', file, path.join(root, 'merge.json')])
    expect(refused.code).toBe(EXIT.refused)
  })

  it('groups and ungroups through the command line: a line each, and a refusal in the sentence of the operation', async () => {
    const file = path.join(root, 'group.superglass.json')
    await writeFile(path.join(root, 'group.ops.json'), JSON.stringify([{ op: 'addLayer', name: 'Data' }, { op: 'addShape', label: 'A' }, { op: 'addShape', label: 'B' }, { op: 'addShape', label: 'C', layer: 'Data' }]))
    expect((await arch3d(['new', 'Group', '--file', file, '--from-ops', path.join(root, 'group.ops.json')])).code).toBe(EXIT.ok)
    await writeFile(path.join(root, 'group.json'), JSON.stringify([{ op: 'groupShapes', shapes: ['A', 'B'] }]))
    const grouped = await arch3d(['apply', file, path.join(root, 'group.json')])
    expect(grouped.code).toBe(EXIT.ok)
    expect(grouped.out).toContain('Grouped 2 shapes as u1')
    await writeFile(path.join(root, 'two-layers.json'), JSON.stringify([{ op: 'groupShapes', shapes: ['A', 'C'] }]))
    const refused = await arch3d(['apply', file, path.join(root, 'two-layers.json')])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('"shapes" names shapes of 2 layers')
    await writeFile(path.join(root, 'ungroup.json'), JSON.stringify([{ op: 'ungroupShapes', shape: 'A' }]))
    expect((await arch3d(['apply', file, path.join(root, 'ungroup.json')])).out).toContain('Ungrouped 2 shapes')
    // From bare ids, as a caller says them that has the answer alone.
    expect(resultLine({ op: 'groupShapes', id: 'u2', ids: ['n1', 'n2', 'n3'] })).toBe('grouped 3 shapes as u2')
    expect(resultLine({ op: 'ungroupShapes', ids: ['n1'] })).toBe('ungrouped 1 shape')
  })

  it('lines shapes up through the command line: the sentence of the operation, and a refusal in its sentence', async () => {
    const file = path.join(root, 'align.superglass.json')
    const shapes = [{ op: 'addShape', label: 'A', position: { x: 0, z: 0 } }, { op: 'addShape', label: 'B', position: { x: 300, z: 120 } }, { op: 'addShape', label: 'C', position: { x: 700, z: 260 } }]
    await writeFile(path.join(root, 'align.ops.json'), JSON.stringify(shapes))
    expect((await arch3d(['new', 'Align', '--file', file, '--from-ops', path.join(root, 'align.ops.json')])).code).toBe(EXIT.ok)
    await writeFile(path.join(root, 'align.json'), JSON.stringify([{ op: 'alignShapes', shapes: ['A', 'B', 'C'], how: 'top' }]))
    const lined = await arch3d(['apply', file, path.join(root, 'align.json')])
    expect(lined.code).toBe(EXIT.ok)
    expect(lined.out).toContain('Moved 2 of the 3 shapes into line')
    const places = Object.values(JSON.parse(await readFile(file, 'utf8')).nodes as Record<string, { position: { z: number } }>).map((node) => node.position.z)
    expect(places).toEqual([0, 0, 0])
    await writeFile(path.join(root, 'spread.json'), JSON.stringify([{ op: 'alignShapes', shapes: ['A', 'B'], how: 'spreadDown' }]))
    const refused = await arch3d(['apply', file, path.join(root, 'spread.json')])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('spacing evenly takes three or more, since the outer two stay where they are.')
  })

  it('a start view is set through the command line: the line says it, the file holds the mark, the outline names it', async () => {
    const file = path.join(root, 'opens.superglass.json')
    await writeFile(path.join(root, 'opens.ops.json'), JSON.stringify([{ op: 'addShape', label: 'A' }, { op: 'saveView', name: 'Overview', look: 'top' }]))
    expect((await arch3d(['new', 'Opens', '--file', file, '--from-ops', path.join(root, 'opens.ops.json')])).code).toBe(EXIT.ok)
    const camera = JSON.parse(await readFile(file, 'utf8')).views[0].pose
    await writeFile(path.join(root, 'start.json'), JSON.stringify([{ op: 'saveView', name: 'Overview', start: true }]))
    const applied = await arch3d(['apply', file, path.join(root, 'start.json')])
    expect(applied.code).toBe(EXIT.ok)
    expect(applied.out).toContain('"Overview" (v1) is the start view')
    expect(JSON.parse(await readFile(file, 'utf8')).views).toEqual([expect.objectContaining({ name: 'Overview', start: true, pose: camera })])
    expect((await arch3d(['outline', file])).out).toContain('Saved views: "Overview" (v1, start view)')
    // The line is the operation's own sentence where it has one: the MCP server's answer reads the same function.
    expect(resultLine({ op: 'saveView', id: 'v1', say: '"Overview" (v1) is the start view.' })).toBe('"Overview" (v1) is the start view')
    expect(resultLine({ op: 'saveView', id: 'v1' })).toBe('saved view v1')
    expect((await arch3d(['apply', '--help', 'all'])).out).toContain('start: true')
  })
})
