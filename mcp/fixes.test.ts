import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { commandName } from '../cli/host/installed'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { OPS } from '../cli/vocabulary'
import { noLoadByAction, noLoadInPicture, QUIET_LINE } from '../src/factory/whileQuiet'
import { createDocument } from '../src/model/defaults'
import { CAPTION_LIMIT, CAPTION_RULE } from '../src/factory/story/captionFit'
import { byApi, byMcp, closeThreeDoors, DIAGRAM, exportAsked, freshWorkspace, runAsked, SCENARIO, threeDoors, toolsOfMcp } from './threeDoors'
import type { Asked } from './threeDoors'

/**
 * ONE REQUEST, THREE DOORS, for what an outside agent met on the agent's surface:
 * the check that says what it checked and takes "diagram", the sentence of a call
 * alone, the warning for a caption that will be cut. Each is one function of src/api (`checkReport`,
 * `setScenario`); here the same request goes through the API, the command line and the MCP tool, and the
 * ability's part is held equal. The rules themselves are held by src/api/checkReport.test.ts,
 * src/factory/advice/callAlone.test.ts and src/factory/story/captionFit.test.ts.
 */

afterAll(closeThreeDoors)

/** T1 on the ticket line: two shapes with a diagram inside each; in "Inside Back" two connectors go round their own ends. */
const LOOPS = [
  { op: 'addShape', kind: 'roundedBox', label: 'Front', position: { x: 0, z: 1200 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Back', position: { x: 400, z: 1200 } },
  { op: 'createSubDiagram', shape: 'Front', name: 'Inside Front' },
  { op: 'createSubDiagram', shape: 'Back', name: 'Inside Back' },
  { op: 'addShape', diagram: 'Inside Front', kind: 'roundedBox', label: 'F one', position: { x: 0, z: 0 } },
  { op: 'addShape', diagram: 'Inside Back', kind: 'roundedBox', label: 'B one', position: { x: 0, z: 0 } },
  { op: 'addShape', diagram: 'Inside Back', kind: 'roundedBox', label: 'B two', position: { x: 400, z: 0 } },
  { op: 'addShape', diagram: 'Inside Back', kind: 'roundedBox', label: 'B three', position: { x: 0, z: 300 } },
  { op: 'addShape', diagram: 'Inside Back', kind: 'roundedBox', label: 'B four', position: { x: 400, z: 300 } },
  { op: 'connect', diagram: 'Inside Back', from: 'B one', to: 'B two', fromSide: 'e', toSide: 'w', label: 'sends' },
  { op: 'connect', diagram: 'Inside Back', from: 'B three', to: 'B four', fromSide: 'e', toSide: 'w', waypoints: [{ x: 200, z: 380 }], label: 'asks' },
  { op: 'updateShape', diagram: 'Inside Back', shape: 'B two', position: { x: -300, z: 40 } },
  { op: 'updateShape', diagram: 'Inside Back', shape: 'B four', position: { x: -300, z: 260 } },
]

/** What the command line writes behind a command that it names: the folder that was typed. */
const OF_THE_FOLDER = / --dir "[^"]+"/

/** The check of one diagram (or of all, with none named) as each door asks it. */
function checkAsked(diagram?: string): Asked {
  return {
    api: { method: 'GET', route: diagram === undefined ? '/check' : `/check?diagram=${encodeURIComponent(diagram)}` },
    cli: { args: diagram === undefined ? ['check', DIAGRAM] : ['check', DIAGRAM, '--in', diagram] },
    mcp: { tool: 'check_diagram', args: diagram === undefined ? {} : { diagram } },
  }
}

/** The command line as a script meets it: its exit code with what it printed (threeDoors' `byCli` keeps what was printed only where the exit is 0, and the check exits 4 where it finds something). */
async function arch3d(dir: string, args: string[], stdin = ''): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')), readStdin: async () => stdin, env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: path.join(dir, '..'), home: path.join(dir, '..', 'home') }
  const code = await run([...args, '--dir', dir], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

describe('the check, by all three doors', () => {
  it('with no diagram named: the same text, which ends with every diagram that was checked', async () => {
    const doors = await threeDoors(checkAsked())
    expect(doors.api.text.trimEnd()).toBe(doors.mcp.text)
    expect(doors.mcp.text).toMatch(/^Nothing to fix: .*\nChecked 1 diagram:\n- main: \d+ shapes, \d+ connectors: nothing to fix$/)
    // The command line's check is the check and, after it, the factory's list: the check's part stands first.
    expect(doors.cli.text.startsWith(doors.mcp.text)).toBe(true)
    expect(doors.api.body.checked).toEqual([{ diagram: null, shapes: expect.any(Number), connectors: expect.any(Number), findings: 0, in3d: 'usual' }])
  })

  it('"diagram" for a clean diagram inside: the same text, with what was not checked; the command line leaves the factory\'s list out and says so', async () => {
    const doors = await threeDoors(checkAsked('Inside Front'), LOOPS)
    expect(doors.mcp.text).toBe(
      [
        'Nothing to fix: no shapes overlap, no connector runs through a shape, along another or round on itself, no shown layer is left empty, every label has room on its shape at the size the document draws it. Judged flat, and in 3D from the usual view only.',
        'Checked 1 diagram of 3:',
        '- g1 "Inside Front" (inside "Front"): 1 shape, 0 connectors: nothing to fix',
        'Not checked: main, g2 "Inside Back". Leave "diagram" out to check them all.',
      ].join('\n'),
    )
    expect(doors.api.text.trimEnd()).toBe(doors.mcp.text)
    expect(doors.cli.text.replace(OF_THE_FOLDER, '')).toBe(`${doors.mcp.text}\n\nThe factory's findings are of the whole drawing: npx superglass factory "ticket-line".`)
    expect(doors.cli.text).toMatch(OF_THE_FOLDER)
  })

  it('the two connectors that go round their own ends are found by every door, in the same words, each with its operation', async () => {
    const dir = await freshWorkspace(LOOPS)
    const api = await byApi(dir, checkAsked('g2').api)
    const mcp = await byMcp(dir, checkAsked('g2').mcp)
    const cli = await arch3d(dir, checkAsked('g2').cli.args)
    expect(mcp.text).toMatch(/^2 things to look at: 2 connectors loop over themselves\.\n- \[g2\] Connector e\d+ "sends" .* goes round its own end: .*"toSide": "auto" \}\n- \[g2\] Connector e\d+ "asks" .*"waypoints": \[\] \}\nChecked 1 diagram of 3:\n- g2 "Inside Back" \(inside "Back"\): 4 shapes, 2 connectors: 2 to look at\nNot checked: main, g1 "Inside Front"\. Leave "diagram" out to check them all\.\nAll 2 things to look at can be fixed with no shape moved: apply_ops \[\{ "op": "fix", "diagram": "g2" \}\]$/)
    // Each door ends with its own way to fix: the API has the operations beside the text.
    const said = mcp.text.slice(0, mcp.text.lastIndexOf('\n'))
    expect(api.text.trimEnd()).toBe(said)
    expect(api.body.operations).toHaveLength(2)
    // The command line exits with 4 where the check finds something, and prints the same.
    expect(cli.code).toBe(4)
    expect(cli.out.startsWith(said)).toBe(true)
    expect(api.body.checked).toEqual([{ diagram: 'g2', name: 'Inside Back', inside: 'Back', shapes: 4, connectors: 2, findings: 2, in3d: 'usual' }])
    expect(api.body.notChecked.map((row: { diagram: string | null }) => row.diagram)).toEqual([null, 'g1'])
    expect(api.body.findings).toHaveLength(2)
  })

  it('a "diagram" that names none is refused by all three with the diagrams\' ids and names', async () => {
    const doors = await threeDoors(checkAsked('g9'), LOOPS)
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain('The check\'s "diagram" "g9" is no diagram of this drawing. It takes "main", or a diagram inside a shape by its id or its name. The diagrams inside shapes: g1 "Inside Front", g2 "Inside Back". Leave "diagram" out to check them all.')
    }
  })

  it('a misspelt word is refused, not passed over, at each door in its own manner', async () => {
    const dir = await freshWorkspace(LOOPS)
    const api = await byApi(dir, { method: 'GET', route: '/check?diagrm=g2' })
    expect(api.ok).toBe(false)
    expect(api.text).toBe('The check takes "diagram", "cures" and nothing else: "diagrm" is not known. Leave it out to check every diagram.')
    expect((await byMcp(dir, { tool: 'check_diagram', args: { diagrm: 'g2' } })).ok).toBe(false)
    expect((await arch3d(dir, ['check', DIAGRAM, '--inn', 'g2'])).code).toBe(2)
  })

  it('layout without "force" on the diagram with the loops moves no shape and names check_diagram', async () => {
    const dir = await freshWorkspace(LOOPS)
    const told = await byMcp(dir, { tool: 'apply_ops', args: { ops: [{ op: 'layout', diagram: 'g2' }] } })
    expect(told.ok).toBe(true)
    expect(told.text).toContain('arranging does not straighten the 2 connectors that loop over themselves: the check names the operation that does, for each.')
    expect((await byMcp(dir, checkAsked('g2').mcp)).text).toContain('2 things to look at: 2 connectors loop over themselves.')
  })
})

/** A shape with a diagram inside and a call of its own, beside the ticket line. */
const WRAPPED = [
  { op: 'addShape', kind: 'roundedBox', label: 'Asker', position: { x: 0, z: 1600 }, factory: { role: 'source' } },
  { op: 'addShape', kind: 'roundedBox', label: 'Wrapped', position: { x: 300, z: 1600 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Helper', position: { x: 600, z: 1600 } },
  { op: 'connect', from: 'Asker', to: 'Wrapped' },
  { op: 'connect', from: 'Wrapped', to: 'Helper', label: 'asks', factory: { role: 'call' } },
  { op: 'createSubDiagram', shape: 'Wrapped', name: 'Inside Wrapped' },
  { op: 'addShape', diagram: 'Inside Wrapped', kind: 'roundedBox', label: 'In one', position: { x: 0, z: 0 } },
  { op: 'addShape', diagram: 'Inside Wrapped', kind: 'roundedBox', label: 'In two', position: { x: 300, z: 0 } },
  { op: 'connect', diagram: 'Inside Wrapped', from: 'In one', to: 'In two' },
]

/** `setScenario` with these fields; over HTTP what it tells is what was done and, after it, the operation's warnings. */
function scenarioSet(scenario: string, fields: Record<string, unknown>): Asked {
  return {
    api: { method: 'POST', route: '/ops', body: { ops: [{ op: 'setScenario', scenario, ...fields }] }, text: (body) => [body.results?.[0]?.say ?? '', ...(body.warnings ?? [])].join('\n') },
    cli: { args: ['scenario', DIAGRAM, scenario, '--from', '-'], stdin: JSON.stringify(fields) },
    mcp: { tool: 'set_scenario', args: { scenario, ...fields } },
  }
}

describe('a step that is a call and nothing else, by all three doors', () => {
  it('says the cause in the same words at every door, and never "starts at X, but the work is at X then"', async () => {
    const steps = [{ hop: 'Asker -> Wrapped', say: 'The request comes to the wrapped part.' }, { hop: 'Wrapped -> Helper', say: 'It asks the helper.' }]
    const doors = await threeDoors(scenarioSet('A call alone', { starts: ['Asker'], steps }), WRAPPED)
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(true)
      expect(door.text).toContain('Step 2 is a call from Wrapped and nothing else, and Wrapped makes no call of its own in a run: it has a diagram inside, and the shapes inside do its work.')
      expect(door.text).not.toMatch(/starts at (.+), but the work is at \1 then/)
    }
    // The fixes by name, where the door tells the scenario: the call is the last step, so it joins the step before.
    for (const door of [doors.cli, doors.mcp]) expect(door.text).toContain('Fixes: "Make it a caption at Wrapped" · "Join it to the step before" · "Remove the step"')
  })
})

/**
 * What each door told of one `setScenario`, and the scenario it left. The command line says an operation's warnings
 * on standard error, after what it prints: both are read here, as an agent's terminal shows them.
 */
async function toldBy(asked: Asked, scenario: string): Promise<Array<{ door: string; text: string; captions: number[] }>> {
  const doors = await threeDoors(asked)
  const cli = await arch3d(await freshWorkspace(), asked.cli.args, asked.cli.stdin)
  expect([doors.api.ok, doors.mcp.ok, cli.code]).toEqual([true, true, 0])
  const captions = (door: keyof typeof doors): number[] => (doors[door].document.factory?.scenarios.find((one) => one.name === scenario)?.steps ?? []).map((step) => step.say.length)
  return [
    { door: 'api', text: doors.api.text, captions: captions('api') },
    { door: 'cli', text: `${cli.out}\n${cli.err}`, captions: captions('cli') },
    { door: 'mcp', text: doors.mcp.text, captions: captions('mcp') },
  ]
}

/** A caption of exactly so many characters of digits and spaces, as the readers' drawing 4 has them. */
function digits(length: number): string {
  let text = ''
  for (let n = 5; text.length < length; n += 5) text += `${text === '' ? '' : ' '}${String(n).padStart(4, '0')}`
  return `${text.slice(0, length - 1).replace(/ $/, '0')}.`
}

describe('a caption that will be cut, by all three doors', () => {
  it('set_scenario warns for each step whose caption will be cut and for no other, then says the rule once; nothing is shortened', async () => {
    const steps = [100, 170, 180, 181, 200, 400].map((length) => ({ say: digits(length), at: 'Ticket' }))
    for (const { door, text, captions } of await toldBy(scenarioSet('Long captions', { steps }), 'Long captions')) {
      expect(text, door).toContain('Step 5\'s caption will be cut: 200 characters, a picture shows it as far as "…0185 0190 019" (193).')
      expect(text, door).toContain('Step 6\'s caption will be cut: 400 characters, a picture shows it as far as "…0185 0190 019" (193).')
      expect(text, door).not.toMatch(/Step [1-4]'s caption will be cut/)
      expect(text.split(CAPTION_RULE), door).toHaveLength(2)
      expect(captions, door).toEqual([100, 170, 180, 181, 200, 400])
    }
  })

  it('"setStep" and "addStep" with a long caption warn for that one step alone', async () => {
    const reworded = await toldBy(scenarioSet(SCENARIO, { setStep: { step: 2, say: digits(400) } }), SCENARIO)
    const added = await toldBy(scenarioSet(SCENARIO, { addStep: { say: digits(400), at: 'Ticket', after: 1 } }), SCENARIO)
    for (const { door, text, captions } of [...reworded, ...added]) {
      expect(text.match(/Step \d+'s caption will be cut/g), door).toEqual(['Step 2\'s caption will be cut'])
      expect(text, door).toContain(CAPTION_RULE)
      expect(captions[1], door).toBe(400)
    }
  })

  it('a title of 80 characters is warned of too', async () => {
    for (const { door, text } of await toldBy(scenarioSet(SCENARIO, { setStep: { step: 1, title: digits(80) } }), SCENARIO)) expect(text, door).toContain('Step 1\'s title will be cut: 80 characters')
  })

  it('the limit stands in the two descriptions a model reads, and check_diagram lists "diagram"', async () => {
    const tools = await toolsOfMcp(await freshWorkspace())
    const of = (name: string) => tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {}
    expect(of('set_scenario').steps.description).toContain(CAPTION_LIMIT)
    expect(of('screenshot_diagram').scenario.description).toContain(CAPTION_LIMIT)
    expect(Object.keys(of('check_diagram'))).toEqual(['id', 'ids', 'diagram'])
  })
})

/** The factory's answer, whole or in the part asked for ("only", "scenario"), as each door asks it. */
function factoryAsked(asked: { only?: string; scenario?: string } = {}): Asked {
  const query = new URLSearchParams(asked).toString()
  return {
    api: { method: 'GET', route: `/factory${query === '' ? '' : `?${query}`}` },
    cli: { args: ['factory', DIAGRAM, ...Object.entries(asked).flatMap(([flag, word]) => [`--${flag}`, word])] },
    mcp: { tool: 'get_factory', args: asked },
  }
}

/** The ticket line with the wrapped shape beside it and a story whose second step is a call alone. */
const WITH_CALL = [...WRAPPED, { op: 'setScenario', scenario: 'A call alone', starts: ['Asker'], steps: [{ hop: 'Asker -> Wrapped' }, { hop: 'Wrapped -> Helper' }] }]

/** What a door told, without the line the MCP tool ends with (the diagram's id). */
const told = (door: { text: string }): string => door.text.replace(/\n\(id "[^"]+"\)$/, '').trimEnd()

describe('the factory\'s answer in parts, by all three doors', () => {
  it('THE PAIR "only": "findings" with "scenario": the same short text at every door, with the call alone\'s fixes as operations', async () => {
    const doors = await threeDoors(factoryAsked({ only: 'findings', scenario: 'A call alone' }), WITH_CALL)
    expect([doors.api.ok, doors.cli.ok, doors.mcp.ok]).toEqual([true, true, true])
    expect(told(doors.cli)).toBe(told(doors.api))
    expect(told(doors.mcp)).toBe(told(doors.api))
    expect(told(doors.api)).toContain('Step 2 is a call from Wrapped and nothing else')
    expect(told(doors.api)).toContain('Fixes: "Make it a caption at Wrapped" · "Join it to the step before" · "Remove the step"')
    expect(told(doors.api)).toMatch(/As operations, each in \{ "op": "setScenario", "scenario": "[^"]+", … \}: "setStep": \{ "step": 2, "hops": \[\], "at": "[^"]+", "say": "Wrapped calls Helper\." \} · "setStep": \{ "step": 1, "hops": \["[^"]+", "[^"]+"\] \} then "removeSteps": \[2\] · "removeSteps": \[2\]\. Joined, the story goes on; the call itself is not drawn\./)
    expect(told(doors.api)).not.toMatch(/^(Parts|Scenarios)$/m)
    expect(doors.api.body.problems.some((problem: { ops?: string }) => problem.ops?.startsWith('As operations'))).toBe(true)
    expect(Object.keys(doors.api.body).sort()).toEqual(['id', 'problems', 'revision', 'scenarios', 'text'])
  })

  it('the findings of another scenario are left out, and "only": "scenarios" with "scenario" is that scenario told whole at every door', async () => {
    const other = await threeDoors(factoryAsked({ only: 'findings', scenario: SCENARIO }), WITH_CALL)
    for (const door of [other.api, other.cli, other.mcp]) expect(told(door)).not.toContain('Step 2 is a call from Wrapped')
    const one = await threeDoors(factoryAsked({ only: 'scenarios', scenario: 'A call alone' }), WITH_CALL)
    for (const door of [one.cli, one.mcp]) expect(told(door)).toBe(told(one.api))
    expect(told(one.api).startsWith('Scenario "A call alone"')).toBe(true)
    expect(told(one.api)).toContain('Cannot happen on the drawing as it is:')
    expect(told(one.api)).not.toContain('To fix')
  })

  it('"scenario" alone ends with the line that names "only"; with nothing asked no door says it', async () => {
    const alone = await threeDoors(factoryAsked({ scenario: 'A call alone' }), WITH_CALL)
    for (const door of [alone.api, alone.cli, alone.mcp]) expect(told(door).split('\n').at(-1)).toBe('For less: "only": "findings" or "only": "scenarios".')
    const whole = await threeDoors(factoryAsked(), WITH_CALL)
    for (const door of [whole.api, whole.cli, whole.mcp]) {
      expect(told(door)).toBe(told(whole.api))
      expect(told(door)).not.toContain('For less')
    }
  })

  it('a part that is none, a scenario that is none and a misspelt word are refused at every door, the scenario with the names there are', async () => {
    const part = await threeDoors(factoryAsked({ only: 'finding' }))
    expect([part.api.ok, part.cli.ok, part.mcp.ok]).toEqual([false, false, false])
    for (const door of [part.api, part.cli]) expect(door.text).toContain('The factory\'s "only" must be "findings", "scenarios" or "movies", not "finding".')
    const scenario = await threeDoors(factoryAsked({ only: 'findings', scenario: 'No such story' }))
    for (const door of [scenario.api, scenario.cli, scenario.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain(SCENARIO)
    }
    const misspelt = await byApi(await freshWorkspace(), { method: 'GET', route: '/factory?onyl=findings' })
    expect(misspelt.ok).toBe(false)
    expect(misspelt.text).toContain('The factory\'s answer takes "only", "scenario" and nothing else: "onyl" is not known.')
    expect((await byMcp(await freshWorkspace(), { tool: 'get_factory', args: { onyl: 'findings' } })).ok).toBe(false)
  })
})

describe('a drawing in which nothing says how work runs, and the key of an older script, by all three doors', () => {
  /** The ticket line with the key of an older script: the key decides nothing, and every door answers as for the ticket line. */
  const MARKED = [...WITH_CALL, { op: 'setFactory', picture: true }]
  /** The ticket line made into two plain boxes: its shapes and its story are taken off, and nothing in the drawing says how work runs. */
  const QUIET = [
    { op: 'removeShape', shapes: ['Ticket', 'Coding agent', 'CI', 'Reviewer', 'Merged'] },
    { op: 'removeScenario', scenario: SCENARIO },
    { op: 'addShape', kind: 'roundedBox', label: 'Web app', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'Orders', position: { x: 300, z: 0 } },
    { op: 'connect', from: 'Web app', to: 'Orders' },
  ]
  /** The same two boxes with one kind of work, by which the drawing says how work runs. */
  const SAYS_WORK = [...QUIET, { op: 'setWorkKind', id: 'ticket' }]
  /** What only a run that was worked out says: its headline's time or cost, and the lines of its text. */
  const FIGURE_OF_A_RUN = /Done in|\$\d|Worth a look|Waited most|Simulated in/
  /** The built-in scenario, which has a load. */
  const DAY = 'A working day'
  /** The one sentence that heads a run where nothing in the drawing says how work runs: of the lead that was taken, of a load that was asked. */
  /** A run's text without the lines that offer fixes by name. */
  const withoutFixes = (text: string): string => text.split('\n').filter((line) => !line.trimStart().startsWith('Fixes: ')).join('\n')
  const LEAD_SAID = 'Nothing in this drawing says how work runs, so this is the scenario\'s first piece of work alone: a load is worked out only where "part": "load" asks for it.'
  const LOAD_SAID = 'Nothing in this drawing says how work runs: this load rests on the usual numbers of each kind of shape, which nobody set.'

  it('the factory\'s answer opens at every door with what holds and what changes it', async () => {
    const doors = await threeDoors(factoryAsked({ only: 'findings' }), QUIET)
    // The command names itself where the API and the tool name the tool.
    const byCommand = `and ${commandName()} check "${DIAGRAM}" still checks`
    const byCli = told(doors.cli).replace(OF_THE_FOLDER, '')
    expect(byCli).toContain(byCommand)
    for (const text of [told(doors.api), byCli.replace(byCommand, 'and check_diagram still checks'), told(doors.mcp)]) {
      expect(text).toBe(told(doors.api))
      expect(text).toMatch(/^Nothing in this drawing says how work runs: (\d+ findings? about running it (is|are) not listed, and )?no load is worked out unasked; what a story cannot do is still said, and check_diagram still checks how it is drawn\. It says how work runs once it holds a shape that takes part in work, such as an agent, a workflow or a step of a flow, or a number of a run set on a shape\. One operation that does it: \{ "op": "addShape", "concept": "agent" \}\.\n/)
      expect(text).not.toMatch(/marked|picture/)
    }
    expect(doors.api.body.problems).toEqual([])
    // With the key of an older script the ticket line is told as it is without it.
    const keyed = await threeDoors(factoryAsked({ only: 'findings' }), MARKED)
    const plain = await threeDoors(factoryAsked({ only: 'findings' }), WITH_CALL)
    for (const door of ['api', 'cli', 'mcp'] as const) expect(told(keyed[door]), door).toBe(told(plain[door]))
    expect(told(keyed.api)).toContain('Step 2 is a call from Wrapped and nothing else')
  })

  it('every door answers a run: with no part asked the first piece of work, a load asked by name worked out, each headed by its one sentence', async () => {
    const none = await threeDoors(runAsked({}, [], DAY), QUIET)
    const load = await threeDoors(runAsked({ part: 'load' }, ['--part', 'load'], DAY), QUIET)
    const saysWork = await threeDoors(runAsked({ part: 'load' }, ['--part', 'load'], DAY), SAYS_WORK)
    for (const door of ['api', 'cli', 'mcp'] as const) {
      expect(none[door].ok, door).toBe(true)
      // The command names its own flag where the API and the tool name the field.
      expect(none[door].text.split('\n')[0], door).toBe(door === 'cli' ? LEAD_SAID.replace('"part": "load"', '--part load') : LEAD_SAID)
      expect(load[door].ok, door).toBe(true)
      // Under its sentence the load is the load of the same drawing once it says work, figure for figure; the fixes of a finding that is not listed are not offered.
      expect(withoutFixes(load[door].text), door).toBe(`${LOAD_SAID}\n${withoutFixes(saysWork[door].text)}`)
    }
    expect(none.api.body).not.toHaveProperty('picture')
    expect([none.api.body.part, load.api.body.part]).toEqual(['lead', 'load'])
  })

  it('a scenario that has no load is answered at every door as on the drawing without the mark, whichever part is asked', async () => {
    for (const [request, flags] of [[{}, []], [{ part: 'load' }, ['--part', 'load']]] as const) {
      const marked = await threeDoors(runAsked(request, flags), MARKED)
      const unmarked = await threeDoors(runAsked(request, flags), WITH_CALL)
      for (const door of ['api', 'cli', 'mcp'] as const) expect([marked[door].ok, marked[door].text], `${door} ${flags.join(' ')}`).toEqual([unmarked[door].ok, unmarked[door].text])
      expect(marked.api.body).not.toHaveProperty('picture')
    }
  })

  it('the lead asked for by name is worked out at every door, with its headline and no word of the mark', async () => {
    const lead = await threeDoors(runAsked({ part: 'lead' }, ['--part', 'lead']), MARKED)
    for (const door of [lead.api, lead.cli, lead.mcp]) {
      expect(door.ok).toBe(true)
      expect(door.text).toMatch(FIGURE_OF_A_RUN)
      expect(door.text).not.toContain('marked as not meant to run')
    }
    expect(lead.api.body).not.toHaveProperty('picture')
    expect(lead.api.body.part).toBe('lead')
  })

  it('a keep beside a run of the marked drawing is done at every door as on every drawing: the answer names the kept run and the drawing holds it', async () => {
    const asked = await threeDoors(runAsked({ keep: 'baseline' }, ['--keep', 'baseline']), MARKED)
    for (const door of ['api', 'cli', 'mcp'] as const) {
      expect(asked[door].ok, door).toBe(true)
      expect(asked[door].text, door).toContain('Kept as "baseline"')
      expect((asked[door].document.factory?.kept ?? []).map((run) => run.name), door).toEqual(['baseline'])
    }
  })

  it('a comparison of a picture with a name that is no kept run is refused at every door in the words of every drawing', async () => {
    const ending = 'the name of a what-if of this scenario or the name of a kept run.'
    /** The refusal as each door words it: the command names its own flags. */
    const sentence = { api: `"compare" "No such run" is not "asDrawn", "noWhatIf", ${ending}`, cli: `--compare "No such run" is not as-drawn, no-what-if, ${ending}`, mcp: `"compare" "No such run" is not "asDrawn", "noWhatIf", ${ending}` }
    const asked = runAsked({ compare: 'No such run' }, ['--compare', 'No such run'])
    const picture = await threeDoors(asked, MARKED)
    const drawing = await threeDoors(asked, WITH_CALL)
    for (const door of ['api', 'cli', 'mcp'] as const) {
      expect(picture[door].ok).toBe(false)
      expect(picture[door].text).toContain(sentence[door])
      expect(picture[door].text).toBe(drawing[door].text)
      expect(picture[door].text).not.toContain('marked as not meant to run')
    }
    const dir = await freshWorkspace(MARKED)
    expect((await arch3d(dir, ['run', DIAGRAM, SCENARIO, '--compare', 'No such run'])).code).toBe(4)
  })

  it('--keep writes the kept run into the file of the marked drawing, and the data has the keys of a run and no key "picture"', async () => {
    const dir = await freshWorkspace(MARKED)
    const file = path.join(dir, (await readdir(dir)).find((name) => name.startsWith(DIAGRAM))!)
    const ran = await arch3d(dir, ['run', DIAGRAM, SCENARIO, '--keep', 'baseline', '--json'])
    expect(ran.code).toBe(0)
    const data = JSON.parse(ran.out)
    expect(data).not.toHaveProperty('picture')
    expect(data).toMatchObject({ part: 'lead', kept: { name: 'baseline' } })
    expect(Object.keys(data).sort()).toEqual(Object.keys(JSON.parse((await arch3d(await freshWorkspace(WITH_CALL), ['run', DIAGRAM, SCENARIO, '--keep', 'baseline', '--json'])).out)).sort())
    expect(await readFile(file, 'utf8')).toContain('"baseline"')
  })

  it('a text of a load is exported at every door and the tool says in one sentence what it rests on; the tab\'s action puts no load on its stage and says where one is worked out', async () => {
    const exported = await threeDoors(exportAsked('results', { scenario: DAY, part: 'load' }, ['--scenario', DAY, '--part', 'load']), QUIET)
    expect([exported.api.ok, exported.cli.ok, exported.mcp.ok]).toEqual([true, true, true])
    expect(exported.mcp.text).toContain(LOAD_SAID)
    const shown = await byMcp(await freshWorkspace(QUIET), { tool: 'show_scenario', args: { scenario: DAY, part: 'load' } })
    expect(shown.ok).toBe(false)
    expect(shown.text).toContain(noLoadByAction(createDocument('Quiet')))
    expect(shown.text).not.toMatch(/marked|picture/)
    // Of a scenario that has no load the action says that first, as on every drawing, with the key of an older script too.
    const none = { tool: 'show_scenario', args: { scenario: SCENARIO, part: 'load' } }
    expect((await byMcp(await freshWorkspace(MARKED), none)).text).toBe((await byMcp(await freshWorkspace(WITH_CALL), none)).text)
    // A picture of a run is drawn by a page of the app, which shows no load of this drawing either: refused before a browser is asked.
    const pictured = await byApi(await freshWorkspace(QUIET), { method: 'POST', route: '/export', body: { format: 'png', options: { scenario: DAY, part: 'load' } } })
    expect(pictured.ok).toBe(false)
    expect(pictured.text).toContain(noLoadInPicture(createDocument('Quiet')))
  })

  it('where "part" is left out of such a drawing the lead is taken and one sentence says so: export_diagram and show_scenario', async () => {
    const exported = await byMcp(await freshWorkspace(QUIET), exportAsked('results', { scenario: DAY }, ['--scenario', DAY]).mcp)
    expect(exported.ok).toBe(true)
    expect(exported.text).toContain(LEAD_SAID)
    const shown = await byMcp(await freshWorkspace(QUIET), { tool: 'show_scenario', args: { scenario: DAY } })
    expect(shown.text).toContain(LEAD_SAID)
    for (const before of [WITH_CALL, MARKED]) {
      const runs = await byMcp(await freshWorkspace(before), { tool: 'show_scenario', args: { scenario: SCENARIO } })
      expect(runs.text).not.toContain('Nothing in this drawing says how work runs')
    }
  })

  it('whoever comes later learns what holds: the outline says it, and the command line\'s check says in one sentence that it is not read as a factory; a drawing that says work says nothing of it', async () => {
    const dir = await freshWorkspace(QUIET)
    expect((await byMcp(dir, { tool: 'get_diagram' })).text).toContain(QUIET_LINE)
    const checked = await arch3d(dir, ['check', DIAGRAM])
    expect(checked.out).toContain(`\n\nNot read as a factory: nothing in it says how work runs (${commandName()} factory "${DIAGRAM}" --dir "${dir}").`)
    expect(checked.out).not.toContain(QUIET_LINE)
    for (const before of [WITH_CALL, MARKED]) {
      const said = (await arch3d(await freshWorkspace(before), ['check', DIAGRAM])).out
      expect(said).not.toMatch(/Not read as a factory|Nothing in this drawing says how work runs|marked as/)
      expect(said).toContain('Step 2 is a call from Wrapped and nothing else')
    }
  })

  it('whoever reads a help first learns the same: the help of "factory" and the tool get_factory say that sentence, the entry of setFactory says that "picture" changes nothing, and none tells how to mark a drawing', async () => {
    const dir = await freshWorkspace(QUIET)
    const help = (await arch3d(dir, ['factory', '--help'])).out
    const tool = (await toolsOfMcp(dir)).find((one) => one.name === 'get_factory')?.description ?? ''
    const entry = OPS.find((one) => one.op === 'setFactory')?.does ?? ''
    for (const said of [help, tool]) expect(said.replace(/\s+/g, ' ')).toContain(QUIET_LINE)
    expect(entry).toContain('"picture" is still taken from an older script and changes nothing')
    for (const said of [help, tool, entry]) expect(said.replace(/\s+/g, ' ')).not.toMatch(/marked with one operation|the mark of a drawing|"picture": (true|false)|mark off/)
  })
})

describe('the colour of a shape\'s mark, by all three doors (B138)', () => {
  it('addShape, updateShape and updateWhere set "style.markColor" at every door, and the outline reads it back', async () => {
    const ops = [
      { op: 'addShape', concept: 'agent', label: 'Planner', style: { fill: '#ff9900', markColor: '#ffffff' } },
      { op: 'addShape', concept: 'agent', label: 'Coder' },
      { op: 'updateShape', shape: 'Coder', style: { markColor: '#101820' } },
      { op: 'updateWhere', shapes: { label: 'Planner' }, set: { style: { markColor: 'auto' } } },
    ]
    const doors = await threeDoors({
      api: { method: 'POST', route: '/ops', body: { ops }, text: (body) => JSON.stringify(body.results ?? body) },
      cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(ops) },
      mcp: { tool: 'apply_ops', args: { ops } },
    })
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(true)
      const style = (label: string) => Object.values(door.document.nodes).find((node) => node.label === label)?.style
      expect(style('Planner')).toMatchObject({ fill: '#ff9900', markColor: 'auto' })
      expect(style('Coder')?.markColor).toBe('#101820')
    }
    const outline = await byMcp(await freshWorkspace(ops), { tool: 'get_diagram' })
    expect(outline.text).toContain('mark colour auto')
    expect(outline.text).toContain('mark colour #101820')
  })
})
