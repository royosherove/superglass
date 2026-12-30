import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PACKETS_SHOW } from './packetsShow'

/** The pages that an agent reads say where packets show in the words of the answer. */

const page = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ')

describe('where packets show, in the pages', () => {
  it.each(['docs/api.md', 'skills/superglass/connector-operations.md'])('%s says it once, to the letter', (path) => {
    expect(page(path).split(PACKETS_SHOW)).toHaveLength(2)
  })
})
