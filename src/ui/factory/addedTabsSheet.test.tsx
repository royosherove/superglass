// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { addedTabsSheet } from './addedTabsSheet'
import { add, drawStrip, FIVE, onTheShell, row, words } from './addedViewsTesting'

/*
 * When the tab of an added view is first drawn (./addedTabsSheet.ts): the strip's rules for added tabs
 * (./addedTabs.css) are asked for with the first added view and not before, so that a person who adds nothing
 * downloads none of them, and no added tab is drawn until they are there: without them every added tab stands
 * with its word and all forty are drawn, wider than the window.
 */

/** The rules as this file's page gets them: how often they were asked for, when first, and the moment they arrive. */
const sheet = vi.hoisted(() => {
  let ask: () => void = () => {}
  let arrive: () => void = () => {}
  const wasAsked = new Promise<void>((resolve) => (ask = resolve))
  const held = new Promise<void>((resolve) => (arrive = resolve))
  return { asked: 0, wasAsked, held, ask: () => ask(), arrive: () => arrive() }
})

vi.mock('./addedTabs.css', async () => {
  sheet.asked += 1
  sheet.ask()
  await sheet.held
  return {}
})
vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({
  startNewDocument: vi.fn(),
  openFromFile: vi.fn(async () => {}),
  saveToFile: vi.fn(),
  saveRunToFile: vi.fn(async () => true),
}))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false), onStageClick: vi.fn(() => () => {}) }))

onTheShell({ rulesThere: false })

describe('the added tabs’ rules', () => {
  it('are not asked for while nothing is added', async () => {
    drawStrip()
    // A request would be on its way within a moment of the strip being drawn: none comes.
    const quiet = new Promise<string>((resolve) => setTimeout(() => resolve('not asked'), 150))
    await expect(Promise.race([sheet.wasAsked.then(() => 'asked'), quiet])).resolves.toBe('not asked')
    expect(words()).toEqual(FIVE)
  })

  it('are asked for with the first added view, and its tab is not drawn until they are there', async () => {
    drawStrip()
    act(() => void add(row('x-look', 'Look')))
    await sheet.wasAsked
    expect(words()).toEqual(FIVE)
    await act(async () => {
      sheet.arrive()
      await addedTabsSheet()
    })
    expect(words()).toEqual([...FIVE, 'Look'])
  })

  it('are asked for once in a page: with them there a view’s tab is drawn the moment it is added', async () => {
    sheet.arrive()
    await addedTabsSheet()
    drawStrip()
    act(() => {
      add(row('x-look', 'Look'))
      add(row('x-tokens', 'Tokens'))
    })
    expect(words()).toEqual([...FIVE, 'Look', 'Tokens'])
    expect(sheet.asked).toBe(1)
  })

  it('answer that they did not come, and throw nothing, where the request fails', async () => {
    // A page of its own: the loader as it is before anything was asked, and a request that fails.
    vi.resetModules()
    vi.doMock('./addedTabs.css', () => {
      throw new Error('The request failed')
    })
    const page = await import('./addedTabsSheet')
    await expect(page.addedTabsSheet()).resolves.toBe(false)
    vi.doUnmock('./addedTabs.css')
  })
})
