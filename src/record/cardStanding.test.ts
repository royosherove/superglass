import { afterEach, describe, expect, it } from 'vitest'
import { loadedWith } from '../testing/imports'
import { cardStandingNow, onCardStanding, sayCardStands } from './cardStanding'
import type { CardStanding } from './takeCard'

const CRANE: CardStanding = { kind: 'shape', id: 'crane', stands: 'corner' }
const RAIL: CardStanding = { kind: 'connector', id: 'rail', stands: 'beside' }
let ends: Array<() => void> = []
const stands = (card: CardStanding): (() => void) => {
  const went = sayCardStands(card)
  ends.push(went)
  return went
}

afterEach(() => {
  for (const end of ends) end()
  ends = []
})

describe('the card that stands, as it says itself', () => {
  it('is none before one stands, the one that said so, and none from where it went', () => {
    expect(cardStandingNow()).toBeNull()
    const went = stands(CRANE)
    expect(cardStandingNow()).toBe(CRANE)
    went()
    expect(cardStandingNow()).toBeNull()
  })

  it('is the later of two, and stays it where the earlier goes after it came', () => {
    const went = stands(CRANE)
    stands(RAIL)
    went()
    expect(cardStandingNow()).toBe(RAIL)
  })

  it('brings no other file into what loads with the card: the recorder reads it, it reads nothing', () => {
    expect(loadedWith('src/record/cardStanding.ts').files).toEqual(['src/record/cardStanding.ts'])
  })

  it('is told to whoever hears it, at each change, until the hearing is ended', () => {
    const heard: Array<CardStanding | null> = []
    const stop = onCardStanding(() => void heard.push(cardStandingNow()))
    stands(CRANE)()
    stop()
    stands(RAIL)
    expect(heard).toEqual([CRANE, null])
  })
})
