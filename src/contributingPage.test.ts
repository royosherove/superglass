import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * CONTRIBUTING.md is the first page that a person who wants to help opens: how to report, run, test and send a
 * change, on one screen. What only a person who changes the name or meets a guard needs stands in
 * docs/ARCHITECTURE.md ("The product's name") and in what the guards print, so the page does not grow with them.
 */
const PAGE = readFileSync(new URL('../CONTRIBUTING.md', import.meta.url), 'utf8')
const MOST_LINES = 40
const MOST_WORDS = 500

describe('CONTRIBUTING.md', () => {
  it(`fits one screen: at most ${MOST_LINES} lines and ${MOST_WORDS} words`, () => {
    const lines = PAGE.trimEnd().split('\n').length
    const words = PAGE.split(/\s+/).filter(Boolean).length
    expect({ linesOver: Math.max(0, lines - MOST_LINES), wordsOver: Math.max(0, words - MOST_WORDS) }).toEqual({ linesOver: 0, wordsOver: 0 })
  })
})
