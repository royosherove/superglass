import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../store/uiStore'
import { enteredView, startViewLifecycle } from '../ui/factory/lifecycle'
import { factoryViewParts } from '../ui/factory/slots'
import { loadFactoryViews } from './factoryViews'
import { waitForCard } from '../ui/factory/viewsTestkit'

// `needsCard` has left the table of views: the fifth view is in the first paint, as the
// four are. This file holds a view that waits for its card and whose
// folder fails to load (Build opens in its place), so it makes the view wait itself.
waitForCard('bottleneck')

/*
 * The loader of the views' folders, and what it tells the shell when a folder has ended loading
 * (ai-factory-toc.md, T9.8, item 4): a view that is offered only once it has a card is never the open view,
 * also when its folder fails to load. The five folders are stood in for: four that load and register nothing,
 * and the fifth view's, which fails.
 */
vi.mock('../ui/factory/build/index.ts', () => ({}))
vi.mock('../ui/factory/story/index.ts', () => ({}))
vi.mock('../ui/factory/simulate/index.ts', () => ({}))
vi.mock('../ui/factory/observe/index.ts', () => ({}))
vi.mock('../ui/factory/bottleneck/index.ts', () => {
  throw new Error('The folder did not arrive')
})

let stop: () => void = () => {}

beforeEach(async () => {
  // Asked for by the address, or kept by this browser from a visit to the view.
  useUI.setState({ appMode: 'factory', factoryView: 'bottleneck' })
  stop = startViewLifecycle()
  // The first look comes after the modules of the app have loaded.
  await Promise.resolve()
})

afterEach(() => {
  stop()
  stop = () => {}
  vi.restoreAllMocks()
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
})

describe('loading the views’ folders', () => {
  it('reports the folder that fails to load, and the fifth view gives way to Build when it was the one asked for', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    // Its folder is on its way: it has not said yet, like any view.
    expect(useUI.getState().factoryView).toBe('bottleneck')
    expect(enteredView()).toBe('bottleneck')
    loadFactoryViews()
    await vi.waitFor(() => expect(useUI.getState().factoryView).toBe('build'), { timeout: 20_000 })
    expect(enteredView()).toBe('build')
    expect(said.mock.calls.map((call) => call[0])).toEqual(['The AI factory view in ../ui/factory/bottleneck/index.ts could not be loaded.'])
    expect(factoryViewParts('bottleneck')).toEqual({})
    // Whoever asks afterwards gets Build as well.
    useUI.getState().setFactoryView('bottleneck')
    expect(useUI.getState().factoryView).toBe('build')
    // One of the four whose folder registered nothing stays open, with nothing in its places.
    useUI.getState().setFactoryView('observe')
    expect(useUI.getState().factoryView).toBe('observe')
    expect(enteredView()).toBe('observe')
  })
})
