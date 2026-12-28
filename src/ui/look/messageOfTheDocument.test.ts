// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { createDocument } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import { layDrawingLook } from './drawingLook'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
// The stage shows one colour before and after every press.
vi.mock('../../model/backgroundOf', async (original) => ({ ...(await original<typeof import('../../model/backgroundOf')>()), backgroundOf: () => '#7a1fa2' }))

const said = () => useUI.getState().toasts.at(-1)?.message

beforeEach(() => {
  const mill = createDocument('Mill')
  mill.settings.background = '#d9c3a5'
  resetApp(mill)
})

it('the message of a look says that the canvas of the document changed, and that it is back, whatever the stage shows', () => {
  layDrawingLook('dark')
  expect(said()).toContain('The canvas changed.')
  layDrawingLook('none')
  expect(said()).toContain('The canvas is back.')
})
