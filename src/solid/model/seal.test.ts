import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { closeTheRoads } from './seal'
import { scanSource } from './testing/scan'
import { ROADS_CLOSED } from './testing/sourceRules'

describe('the worker that reads a file has no road out', () => {
  it('the names that ask the network, load code, keep things in the browser or make another realm are gone from its realm, and cannot be put back', () => {
    const scope: Record<string, unknown> = Object.fromEntries(ROADS_CLOSED.map((road) => [road, () => 'asked']))
    closeTheRoads(scope)
    for (const road of ROADS_CLOSED) {
      expect(scope[road]).toBeUndefined()
      expect(Reflect.set(scope, road, () => 'asked')).toBe(false)
      expect(Reflect.deleteProperty(scope, road)).toBe(false)
    }
  })

  it('a realm that never had one of them has it closed all the same', () => {
    const scope = {}
    closeTheRoads(scope)
    expect(Object.getOwnPropertyDescriptor(scope, 'WebSocket')).toEqual({ value: undefined, writable: false, enumerable: false, configurable: false })
  })

  it('a realm that will not let one go stops the worker before it listens, and says which', () => {
    const scope = Object.defineProperty({}, 'fetch', { get: () => 'kept', configurable: false })
    expect(() => closeTheRoads(scope)).toThrow('fetch is still a road out of the worker')
  })

  it('the worker closes them before it does anything else, and listens only where that went well', () => {
    const source = readFileSync(fileURLToPath(new URL('./reader.worker.ts', import.meta.url)), 'utf8')
    const lines = scanSource(source)
      .code.split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('import '))
    expect(lines.slice(0, 3)).toEqual(['try {', 'closeTheRoads(globalThis)', "addEventListener('_______', (event: MessageEvent<Ask>) => {"])
  })
})
