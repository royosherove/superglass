import { describe, expect, it } from 'vitest'
import { TECH } from '../../src/name.mjs'
import { systemPrompt } from './context'
import { builtinHarnesses, toolsKey } from './harnesses'
import { NO_WEB } from './web'
import type { WebGiven } from './web'

/**
 * The standing instructions of the chat's agent have a bound. One program takes them whole as a single argument
 * of its command line, beside its other arguments, and a command line has an end on some systems: so every text
 * that `systemPrompt` can make stays under one number, whatever the turn is given and under whichever key a
 * recipe hands the tools on.
 */

/** The most letters that the standing instructions may come to. */
const MOST = 28_500

/** Every key that a recipe can hand the tools under: the ones the app reads, and the ones its own recipes name. */
const KEYS: readonly string[] = [...new Set([...TECH.mcpKey.read, ...builtinHarnesses().map(toolsKey)])]
/** What a turn can be given of the web: none, the sites of the person's message, all of it. */
const WEB: readonly WebGiven[] = [NO_WEB, ['pages.example.org'], 'all']

const VARIANTS = [false, true].flatMap((inFolder) => WEB.flatMap((web) => KEYS.map((key) => ({ inFolder, web, key }))))

describe('the standing instructions of the chat\'s agent', () => {
  it.each(VARIANTS)(`come to ${MOST} letters at the most (in a folder: $inFolder, the web: $web, the key: $key)`, ({ inFolder, web, key }) => {
    expect(systemPrompt(inFolder, web, key).length).toBeLessThanOrEqual(MOST)
  })

  it('are measured in every variant that a turn can start with', () => {
    expect(KEYS).toContain(TECH.mcpKey.written)
    expect(new Set(VARIANTS.map(({ inFolder, web, key }) => systemPrompt(inFolder, web, key))).size).toBe(VARIANTS.length)
  })
})
