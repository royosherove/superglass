import { describe, expect, it } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import { MOVIE_SPEEDS } from '../model/movie'
import type { ArchDocument } from '../model/types'
import { factoryAsked, letsWorkGo, PLAYBACK_VERBS, readSpeed, resolveUiActions, SPEED_TAKES, UiActionError } from './view'

/**
 * The two words of a `playback` action that play nothing: `speed` sets how fast the scenario plays, by one of the
 * steps of the playback bar or by one step up or down, and `allWork` lets go of the piece of work that is
 * followed. What the reader takes and what it refuses, and the six other verbs read as they did.
 */

/** A bakery of two shapes. */
function bakery(): ArchDocument {
  return factoryDoc([{ id: 'oven', label: 'Oven' }, { id: 'rack', label: 'Cooling rack' }], [{ id: 'ovenToRack', from: 'oven', to: 'rack' }])
}

function read(action: unknown): unknown {
  return resolveUiActions(bakery(), action)[0]
}

function refused(action: unknown): string {
  try {
    resolveUiActions(bakery(), action)
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

describe('a playback action that sets the speed', () => {
  it('names the two words among the verbs', () => {
    expect(PLAYBACK_VERBS).toEqual(['play', 'pause', 'restart', 'step', 'back', 'seek', 'speed', 'allWork', 'sendOne', 'route', 'stepOnly', 'luck'])
  })

  it.each(MOVIE_SPEEDS)('reads the step %s to one action', (step) => {
    expect(read({ type: 'playback', do: 'speed', speed: step })).toEqual({ type: 'playback', do: 'speed', speed: step })
  })

  it.each(['faster', 'slower'])('reads the word %s to one action', (word) => {
    expect(read({ type: 'playback', do: 'speed', speed: word })).toEqual({ type: 'playback', do: 'speed', speed: word })
  })

  it('takes seven steps and two words, and nothing else', () => {
    expect(MOVIE_SPEEDS).toHaveLength(7)
    expect(SPEED_TAKES).toBe('one of 0.25, 0.5, 1, 2, 4, 8, 16 (the steps of the playback bar), or "faster" or "slower" (one step up or down)')
  })

  const NO_STEP: readonly unknown[] = [3, 0, -0, 0.3, 2.0000001, 16.5, 1e308, '2', [2], '', Number.NaN, -1, null, true, { step: 2 }, 'fast', Number.POSITIVE_INFINITY]

  it('refuses every number that is no step, with the list and the two words', () => {
    const sentences = NO_STEP.map((speed) => refused({ type: 'playback', do: 'speed', speed }))
    expect(sentences.filter((sentence) => sentence.includes(`"speed" must be ${SPEED_TAKES}, not `))).toHaveLength(NO_STEP.length)
    expect(NO_STEP.filter((speed) => readSpeed(speed) !== undefined)).toEqual([])
    expect(refused({ type: 'playback', do: 'speed', speed: 3 })).toBe(`actions[0] (playback): "speed" must be ${SPEED_TAKES}, not 3.`)
  })

  it('refuses the verb with no speed, and a speed beside another verb', () => {
    expect(refused({ type: 'playback', do: 'speed' })).toBe(`actions[0] (playback): "do": "speed" needs how fast, in "speed": ${SPEED_TAKES}.`)
    const others = PLAYBACK_VERBS.filter((verb) => verb !== 'speed')
    const sentences = others.map((verb) => refused({ type: 'playback', do: verb, speed: 2, ...(verb === 'seek' ? { beat: 1 } : {}) }))
    expect(sentences.filter((sentence, index) => sentence === `actions[0] (playback): "speed" goes with "do": "speed" alone: "${others[index]}" takes no speed.`)).toHaveLength(11)
  })

  it('refuses a step, a moment, a piece of work or a shape beside either word', () => {
    const beside = { beat: 1, time: 30, follow: 'lead', pick: 'Oven' }
    const fields = Object.keys(beside) as (keyof typeof beside)[]
    for (const field of fields) {
      expect(refused({ type: 'playback', do: 'speed', speed: 2, [field]: beside[field] })).toBe(`actions[0] (playback): "${field}" does not go with "speed", which sets how fast the scenario plays and nothing else.`)
      expect(refused({ type: 'playback', do: 'allWork', [field]: beside[field] })).toBe(`actions[0] (playback): "${field}" does not go with "allWork", which lets go of the piece of work that is followed and nothing else.`)
    }
  })

  it('reads the letting go to one action', () => {
    expect(read({ type: 'playback', do: 'allWork' })).toEqual({ type: 'playback', do: 'allWork' })
  })
})

describe('the word of a piece of work that follows nothing', () => {
  it('is none, however it is written, and asks nothing of AI factory', () => {
    expect(['none', 'None', ' NONE '].filter(letsWorkGo)).toHaveLength(3)
    expect(['lead', 'nobody', '', 0, null, undefined].filter(letsWorkGo)).toEqual([])
    expect(factoryAsked({ work: 'none' })).toBeUndefined()
    expect(factoryAsked({ work: 'lead' })).toBe('work')
    expect(factoryAsked({ work: 'none', pick: 'Oven' })).toBe('pick')
  })
})

describe('the six verbs that stood', () => {
  /** What was sent, and the action that it reads to. */
  const STANDING: readonly [Record<string, unknown>, Record<string, unknown>][] = [
    [{ do: 'play' }, { do: 'play' }],
    [{ do: 'pause' }, { do: 'pause' }],
    [{ do: 'restart' }, { do: 'restart' }],
    [{ do: 'step' }, { do: 'step' }],
    [{ do: 'back' }, { do: 'back' }],
    [{ do: 'seek', beat: 0 }, { do: 'seek', beat: 0 }],
    [{ do: 'seek', time: 12.5 }, { do: 'seek', time: 12.5 }],
    [{ do: 'play', beat: 3 }, { do: 'play', beat: 3 }],
    [{ do: 'pause', time: 90 }, { do: 'pause', time: 90 }],
    [{ do: 'play', follow: 'lead' }, { do: 'play', follow: 'lead' }],
    [{ do: 'play', follow: 'first' }, { do: 'play', follow: 'lead' }],
    [{ do: 'pause', follow: 'slowest' }, { do: 'pause', follow: 'slowest' }],
    [{ do: 'pause', follow: 'costliest' }, { do: 'pause', follow: 'costliest' }],
    [{ do: 'pause', follow: 'failed' }, { do: 'pause', follow: 'failed' }],
    [{ do: 'step', follow: 4 }, { do: 'step', follow: 4 }],
    [{ do: 'back', follow: '17' }, { do: 'back', follow: 17 }],
    [{ do: 'restart', pick: 'oven' }, { do: 'restart', pick: 'oven' }],
    [{ do: 'pause', pick: 'Cooling rack' }, { do: 'pause', pick: 'rack' }],
    [{ do: 'seek', beat: 2, follow: 'lead', pick: 'Oven' }, { do: 'seek', beat: 2, follow: 'lead', pick: 'oven' }],
    [{ do: 'play', time: 0, follow: 2, pick: 'rack' }, { do: 'play', time: 0, follow: 2, pick: 'rack' }],
  ]

  it('read to the same action as before, with every field that stood', () => {
    const got = STANDING.map(([sent]) => read({ type: 'playback', ...sent }))
    expect(got).toEqual(STANDING.map(([, action]) => ({ type: 'playback', ...action })))
    expect(STANDING).toHaveLength(20)
  })
})
