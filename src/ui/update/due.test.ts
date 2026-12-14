import { describe, expect, it } from 'vitest'
import { updateCardDue } from './due'
import type { UpdateCardFacts } from './due'

/** A page load on a person's own drawing with nothing else to say, and a newer version that nobody closed. */
const QUIET: UpdateCardFacts = { latest: '0.4.0', skipped: null, firstCard: false, welcome: false, firstRun: false, practice: false }

describe('whether the card of a newer version is due in a page load', () => {
  it('due where the load has no other card and the version was not closed', () => {
    expect(updateCardDue(QUIET)).toBe(true)
  })

  it('not due for the version that the cross closed; due again for another version', () => {
    expect(updateCardDue({ ...QUIET, skipped: '0.4.0' })).toBe(false)
    expect(updateCardDue({ ...QUIET, skipped: '0.4.0', latest: '0.5.0' })).toBe(true)
    // By equality alone: the closed version is not reckoned against the newer one.
    expect(updateCardDue({ ...QUIET, skipped: '0.5.0', latest: '0.4.0' })).toBe(true)
  })

  it.each([
    ['had a card of a first run', { firstCard: true }],
    ['has the welcome card', { welcome: true }],
    ['started on the first-run example', { firstRun: true }],
    ['is a practice session', { practice: true }],
  ] as const)('not due in a load that %s', (_, fact) => {
    expect(updateCardDue({ ...QUIET, ...fact })).toBe(false)
  })
})
