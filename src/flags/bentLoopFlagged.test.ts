import { describe, expect, it } from 'vitest'
import { after, ticketLine } from './testing'
import { whatChanged } from './whatChanged'

/** The flags of a loop whose points differ: a change of the loop with no word of its own, as before the points had a part. */

const base = ticketLine()
const looped = after(base, [{ op: 'addLoop', id: 'h_fix', home: 'Coding agent', end: 'CI' }])
const POINTS = [{ at: 0.4, by: 2 }]
const flag = (which: string[]) => [{ kind: 'loop', id: 'h_fix', how: 'changed', which, name: 'Coding agent to CI', ends: ['Coding agent', 'CI'], way: [] }]

describe('the flags of a loop whose points differ', () => {
  it('points alone are one change of the loop, told as other', () => {
    expect(whatChanged(looped, after(looped, [{ op: 'updateLoop', loop: 'h_fix', outBends: POINTS }]))).toEqual(flag(['other']))
    expect(whatChanged(looped, after(looped, [{ op: 'updateLoop', loop: 'h_fix', outBends: POINTS, backBends: POINTS }]))).toEqual(flag(['other']))
  })

  it('a side made plain is told as other too', () => {
    const bent = after(looped, [{ op: 'updateLoop', loop: 'h_fix', backBends: POINTS }])
    expect(whatChanged(bent, looped)).toEqual(flag(['other']))
  })

  it('points beside a colour are restyled and other, and points that went round with a turn are the route alone', () => {
    const bent = after(looped, [{ op: 'updateLoop', loop: 'h_fix', outBends: POINTS }])
    expect(whatChanged(looped, after(looped, [{ op: 'updateLoop', loop: 'h_fix', color: '#ff8fb1', outBends: POINTS }]))).toEqual(flag(['restyled', 'other']))
    expect(whatChanged(bent, after(bent, [{ op: 'updateLoop', loop: 'h_fix', reverse: true }]))).toEqual([{ ...flag(['route'])[0], name: 'CI to Coding agent', ends: ['CI', 'Coding agent'] }])
  })

  it('a loop made bent by addLoop is one loop added', () => {
    const made = after(base, [{ op: 'addLoop', id: 'h_fix', home: 'Coding agent', end: 'CI', outBends: POINTS }])
    expect(whatChanged(base, made).map(({ kind, how, which }) => ({ kind, how, which }))).toEqual([{ kind: 'loop', how: 'added', which: [] }])
  })
})
