import { afterEach, describe, expect, it, vi } from 'vitest'
import { diagramsListed, workspaceDiagrams } from './diagrams'

/** The workspace's diagrams as the chat history asks for them: the server's list read, and no list where there is none. */

describe('the server’s list of diagrams, read', () => {
  it('has each diagram’s id with its name, and the id for a diagram with no name; what names no diagram is passed over', () => {
    const listed = diagramsListed({ diagrams: [{ id: 'checkout', name: 'Checkout' }, { id: 'billing' }, { name: 'No id' }, null, 7] })
    expect([...(listed ?? [])]).toEqual([
      ['checkout', 'Checkout'],
      ['billing', 'billing'],
    ])
  })

  it('is no list for an answer that holds none', () => {
    for (const body of [null, 'diagrams', {}, { diagrams: 'all' }]) expect(diagramsListed(body), JSON.stringify(body)).toBeNull()
  })
})

describe('asking the server for the workspace’s diagrams', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks its list of diagrams, and gives what it lists', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (address: string) => {
      asked.push(address)
      return new Response(JSON.stringify({ diagrams: [{ id: 'checkout', name: 'Checkout' }] }))
    })
    expect([...((await workspaceDiagrams()) ?? [])]).toEqual([['checkout', 'Checkout']])
    expect(asked).toEqual(['/api/diagrams'])
  })

  it('gives no list, and never throws, where the server refuses, answers something that is no list, or does not answer', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }))
    expect(await workspaceDiagrams()).toBeNull()
    vi.stubGlobal('fetch', async () => new Response('<html>'))
    expect(await workspaceDiagrams()).toBeNull()
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await workspaceDiagrams()).toBeNull()
  })
})
