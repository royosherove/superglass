import { describe, expect, it } from 'vitest'
import { MOVIE_LIMITS } from '../../model/movie'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import type { Beat } from '../engine/types'
import { movieOfRun, movieOfStory } from './auto'
import { toldStory } from './testkit'

const story = toldStory(aiSoftwareFactory(), 'A chat message becomes a release')

describe('"Make a movie of this story", as a function', () => {
  const movie = movieOfStory(story.scenario, story.beats, { id: 'mv_1', name: 'Launch film' })

  it('opens for 6 s on the whole in a slow orbit and ends for 3 s on the whole', () => {
    expect(movie).toMatchObject({ id: 'mv_1', name: 'Launch film', plays: { story: story.scenario.id }, opening: 6, ending: 3 })
    expect(movie.marks[0]).toEqual({ id: 'mark-1', at: 'start', view: 'whole', then: 'orbit' })
    expect(movie.marks[movie.marks.length - 1]).toMatchObject({ at: 'end', view: 'whole' })
  })

  it('lays ONE camera mark a beat, on the beat’s first step, each saying "step": as many as the beats, not the steps', () => {
    const told = movie.marks.slice(1, -1)
    expect(story.beats.length).toBeLessThan(story.scenario.steps.length)
    expect(told.map((mark) => mark.at)).toEqual(story.beats.map((beat) => ({ step: beat.step })))
    expect(told.every((mark) => mark.view === 'step')).toBe(true)
    expect(new Set(movie.marks.map((mark) => mark.id)).size).toBe(story.beats.length + 2)
  })

  it('writes no pose and says nothing that is built on its absence', () => {
    expect(JSON.stringify(movie)).not.toContain('position')
    expect(movie).not.toHaveProperty('mode')
    expect(movie).not.toHaveProperty('angle')
    expect(movieOfStory(story.scenario, story.beats, { id: 'mv_2', name: 'Flat', mode: '2d', angle: { heading: 0, tilt: 0 } })).toMatchObject({ mode: '2d', angle: { heading: 0, tilt: 0 } })
  })

  it('is the same movie for the same story, and changes neither the story nor its beats', () => {
    const scenario = JSON.stringify(story.scenario)
    const beats = JSON.stringify(story.beats)
    expect(movieOfStory(story.scenario, story.beats, { id: 'mv_1', name: 'Launch film' })).toEqual(movie)
    expect(JSON.stringify(story.scenario)).toBe(scenario)
    expect(JSON.stringify(story.beats)).toBe(beats)
  })

  it('holds no more camera marks than a movie may: the later beats of a very long story get none', () => {
    const many: Beat[] = Array.from({ length: 300 }, (_, index) => ({ ...story.beats[0], index, step: `st_${index}`, steps: [`st_${index}`] }))
    expect(movieOfStory(story.scenario, many, { id: 'mv_3', name: 'Long' }).marks).toHaveLength(MOVIE_LIMITS.marks)
  })
})

describe('a movie of a run, as a function', () => {
  it('is the whole in a slow orbit for the run’s length, then 3 s at rest on the whole', () => {
    expect(movieOfRun(story.scenario, { id: 'mv_r', name: 'A day' })).toEqual({
      id: 'mv_r',
      name: 'A day',
      plays: { run: story.scenario.id },
      ending: 3,
      marks: [
        { id: 'mark-1', at: 'start', view: 'whole', then: 'orbit' },
        { id: 'mark-2', at: 'end', view: 'whole' },
      ],
    })
  })
})
