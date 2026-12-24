import { describe, expect, it } from 'vitest'
import { MOVIE_SPEEDS } from '../src/model/movie'
import { SPEED_TAKES } from '../src/api/view'
import { scenarioActions, speedNamed, viewActions, WORK_WORDS, workNamed } from './commands/view'
import { UsageError } from './errors'

/*
 * "view … scenario" with --speed and with none after --work: the list of actions that the command line sends,
 * what it refuses before anything is sent, and the lists of every option that stood, which are what they were.
 */

const SCENARIO = 'Morning bake'
const asked = (options: Parameters<typeof viewActions>[2]) => viewActions('scenario', [SCENARIO], options)
const TAKEN = { type: 'factory', mode: 'factory', scenario: SCENARIO }

describe('--speed after "view … scenario"', () => {
  it.each(MOVIE_SPEEDS)('sends the step %s as an action of its own, behind the scenario', (step) => {
    expect(asked({ speed: String(step) })).toEqual([TAKEN, { type: 'playback', do: 'speed', speed: step }])
  })

  it.each(['faster', 'slower', ' Faster '])('sends the word %s', (word) => {
    expect(asked({ speed: word })).toEqual([TAKEN, { type: 'playback', do: 'speed', speed: word.trim().toLowerCase() }])
  })

  it('refuses what is no step by the name of the option, with the list, before anything is sent', () => {
    const NO_STEP = ['3', '0', '-0', '0.3', '2.0000001', '16.5', '1e308', '', 'fast', '2x', 'NaN', '-1', '0x2']
    for (const written of NO_STEP) {
      expect(() => asked({ speed: written }), written).toThrow(UsageError)
      expect(speedNamed(written), written).toBeUndefined()
    }
    expect(() => asked({ speed: '3' })).toThrow(`--speed must be ${SPEED_TAKES}, not "3".`)
  })

  it('stands behind the playback that the other options ask, and before a breakpoint', () => {
    expect(asked({ view: 'simulate', play: true, speed: '4' })).toEqual([{ ...TAKEN, view: 'simulate' }, { type: 'playback', do: 'play' }, { type: 'playback', do: 'speed', speed: 4 }])
    expect(scenarioActions({ scenario: SCENARIO, beat: 2, speed: 'slower', work: 'none', breakpoint: { do: 'next' } })).toEqual([
      TAKEN,
      { type: 'playback', do: 'pause', beat: 2 },
      { type: 'playback', do: 'speed', speed: 'slower' },
      { type: 'playback', do: 'allWork' },
      { type: 'breakpoint', do: 'next' },
    ])
  })

  it('asked alone is the one action: no interface, no view and no scenario changes, and nothing is paused', () => {
    expect(scenarioActions({ speed: 8 })).toEqual([{ type: 'playback', do: 'speed', speed: 8 }])
    expect(scenarioActions({ work: 'none' })).toEqual([{ type: 'playback', do: 'allWork' }])
    expect(scenarioActions({ speed: 'faster', work: 'None' })).toEqual([{ type: 'playback', do: 'speed', speed: 'faster' }, { type: 'playback', do: 'allWork' }])
    expect(scenarioActions({ speed: 2, breakpoint: { do: 'clearAll' } })).toEqual([{ type: 'playback', do: 'speed', speed: 2 }, { type: 'breakpoint', do: 'clearAll' }])
  })
})

describe('none after --work of "view … scenario"', () => {
  it('lets go and follows nothing', () => {
    expect(asked({ work: 'none' })).toEqual([TAKEN, { type: 'playback', do: 'allWork' }])
    expect(asked({ work: 'NONE', pick: 'Oven' })).toEqual([TAKEN, { type: 'playback', do: 'pause', pick: 'Oven' }, { type: 'playback', do: 'allWork' }])
  })

  it('is no word of a piece of work where a run or a picture names its work', () => {
    expect(workNamed('none')).toBeUndefined()
    expect(WORK_WORDS).toEqual(['lead', 'slowest', 'costliest', 'failed'])
    expect(() => asked({ work: 'nobody' })).toThrow('--work must be one of lead, slowest, costliest, failed, the number of a piece of work, or none (stop following), not "nobody".')
  })
})

describe('the options of "view … scenario" that stood', () => {
  /** The options, and the list of actions that they made before. */
  const STANDING: readonly [Parameters<typeof viewActions>[2], object[]][] = [
    [{}, [TAKEN]],
    [{ view: 'story' }, [{ ...TAKEN, view: 'story' }]],
    [{ part: 'load' }, [{ ...TAKEN, part: 'load' }]],
    [{ whatIf: 'A second oven' }, [{ ...TAKEN, whatIf: 'A second oven' }]],
    [{ whatIf: 'none' }, [{ ...TAKEN, whatIf: null }]],
    [{ lens: 'cost' }, [{ ...TAKEN, lens: 'cost' }]],
    [{ present: true }, [{ ...TAKEN, present: true }]],
    [{ play: true }, [TAKEN, { type: 'playback', do: 'play' }]],
    [{ beat: 3 }, [TAKEN, { type: 'playback', do: 'pause', beat: 2 }]],
    [{ time: 90 }, [TAKEN, { type: 'playback', do: 'pause', time: 90 }]],
    [{ play: true, time: 0 }, [TAKEN, { type: 'playback', do: 'play', time: 0 }]],
    [{ work: 'lead' }, [TAKEN, { type: 'playback', do: 'pause', follow: 'lead' }]],
    [{ work: 'first' }, [TAKEN, { type: 'playback', do: 'pause', follow: 'lead' }]],
    [{ work: 'slowest' }, [TAKEN, { type: 'playback', do: 'pause', follow: 'slowest' }]],
    [{ work: 'costliest' }, [TAKEN, { type: 'playback', do: 'pause', follow: 'costliest' }]],
    [{ work: 'failed' }, [TAKEN, { type: 'playback', do: 'pause', follow: 'failed' }]],
    [{ work: '12' }, [TAKEN, { type: 'playback', do: 'pause', follow: 12 }]],
    [{ pick: 'Oven' }, [TAKEN, { type: 'playback', do: 'pause', pick: 'Oven' }]],
    [{ view: 'observe', part: 'load', lens: 'people', beat: 1, work: 'slowest', pick: 'Oven' }, [{ ...TAKEN, view: 'observe', part: 'load', lens: 'people' }, { type: 'playback', do: 'pause', beat: 0, follow: 'slowest', pick: 'Oven' }]],
  ]

  it('make the same list of actions as before', () => {
    expect(STANDING.map(([options]) => asked(options))).toEqual(STANDING.map(([, actions]) => actions))
    expect(STANDING).toHaveLength(19)
  })
})
