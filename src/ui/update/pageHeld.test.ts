import { describe, expect, it } from 'vitest'
import { agent } from '../agent/agent'
import { messageWaits } from './pageHeld'

const EMPTY = { drafts: {}, pictures: {}, readingPictures: {}, files: {}, waitingFiles: {} }

describe('what an update waits for in the chats of a page', () => {
  it('is nothing in a page where no message was begun', () => {
    expect(messageWaits(agent.store.getState())).toBe(false)
    expect(messageWaits(EMPTY)).toBe(false)
  })

  it('is nothing where a box was emptied again', () => {
    expect(messageWaits({ drafts: { shop: ' \n' }, pictures: { shop: [] }, readingPictures: { shop: 0 }, files: { shop: [] }, waitingFiles: { shop: [] } })).toBe(false)
  })

  it.each([
    ['words', { drafts: { shop: '', mill: 'Draw the oven' } }],
    ['a picture without a word', { pictures: { shop: [{} as never] } }],
    ['a picture that is still read', { readingPictures: { shop: 1 } }],
    ['a file without a word', { files: { shop: ['/work/bread.md'] } }],
    ['a file that has no place yet', { waitingFiles: { shop: [{} as never] } }],
  ])('is %s', (_, waits) => {
    expect(messageWaits({ ...EMPTY, ...waits })).toBe(true)
  })
})
