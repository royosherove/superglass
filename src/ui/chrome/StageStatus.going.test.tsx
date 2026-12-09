// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { selectWhereTheyStand } from '../../commands/context'
import { resetApp } from '../../commands/defs/testkit'
import { useUI } from '../../store/uiStore'
import { StageStatus } from './StageStatus'

/*
 * What a screen reader hears after a going to a shape whose layer the zoom had faded (../find/go.ts): the status
 * region over the real stores and their keeper of the layer in hand (../../store/sync.ts). The fade's return is
 * played by hand, as the stage publishes it: the layers come back a frame apart.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<StageStatus />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const heard = (): string | null => host.querySelector('[data-testid="stage-status"]')?.textContent ?? null
/** A second passes: longer than the region waits for the changes of one action. */
const settle = (): void => act(() => void vi.advanceTimersByTime(1000))
const fade = (...layerIds: string[]): void => act(() => useUI.getState().setGhostLayers(layerIds))

it('after a going to a shape on a faded layer the line says the selection once: the layers that come back a frame apart add no sentence', () => {
  fade('top', 'mid')
  settle()
  // The going: the shape is selected and its layer is in hand while that layer is still faded.
  act(() => selectWhereTheyStand(['m']))
  settle()
  expect(heard()).toBe('Cache, rounded box, layer Mid, selected')
  // The camera's move gives the layers back, the other one first, and the region settles between the two.
  fade('mid')
  settle()
  fade()
  settle()
  expect(heard()).toBe('Cache, rounded box, layer Mid, selected')
})
