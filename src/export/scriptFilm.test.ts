// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { readScript, SCRIPT_BOUNDS } from '../api/takeScript'
import { DID, refusedBecause } from '../api/view'
import { createDocument } from '../model/defaults'
import type { CameraPose } from '../model/types'
import { REST } from '../record/takeScripted'
import type { TakeScript } from '../record/takeScripted'
import { applyAndTell } from '../remote/uiActions'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { stageHasArrived } from './arrived'
import { filmTake, planTakeFilm, takeRefused } from './recording'
import { filmOfScript } from './scriptFilm'

/**
 * The film of a script as a page makes it: the recorder is the one of the app on a stand-in camera; what acts
 * a list, what says that the stage rests and the maker of the film are stand-ins that say what they were asked.
 * The pauses run on a clock of the row.
 */

vi.mock('./recording', async (importOriginal) => ({ ...(await importOriginal<typeof import('./recording')>()), filmTake: vi.fn() }))
vi.mock('../remote/uiActions', () => ({ applyAndTell: vi.fn() }))
vi.mock('./arrived', () => ({ stageHasArrived: vi.fn() }))

const FILM = new Blob(['film'])
const filmed = vi.mocked(filmTake)
const acts = vi.mocked(applyAndTell)
const rests = vi.mocked(stageHasArrived)

const poseAt = (x: number): CameraPose => ({ position: [x, 48, 0], target: [x, 0, 0], projection: 'orthographic', zoom: 1 })
const DRAWING = applyOps(createDocument('Lock gates'), [{ op: 'addShape', id: 'sluice', kind: 'box', label: 'Sluice' }]).doc
const CANVAS = { width: 1600, height: 1000 }
let pose = poseAt(0)

/** A step that sends the stand-in camera to `x` at this tick. */
const goes = (tick: number, x: number) => ({ tick, actions: [{ type: 'view', x }] })

/** The film of the script, with every pause let through on the clock of the row. */
async function made(script: TakeScript, kind: 'mp4' | 'gif' | 'webm' = 'mp4'): Promise<Blob> {
  let over = false
  const film = filmOfScript(script, kind).finally(() => void (over = true))
  film.catch(() => undefined)
  while (!over) await vi.advanceTimersByTimeAsync(REST.lookMs)
  return film
}

beforeEach(() => {
  vi.useFakeTimers()
  pose = poseAt(0)
  bridge.camera = { getPose: () => pose } as CameraApi
  useDoc.getState().setDocument(DRAWING)
  filmed.mockReset()
  filmed.mockResolvedValue(FILM)
  rests.mockReset()
  rests.mockReturnValue(true)
  acts.mockReset()
  acts.mockImplementation((actions) => {
    for (const { x } of actions as Array<{ x: number }>) pose = poseAt(x)
    return Promise.resolve(actions.map(() => ({ understood: true, did: DID.done })))
  })
})

afterEach(() => {
  vi.useRealTimers()
  bridge.camera = null
})

describe('the film of a script', () => {
  it.each(['mp4', 'gif', 'webm'] as const)('acts the steps by the page, records them and asks the film of that take by its kind and no other word: %s', async (kind) => {
    expect(await made({ ticks: 60, steps: [goes(0, 2), goes(20, 5), goes(40, 9)] }, kind)).toBe(FILM)
    expect(acts.mock.calls).toEqual([[[{ type: 'view', x: 2 }]], [[{ type: 'view', x: 5 }]], [[{ type: 'view', x: 9 }]]])
    expect(filmed.mock.calls).toEqual([[expect.objectContaining({ pose: poseAt(2), drawing: expect.objectContaining({ id: DRAWING.id }) }), { kind }]])
    expect(filmed.mock.calls[0][0].poses.map(({ is }) => is)).toEqual([poseAt(5), poseAt(9)])
  })

  it.each([1, 90, 900, 3600])('plans exactly as many pictures as the script has ticks, half as many as a GIF: %i', async (ticks) => {
    await made({ ticks, steps: [goes(ticks, 4)] })
    const { length } = filmed.mock.calls[0][0]
    expect(planTakeFilm(length, CANVAS, { kind: 'mp4', size: 'recorded' }).frames).toBe(ticks)
    expect(planTakeFilm(length, CANVAS, { kind: 'webm', size: 'recorded' }).frames).toBe(ticks)
    expect(planTakeFilm(length, CANVAS, { kind: 'gif', size: 'recorded' }).frames).toBe(Math.max(1, Math.round(ticks / 2)))
  })

  it.each([
    { kind: 'gif', seconds: SCRIPT_BOUNDS.gifSeconds, ticks: 1800, pictures: 900 },
    { kind: 'mp4', seconds: SCRIPT_BOUNDS.seconds, ticks: 3600, pictures: 3600 },
    { kind: 'webm', seconds: SCRIPT_BOUNDS.seconds, ticks: 3600, pictures: 3600 },
  ] as const)('is a film at the longest length that the reader of scripts takes, and a picture more is refused by the reader: $kind, $seconds seconds', async ({ kind, seconds, ticks, pictures }) => {
    const sent = [{ at: 0, actions: [{ type: 'showAll' }] }]
    const read = (duration: number) => readScript(DRAWING, sent, { duration, gif: kind === 'gif' })
    // A hundredth of a second past the bound is still its last picture; a thirtieth is one picture more.
    for (const duration of [seconds, seconds + 0.01]) {
      expect(read(duration)).toMatchObject({ ticks })
      filmed.mockClear()
      // The steps are of the kind that the stand-ins act; the count of pictures is the reader's.
      await made({ ticks, steps: [goes(0, 3), goes(ticks - 2, 7)] }, kind)
      const { length } = filmed.mock.calls[0][0]
      expect(takeRefused(length, kind)).toBeNull()
      expect(planTakeFilm(length, CANVAS, { kind, size: 'recorded' }).frames).toBe(pictures)
    }
    expect(read(seconds + 1 / 30)).toEqual({ refused: `The film of a script is ${SCRIPT_BOUNDS.seconds} seconds at the most, ${SCRIPT_BOUNDS.gifSeconds} as a gif.` })
  })

  it('asks for no film where the page refuses an action, and says the step, the action and the sentence with 400', async () => {
    acts.mockResolvedValueOnce([{ understood: true, did: DID.done }])
    acts.mockResolvedValueOnce([
      { understood: true, did: DID.nothing },
      { understood: true, did: refusedBecause('the phase “Neap” is not one of this drawing.') },
    ])
    await expect(made({ ticks: 30, steps: [goes(0, 1), { tick: 10, actions: [{ type: 'showAll' }, { type: 'view', phase: 'p_neap' }] }, goes(20, 3)] })).rejects.toMatchObject({ message: 'steps[1]: actions[1]: refused: the phase “Neap” is not one of this drawing.', status: 400 })
    expect(acts).toHaveBeenCalledTimes(2)
    expect(filmed).not.toHaveBeenCalled()
  })

  it('asks for no film where the stage does not rest within 8 seconds after a step, and says the step with 504', async () => {
    rests.mockReturnValue(false)
    await expect(made({ ticks: 30, steps: [goes(0, 1)] })).rejects.toMatchObject({ message: 'steps[0]: the stage did not come to rest within 8 seconds, so no film was made.', status: 504 })
    expect(rests).toHaveBeenCalledTimes(REST.mostMs / REST.lookMs)
    expect(filmed).not.toHaveBeenCalled()
  })

  it('lays the drawing that a step bears, and hands the film maker a take that holds that very drawing', async () => {
    const state = applyOps(DRAWING, [{ op: 'addShape', id: 'paddle', kind: 'box', label: 'Paddle' }]).doc
    await made({ ticks: 30, steps: [goes(0, 2), { tick: 12, document: state }] })
    const take = filmed.mock.calls[0][0]
    expect(take.drawing).toBe(DRAWING)
    expect(take.states).toHaveLength(1)
    expect(take.states[0].is).toBe(state)
    expect(useDoc.getState().doc).toBe(state)
  })

  it('hands on what the film itself says where it makes none', async () => {
    filmed.mockRejectedValue(new Error('This browser cannot write that kind of film.'))
    await expect(made({ ticks: 30, steps: [] })).rejects.toThrow('This browser cannot write that kind of film.')
  })
})
