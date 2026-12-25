import { describe, expect, it } from 'vitest'
import { variableNames } from '../../src/api/variables.mjs'
import { childEnv } from './childEnv'
import { builtinHarnesses } from './harnesses'

/** A key that no service ever gave: plainly made up. */
const KEY = 'made-up-key-of-no-service-0003'
/** The address of a server of the row: nothing listens there. */
const NOBODY = 'http://127.0.0.1:9'

describe('the key of a speech service in the environment of the server', () => {
  it.each((['ELEVENLABS_API_KEY', 'CARTESIA_API_KEY'] as const).flatMap((key) => variableNames(key)))('is not handed to the program of an agent under %s, whichever recipe that the app brings starts it', (name) => {
    const recipes = builtinHarnesses()
    expect(recipes.length).toBeGreaterThan(0)
    for (const recipe of recipes) {
      const env = childEnv({ PATH: '/bin', OTHER: 'kept', [name]: KEY }, recipe, recipes, {}, {}, NOBODY)
      expect(env[name], recipe.id).toBeUndefined()
      expect(JSON.stringify(env), recipe.id).not.toContain(KEY)
      expect(env.OTHER).toBe('kept')
    }
  })
})
