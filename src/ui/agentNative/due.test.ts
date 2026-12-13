import { describe, expect, it } from 'vitest'
import { agentCardDue } from './due'
import type { AgentCardFacts } from './due'

describe('agentCardDue: whether the card that says the app is agent native is due in a page load', () => {
  /** A browser that never ran the app, not scripted, on the first-run example. */
  const fresh: AgentCardFacts = { asked: false, offerAsked: false, start: 'firstRun', shown: false, quiet: false, scripted: false, welcome: () => false, offer: () => false }
  const due = (facts: Partial<AgentCardFacts>) => agentCardDue({ ...fresh, ...facts })

  it('is due at a first run, and once in a browser', () => {
    expect(due({})).toBe(true)
    expect(due({ shown: true })).toBe(false)
  })

  it('on a person’s own drawing waits for the welcome card and for the offer of tutorials, each in its own load, and is due in the first load in which neither is', () => {
    expect(due({ start: 'own', welcome: () => true })).toBe(false)
    expect(due({ start: 'own', offer: () => true })).toBe(false)
    expect(due({ start: 'own' })).toBe(true)
    expect(due({ start: 'own', shown: true })).toBe(false)
  })

  it('asks about the other two cards only on a person’s own drawing where everything else says the card is due', () => {
    let asked = 0
    const other = (): boolean => (asked++, false)
    for (const facts of [{}, { start: 'other' as const }, { start: 'own' as const, quiet: true }, { start: 'own' as const, shown: true }, { start: 'own' as const, scripted: true }, { start: 'own' as const, offerAsked: true }]) due({ ...facts, welcome: other, offer: other })
    expect(asked).toBe(0)
    due({ start: 'own', welcome: other, offer: other })
    expect(asked).toBe(2)
  })

  it('is never due to a script, on an example from a link or in a practice session, or where the address asks for something else', () => {
    expect(due({ scripted: true })).toBe(false)
    expect(due({ start: 'other' })).toBe(false)
    expect(due({ quiet: true })).toBe(false)
  })

  it('is shown at ?agent=native whatever was remembered, to a script too; still never beside the welcome card, over a drawing that an address opened, or where the address asks for something else', () => {
    expect(due({ asked: true, shown: true, scripted: true })).toBe(true)
    expect(due({ asked: true, shown: true, start: 'own', offer: () => true })).toBe(true)
    expect(due({ asked: true, start: 'own', welcome: () => true })).toBe(false)
    expect(due({ asked: true, quiet: true })).toBe(false)
    expect(due({ asked: true, start: 'other' })).toBe(false)
  })

  it('waits where the address asks for the offer of tutorials: that offer is the load’s one card', () => {
    expect(due({ offerAsked: true })).toBe(false)
    expect(due({ offerAsked: true, asked: true })).toBe(false)
  })
})
