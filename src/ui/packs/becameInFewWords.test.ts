import { expect, it } from 'vitest'
import { ADD_SAYS } from '../../api/addPackMembers'
import { WITHOUT_ITS_PACK } from '../../extend/packs/addsSaid'
import { PLAN_SAYS } from '../../extend/packs/planMembers'
import { becameInFewWords } from './becameInFewWords'

/** What became of a view or a rule after an install, in a few words. The page keeps the standing sentences as keys of its own: these rows hold them to the makers. */

const few = (says: string): string => becameInFewWords({ added: false, says })

it('has the ruled few words of every sentence of the adding', () => {
  expect(Object.fromEntries(Object.entries(ADD_SAYS).map(([key, says]) => [key, few(says)]))).toEqual({
    notShown: 'Not added: it was not in the list',
    freeNow: 'Not added: install again to add it',
    same: 'Not added: the same one is added',
    readAgain: 'Not added: it changed since it was shown',
    keptMoved: 'Not added: your workspace changed',
    notTried: 'Not added: it was not tried',
    noAnswer: 'Not known if it was added',
  })
  expect(few(WITHOUT_ITS_PACK)).toBe('Not added: its pack was not installed')
})

it('has few words of its own for every sentence of the plan, those of the list after the words that it was not added', () => {
  const said = Object.values(PLAN_SAYS).map(few)
  expect(said.filter((words) => !/^Not added: [a-z][^.]*$/.test(words) || words === few('Another sentence.'))).toEqual([])
  expect(few(PLAN_SAYS.full)).toBe('Not added: your workspace is full')
})

it('says of one that was added that it was, whatever its sentence, and of any other sentence that it says why', () => {
  expect(becameInFewWords({ added: true, says: PLAN_SAYS.full })).toBe('Added')
  expect(['', 'constructor', 'This workspace cannot keep extensions.'].map(few)).toEqual(Array(3).fill('Not added: read why'))
})
