import { afterEach, describe, expect, it } from 'vitest'
import { closeCard, openCard } from '../whatIs/open'
import { arrivedBy, takeOwed, trailNow, wayBack } from './trail'

afterEach(closeCard)

const all = (): boolean => true

describe('the way back along the hops', () => {
  it('keeps the shapes that were left in the order of the hops, for the card a hop arrived at', () => {
    openCard({ node: 'agent' }, 'pointer')
    arrivedBy(['ticket'], null)
    const left = [...trailNow(), 'agent']
    openCard({ node: 'pr' }, 'pointer')
    arrivedBy(left, null)
    expect(trailNow()).toEqual(['ticket', 'agent'])
  })

  it('leads nowhere once the card has closed: Esc empties it', () => {
    openCard({ node: 'agent' }, 'pointer')
    arrivedBy(['ticket'], null)
    closeCard()
    expect(trailNow()).toEqual([])
  })

  it('leads nowhere from a card that another door opened, of the same shape too', () => {
    openCard({ node: 'agent' }, 'pointer')
    arrivedBy(['ticket'], null)
    openCard({ node: 'agent' }, 'keys')
    expect(trailNow()).toEqual([])
  })

  it('has no way back before the first hop', () => {
    openCard({ node: 'agent' }, 'keys')
    expect(trailNow()).toEqual([])
    expect(wayBack(trailNow(), all)).toBeNull()
  })
})

describe('what the camera owes the card a hop arrived at', () => {
  it('is handed out once a hop: the shape, and after that nothing', () => {
    openCard({ node: 'pr' }, 'pointer')
    arrivedBy(['agent'], 'pr')

    expect(takeOwed()).toBe('pr')
    expect(takeOwed()).toBeNull()
  })

  it('is nothing where the shape was whole on the stage as the press was made', () => {
    openCard({ node: 'pr' }, 'pointer')
    arrivedBy(['agent'], null)

    expect(takeOwed()).toBeNull()
  })

  it('is owed to that opening alone: nothing for a card another door opened meanwhile, nor for a hop after it', () => {
    openCard({ node: 'pr' }, 'pointer')
    arrivedBy(['agent'], 'pr')
    openCard({ node: 'agent' }, 'keys')

    expect(takeOwed()).toBeNull()

    openCard({ node: 'ci' }, 'pointer')
    arrivedBy(['agent'], null)

    expect(takeOwed()).toBeNull()
  })
})

describe('where “Back” leads', () => {
  it('goes to the shape that was left last, and takes it off the trail', () => {
    expect(wayBack(['ticket', 'agent', 'pr'], all)).toEqual({ to: 'pr', left: ['ticket', 'agent'] })
  })

  it('passes over a shape that is gone or not shown, with what was left after it', () => {
    expect(wayBack(['ticket', 'agent', 'pr'], (id) => id !== 'pr')).toEqual({ to: 'agent', left: ['ticket'] })
    expect(wayBack(['ticket', 'agent', 'pr'], (id) => id === 'ticket')).toEqual({ to: 'ticket', left: [] })
  })

  it('leads nowhere where no shape of the trail is there any more', () => {
    expect(wayBack(['ticket', 'agent'], () => false)).toBeNull()
  })
})
