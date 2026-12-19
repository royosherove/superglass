import { describe, expect, it } from 'vitest'
import { adviseFactory } from '../factory/advice'
import { readFactory } from '../factory/engine/graph'
import { factoryOf } from '../model/factory'
import { markNotMeantToRun, notMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument } from '../model/types'
import { loadSample } from './index'

/*
 * The examples that are drawn with agents, coding tools and tests carry the mark of a drawing that is not meant
 * to run. Each is also drawn so that Build has nothing to say of it without the mark: where its work starts,
 * the way back of work that failed, and each end that the drawing means.
 */

const DRAWN_WITH_AGENTS = ['five-loops', 'inner-loop', 'failed-run', 'review-by-risk', 'from-production', 'abstract-one-station', 'abstract-factory'] as const

/** What Build says of the drawing with its mark set aside, a sentence for each row of its list. */
function saidUnmarked(doc: ArchDocument): string[] {
  const factory = { ...factoryOf(doc) }
  markNotMeantToRun(factory, false)
  const unmarked = { ...doc, factory }
  return adviseFactory(unmarked, readFactory(unmarked)).map((row) => `${row.code}: ${row.say}`)
}

describe('an example drawn with agents says how its work runs', () => {
  it.each(DRAWN_WITH_AGENTS)('the example %s keeps its mark, and Build lists nothing for it with the mark set aside', (id) => {
    const doc = loadSample(id) as ArchDocument
    expect(notMeantToRun(doc)).toBe(true)
    expect(saidUnmarked(doc)).toEqual([])
  })
})
