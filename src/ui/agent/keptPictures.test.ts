// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentApi } from '../../remote/agent'
import type { KeptPicture } from '../../remote/agent'
import { agent } from './agent'
import { beginTurn, chatForgotten, emptyChat, turnAccepted } from './chat'
import { createKeptPictures, keptPictures, messageKey, NOT_SHOWN } from './keptPictures'
import { picturesLoadAs } from './testing/loadedPictures'

/** The pictures of messages that the page asks the server for: how long an answer is held, and when it is let go. */

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
/** The first 24 bytes of a PNG whose head says this size: its signature and the beginning of its first chunk. */
function pngThatSays(width: number, height: number): Uint8Array {
  const head = new Uint8Array(24)
  head.set([...PNG, 0, 0, 0, 13, ...[...'IHDR'].map((letter) => letter.charCodeAt(0))])
  const sizes = new DataView(head.buffer)
  sizes.setUint32(16, width)
  sizes.setUint32(20, height)
  return head
}
/** What is on its way has arrived. */
const arrived = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

afterEach(() => {
  agent.store.setState({ chats: {} })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the pictures the page holds of a message', () => {
  it('an answer for a message that was let go and asked for again lets go of the addresses an earlier answer made', async () => {
    const answers: Array<(kept: KeptPicture[]) => void> = []
    const made: string[] = []
    const revoked: string[] = []
    const kept = createKeptPictures(
      { pictures: () => new Promise((resolve) => answers.push(resolve)) },
      { createObjectURL: () => `blob:${made.push('') }`, revokeObjectURL: (address) => void revoked.push(address) },
      async () => ({ width: 1, height: 1 }),
    )
    kept.show('c1', '1')
    kept.dropChat('c1')
    kept.show('c1', '1')
    for (const answer of answers) answer([{ n: 1, bytes: PNG }])
    await arrived()
    expect(kept.store.getState().shown[messageKey('c1', '1')]).toEqual(['blob:2'])
    expect(revoked).toEqual(['blob:1'])
  })

  it.each([
    ['says more px than this page draws', { width: 16_383, height: 16_383 }],
    ['is not loaded by the browser', null],
  ])('a picture that, loaded off the page, %s gets no address, whatever its first bytes say: it is here and is not shown, which is not "gone"', async (_what, size) => {
    const revoked: string[] = []
    const kept = createKeptPictures({ pictures: async () => [{ n: 1, bytes: PNG }, { n: 2, bytes: null }] }, { createObjectURL: () => 'blob:made', revokeObjectURL: (address) => void revoked.push(address) }, async () => size)
    kept.show('c1', '1')
    await arrived()
    expect(kept.store.getState().shown[messageKey('c1', '1')]).toEqual([NOT_SHOWN, null])
    expect(revoked).toEqual(['blob:made'])
  })

  it.each([
    ['a JPEG whose first bytes say no size', Uint8Array.from([0xff, 0xd8, 0xff, 0xfe, 0, 2, 0x41, 0x42])],
    ['a picture whose first bytes say more px than this page draws', pngThatSays(16_383, 16_383)],
  ])('%s gets no address and the browser is asked nothing of it: it is here and is not shown, and the picture after it is', async (_what, bytes) => {
    const made: string[] = []
    const sizeOf = vi.fn(async () => ({ width: 1, height: 1 }))
    const kept = createKeptPictures({ pictures: async () => [{ n: 1, bytes }, { n: 2, bytes: PNG }] }, { createObjectURL: () => `blob:${made.push('')}`, revokeObjectURL: () => undefined }, sizeOf)
    kept.show('c1', '1')
    await arrived()
    expect(kept.store.getState().shown[messageKey('c1', '1')]).toEqual([NOT_SHOWN, 'blob:1'])
    expect(sizeOf).toHaveBeenCalledTimes(1)
  })

  it('the pictures of one message together are held to the one bound: by their places, one that would take the row over it is not shown', async () => {
    const made: string[] = []
    const revoked: string[] = []
    // Three of 50 million px each: two are within 120 million together, the third is not.
    const kept = createKeptPictures(
      { pictures: async () => [1, 2, 3].map((n) => ({ n, bytes: PNG })) },
      { createObjectURL: () => `blob:${made.push('')}`, revokeObjectURL: (address) => void revoked.push(address) },
      async () => ({ width: 10_000, height: 5_000 }),
    )
    kept.show('c1', '1')
    await arrived()
    expect(kept.store.getState().shown[messageKey('c1', '1')]).toEqual(['blob:1', 'blob:2', NOT_SHOWN])
    expect(revoked).toEqual(['blob:3'])
  })

  it('a picture counts in its row for the larger of two words, the browser\'s and its own head\'s: three whose heads say more than the browser does are held by what their heads say', async () => {
    const made: string[] = []
    const revoked: string[] = []
    // Each head says 50 million px, by which the server took the picture; the browser, as for a picture that states a density, says 5,000 px.
    const kept = createKeptPictures(
      { pictures: async () => [1, 2, 3].map((n) => ({ n, bytes: pngThatSays(10_000, 5_000) })) },
      { createObjectURL: () => `blob:${made.push('')}`, revokeObjectURL: (address) => void revoked.push(address) },
      async () => ({ width: 100, height: 50 }),
    )
    kept.show('c1', '1')
    await arrived()
    expect(kept.store.getState().shown[messageKey('c1', '1')]).toEqual(['blob:1', 'blob:2', NOT_SHOWN])
    expect(revoked).toEqual(['blob:3'])
  })

  it('a chat that is left while its pictures say their sizes holds nothing: the addresses made for it are given back', async () => {
    const sizes: Array<(size: { width: number; height: number }) => void> = []
    const revoked: string[] = []
    const kept = createKeptPictures({ pictures: async () => [{ n: 1, bytes: PNG }] }, { createObjectURL: () => 'blob:made', revokeObjectURL: (address) => void revoked.push(address) }, () => new Promise((resolve) => sizes.push(resolve)))
    kept.show('c1', '1')
    await arrived()
    kept.dropChat('c1')
    for (const size of sizes) size({ width: 1, height: 1 })
    await arrived()
    expect([sizes.length, kept.store.getState().shown[messageKey('c1', '1')], revoked]).toEqual([1, undefined, ['blob:made']])
  })

  it('a chat whose turns lost their names lets its pictures go: a later message that is given an old name is asked for anew', async () => {
    picturesLoadAs()
    const asked = vi.spyOn(agentApi, 'pictures').mockResolvedValue([{ n: 1, bytes: PNG }])
    URL.createObjectURL = vi.fn(() => 'blob:of-the-first')
    URL.revokeObjectURL = vi.fn()
    const begun = beginTurn(emptyChat('c9', 'checkout'), 'Build this', 500, 'Claude Code', null, null, [{ type: 'image/png', bytes: 8 }])
    const chat = turnAccepted(begun, begun.turns[0].key, '1')
    agent.store.setState({ chats: { checkout: chat } })
    keptPictures.show('c9', '1')
    await arrived()
    expect(keptPictures.store.getState().shown[messageKey('c9', '1')]).toEqual(['blob:of-the-first'])

    // The server knows nothing of the chat any more, and will give the name "1" to the next message.
    agent.store.setState({ chats: { checkout: chatForgotten(chat, 'The server has no such chat.') } })
    expect(keptPictures.store.getState().shown[messageKey('c9', '1')]).toBeUndefined()
    keptPictures.show('c9', '1')
    await arrived()
    expect(asked).toHaveBeenCalledTimes(2)
  })
})
