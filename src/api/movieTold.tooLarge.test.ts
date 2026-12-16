import { describe, expect, it, vi } from 'vitest'
import { aiSoftwareFactory } from '../samples/softwareFactory'
import { moviesNamed, moviesTold } from './movieTold'
import { applyOps } from './ops'

/** Every run of this file outgrows the engine's limits: the engine says so of the run that it worked out. */
vi.mock('../factory/engine', async (original) => {
  const engine = await original<typeof import('../factory/engine')>()
  const simulate: typeof engine.simulate = (...asked) => ({ ...engine.simulate(...asked), stopped: 'tooBig' })
  return { ...engine, simulate }
})

const STORY = 'A chat message becomes a release'

describe('a movie of a run that is too large to step through', () => {
  it('is made as any movie of a run, and the answer names its camera marks alone', () => {
    const made = applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Run film', run: STORY, make: 'auto' }])
    expect(made.results[0].say).toBe('Made the movie "Run film": 2 camera marks.')
    expect(made.doc.factory?.movies).toHaveLength(1)
  })

  it('is told with its camera marks alone, no second on any of them, and one clause that says why', () => {
    const { doc } = applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Run film', run: STORY, make: 'auto' }])
    const told = moviesTold(doc)
    const lines = told.text.split('\n')
    expect(lines[1]).toBe('  "Run film" (m1) plays a run of "A chat message becomes a release" (the run is too large to step through, so its film has no time line here): 2 camera marks; 3D, 16:9, opening 0 s, ending 3 s, captions on')
    expect(lines[2]).toBe('    1. mark-1, at the start: the whole diagram; then it turns round what it shows at 6 degrees a second')
    expect(told.movies[0]).toMatchObject({ plays: 'run', scenario: STORY })
    for (const key of ['stops', 'steps', 'seconds']) expect(told.movies[0]).not.toHaveProperty(key)
    expect(moviesNamed(doc)).toContain('\n  "Run film" (m1): 2 camera marks\n')
  })
})
