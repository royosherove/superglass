import { afterEach, describe, expect, it, vi } from 'vitest'
import { VARIABLES } from './variables.mjs'

/**
 * The reader of the variables that a person sets, over a made-up declaration: today's technical word is `kit`,
 * and the two before it are `quib` and, older, `zed`. Every name of a variable in these rows is one that this
 * declaration makes.
 */

/** The reader over the made-up declaration, in which the variables' form waits unless a row says otherwise. */
async function variablesOf(notYet: string[] = ['variable']): Promise<typeof import('./variables.mjs')> {
  const declared = await vi.importActual<typeof import('../name.mjs')>('../name.mjs')
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }) }))
  return import('./variables.mjs')
}

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('a variable that a person sets', () => {
  it('reads a variable under the name of today’s word, and under an earlier one where no newer name is set, the newest first', async () => {
    const { variableValue } = await variablesOf()
    expect(variableValue({ KIT_DIR: 'new' }, 'DIR')).toBe('new')
    expect(variableValue({ QUIB_DIR: 'earlier' }, 'DIR')).toBe('earlier')
    expect(variableValue({ ZED_DIR: 'oldest' }, 'DIR')).toBe('oldest')
    expect(variableValue({ QUIB_DIR: 'earlier', ZED_DIR: 'oldest' }, 'DIR')).toBe('earlier')
    // Another head, the bare name and another variable of today's word are not this variable.
    expect(variableValue({ OTHER_DIR: 'nobody', DIR: 'nobody', KIT_PORT: '1' }, 'DIR')).toBeUndefined()
  })

  it('takes the name of today’s word where two are set, also where it is set to nothing, and hands the value on as it is', async () => {
    const { variableValue } = await variablesOf()
    expect(variableValue({ KIT_DIR: 'new', QUIB_DIR: 'earlier' }, 'DIR')).toBe('new')
    expect(variableValue({ KIT_DIR: '', QUIB_DIR: 'earlier', ZED_DIR: 'oldest' }, 'DIR')).toBe('')
    expect(variableValue({ QUIB_DIR: '', ZED_DIR: 'oldest' }, 'DIR')).toBe('')
    expect(variableValue({ KIT_DIR: '  ~/kept as typed ', ZED_DIR: 'oldest' }, 'DIR')).toBe('  ~/kept as typed ')
    // A name that an environment lists with no value is not set.
    expect(variableValue({ KIT_DIR: undefined, QUIB_DIR: 'earlier' }, 'DIR')).toBe('earlier')
  })

  it('says under which name a variable is set, with its value, and nothing where it is set under none', async () => {
    const { variableSet } = await variablesOf()
    expect(variableSet({ KIT_SERVER: 'new', QUIB_SERVER: 'earlier' }, 'SERVER')).toEqual({ setAs: 'KIT_SERVER', value: 'new' })
    expect(variableSet({ QUIB_SERVER: 'earlier', ZED_SERVER: 'oldest' }, 'SERVER')).toEqual({ setAs: 'QUIB_SERVER', value: 'earlier' })
    expect(variableSet({ ZED_SERVER: '' }, 'SERVER')).toEqual({ setAs: 'ZED_SERVER', value: '' })
    expect(variableSet({ KIT_DIR: 'another variable' }, 'SERVER')).toBeUndefined()
  })

  it('says which variables are set under two names to values that differ, with the name that is taken, and none where the values are the same', async () => {
    const { setTwice } = await variablesOf()
    const env = { KIT_PORT: '1', QUIB_PORT: '2', KIT_DIR: 'same', ZED_DIR: 'same', QUIB_SERVER: 'earlier', ZED_SERVER: '', KIT_HOSTED: 'under one name' }
    expect(setTwice(env)).toEqual([
      { taken: 'QUIB_SERVER', left: ['ZED_SERVER'] },
      { taken: 'KIT_PORT', left: ['QUIB_PORT'] },
    ])
    // Under three names: the one that says what the taken one says is not passed over.
    expect(setTwice({ KIT_DIR: 'a', QUIB_DIR: 'a', ZED_DIR: 'b' })).toEqual([{ taken: 'KIT_DIR', left: ['ZED_DIR'] }])
    expect(setTwice({ KIT_PORT: '1', QUIB_PORT: '1', ZED_PORT: '1' })).toEqual([])
    expect(setTwice({})).toEqual([])
  })

  it('names a variable with every word while the form waits and once it has turned', async () => {
    const names = ['KIT_PORT', 'QUIB_PORT', 'ZED_PORT']
    expect((await variablesOf()).variableNames('PORT')).toEqual(names)
    expect((await variablesOf([])).variableNames('PORT')).toEqual(names)
  })

  it('holds the twelve variables that a person sets, as its types name them, and lets the list not be changed', () => {
    // The type checker holds this list to the reader's types, and the row holds the reader's own list to it.
    const twelve: typeof VARIABLES = ['SERVER', 'DIR', 'PORT', 'NO_BROWSER', 'AGENT_CONFIG', 'AGENT_THROUGH', 'HOSTED', 'HOSTED_ADD', 'MAX_FILES', 'CHROMIUM_ARGS', 'HEAR_URL', 'HEAR_MODEL']
    expect(VARIABLES).toEqual(twelve)
    expect(Object.isFrozen(VARIABLES)).toBe(true)
  })
})
