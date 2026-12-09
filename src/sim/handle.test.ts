import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH, techForms, type TechWords } from '../name.mjs'
import { sourcesOf } from '../testing/imports'
import { HANDLE, layHandle } from './handle'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** The names of the handle, today's first: they are the declaration's. */
const NAMES = TECH.pageHandle.read
const [TODAYS, ...EARLIER] = NAMES

/** The handle as it is with made-up technical words in the declaration's place. */
async function handleOf(words: TechWords): Promise<typeof import('./handle')> {
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ TECH: techForms(words) }))
  return import('./handle')
}

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

/** Whether the host holds one and the same object under every name. */
const oneObject = (host: Record<string, unknown>, names: readonly string[]): boolean => names.every((name) => typeof host[name] === 'object' && host[name] === host[names[0]])

describe('the page’s handle for a person’s script', () => {
  const flow = { emit: () => 1 }

  it('the page’s handle for a script is one object under both names', () => {
    const host: Record<string, unknown> = {}
    layHandle(host, { flow })
    expect(EARLIER.length).toBeGreaterThan(0)
    expect(Object.keys(host).sort()).toEqual([...NAMES].sort())
    expect(oneObject(host, NAMES)).toBe(true)
    expect(host[TODAYS]).toEqual({ flow })
  })

  it('keeps what a page laid under either name before the app did, today’s over an earlier one’s, and lays the app’s part over both', () => {
    const host: Record<string, unknown> = {
      [EARLIER[EARLIER.length - 1]]: { earlier: 'a page’s', both: 'the earlier one’s', flow: 'a page’s' },
      [TODAYS]: { todays: 'a page’s', both: 'today’s' },
    }
    layHandle(host, { flow })
    expect(oneObject(host, NAMES)).toBe(true)
    expect(host[TODAYS]).toEqual({ earlier: 'a page’s', todays: 'a page’s', both: 'today’s', flow })
    // A second part comes onto the same object: what the first laid stays.
    layHandle(host, { more: true })
    expect(oneObject(host, NAMES)).toBe(true)
    expect(host[TODAYS]).toMatchObject({ flow, more: true })
  })

  it('says the handle with the earlier word while the form waits, and with today’s once it has turned', async () => {
    const waits = await handleOf({ word: 'kit', earlier: ['quib', 'zed'], notYet: ['pageHandle'] })
    expect(waits.HANDLE).toBe('quib')
    const turned = await handleOf({ word: 'kit', earlier: ['quib', 'zed'], notYet: [] })
    expect(turned.HANDLE).toBe('kit')
    // Either way the one object lies under every word.
    for (const { layHandle: lay } of [waits, turned]) {
      const host: Record<string, unknown> = {}
      lay(host, { flow })
      expect(Object.keys(host).sort()).toEqual(['kit', 'quib', 'zed'])
      expect(oneObject(host, ['kit', 'quib', 'zed'])).toBe(true)
    }
    // Today's declaration.
    expect(HANDLE).toBe(TECH.pageHandle.written)
  })

  it('says the handle with today’s word, and the earlier name stays laid beside it', () => {
    expect(HANDLE).toBe(TODAYS)
    const host: Record<string, unknown> = {}
    layHandle(host, { flow })
    expect(EARLIER.length).toBeGreaterThan(0)
    for (const name of EARLIER) expect(host[name]).toBe(host[HANDLE])
  })

  it('no file of src but this one asks the declaration for the page’s handle', () => {
    const asking = sourcesOf('src').filter((file) => /\bpageHandle\b/.test(readFileSync(resolve(ROOT, file), 'utf8')))
    expect(asking).toEqual(['src/sim/handle.ts'])
  })
})
