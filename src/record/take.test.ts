import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { sameLook, samePose, stateAt, TAKE_GAP_MS, TAKE_MOST_MS, TAKE_RATE, timeSaid } from './take'
import type { At, FlowControl, Take, TakeFlow, TakeLook } from './take'

const FLAT: TakeLook = { flat: true, projection: 'perspective' }
const SOLID: TakeLook = { flat: false, projection: 'perspective' }

const poseAt = (x: number): CameraPose => ({ position: [x, 40, 0], target: [x, 0, 0], projection: 'orthographic', zoom: 1 })
const drawing = (name: string): ArchDocument => createDocument(name)

function take(states: Array<At<ArchDocument>>, poses: Array<At<CameraPose>>, looks: Array<At<TakeLook>> = []): Take {
  return { drawing: drawing('at the press'), pose: poseAt(0), look: FLAT, states, poses, looks, length: 10_000, full: false }
}

describe('what a take shows at a time', () => {
  const first = drawing('first')
  const second = drawing('second')
  const one = take(
    [
      { ms: 100, is: first },
      { ms: 300, is: second },
    ],
    [{ ms: 200, is: poseAt(5) }],
    [{ ms: 250, is: SOLID }],
  )

  it('is what stood at the press before the first change, the earlier of two between them, and the last after the last', () => {
    expect(stateAt(one, 0)).toEqual({ state: one.drawing, pose: one.pose, look: FLAT, flow: { playing: false, given: 0 } })
    expect(stateAt(one, 99).state).toBe(one.drawing)
    expect(stateAt(one, 100).state).toBe(first)
    expect(stateAt(one, 299).state).toBe(first)
    expect(stateAt(one, 300).state).toBe(second)
    expect(stateAt(one, 9_000_000).state).toBe(second)
    expect([stateAt(one, 199).pose, stateAt(one, 200).pose]).toEqual([poseAt(0), poseAt(5)])
    expect([stateAt(one, 249).look, stateAt(one, 250).look]).toEqual([FLAT, SOLID])
  })

  it('shows the rest of looking from its time on, and none in a take that was made before it was noted', () => {
    const none = { phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null, focusLayerIds: [] }
    const phase = { ...none, phaseAt: 'spring', phaseHolds: { phase: 'spring', shapes: ['a'], gone: [] }, shownNodeIds: ['a'], shownBy: 'phase' as const }
    const focus = { ...phase, focusLayerIds: ['yard'] }
    const told: Take = { ...take([], [], [{ ms: 100, is: { ...FLAT, rest: phase } }, { ms: 200, is: { ...SOLID, rest: focus } }]), look: { ...FLAT, rest: none } }
    expect([0, 99, 100, 199, 200, 5_000].map((ms) => stateAt(told, ms).look.rest)).toEqual([none, none, phase, phase, focus, focus])
    expect(stateAt(told, 100).look.rest).toBe(phase)
    expect([stateAt(one, 0).look.rest, stateAt(one, 250).look.rest]).toEqual([undefined, undefined])
    // Two looks are one where the rest of looking holds the same under other objects, and two where one of its fields differs.
    expect([sameLook({ ...FLAT, rest: phase }, { ...FLAT, rest: structuredClone(phase) }), sameLook({ ...FLAT, rest: phase }, { ...FLAT, rest: focus }), sameLook(FLAT, { ...FLAT, rest: none })]).toEqual([true, false, false])
  })

  it('answers the data flow at any millisecond, twice the same: whether it plays and how many of its controls it was given; a take that holds none says a flow that stands', () => {
    const burst = (alone: boolean): FlowControl => ({ kind: 'burst', from: ['mill'], alone })
    const controls: Array<At<FlowControl>> = [
      { ms: 100, is: { kind: 'pause' } },
      { ms: 150, is: burst(true) },
      { ms: 400, is: { kind: 'play' } },
      { ms: 400, is: burst(false) },
      { ms: 900, is: { kind: 'stop' } },
    ]
    const flow: TakeFlow = { run: null, playing: true, controls }
    const flowing: Take = { ...take([], []), flow }
    // Milliseconds from a seed, so the row asks the same odd places at every run.
    let seed = 20_261_222
    const anywhere = Array.from({ length: 200 }, () => (seed = (seed * 48_271) % 2_147_483_647) % 1_200)
    const said = (ms: number): [boolean, number] => (ms < 100 ? [true, 0] : ms < 150 ? [false, 1] : ms < 400 ? [false, 2] : ms < 900 ? [true, 4] : [false, 5])
    for (const ms of [0, 99, 100, 149, 150, 399, 400, 899, 900, ...anywhere]) {
      const moment = stateAt(flowing, ms).flow
      expect([moment.playing, moment.given], `at ${ms}`).toEqual(said(ms))
      expect(stateAt(flowing, ms).flow).toEqual(moment)
    }
    // A flow that stood at the press and was only sent bursts stands; nothing of the take was written in.
    expect(stateAt({ ...flowing, flow: { ...flow, playing: false, controls: [controls[1]] } }, 500).flow).toEqual({ playing: false, given: 1 })
    expect([flow.controls, flow.controls.length]).toEqual([controls, 5])
    expect([stateAt(one, 0).flow, stateAt(one, 9_000).flow]).toEqual([{ playing: false, given: 0 }, { playing: false, given: 0 }])
  })

  it('is the press itself at a time before it, and in a take with no change at every time', () => {
    const still = take([], [])
    expect(stateAt(one, -50).state).toBe(one.drawing)
    expect([stateAt(still, 0).state, stateAt(still, 5_000).state]).toEqual([still.drawing, still.drawing])
    expect(stateAt({ ...still, pose: null }, 5_000).pose).toBeNull()
  })

  it('answers a take of 1,000 states and 18,000 poses by reading at the most 25 of its entries, wherever the time lies', () => {
    const same = drawing('one object for every state')
    const long = take(
      Array.from({ length: 1_000 }, (_, at) => ({ ms: at * 600, is: same })),
      Array.from({ length: 18_000 }, (_, at) => ({ ms: at * TAKE_GAP_MS, is: poseAt(at) })),
    )
    // Halving reads the whole part of log2(n) + 1 entries at the most: 10 of 1,000 and 15 of 18,000.
    const most = Math.floor(Math.log2(1_000)) + 1 + Math.floor(Math.log2(18_000)) + 1
    expect(most).toBe(25)
    for (const ms of [0, 1, 299_999, 300_000, 599_999, TAKE_MOST_MS, TAKE_MOST_MS * 2]) {
      let looks = 0
      const shown = stateAt(long, ms, () => (looks += 1))
      expect(looks, `at ${ms} ms`).toBeLessThanOrEqual(most)
      expect(shown.pose).toEqual(poseAt(Math.min(17_999, Math.floor(ms / TAKE_GAP_MS + 1e-9))))
    }
  })
})

describe('the bounds and the small words of a take', () => {
  it('ends after ten minutes and takes thirty states a second at the most', () => {
    expect([TAKE_MOST_MS, TAKE_RATE, Math.round(TAKE_GAP_MS * TAKE_RATE)]).toEqual([600_000, 30, 1000])
  })

  it('says a time as minutes and two digits of seconds', () => {
    expect([0, 999, 12_400, 60_000, 599_999, -5].map(timeSaid)).toEqual(['0:00', '0:00', '0:12', '1:00', '9:59', '0:00'])
  })

  it('tells two poses and two ways of looking apart by every number and word of them', () => {
    expect(samePose(poseAt(1), poseAt(1))).toBe(true)
    expect(samePose(poseAt(1), poseAt(2))).toBe(false)
    expect(samePose(poseAt(1), { ...poseAt(1), zoom: 2 })).toBe(false)
    expect(samePose(poseAt(1), { ...poseAt(1), projection: 'perspective' })).toBe(false)
    expect([sameLook(FLAT, { ...FLAT }), sameLook(FLAT, SOLID), sameLook(SOLID, { flat: false, projection: 'orthographic' })]).toEqual([true, false, false])
  })
})
