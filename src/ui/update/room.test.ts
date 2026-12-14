import { describe, expect, it } from 'vitest'
import { heldWhole } from './room'

const STAGE = { left: 60, top: 80, right: 1000, bottom: 680 }
/** The card in the stage's top right corner. */
const CARD = { left: 648, top: 92, right: 988, bottom: 212 }

describe('whether the stage holds the card whole', () => {
  it('a card inside the stage is held, also where it touches an edge', () => {
    expect(heldWhole(STAGE, CARD)).toBe(true)
    expect(heldWhole(STAGE, { ...CARD, left: 60, bottom: 680 })).toBe(true)
  })

  it.each([
    ['too narrow: the card would lie over what stands left of the stage', { left: 59 }],
    ['too low: the card would lie over what stands under the stage', { bottom: 681 }],
    ['over what stands above the stage', { top: 79 }],
    ['over what stands right of the stage', { right: 1001 }],
  ] as const)('not held where the stage is %s', (_, edge) => {
    expect(heldWhole(STAGE, { ...CARD, ...edge })).toBe(false)
  })
})
