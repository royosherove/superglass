import { describe, expect, it } from 'vitest'
import { findingsAboutRunning, listedAgain } from './runningFindings'

describe('what an opening says of findings that are listed again', () => {
  it('says the count and nothing else: one in the singular, more in the plural, thousands with a comma', () => {
    expect([1, 2, 4321].map(listedAgain)).toEqual([
      '1 finding about running this drawing is listed again.',
      '2 findings about running this drawing are listed again.',
      '4,321 findings about running this drawing are listed again.',
    ])
  })

  it('begins with the half that every count of such findings shares', () => {
    expect([1, 7].map((count) => listedAgain(count).startsWith(findingsAboutRunning(count)))).toEqual([true, true])
  })
})
