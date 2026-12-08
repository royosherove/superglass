// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../store/docStore'
import { layerForNewShapes } from './context'
import { registerAllCommands } from './defs'
import { LONG_NAME, LONG_NAME_CUT, resetApp, toasts, ui } from './defs/testkit'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

describe('the active layer, asked for new shapes, where it has a long name', () => {
  const active = () => ui().activeLayerId

  it('is refused while it is hidden, by its first thirty-nine letters and the ellipsis', () => {
    useDoc.getState().updateLayer(active(), { name: LONG_NAME, visible: false })
    expect(layerForNewShapes()).toBeNull()
    expect(toasts().at(-1)).toMatch(new RegExp(`^${LONG_NAME_CUT} is hidden\\. Show it`))
  })

  it('is refused while it is locked, by its first thirty-nine letters and the ellipsis', () => {
    useDoc.getState().updateLayer(active(), { name: LONG_NAME, locked: true })
    expect(layerForNewShapes()).toBeNull()
    expect(toasts().at(-1)).toMatch(new RegExp(`^${LONG_NAME_CUT} is locked\\. Unlock it`))
  })
})
