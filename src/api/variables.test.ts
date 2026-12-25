import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHECKS_VARIABLES, VARIABLES, variableValue } from './variables.mjs'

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

  it('says in one line which names are not used where a variable is set under more than one name to different values: each such variable once, no value and no line break; and nothing where there is none', async () => {
    const { setTwiceSaid } = await variablesOf()
    expect(setTwiceSaid({ KIT_PORT: '4411', QUIB_PORT: '4522' })).toBe('Note: KIT_PORT and QUIB_PORT are set to different values. QUIB_PORT is not used: take it out, or set it to the same value.')
    // Under three names, and two variables: in the order of the reader's list, with a space between them.
    expect(setTwiceSaid({ KIT_DIR: '/a', QUIB_DIR: '/b', ZED_DIR: '/c' })).toBe('Note: KIT_DIR and QUIB_DIR and ZED_DIR are set to different values. QUIB_DIR and ZED_DIR are not used: take them out, or set them to the same value.')
    expect(setTwiceSaid({ KIT_PORT: '4411', QUIB_PORT: '4522', QUIB_SERVER: 'http://one.example', ZED_SERVER: 'http://other.example' })).toBe(
      'Note: QUIB_SERVER and ZED_SERVER are set to different values. ZED_SERVER is not used: take it out, or set it to the same value. ' +
        'KIT_PORT and QUIB_PORT are set to different values. QUIB_PORT is not used: take it out, or set it to the same value.',
    )
    // One value under both names, one name alone, and no variable at all.
    expect([setTwiceSaid({ KIT_PORT: '4411', QUIB_PORT: '4411' }), setTwiceSaid({ QUIB_PORT: '4522', KIT_DIR: '/a' }), setTwiceSaid({})]).toEqual([undefined, undefined, undefined])
  })

  it('names a variable with every word while the form waits and once it has turned', async () => {
    const names = ['KIT_PORT', 'QUIB_PORT', 'ZED_PORT']
    expect((await variablesOf()).variableNames('PORT')).toEqual(names)
    expect((await variablesOf([])).variableNames('PORT')).toEqual(names)
  })

  it('says a variable’s name as the declaration writes it: with the newest earlier word while the form waits, with today’s once it has turned', async () => {
    // One that a person sets, one of the checks, and the one that the server sets for its own launcher.
    const names = ['DIR', 'ROOM', 'LAUNCHER_NODE_OPTIONS'] as const
    const waiting = await variablesOf()
    expect(names.map((name) => waiting.variableWritten(name))).toEqual(['QUIB_DIR', 'QUIB_ROOM', 'QUIB_LAUNCHER_NODE_OPTIONS'])
    const turned = await variablesOf([])
    expect(names.map((name) => turned.variableWritten(name))).toEqual(['KIT_DIR', 'KIT_ROOM', 'KIT_LAUNCHER_NODE_OPTIONS'])
  })

  it('holds the seventeen variables that a person sets, as its types name them, and lets the list not be changed', () => {
    // The type checker holds this list to the reader's types, and the row holds the reader's own list to it.
    const seventeen: typeof VARIABLES = ['SERVER', 'DIR', 'PORT', 'NO_BROWSER', 'AGENT_CONFIG', 'AGENT_THROUGH', 'HOSTED', 'HOSTED_ADD', 'MAX_FILES', 'CHROMIUM_ARGS', 'HEAR_URL', 'HEAR_MODEL', 'ELEVENLABS_API_KEY', 'ELEVENLABS_URL', 'CARTESIA_API_KEY', 'CARTESIA_URL', 'NO_UPDATE_CHECK']
    expect(VARIABLES).toEqual(seventeen)
    expect(Object.isFrozen(VARIABLES)).toBe(true)
  })

  it('a run of these tests has the check for a newer version switched off', () => {
    expect(variableValue(process.env, 'NO_UPDATE_CHECK')).toBe('1')
  })
})

describe('a variable of the repository’s own checks', () => {
  it('holds the eighteen variables of the checks, as its types name them, none of them one that a person sets, and lets the list not be changed', () => {
    // The type checker holds this list to the reader's types, and the row holds the reader's own list to it.
    const eighteen: typeof CHECKS_VARIABLES = ['ANGLE', 'PICTURES_ANGLE', 'E2E_PORT', 'VITE_CACHE', 'AGENT', 'BOOT_TIMEOUT', 'ROOM', 'ROOM_MAIN', 'ROOM_SIGHT', 'ROOM_HEAPS', 'WALK_ONLY', 'TUTORIALS_ONLY', 'SMOKE_BUNDLE', 'TEST_APP', 'BUILT_SERVER', 'FAKE_WRITES', 'FAKE_SET', 'FAKE_LEAKS']
    expect(CHECKS_VARIABLES).toEqual(eighteen)
    expect(Object.isFrozen(CHECKS_VARIABLES)).toBe(true)
    const aPersons: readonly string[] = VARIABLES
    expect(CHECKS_VARIABLES.filter((name) => aPersons.includes(name))).toEqual([])
  })

  it('reads a variable of the checks as it reads one that a person sets: under today’s word, under an earlier one where no newer name is set, and under today’s where two are set, also where it is set to nothing', async () => {
    const { variableSet, variableValue } = await variablesOf()
    expect(variableValue({ KIT_ROOM: 'new' }, 'ROOM')).toBe('new')
    expect(variableValue({ ZED_ROOM: 'oldest' }, 'ROOM')).toBe('oldest')
    expect(variableValue({ QUIB_ROOM: 'earlier', ZED_ROOM: 'oldest' }, 'ROOM')).toBe('earlier')
    expect(variableValue({ KIT_ROOM: 'new', QUIB_ROOM: 'earlier' }, 'ROOM')).toBe('new')
    expect(variableValue({ KIT_ROOM: '', QUIB_ROOM: 'earlier' }, 'ROOM')).toBe('')
    expect(variableSet({ QUIB_ANGLE: 'earlier', ZED_ANGLE: 'oldest' }, 'ANGLE')).toEqual({ setAs: 'QUIB_ANGLE', value: 'earlier' })
    // Another variable of the checks whose name begins with this one's is not this variable.
    expect(variableValue({ KIT_ROOM_MAIN: 'another variable' }, 'ROOM')).toBeUndefined()
  })

  it('lays a default under the name that is written, and only where the variable is set under none of its names: a name that is set under an earlier word, or to nothing, is not beaten', async () => {
    type Reader = typeof import('./variables.mjs')
    const after = (reader: Reader, env: Record<string, string | undefined>) => {
      reader.variableDefault(env, 'AGENT', 'walk')
      return env
    }
    // While the form waits, the name that is written is the one of the newest earlier word.
    const waiting = await variablesOf()
    expect(after(waiting, {})).toEqual({ QUIB_AGENT: 'walk' })
    expect(after(waiting, { ZED_AGENT: 'mine' })).toEqual({ ZED_AGENT: 'mine' })
    expect(after(waiting, { KIT_AGENT: '' })).toEqual({ KIT_AGENT: '' })
    expect(after(waiting, { KIT_BOOT_TIMEOUT: 'another variable' })).toEqual({ KIT_BOOT_TIMEOUT: 'another variable', QUIB_AGENT: 'walk' })
    // Once the form has turned, it is the name of today's word.
    const turned = await variablesOf([])
    expect(after(turned, {})).toEqual({ KIT_AGENT: 'walk' })
    expect(after(turned, { QUIB_AGENT: 'mine' })).toEqual({ QUIB_AGENT: 'mine' })
  })
})
