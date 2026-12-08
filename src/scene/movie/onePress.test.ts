import { describe, expect, it } from 'vitest'
import { movieOfStory } from '../../factory/movie/auto'
import { toldStory } from '../../factory/movie/testkit'
import type { ToldStory } from '../../factory/movie/testkit'
import { filmTimes } from '../../factory/movie/times'
import { scenariosOf } from '../../model/factory'
import type { MovieShape } from '../../model/movie'
import { loadSample, SAMPLES } from '../../samples'
import { planPath, tooFast } from './path'
import { framing } from './views'

const SHAPES: MovieShape[] = ['16:9', '1:1', '9:16']

/** Every story of every example that the one press makes a film of: one that is told in a step at the least. */
function storiesOfExamples(): { example: string; told: ToldStory }[] {
  return SAMPLES.flatMap(({ id }) => {
    const doc = loadSample(id)
    if (!doc) return []
    return scenariosOf(doc)
      .map((scenario) => ({ example: id, told: toldStory(doc, scenario.name) }))
      .filter(({ told }) => told.beats.length > 0)
  })
}

describe('the one press on every example', () => {
  const stories = storiesOfExamples()

  it('finds the stories of the examples, the reference drawing’s among them', () => {
    expect(stories.length).toBeGreaterThan(20)
    expect(stories.map(({ example }) => example)).toContain('agent-platform-2027')
  })

  // The app must not make a film it then calls too fast: a way in whose length nobody set takes the time the picture's own measure asks for.
  it.each(SHAPES)('names no way in too fast in a picture of %s, whatever the story', (shape) => {
    const named = stories.flatMap(({ example, told }) => {
      const movie = { ...movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Film' }), shape }
      const times = filmTimes(told.beats, movie, told.title)
      const plan = planPath(movie, told.beats, told.doc, { picture: framing(shape, { width: 1280, height: 720 }).picture, times })
      return tooFast(plan).map((way) => `${example}, "${told.scenario.name}": ${way.mark}, ${(way.fastest.widths * 100).toFixed(1)} % of the width and ${way.fastest.degrees.toFixed(1)} degrees a second`)
    })
    expect(named).toEqual([])
  })
})
