import { describe, expect, it } from 'vitest'
import { createFromOps } from './index'
import type { ArchDocument } from '../model/types'
import { goneClause, goneSaid, goneWith, readGone } from './goneWith'

/** What a drawing that goes in the place of another leaves out of its stories and its explanations. */

const drawn = (stories: readonly string[], words: readonly string[]) =>
  createFromOps('Bakery', [
    ...words.map((explanation, at) => ({ op: 'addShape', kind: 'box', id: `oven${at}`, label: `Oven ${at}`, explanation })),
    ...stories.map((scenario) => ({ op: 'setScenario', scenario })),
  ]).doc

/** The drawing with every story under the first one's name: a document may hold two of one name. */
const twice = (doc: ArchDocument): ArchDocument => {
  const { scenarios, ...rest } = doc.factory!
  return { ...doc, factory: { ...rest, scenarios: scenarios!.map((story) => ({ ...story, name: scenarios![0].name })) } }
}

describe('what is gone with a drawing that was replaced', () => {
  it('counts the stories by their names and the explanations by their words', () => {
    const standing = drawn(['Early bread', 'Late cakes'], ['Bakes at night.', 'Cools the bread.'])
    expect(goneWith(standing, drawn([], []))).toEqual({ stories: 2, explanations: 2 })
    expect(goneWith(standing, drawn(['Late cakes'], ['Cools the bread.', 'Sells it.']))).toEqual({ stories: 1, explanations: 1 })
  })

  it('is nothing where the new drawing has them all, or the earlier had none', () => {
    const standing = drawn(['Early bread'], ['Bakes at night.'])
    expect(goneWith(standing, drawn(['Another', 'Early bread'], ['Sells it.', 'Bakes at night.']))).toBeUndefined()
    expect(goneWith(drawn([], []), standing)).toBeUndefined()
  })

  it('counts equal explanations and stories of one name as often as they stand', () => {
    const standing = twice(drawn(['Early bread', 'Late cakes'], ['Bakes at night.', 'Bakes at night.', 'Bakes at night.', 'Sells it.']))
    expect(goneWith(standing, drawn(['Early bread'], ['Bakes at night.', 'Sells it.']))).toEqual({ stories: 1, explanations: 2 })
    expect(goneWith(standing, drawn([], []))).toEqual({ stories: 2, explanations: 4 })
    expect(goneWith(standing, standing)).toBeUndefined()
    expect(goneWith(drawn(['Early bread'], ['Sells it.']), standing)).toBeUndefined()
  })

  it('is one sentence, of one thing and of several', () => {
    expect(goneSaid({ stories: 2, explanations: 1 })).toBe('2 stories and 1 explanation of the earlier drawing are not in this one: the same undo brings them back.')
    expect(goneSaid({ stories: 1, explanations: 0 })).toBe('1 story of the earlier drawing is not in this one: the same undo brings it back.')
    expect(goneClause({ stories: 0, explanations: 3 }, 'it', 'the new one')).toBe('3 explanations of it are not in the new one')
  })

  it('is taken out of an answer as two counts, and as nothing else', () => {
    expect(readGone({ stories: 1, explanations: 0 })).toEqual({ stories: 1, explanations: 0 })
    for (const sent of [undefined, null, 'two', {}, { stories: 1 }, { stories: 0, explanations: 0 }, { stories: -1, explanations: 2 }, { stories: 1.5, explanations: 0 }, { stories: '1', explanations: 0 }]) expect(readGone(sent)).toBeUndefined()
  })
})
