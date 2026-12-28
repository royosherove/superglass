// @vitest-environment jsdom
import { beforeAll, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { runCommand } from '../registry'
import { CANVAS_GRADIENT_COMMAND } from './canvasGradientWords'
import { registerAllCommands } from './index'
import { resetApp } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
vi.mock('../../model/backgroundOf', async (original) => ({ ...(await original<typeof import('../../model/backgroundOf')>()), backgroundOf: () => '#7a1fa2' }))

beforeAll(() => registerAllCommands())

it('a gradient of the canvas starts at the background of the document and gives it back when it is taken off, whatever the stage shows', () => {
  const quarry = createDocument('Quarry')
  quarry.settings.background = '#D9C3A5'
  resetApp(quarry)
  const before = serializeDocument(useDoc.getState().doc)
  runCommand(CANVAS_GRADIENT_COMMAND)
  expect(useDoc.getState().doc.settings.backgroundFrom).toBe('#D9C3A5')
  runCommand(CANVAS_GRADIENT_COMMAND)
  expect(serializeDocument(useDoc.getState().doc)).toBe(before)
})
