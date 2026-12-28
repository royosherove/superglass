import { expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { BLANK, buildExample, exampleCards } from './catalog'

vi.mock('../../model/backgroundOf', async (original) => ({ ...(await original<typeof import('../../model/backgroundOf')>()), backgroundOf: () => '#7a1fa2' }))

it('the card of an example and the card of a blank diagram have the background that their document says, whatever the stage shows', () => {
  const cards = exampleCards()
  expect(cards.length).toBeGreaterThan(1)
  for (const card of cards) {
    const doc = card.id === BLANK ? createDocument() : buildExample(card.id)
    expect(card.background, card.id).toBe(doc?.settings.background)
  }
})
