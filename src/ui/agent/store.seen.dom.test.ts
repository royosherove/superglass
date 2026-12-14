// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { LOOK_AGAIN_MS, LOOK_LOST_MS } from './store'
import { setup } from './testing/fakeAgent'

/**
 * The chat that waits for its server's answer looks again only while the page is seen (./store.waits.test.ts).
 * Here it is told nothing of that by the test: it goes by the document's own word, as it does in the app.
 */

/** The document says that the page is seen, or hidden, and tells whoever listens. */
function see(seen: boolean): void {
  Object.defineProperty(document, 'visibilityState', { value: seen ? 'visible' : 'hidden', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

/** Lets what a look awaits come in. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve()
}

afterEach(() => {
  Reflect.deleteProperty(document, 'visibilityState')
})

describe('a chat that waits for its server, by the document\'s own word of whether the page is seen', () => {
  it('looks again while the page is seen, arms nothing in a hidden tab, looks at once when the tab is seen again, and hears the document no more once it has ended', async () => {
    const { agent, fake, time, state } = setup()
    fake.silent = true
    await agent.check()
    expect([state().service, fake.probes]).toEqual(['unanswered', 2])
    // Seen: the next look comes three seconds on.
    await time.advance(LOOK_LOST_MS)
    await settle()
    expect(fake.probes).toBe(3)
    // Hidden: the look that was armed is not made, and none after it.
    see(false)
    await time.advance(10 * LOOK_AGAIN_MS)
    await settle()
    expect(fake.probes).toBe(3)
    // Seen again: a look at once, and the server answers it.
    fake.silent = false
    see(true)
    await settle()
    expect([state().service, fake.probes]).toEqual(['ready', 4])

    // A chat that has ended is told nothing by the document.
    const ended = setup()
    ended.fake.silent = true
    await ended.agent.check()
    see(false)
    ended.agent.dispose()
    see(true)
    await settle()
    expect(ended.fake.probes).toBe(2)
  })
})
