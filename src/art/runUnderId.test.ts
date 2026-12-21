import { describe, expect, it } from 'vitest'
import { runSvg, runSvgUnder } from './run'
import type { Run } from './run'

/** The text of a run under an id that a file makes for it. */

const DUSK: Run = {
  kind: 'linear',
  x1: 4,
  y1: 0.5,
  x2: 4,
  y2: 72.25,
  stops: [
    { offset: 0, color: '#F76707' },
    { offset: 0.4, color: '#ae3ec9' },
    { offset: 1, color: '#364fc7' },
  ],
}

const RIPPLE: Run = {
  kind: 'radial',
  cx: 30,
  cy: 40,
  r: 18.5,
  stops: [
    { offset: 0, color: '#fff3bf' },
    { offset: 1, color: '#087f5b' },
  ],
}

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('a run under an id of a file', () => {
  it.each([
    ['along a line', DUSK],
    ['out of a circle', RIPPLE],
  ])('is the text of the run %s as a picture writes it, but for its name', (_, run) => {
    expect(runSvgUnder(run, 'run-fill-12')).toBe(runSvg(run, 7).replace('id="g7"', 'id="run-fill-12"'))
  })

  it('says its numbers in the units of the picture and its colours in six digits', () => {
    expect(runSvgUnder(DUSK, 'run-fill')).toBe(
      '<linearGradient id="run-fill" gradientUnits="userSpaceOnUse" x1="4" y1="0.5" x2="4" y2="72.25">' +
        '<stop offset="0" stop-color="#f76707"/><stop offset="0.4" stop-color="#ae3ec9"/><stop offset="1" stop-color="#364fc7"/></linearGradient>',
    )
  })

  it.each([
    ['nothing', ''],
    ['a capital letter', 'Run-fill'],
    ['a digit first', '7-fill'],
    ['a dash first', '-fill'],
    ['a space', `run${made(32)}fill`],
    ['a quote', `run${made(34)}`],
    ['an angle bracket', `run${made(62, 60)}`],
    ['a bracket', `run${made(41)}`],
    ['a number sign', `${made(35)}run`],
    ['a letter with a mark', `r${made(252)}n`],
  ])('refuses an id that holds %s', (_, id) => {
    expect(() => runSvgUnder(DUSK, id)).toThrow('lower-case letters, digits and dashes')
  })
})
