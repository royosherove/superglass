// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { MARK_RESTS } from '../../scene/stage/marked'
import { useUI } from '../../store/uiStore'
import MoveIntoBody from './MoveIntoBody'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * What the dialog "Move into" asks of a camera that a person placed (scene/stage/marked.ts, itself here): the
 * view its marks moved comes back when the dialog goes with nothing chosen, and stays where a shape was chosen.
 */

let host: HTMLDivElement
let root: Root
const keepView = vi.fn(() => true)
const giveViewBack = vi.fn(() => Promise.resolve())
const forgetKeptView = vi.fn()

function Mounted() {
  const open = useUI((s) => s.dialog === 'moveInto')
  return open ? <MoveIntoBody /> : null
}

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {}
  registerAllCommands()
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  resetApp(ticketToPullRequest('classic'))
  // No rig is mounted, so the framing is nobody's automatic one: a view a person placed.
  bridge.camera = { fit: vi.fn(), keepView, giveViewBack, forgetKeptView } as unknown as CameraApi
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  select(['n_pull_request'])
  act(() => useUI.getState().openDialog('moveInto'))
  act(() => root.render(<Mounted />))
  // The mark rests on the first row's shape.
  act(() => void vi.advanceTimersByTime(MARK_RESTS))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  bridge.camera = null
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('the view a person placed, in the dialog “Move into”', () => {
  it('is kept when the mark has rested and comes back when the dialog is closed with nothing chosen', () => {
    expect(keepView).toHaveBeenCalledTimes(1)
    act(() => useUI.getState().openDialog(null))
    expect(giveViewBack).toHaveBeenCalledTimes(1)
    expect(forgetKeptView).not.toHaveBeenCalled()
  })

  it('stays where the mark brought it when Enter moves the shape in', () => {
    const field = document.querySelector<HTMLInputElement>('[data-move-into] input')!
    act(() => void field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(useUI.getState().dialog).toBeNull()
    expect(forgetKeptView).toHaveBeenCalledTimes(1)
    expect(giveViewBack).not.toHaveBeenCalled()
  })
})
