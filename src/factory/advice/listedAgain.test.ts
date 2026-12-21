import { describe, expect, it } from 'vitest'
import { notMeantToRun } from '../../model/notMeantToRun'
import { bakery } from '../../testing/olderFileOfAgents'
import { tooLarge } from '../../testing/tooLarge'
import { readFactory } from '../engine'
import { insideLeftOut } from '../engine/bound'
import { adviseFactory, findingsListedAgain } from './advice'
import { intendedFact } from './read'

describe('how many of the findings that a drawing lists are about running it', () => {
  it('counts each of them where agents are at work: three, and one for an agent alone', () => {
    const three = bakery('three')
    expect(adviseFactory(three, readFactory(three)).map((finding) => finding.code)).toEqual(['noSource', 'unreached', 'releaseWithoutReview'])
    expect(findingsListedAgain(three, readFactory(three))).toBe(3)
    const one = bakery('one')
    expect(findingsListedAgain(one, readFactory(one))).toBe(1)
  })

  it('counts none for the same shapes where nothing says how work runs: none of them is listed', () => {
    const plain = bakery('plain')
    expect(notMeantToRun(plain)).toBe(true)
    expect(findingsListedAgain(plain, readFactory(plain))).toBe(0)
  })

  it('leaves out one that was marked as intended', () => {
    const marked = bakery('three')
    marked.nodes.oven.factory = { facts: { [intendedFact('releaseWithoutReview')]: 'yes' } }
    expect(findingsListedAgain(marked, readFactory(marked))).toBe(2)
  })

  it('counts none for a drawing too large to run, whose one finding says only that', () => {
    const wide = tooLarge()
    const graph = readFactory(wide)
    expect(insideLeftOut(graph)).toBeDefined()
    expect(adviseFactory(wide, graph)).toHaveLength(1)
    expect(findingsListedAgain(wide, graph)).toBe(0)
  })
})
