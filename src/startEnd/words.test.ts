import { describe, expect, it } from 'vitest'
import { HINT, isNoPlace, KEYWORDS, pressTitle, removedThoughRead } from './words'

/** Every word a person reads about a start point and an end point: plain English that says what a press will do. */

describe('the title says what a press will do', () => {
  it.each([
    ['start', 0, false, 'Set start point'],
    ['start', 1, false, 'Set start point'],
    ['start', 1, true, 'Remove start point'],
    ['start', 3, false, 'Set start point on 3 shapes'],
    ['start', 3, true, 'Remove start point from 3 shapes'],
    ['end', 0, true, 'Set end point'],
    ['end', 1, false, 'Set end point'],
    ['end', 1, true, 'Remove end point'],
    ['end', 3, false, 'Set end point on 3 shapes'],
    ['end', 3, true, 'Remove end point from 3 shapes'],
  ] as const)('%s, %i shapes, every one is one: %s: “%s”', (which, shapes, everyOneIs, title) => {
    expect(pressTitle(which, shapes, everyOneIs)).toBe(title)
  })
})

describe('the one message of a remove that leaves a shape the drawing still reads as that point', () => {
  it('names the one shape, says why the app goes on naming it, and how the flag comes back', () => {
    expect(removedThoughRead('end', 1, 1, 'Swarm')).toBe('“Swarm” is no longer an end point, though work ends there. “Set end point” brings it back.')
    expect(removedThoughRead('start', 1, 1, 'Schedule')).toBe('“Schedule” is no longer a start point, though work starts there. “Set start point” brings it back.')
  })

  it('says “This shape” of a shape with no name', () => {
    expect(removedThoughRead('end', 1, 1, '')).toBe('This shape is no longer an end point, though work ends there. “Set end point” brings it back.')
  })

  it('counts several, and how many of them the drawing still reads', () => {
    expect(removedThoughRead('end', 3, 2, 'Swarm')).toBe('3 shapes are no longer end points, though work ends at 2 of them. “Set end point” brings them back.')
    expect(removedThoughRead('start', 2, 2, 'Schedule')).toBe('2 shapes are no longer start points, though work starts at each of them. “Set start point” brings them back.')
  })
})

describe('what the list of commands shows and finds each by', () => {
  it('says that a flag is a sign, with no full stop at its end (the list adds none)', () => {
    expect(HINT.start).toBe('A flag marks where a run starts. It changes no run')
    expect(HINT.end).toBe('A flag marks where a run ends. It changes no run')
  })

  it('is found by the words a person would type, and “start view” is not among them', () => {
    expect(KEYWORDS.start.split(' ')).toEqual(expect.arrayContaining(['start', 'point', 'flag']))
    expect(KEYWORDS.end.split(' ')).toEqual(expect.arrayContaining(['end', 'point', 'finish', 'chequered', 'checkered', 'flag']))
    expect(`${KEYWORDS.start} ${KEYWORDS.end}`).not.toMatch(/view/)
  })

  it('the reason for a text or a note is an instruction', () => {
    expect(isNoPlace('A text')).toBe('A text is not a place in a run: mark a shape')
  })
})
