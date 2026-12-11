import { describe, expect, it } from 'vitest'
import { AGENT_AT_WORK } from '../../factory/words/leanLines'
import type { Run, RunState } from './atWork'
import { clock, COMES_AFTER_MS, END_STAYS_MS, letGo, nextLookAt, saidNow, standsNow } from './says'
import type { Around, Stands } from './says'
import { HEARD_AT_END, HEARD_AT_WORK, SIGN_SAYS } from './words'

const BEGAN = 1_000_000
const run = (state: RunState, key = 'a'): Run => ({ key, began: BEGAN, state })
const around = (after: number, more: Partial<Around> = {}): Around => ({ now: BEGAN + after, mayCome: true, chatShown: false, ...more })
/** The sign as it stands for a run that has worked for a second. */
const AT_WORK: Stands = { key: 'a', began: BEGAN, endedAt: null, leavesAt: null }

describe('what the sign of an agent at work says', () => {
  it('says Agent at work while the agent works, and its own fixed words for every other state', () => {
    expect(SIGN_SAYS).toEqual({ working: 'Agent at work', stopping: 'Stopping the agent', done: 'Agent is done', failed: 'Agent did not finish', stopped: 'Agent was stopped' })
    expect(SIGN_SAYS.working).toBe(AGENT_AT_WORK)
    expect(saidNow(AT_WORK, run('working'), BEGAN + 42_000)).toEqual({ state: 'working', clock: '0:42' })
  })

  it('says Stopping the agent from the press to the end', () => {
    expect(saidNow(standsNow(AT_WORK, run('stopping'), around(2000)), run('stopping'), BEGAN + 2000)).toEqual({ state: 'stopping', clock: '0:02' })
    const ended = standsNow(AT_WORK, run('stopped'), around(3000))
    expect(saidNow(ended, run('stopped'), BEGAN + 3500)).toEqual({ state: 'stopped', clock: '0:03' })
  })

  it('writes the clock as 0:07, 12:40 and 1:02:15', () => {
    expect([clock(0), clock(7_999), clock(760_000), clock(3_735_000), clock(-5)]).toEqual(['0:00', '0:07', '12:40', '1:02:15', '0:00'])
  })

  it('no state is longer than six words, and no sentence for a screen reader holds a number', () => {
    expect(Object.values(SIGN_SAYS).filter((words) => words.split(' ').length > 6)).toEqual([])
    expect([HEARD_AT_WORK, ...Object.values(HEARD_AT_END)].filter((sentence) => /\d/.test(sentence))).toEqual([])
  })
})

describe('when the sign of an agent at work comes and leaves', () => {
  it('comes 400 ms after the agent began, and not at all for a run that ended sooner', () => {
    expect(standsNow(null, run('working'), around(COMES_AFTER_MS - 1))).toBeNull()
    expect(nextLookAt(null, run('working'), BEGAN + 10)).toBe(BEGAN + COMES_AFTER_MS)
    expect(standsNow(null, run('working'), around(COMES_AFTER_MS))).toEqual(AT_WORK)
    expect(standsNow(null, run('done'), around(300))).toBeNull()
    expect(nextLookAt(null, run('done'), BEGAN + 300)).toBeNull()
  })

  it('does not come while it may not be drawn, and comes at once when it may', () => {
    expect(standsNow(null, run('working'), around(5000, { mayCome: false }))).toBeNull()
    expect(nextLookAt(null, run('working'), BEGAN + 5000)).toBeNull()
    expect(standsNow(null, run('working'), around(5000))).toEqual(AT_WORK)
  })

  it('looks again at each whole second of its clock while the agent works', () => {
    expect([nextLookAt(AT_WORK, run('working'), BEGAN + 400), nextLookAt(AT_WORK, run('working'), BEGAN + 1000)]).toEqual([BEGAN + 1000, BEGAN + 2000])
  })

  it.each(['done', 'stopped'] as const)('stays 4 s with how it ended (%s), its clock still, then leaves', (how) => {
    const ended = standsNow(AT_WORK, run(how), around(9000))
    expect(ended).toEqual({ ...AT_WORK, endedAt: BEGAN + 9000, leavesAt: BEGAN + 9000 + END_STAYS_MS })
    expect(saidNow(ended, run(how), BEGAN + 9000 + END_STAYS_MS - 1)).toEqual({ state: how, clock: '0:09' })
    expect(nextLookAt(ended, run(how), BEGAN + 9500)).toBe(BEGAN + 9000 + END_STAYS_MS)
    expect(saidNow(ended, run(how), BEGAN + 9000 + END_STAYS_MS)).toBeNull()
  })

  it('a failure stays until it is pressed, until the chat is shown or until the next run begins', () => {
    const failed = standsNow(AT_WORK, run('failed'), around(9000))
    expect(failed).toEqual({ ...AT_WORK, endedAt: BEGAN + 9000, leavesAt: null })
    expect(saidNow(failed, run('failed'), BEGAN + 3_600_000)).toEqual({ state: 'failed', clock: '0:09' })
    expect(nextLookAt(failed, run('failed'), BEGAN + 3_600_000)).toBeNull()
    expect(saidNow(letGo(failed, BEGAN + 20_000), run('failed'), BEGAN + 20_000)).toBeNull()
    expect(saidNow(standsNow(failed, run('failed'), around(20_000, { chatShown: true })), run('failed'), BEGAN + 20_000)).toBeNull()
    expect(saidNow(failed, { key: 'b', began: BEGAN + 20_000, state: 'working' }, BEGAN + 20_100)).toBeNull()
  })

  it('a failure with the chat on screen stays 4 s, as the other ends do', () => {
    expect(standsNow(AT_WORK, run('failed'), around(9000, { chatShown: true }))?.leavesAt).toBe(BEGAN + 9000 + END_STAYS_MS)
  })

  it('dates the end by the run where it looks late: the clock is the run’s, a good end older than 4 s is not shown, a failure still stands', () => {
    const late = around(600_000)
    const done: Run = { ...run('done'), ended: BEGAN + 6000 }
    const ended = standsNow(AT_WORK, done, late)
    expect(ended).toEqual({ ...AT_WORK, endedAt: BEGAN + 6000, leavesAt: BEGAN + 6000 + END_STAYS_MS })
    expect(saidNow(ended, done, late.now)).toBeNull()
    const failed: Run = { ...run('failed'), ended: BEGAN + 6000 }
    expect(saidNow(standsNow(AT_WORK, failed, late), failed, late.now)).toEqual({ state: 'failed', clock: '0:06' })
  })

  it('goes on with a run that works again after it was taken for ended', () => {
    const ended = standsNow(AT_WORK, run('failed'), around(9000))
    expect(standsNow(ended, run('working'), around(12_000))).toEqual(AT_WORK)
  })

  it('gives back what it was given where nothing changes, and a press before the end lets nothing go', () => {
    expect(standsNow(AT_WORK, run('working'), around(5000))).toBe(AT_WORK)
    expect(standsNow(AT_WORK, null, around(5000))).toBe(AT_WORK)
    expect(letGo(AT_WORK, BEGAN + 5000)).toBe(AT_WORK)
  })
})
