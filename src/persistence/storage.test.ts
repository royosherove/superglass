import { afterEach, describe, expect, it, vi } from 'vitest'

/*
 * The keys that persistence keeps a drawing under (storage.ts) are made of the prefix that the name's declaration
 * writes. Held with a made-up declaration in the declaration's place, so that the rows hold whatever today's
 * word is.
 */

type Keys = typeof import('./storage')

/** The file of the keys over a made-up declaration, in which the forms of `notYet` still wait. */
async function keysOf(notYet: string[]): Promise<Keys> {
  const declared = await vi.importActual<typeof import('../name.mjs')>('../name.mjs')
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }) }))
  return import('./storage')
}

/** Every key that the file declares, by its name. */
const declaredIn = (keys: Keys): [name: string, key: string][] => Object.entries(keys).filter((entry): entry is [string, string] => entry[0].endsWith('_KEY') && typeof entry[1] === 'string')

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('the keys that a drawing is kept under', () => {
  it.each<[when: string, notYet: string[], prefix: string]>([
    ['the earlier word’s while the form waits', ['browserPrefix'], 'quib.'],
    ['today’s once it has turned', [], 'kit.'],
  ])('every key of a kept drawing begins with the prefix that the declaration writes: %s', async (_when, notYet, prefix) => {
    const keys = declaredIn(await keysOf(notYet))
    // Reading nothing is no pass: the file declares twelve keys.
    expect(keys.map(([name]) => name)).toHaveLength(12)
    expect(keys.filter(([, key]) => !key.startsWith(prefix) || key.length === prefix.length)).toEqual([])
  })

  it('a recent drawing’s key is the list’s key, a dot and the drawing’s id', async () => {
    const keys = await keysOf(['browserPrefix'])
    expect(keys.recentKey('d-7')).toBe(`${keys.RECENT_KEY}.d-7`)
  })
})
