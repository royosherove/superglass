import { vi } from 'vitest'

/**
 * What the tests that hold a reader of the browser's memory to the door (browserMemory.ts) are written with: a
 * browser that blocks a storage for the site, and a door that knows a key by other letters than the key is
 * declared with, so that a row can tell the door's answer from a key's own letters. Nothing of the app reads it.
 */

type Door = typeof import('./browserMemory')

/** The browser blocks a storage for the site: merely touching it throws. `vi.unstubAllGlobals` takes it away. */
export function blocked(name: 'localStorage' | 'sessionStorage'): void {
  vi.stubGlobal(name, undefined)
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get: () => {
      throw new Error('blocked for this site')
    },
  })
}

const ELSEWHERE = 'elsewhere:'

/** The letters under which the stand-in door knows a key: other ones than the key is declared with. */
export const storedElsewhere = (key: string): string => `${ELSEWHERE}${key}`

/**
 * The app's door with a stand-in for its answer to "whose key is this stored key", to lay over the door
 * (`vi.mock`). While `elsewhere()` says so, a stored key is the app's by the letters of `storedElsewhere` alone:
 * the letters that a key is declared with are then nobody's. Otherwise the answer is the app's own.
 */
export function doorHearingElsewhere(door: Door, elsewhere: () => boolean): Door {
  const keysDeclared: Door['keysDeclared'] = () => {
    if (!elsewhere()) return door.keysDeclared()
    return (stored) => (stored.startsWith(ELSEWHERE) ? stored.slice(ELSEWHERE.length) : null)
  }
  return { ...door, keysDeclared, declaredKey: (stored) => (stored === null ? null : keysDeclared()(stored)) }
}
