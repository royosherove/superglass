import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { LUCK_WORDS, PLAYBACK_VERBS, resolveUiActions, UiActionError } from './view'

/**
 * The verb `luck` of a `playback` action, which shows one of the forty runs of the load: what the reader takes
 * and what it refuses in the form, and a playback without the word read as it was.
 */

const doc = createDocument('Paper mill')

function refused(action: unknown): string {
  try {
    resolveUiActions(doc, [action])
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

const TAKES = 'one of "worst", "typical", "best", "own" (the worst, the typical one or the best of the 40 runs of the load, or the own run of the scenario)'
/** Hidden marks, each made from its number: a turn of direction, a blank of no width, a break of line, an escape. */
const MARKS = String.fromCodePoint(0x202e, 0x200b, 0x0a, 0x1b)

describe('the verb luck of a playback action', () => {
  it('stands last in the list of the verbs, and takes four words', () => {
    expect(PLAYBACK_VERBS).toEqual(['play', 'pause', 'restart', 'step', 'back', 'seek', 'speed', 'allWork', 'sendOne', 'route', 'stepOnly', 'luck'])
    expect(LUCK_WORDS).toEqual(['worst', 'typical', 'best', 'own'])
  })

  it.each(LUCK_WORDS)('is taken with the word %s and nothing beside it', (luck) => {
    expect(resolveUiActions(doc, [{ type: 'playback', do: 'luck', luck }])).toEqual([{ type: 'playback', do: 'luck', luck }])
  })

  it('takes no step, no moment, no piece of work and no shape beside it', () => {
    for (const [field, value] of [['beat', 2], ['time', 30], ['follow', 1], ['pick', 'Vat']] as const) {
      expect(refused({ type: 'playback', do: 'luck', luck: 'best', [field]: value })).toBe(`actions[0] (playback): "${field}" does not go with "luck", which shows one of the 40 runs of the load and nothing else.`)
    }
  })

  it('takes no speed and no field more', () => {
    expect(refused({ type: 'playback', do: 'luck', luck: 'best', speed: 2 })).toBe('actions[0] (playback): "speed" goes with "do": "speed" alone: "luck" takes no speed.')
    expect(refused({ type: 'playback', do: 'luck', luck: 'best', run: 7 })).toContain('unknown field "run"')
  })

  it('is refused without its word', () => {
    expect(refused({ type: 'playback', do: 'luck' })).toBe(`actions[0] (playback): "do": "luck" needs which run, in "luck": ${TAKES}.`)
  })

  it.each(['play', 'pause', 'seek', 'speed', 'sendOne', 'route'])('a luck beside the verb %s is refused', (verb) => {
    expect(refused({ type: 'playback', do: verb, luck: 'worst', ...(verb === 'speed' ? { speed: 2 } : {}), ...(verb === 'seek' ? { beat: 0 } : {}) })).toBe(`actions[0] (playback): "luck" goes with "do": "luck" alone: "${verb}" takes no luck.`)
  })

  it.each([
    ['a word in other letters', 'Worst', 'not "Worst".'],
    ['a number', 20, 'not 20.'],
    ['a list', ['worst'], 'not a list.'],
    ['an object', { which: 'worst' }, 'not an object.'],
    ['null', null, 'not null.'],
  ])('a luck that is %s is refused with the four words', (_title, luck, tail) => {
    expect(refused({ type: 'playback', do: 'luck', luck })).toBe(`actions[0] (playback): "luck" must be ${TAKES}, ${tail}`)
  })

  it('writes a luck of 60,000 letters out cut, and hidden marks never as they came', () => {
    const long = refused({ type: 'playback', do: 'luck', luck: 'w'.repeat(60_000) })
    expect(long.startsWith(`actions[0] (playback): "luck" must be ${TAKES}, not "www`)).toBe(true)
    expect(long.length).toBeLessThan(400)
    const marked = refused({ type: 'playback', do: 'luck', luck: `worst${MARKS}` })
    expect(marked).toContain(`"luck" must be ${TAKES}, not `)
    expect([...MARKS].filter((mark) => marked.includes(mark))).toEqual([])
  })
})

describe('a playback without the word luck', () => {
  it('is read to the letter as before', () => {
    const asked = [{ type: 'playback', do: 'play' }, { type: 'playback', do: 'seek', beat: 3 }, { type: 'playback', do: 'speed', speed: 2 }, { type: 'playback', do: 'allWork' }, { type: 'playback', do: 'sendOne' }, { type: 'playback', do: 'stepOnly' }]
    expect(resolveUiActions(doc, asked)).toEqual(asked)
    expect(refused({ type: 'playback', do: 'rewind' })).toContain('not "rewind".')
  })
})
