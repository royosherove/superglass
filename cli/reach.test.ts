import { afterAll, describe, expect, it } from 'vitest'
import { byCli, closeThreeDoors, DIAGRAM, documentIn, freshWorkspace, SCENARIO } from '../mcp/threeDoors'
import { resultLine } from './format'

/*
 * One step of a story at a time from the command line: the
 * flags of "superglass scenario" that build the fields "addStep", "setStep", "removeSteps" and "removeWhatIf" of
 * `setScenario`, what the command prints, what it refuses before anything is read, and its help. What the three
 * doors have in common is held by mcp/reach.test.ts.
 */

afterAll(closeThreeDoors)

const scenario = (dir: string, ...flags: string[]) => byCli(dir, { args: ['scenario', DIAGRAM, SCENARIO, ...flags] })
const stepIds = async (dir: string): Promise<string> => ((await documentIn(dir)).factory?.scenarios[0].steps ?? []).map((step) => step.id).join(' ')

describe('superglass scenario: one step at a time', () => {
  it('adds a step with --add-step, --at and --after and prints what was done before the scenario as it now is', async () => {
    const dir = await freshWorkspace()
    const added = await scenario(dir, '--add-step', 'The reviewer reads the diff', '--at', 'Reviewer', '--after', '5')
    const [line, , told, , first] = added.text.split('\n')
    expect(line).toBe('Changed scenario s1 in ws/ticket-line.superglass.json.')
    expect(told).toBe('Step 6 of 7 (st7) added after “CI is green: a reviewer gets the pull request.”: “The reviewer reads the diff”, at Reviewer. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5, 6 st7, 7 st6.')
    expect(first).toBe('Scenario "Ticket to merged pull request" (s1): one piece of work')
    expect(added.text).toContain('    6. caption at n4 "Reviewer": The reviewer reads the diff')
  })

  it('rewords with --set-step --say, moves with --set-step --after, removes several with commas', async () => {
    const dir = await freshWorkspace()
    expect((await scenario(dir, '--set-step', 'st5', '--say', 'Green at last.')).text).toContain('Step 5 (st5) now says: “Green at last.”.')
    expect((await scenario(dir, '--set-step', '6', '--after', '0')).text).toContain('Step 6 (st6) is step 1 now.')
    expect(await stepIds(dir)).toBe('st6 st1 st2 st3 st4 st5')
    expect((await scenario(dir, '--remove-step', '1,st3')).text).toContain('4 steps are left. Steps now: 1 st1, 2 st2, 3 st4, 4 st5.')
  })

  it('takes the same fields as JSON with --from, and changes nothing with --dry-run', async () => {
    const dir = await freshWorkspace()
    const tried = await byCli(dir, { args: ['scenario', DIAGRAM, SCENARIO, '--from', '-', '--dry-run'], stdin: JSON.stringify({ removeSteps: ['st6'] }) })
    expect(tried.text).toContain('Dry run: nothing was changed. Changed scenario s1')
    expect(tried.text).toContain('Removed step 6 (st6)')
    expect(await stepIds(dir)).toBe('st1 st2 st3 st4 st5 st6')
    expect((await scenario(dir, '--remove-step', 'st6', '--dry-run')).text).toContain('Removed step 6 (st6)')
    expect(await stepIds(dir)).toBe('st1 st2 st3 st4 st5 st6')
  })

  it('takes one what-if away with --remove-what-if', async () => {
    const dir = await freshWorkspace([{ op: 'setScenario', scenario: SCENARIO, addWhatIf: { name: 'A second reviewer', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] } }])
    expect((await scenario(dir, '--remove-what-if', 'A second reviewer')).text).toContain('Removed the what-if “A second reviewer”. No what-ifs are left.')
    expect((await documentIn(dir)).factory?.scenarios[0].whatIfs).toBeUndefined()
  })

  it('refuses a flag that has nothing to go with, in a sentence that says what it goes with', async () => {
    const dir = await freshWorkspace()
    const refused = async (...flags: string[]): Promise<string> => {
      const answer = await scenario(dir, ...flags)
      expect(answer.ok).toBe(false)
      return answer.text
    }
    expect(await refused('--at', 'Reviewer')).toContain('--at and --hop go with --add-step "<words>"')
    expect(await refused('--add-step', 'x', '--at', 'Reviewer', '--hop', 'CI -> Reviewer')).toContain('--at and --hop are two ways to place the new step, one of the two in a command')
    expect(await refused('--say', 'x')).toContain('--say goes with --set-step <step>')
    expect(await refused('--after', '2')).toContain('--after goes with --add-step or with --set-step, one of the two in a command')
    expect(await refused('--add-step', 'x', '--set-step', '2', '--say', 'y', '--after', '1')).toContain('--after goes with --add-step or with --set-step, one of the two in a command')
    expect(await refused('--set-step', '2')).toContain('--set-step <step> needs --say "<words>" (its new caption) or --after <step> (its new place).')
    expect(await refused('--remove-step', 'st2', '--remove')).toContain('give them without --from and without --remove')
    expect(await refused('--remove-step', '15')).toContain('This scenario has 6 steps (st1, st2, st3, st4, st5, st6): there is no step 15.')
    expect(await stepIds(dir)).toBe('st1 st2 st3 st4 st5 st6')
  })

  it('names every flag in its help, with the sentence on rows', async () => {
    const help = (await byCli(await freshWorkspace(), { args: ['scenario', '--help'] })).text
    for (const flag of ['--add-step <words>', '--at <shape>', '--hop <A -> B>', '--after <step>', '--set-step <step>', '--say <words>', '--remove-step <steps>', '--remove-what-if <name>']) expect(help).toContain(flag)
    expect(help).toContain('The list a person sees in the app numbers ROWS')
    expect(help).toContain('"shot"')
  })
})

describe('the result line of setScenario', () => {
  it('ends with what the operation told, and is what it was where it told nothing', () => {
    expect(resultLine({ op: 'setScenario', id: 's1', created: false })).toBe('changed scenario s1')
    expect(resultLine({ op: 'setScenario', id: 's1', created: false, say: 'Removed step 6 (st6): “Done.”. 5 steps are left.' })).toBe('changed scenario s1: Removed step 6 (st6): “Done.”. 5 steps are left')
  })
})
