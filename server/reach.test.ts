import { afterAll, describe, expect, it } from 'vitest'
import { byApi, closeThreeDoors, documentIn, freshWorkspace, SCENARIO } from '../mcp/threeDoors'

/*
 * One step of a story at a time, over HTTP as a client writes it:
 * the fields "addStep", "setStep", "removeSteps" and "removeWhatIf" of `setScenario` in `POST …/ops`. What the
 * operation tells is `results[n].say`; a step keeps its id in `GET …/scenarios`; one operation is one revision
 * and one undo; a refusal names the count and the ids and writes nothing. What the three doors have in common is
 * held by mcp/reach.test.ts.
 */

afterAll(closeThreeDoors)

const ops = (dir: string, fields: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  byApi(dir, { method: 'POST', route: '/ops', body: { ops: [{ op: 'setScenario', scenario: SCENARIO, ...fields }], ...extra } })
const stepIds = async (dir: string): Promise<string> =>
  ((await byApi(dir, { method: 'GET', route: '/scenarios' })).body.scenarios[0].steps as Array<{ id: string }>).map((step) => step.id).join(' ')

describe('POST /api/diagrams/:id/ops with one step of a story', () => {
  it('adds, rewords, moves and removes one step, and tells what it did in the result', async () => {
    const dir = await freshWorkspace()
    const added = await ops(dir, { addStep: { say: 'The reviewer reads the diff', at: 'Reviewer', after: 5 } })
    // A server is started for each request here and counts its revisions from the file it found: one operation, one revision more.
    expect(added.body.revision).toBe(2)
    expect(added.body.results[0]).toEqual({
      op: 'setScenario',
      id: 's1',
      created: false,
      say: 'Step 6 of 7 (st7) added after “CI is green: a reviewer gets the pull request.”: “The reviewer reads the diff”, at Reviewer. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5, 6 st7, 7 st6.',
    })
    expect(await stepIds(dir)).toBe('st1 st2 st3 st4 st5 st7 st6')

    const reworded = await ops(dir, { setStep: { step: 'st7', say: 'The reviewer reads the diff and asks for a test' } })
    expect(reworded.body.results[0].say).toContain('Step 6 (st7) now says: “The reviewer reads the diff and asks for a test”.')

    const moved = await ops(dir, { setStep: { step: 6, after: 2 } })
    expect(moved.body.results[0].say).toContain('Step 6 (st7) is step 3 now.')
    expect(await stepIds(dir)).toBe('st1 st2 st7 st3 st4 st5 st6')

    // What cannot happen in the story as it now is comes back among the warnings, as for a whole list.
    const broken = await ops(dir, { setStep: { step: 'st6', after: 'st1' } })
    expect(broken.body.warnings.join('\n')).toContain(`Scenario "${SCENARIO}": Step 2`)
    expect((await byApi(dir, { method: 'POST', route: '/undo' })).ok).toBe(true)

    const removed = await ops(dir, { removeSteps: ['st7'] })
    expect(removed.body.results[0].say).toContain('Removed step 3 (st7): “The reviewer reads the diff and asks for a test”, at Reviewer. 6 steps are left.')
    expect(await stepIds(dir)).toBe('st1 st2 st3 st4 st5 st6')
  })

  it('takes one operation back with one undo', async () => {
    const dir = await freshWorkspace()
    const before = await documentIn(dir)
    await ops(dir, { removeSteps: ['st2', 'st3'], addStep: { say: 'Done.' } })
    expect(await stepIds(dir)).toBe('st1 st4 st5 st6 st7')
    expect((await byApi(dir, { method: 'POST', route: '/undo' })).ok).toBe(true)
    expect(await stepIds(dir)).toBe('st1 st2 st3 st4 st5 st6')
    expect((await documentIn(dir)).factory).toEqual(before.factory)
  })

  it('writes no revision for a step moved onto its own place, and none in a dry run', async () => {
    const dir = await freshWorkspace()
    const same = await ops(dir, { setStep: { step: 3, after: 2 } })
    expect(same.body.revision).toBe(1)
    expect(same.body.results[0].say).toContain('Step 3 (st3) already stands there: nothing moved.')
    const tried = await ops(dir, { removeSteps: [1] }, { dryRun: true })
    expect(tried.body.results[0].say).toContain('Removed step 1 (st1)')
    expect(await stepIds(dir)).toBe('st1 st2 st3 st4 st5 st6')
  })

  it('refuses a step that is not there with the count and the ids, and writes nothing', async () => {
    const dir = await freshWorkspace()
    const refused = await ops(dir, { removeSteps: ['st1', 15] })
    expect(refused.ok).toBe(false)
    expect(refused.text).toBe(
      'ops[0] (setScenario): "removeSteps[1]" 15: This scenario has 6 steps (st1, st2, st3, st4, st5, st6): there is no step 15. A step is named by its number (1 the first, as the scenario\'s text numbers them) or by its id. Nothing was changed.',
    )
    expect(await stepIds(dir)).toBe('st1 st2 st3 st4 st5 st6')
  })

  it('takes one what-if away and leaves the other', async () => {
    const dir = await freshWorkspace([
      { op: 'setScenario', scenario: SCENARIO, addWhatIf: { name: 'A second reviewer', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] } },
      { op: 'setScenario', scenario: SCENARIO, addWhatIf: { name: 'Faster CI', changes: [{ shape: 'CI', set: { workers: 4 } }] } },
    ])
    const removed = await ops(dir, { removeWhatIf: 'A second reviewer' })
    expect(removed.body.results[0].say).toBe('Removed the what-if “A second reviewer”. 1 what-if is left.')
    const left = (await byApi(dir, { method: 'GET', route: '/scenarios' })).body.scenarios[0].whatIfs as Array<{ name: string }>
    expect(left.map((one) => one.name)).toEqual(['Faster CI'])
    expect((await ops(dir, { removeWhatIf: 'A second reviewer' })).text).toContain('is not the id or the name of a what-if of "Ticket to merged pull request" (s1).')
  })
})
