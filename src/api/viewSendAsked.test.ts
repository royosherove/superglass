import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { PLAYBACK_VERBS, resolveUiActions, UiActionError } from './view'

/**
 * The three verbs of a `playback` action that send one piece of work and light the route of a story: what the
 * reader takes and what it refuses, and the verbs that stood read as they did.
 */

const doc = createDocument('Print shop')

function refused(action: unknown): string {
  try {
    resolveUiActions(doc, [action])
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

const DOES = { sendOne: 'sends one piece of work now', route: 'lights everything that the story told so far', stepOnly: 'lights only the step of the story again' } as const
const VERBS = Object.keys(DOES) as Array<keyof typeof DOES>

describe('the verbs sendOne, route and stepOnly of a playback action', () => {
  it('stand in the list of the verbs', () => {
    expect(PLAYBACK_VERBS).toEqual(['play', 'pause', 'restart', 'step', 'back', 'seek', 'speed', 'allWork', 'sendOne', 'route', 'stepOnly', 'luck'])
  })

  it.each(VERBS)('%s is taken alone', (verb) => {
    expect(resolveUiActions(doc, [{ type: 'playback', do: verb }])).toEqual([{ type: 'playback', do: verb }])
  })

  it.each(VERBS)('%s takes no step, no moment, no piece of work and no shape beside it', (verb) => {
    for (const [field, value] of [['beat', 2], ['time', 30], ['follow', 1], ['pick', 'Press']] as const) {
      expect(refused({ type: 'playback', do: verb, [field]: value })).toBe(`actions[0] (playback): "${field}" does not go with "${verb}", which ${DOES[verb]} and nothing else.`)
    }
  })

  it.each(VERBS)('%s takes no speed and no field more', (verb) => {
    expect(refused({ type: 'playback', do: verb, speed: 2 })).toBe(`actions[0] (playback): "speed" goes with "do": "speed" alone: "${verb}" takes no speed.`)
    expect(refused({ type: 'playback', do: verb, shape: 'press' })).toContain('unknown field "shape"')
  })

  it('refuses a verb in other letters, with the list', () => {
    expect(refused({ type: 'playback', do: 'sendone' })).toContain('"do" must be one of "play", "pause", "restart", "step", "back", "seek", "speed", "allWork", "sendOne", "route", "stepOnly", "luck", not "sendone".')
  })
})

describe('the verbs of a playback action that stood', () => {
  it('read to the actions that they read to', () => {
    const table: object[] = [
      { type: 'playback', do: 'play' },
      { type: 'playback', do: 'pause', follow: 3 },
      { type: 'playback', do: 'restart' },
      { type: 'playback', do: 'step' },
      { type: 'playback', do: 'back' },
      { type: 'playback', do: 'seek', beat: 4 },
      { type: 'playback', do: 'seek', time: 12.5 },
      { type: 'playback', do: 'speed', speed: 4 },
      { type: 'playback', do: 'speed', speed: 'slower' },
      { type: 'playback', do: 'allWork' },
    ]
    for (const action of table) expect(resolveUiActions(doc, [action])).toEqual([action])
  })
})
