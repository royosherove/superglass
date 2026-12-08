import { afterAll, describe, expect, it } from 'vitest'
import { byMcp, closeThreeDoors, exportAsked, freshWorkspace, runAsked, scenarioAsked, SCENARIO, setScenarioAsked, threeDoors, toolsOfMcp } from './threeDoors'
import type { Asked, ThreeDoors } from './threeDoors'

/*
 * ONE REQUEST, THREE DOORS: the same request sent
 * through the API, the command line and the MCP server's tool, each on a fresh copy of the ticket line. For the
 * four fields that change ONE step or take ONE what-if away: the three documents are the same and the text an
 * operation tells is the same text by each door, by the JSON and by the command line's flag. And for what was
 * there before (a read and a run each of a story, a trace, the bottleneck and many runs): one answer by each.
 */

afterAll(closeThreeDoors)

/** A load to run: the surface tests' busy day, with a what-if to take away. */
const BUSY = 'A busy day'
const WITH_LOAD = [
  { op: 'setScenario', scenario: BUSY, load: 'stream', clock: { lasts: 28_800 } },
  { op: 'setScenario', scenario: BUSY, addWhatIf: { name: 'A second reviewer', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] } },
  { op: 'setScenario', scenario: BUSY, addWhatIf: { name: 'Faster CI', changes: [{ shape: 'CI', set: { workers: 4 } }] } },
]
/** The ticket line's story with the caption off step 4: st4 is told with st3, and rows part from numbers. */
const FOLDED = [{ op: 'setScenario', scenario: SCENARIO, setStep: { step: 4, say: '' } }]

/** The three documents are one document, and what the operation told over HTTP is told, whole, by the other two. */
function expectOneAnswer(doors: ThreeDoors): void {
  expect([doors.api.ok, doors.cli.ok, doors.mcp.ok]).toEqual([true, true, true])
  expect(doors.cli.document).toEqual(doors.api.document)
  expect(doors.mcp.document).toEqual(doors.api.document)
  expect(doors.api.text.trim()).not.toBe('')
  expect(doors.cli.text).toContain(doors.api.text.trim())
  expect(doors.mcp.text).toContain(doors.api.text.trim())
}

describe('one step at a time and one what-if taken away, by all three doors', () => {
  const rows: Array<[name: string, fields: Record<string, unknown>, flags: string[], scenario: string, before: unknown[], told: string]> = [
    ['addStep', { addStep: { say: 'The reviewer reads the diff', at: 'Reviewer', after: 5 } }, ['--add-step', 'The reviewer reads the diff', '--at', 'Reviewer', '--after', '5'], SCENARIO, [], 'Step 6 of 7 (st7) added after “CI is green: a reviewer gets the pull request.”: “The reviewer reads the diff”, at Reviewer. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5, 6 st7, 7 st6.'],
    ['addStep along a connector', { addStep: { say: 'Merged at last.', hop: 'Reviewer -> Merged' } }, ['--add-step', 'Merged at last.', '--hop', 'Reviewer -> Merged'], SCENARIO, [], 'Step 7 of 7 (st7) added after “The reviewer approves, and it is merged.”: “Merged at last.”, along Reviewer to Merged.'],
    ['addStep where rows and numbers part', { addStep: { say: 'The reviewer reads the diff', after: 'st5' } }, ['--add-step', 'The reviewer reads the diff', '--after', 'st5'], SCENARIO, FOLDED, "Step 6 of 7 (st7, row 5 of the person's list) added after"],
    ['setStep, the words', { setStep: { step: 'st5', say: 'Green at last.' } }, ['--set-step', 'st5', '--say', 'Green at last.'], SCENARIO, [], 'Step 5 (st5) now says: “Green at last.”. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged.'],
    ['setStep, the place', { setStep: { step: 6, after: 2 } }, ['--set-step', '6', '--after', '2'], SCENARIO, [], 'Step 6 (st6) is step 3 now. Steps now: 1 st1, 2 st2, 3 st6, 4 st3, 5 st4, 6 st5.'],
    ['removeSteps', { removeSteps: ['st6'] }, ['--remove-step', 'st6'], SCENARIO, [], 'Removed step 6 (st6): “The reviewer approves, and it is merged.”, along Reviewer to Merged. 5 steps are left. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5.'],
    ['removeSteps, a list', { removeSteps: [2, 'st3'] }, ['--remove-step', '2,st3'], SCENARIO, [], '4 steps are left. Steps now: 1 st1, 2 st4, 3 st5, 4 st6.'],
    ['removeWhatIf', { removeWhatIf: 'A second reviewer' }, ['--remove-what-if', 'A second reviewer'], BUSY, WITH_LOAD, 'Removed the what-if “A second reviewer”. 1 what-if is left.'],
  ]

  it.each(rows)('%s: one document and one text, by the JSON and by the flag', async (_name, fields, flags, scenario, before, told) => {
    const byJson = await threeDoors(setScenarioAsked(fields, undefined, scenario), before)
    const byFlag = await threeDoors(setScenarioAsked(fields, flags, scenario), before)
    expectOneAnswer(byJson)
    expectOneAnswer(byFlag)
    expect(byFlag.cli.document).toEqual(byJson.cli.document)
    expect(byJson.api.text).toContain(told)
    expect(byFlag.cli.text).toContain(byJson.api.text)
  })

  it('refuses a step that is not there by each door in the same sentence, and nothing is removed', async () => {
    const before = await threeDoors(scenarioAsked())
    const doors = await threeDoors(setScenarioAsked({ removeSteps: ['st2', 15] }))
    expect([doors.api.ok, doors.cli.ok, doors.mcp.ok]).toEqual([false, false, false])
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.text).toContain('This scenario has 6 steps (st1, st2, st3, st4, st5, st6): there is no step 15.')
      expect(door.document).toEqual(before.api.document)
    }
  })

  it('refuses the flags the command line cannot read together, before anything is written', async () => {
    const doors = await threeDoors({ ...setScenarioAsked({ addStep: { say: 'x' } }), cli: { args: ['scenario', 'ticket-line', SCENARIO, '--after', '2'] } })
    expect(doors.cli.ok).toBe(false)
    expect(doors.cli.text).toContain('--after goes with --add-step or with --set-step')
  })
})

describe('what was there before, by all three doors: a read and a run each of a story, a trace, the bottleneck and many runs', () => {
  /** The same sentences and the same figures: what the API answers is, whole, in what the other two tell; no document changed. */
  const rows: Array<[name: string, asked: Asked]> = [
    ['a story, run: the lead', runAsked({ part: 'lead' }, ['--part', 'lead'])],
    ['a story, read as a script', exportAsked('story', { scenario: SCENARIO }, ['--scenario', SCENARIO])],
    ['a trace, run: the slowest piece of work of a load', runAsked({ part: 'load', trace: 'slowest' }, ['--part', 'load', '--trace', 'slowest'], BUSY)],
    ['a trace, read as a file', exportAsked('trace', { scenario: BUSY, work: 'slowest' }, ['--scenario', BUSY, '--work', 'slowest'])],
    ['the bottleneck, run: with the things to try', runAsked({ part: 'load', plays: true }, ['--part', 'load', '--plays'], BUSY)],
    ['the bottleneck, read as a file', exportAsked('bottleneck', { scenario: BUSY }, ['--scenario', BUSY])],
    ['many runs, run: forty', runAsked({ part: 'load', lucks: 40 }, ['--part', 'load', '--lucks', '40'], BUSY)],
    ['many runs, read: the seventh alone', runAsked({ part: 'load', seed: 7 }, ['--part', 'load', '--seed', '7'], BUSY)],
  ]

  it.each(rows)('%s', async (_name, asked) => {
    expectOneAnswer(await threeDoors(asked, WITH_LOAD))
  })

  it('a story, read: its numbered steps are the same lines by each door', async () => {
    const doors = await threeDoors(scenarioAsked(), FOLDED)
    const steps = doors.api.text.split('\n').filter((line) => /^ {4,7}\d+\. /.test(line))
    expect(steps).toHaveLength(6)
    // The line that is told with the one before it is indented by each door: a row is a line that is not.
    expect(steps.filter((line) => line.startsWith('       '))).toHaveLength(1)
    for (const line of steps) {
      expect(doors.cli.text.split('\n')).toContain(line)
      expect(doors.mcp.text.split('\n')).toContain(line)
    }
  })
})

describe('the MCP server\'s own form', () => {
  it('still lists 34 tools, and set_scenario names the four fields, the rows and the rule of ids', async () => {
    const tools = await toolsOfMcp(await freshWorkspace())
    expect(tools).toHaveLength(34)
    const tool = tools.find((one) => one.name === 'set_scenario')
    const keys = tool?.inputSchema.properties ?? {}
    expect(Object.keys(keys)).toEqual(expect.arrayContaining(['addStep', 'setStep', 'removeSteps', 'removeWhatIf']))
    expect(keys.addStep.description).toContain('ONE step added to the story; its other steps are left alone.')
    expect(keys.setStep.description).toContain('Only the fields you give are replaced')
    expect(keys.setStep.properties.step.description).toContain('its number (1 the first, as the text numbers the steps) or its id')
    expect(keys.removeSteps.description).toContain('All are found or none is removed')
    expect(keys.removeWhatIf.description).toContain('ONE what-if taken away')
    for (const key of ['addStep', 'setStep', 'removeSteps']) expect(keys[key].description).toContain('Not together with "steps".')
    expect(keys.steps.description).toContain('"shot" (the camera a person chose for the step')
    expect(tool?.description).toContain('a row is a step line of the text that is not indented')
    expect(tool?.description).toContain('beside a person at work, name a step by its id, since a number may have moved')
    expect(tool?.description).toContain('In one call they are carried out in this order: remove, change, add')
  })

  it('tells the step and the ids by the tool that takes every operation too', async () => {
    const applied = await byMcp(await freshWorkspace(), { tool: 'apply_ops', args: { ops: [{ op: 'setScenario', scenario: SCENARIO, addStep: { say: 'Done.' } }] } })
    expect(applied.text).toContain('changed scenario s1: Step 7 of 7 (st7) added after “The reviewer approves, and it is merged.”: “Done.”. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5, 6 st6, 7 st7')
  })
})
