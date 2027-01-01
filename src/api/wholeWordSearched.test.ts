import { describe, expect, it } from 'vitest'
import { findConcepts } from './catalogue'

/*
 * A SHAPE THAT HAS EACH TYPED WORD WHOLE IN ITS NAME STANDS ABOVE THOSE THAT HOLD ONE ONLY IN WHAT IS SAID ABOUT THEM, OR INSIDE ANOTHER WORD
 * (`namedFirst` of ./catalogue.ts), as in the Library and in the list of commands.
 */

const firstOf = (typed: string, count: number): string[] =>
  findConcepts(typed)
    .slice(0, count)
    .map((concept) => concept.id)

describe('a shape whose name has the typed words whole', () => {
  it.each([
    ['payments', 'abstract-payments-billing'],
    ['gpu', 'abstract-gpu-capacity'],
    ['sensitive data', 'abstract-sensitive-data'],
  ])('leads over shapes that hold them only in what is said about them: "%s" is %s', (typed, shape) => {
    expect(firstOf(typed, 1)).toEqual([shape])
  })

  it('leads over shapes that only have the letters inside another word, and so does a service of AWS', () => {
    expect(firstOf('ads', 1)).toEqual(['business-apps-ads-account'])
    expect(firstOf('resilience', 1)).toEqual(['aws-resilience-hub'])
    expect(firstOf('route', 1)).toEqual(['aws-route-53'])
  })

  it('stands under a shape that is called so by an everyday word: "jobs" is Work queue, then Jobs and workflows', () => {
    expect(firstOf('jobs', 2)).toEqual(['work-queue', 'abstract-jobs-and-workflows'])
    expect(firstOf('docs', 1)).toEqual(['file-context'])
  })

  it('moves nothing for a word that is only begun, for one letter, or where it names a product or a service of AWS whose word others are told by', () => {
    expect(firstOf('paymen', 1)).toEqual(['everyday-card-terminal'])
    expect(firstOf('mysql', 1)).toEqual(['aws-aurora'])
  })

  it('keeps every answer: the order alone is another', () => {
    const payments = findConcepts('payments').map((concept) => concept.id)
    expect(payments).toContain('aws-payment-cryptography')
    expect(new Set(payments).size).toBe(payments.length)
  })
})

describe('a word that people use for a shape leads to it', () => {
  it.each([
    ['spend', 'budget'],
    ['read', 'tool-call'],
    ['channels', 'slack'],
    ['hub', 'github'],
    ['lab', 'gitlab'],
  ])('"%s" is %s', (typed, shape) => {
    expect(firstOf(typed, 1)).toEqual([shape])
  })
})

describe('a name for short', () => {
  it('leads where it is the whole search, and the others keep their order', () => {
    expect(firstOf('lab', 2)).toEqual(['gitlab', 'strands-labs'])
    expect(firstOf(' Hub ', 1)).toEqual(['github'])
    expect(firstOf('labs', 1)).toEqual(['strands-labs'])
    expect(firstOf('aws hub', 1)[0]).toMatch(/^aws-(security|resilience)-hub$/)
    expect(firstOf('security hub', 1)).toEqual(['aws-security-hub'])
  })
})
