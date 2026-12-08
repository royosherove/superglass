import { afterEach, describe, expect, it, vi } from 'vitest'
import { addressSaid, runningAt } from './runningAt.mjs'

describe('the sentence by which a server says where it listens', () => {
  it('says the name, then the address, and "already" of a server that was listening before', () => {
    expect(runningAt('http://127.0.0.1:4317')).toBe('Superglass is running at http://127.0.0.1:4317')
    expect(runningAt('http://127.0.0.1:4317', { already: true })).toBe('Superglass is already running at http://127.0.0.1:4317')
  })

  it('is read back: the address of either form, with whatever a server and a command say after it', () => {
    expect(addressSaid(`${runningAt('http://127.0.0.1:50123')}\n  API        http://127.0.0.1:50123/api  (docs/api.md)\n`)).toBe('http://127.0.0.1:50123')
    expect(addressSaid(`${runningAt('http://[::1]:4317', { already: true })}\n  Workspace  /work/diagrams`)).toBe('http://[::1]:4317')
    expect(addressSaid(`${runningAt('http://127.0.0.1:4317')} in the background (process 4242)`)).toBe('http://127.0.0.1:4317')
  })

  it('finds no address where the sentence is not said: a refusal that names a running server is not it', () => {
    expect(addressSaid('')).toBeUndefined()
    expect(addressSaid('The server did not start. Its output is in /tmp/serve.log.')).toBeUndefined()
    expect(addressSaid('A Superglass server is already running at http://127.0.0.1:4317, serving another folder: /work/diagrams.')).toBeUndefined()
  })
})

describe('the sentence under another name', () => {
  afterEach(() => {
    vi.doUnmock('../name.mjs')
    vi.resetModules()
  })

  it('says the name that is declared, and its reader finds that sentence and no longer the earlier one', async () => {
    const declared = await vi.importActual<typeof import('../name.mjs')>('../name.mjs')
    vi.resetModules()
    vi.doMock('../name.mjs', () => ({ ...declared, NAME: declared.nameForms({ display: 'Made Up', article: 'a', command: 'made-up' }) }))
    const madeUp = await import('./runningAt.mjs')
    expect(madeUp.runningAt('http://127.0.0.1:4317')).toBe('Made Up is running at http://127.0.0.1:4317')
    expect(madeUp.addressSaid(madeUp.runningAt('http://127.0.0.1:4317', { already: true }))).toBe('http://127.0.0.1:4317')
    expect(madeUp.addressSaid(runningAt('http://127.0.0.1:4317'))).toBeUndefined()
  })
})
