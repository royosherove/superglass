import { describe, expect, it } from 'vitest'
import { onOneLine, read } from '../testing/pages'

/*
 * What the page of the API says of a list that never waits, held by its words beside the rows that hold what
 * the listener does (./sync.listInPart.test.ts), so that the page and the behaviour move together.
 */

const api = onOneLine(read('docs/api.md'))

describe('the page of the API on a list that never waits', () => {
  it('says that a list that was taken can be done in part, each action with its own word', () => {
    expect(api).toContain('A list that was taken can still be done in part: each action is asked again at the moment it is done')
  })

  it('says that a talk and a take take no burst, no piece of work and no route, and how many pieces a program sends into one run', () => {
    expect(api).toContain('While the person presents or records a take, a list that holds a `burst`, a `sendOne`, a `route`, a `stepOnly` or a `luck` is dropped whole as well')
    expect(api).toContain('A program sends at most 50 pieces of work into one run, wherever its playhead stands; the next is answered `refused: 50 pieces of work that a program sent are in this run, which is the most for one run. They stay in it however it is played: tell the person that another scenario or a reload makes room.`')
  })

  it('says that the page goes to a named diagram first and does the actions there', () => {
    expect(api).toContain('Where the request names another diagram, the page goes there first, which takes about two seconds, and the actions are done there')
  })
})
