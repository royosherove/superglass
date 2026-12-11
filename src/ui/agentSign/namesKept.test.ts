import { afterEach, describe, expect, it, vi } from 'vitest'
import { readWorkspaceNames, useWorkspaceNames } from '../linkedDiagram/workspaceNames'

/*
 * The page's list of the workspace's diagrams when it is read again and no list comes. The sign of an agent at
 * work reads it again on the server's word, so one bad answer must not take the names that the page shows.
 * The server is a stand-in: no request is made.
 */

const LIST = { diagrams: [{ id: 'shop', name: 'shop architecture' }] }
const serverAnswers = (answer: () => Promise<Response>): void => {
  vi.stubGlobal('fetch', answer)
}
const held = () => useWorkspaceNames.getState().names

afterEach(() => {
  vi.unstubAllGlobals()
  useWorkspaceNames.setState({ names: undefined })
})

describe('the workspace’s list of diagrams, read again', () => {
  it('a server that refuses, answers with no list or does not answer leaves the list that the page held, and gives null to who asked', async () => {
    const noList = [async () => new Response('{}', { status: 500 }), async () => new Response('"diagrams"'), async () => Promise.reject(new TypeError('Failed to fetch'))]
    for (const answer of noList) {
      serverAnswers(async () => new Response(JSON.stringify(LIST)))
      await readWorkspaceNames()
      serverAnswers(answer)
      expect([await readWorkspaceNames(), [...(held() ?? [])]]).toEqual([null, [['shop', 'shop architecture']]])
    }
  })

  it('a list that comes takes the place of the one before, and a page that held none holds null after a refusal', async () => {
    serverAnswers(async () => new Response('{}', { status: 500 }))
    await readWorkspaceNames()
    expect(held()).toBeNull()
    serverAnswers(async () => new Response(JSON.stringify(LIST)))
    await readWorkspaceNames()
    serverAnswers(async () => new Response(JSON.stringify({ diagrams: [{ id: 'bills', name: 'billing' }] })))
    await readWorkspaceNames()
    expect([...(held() ?? [])]).toEqual([['bills', 'billing']])
  })
})
