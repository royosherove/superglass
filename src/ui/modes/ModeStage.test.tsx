// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome, footLineFailed } from '../chrome/leanStands'
import { ModeStage } from './ModeStage'

/* The stage's corner in the distraction-free build: what the top bar holds that stays on screen while the mode has the bar away. */

const VIEW_COMMANDS = ['view.2d', 'view.3d']
let host: HTMLDivElement
let root: Root
let ran: string[] = []
const options = () => [...host.querySelectorAll('[role="radio"]')].map((option) => option.textContent)
const warning = () => host.querySelector('.chrome-keeping')

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ran = []
  registerCommands(VIEW_COMMANDS.map((id, at) => ({ id, title: id, group: 'View', keys: [String(at + 2)], run: () => void ran.push(id) })))
  useUI.setState({ showUI: true, buildOnly: false, viewMode: '2d' })
  useDoc.setState({ dirty: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ModeStage />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands(VIEW_COMMANDS)
  useUI.setState({ showUI: true, buildOnly: false })
  useDoc.setState({ dirty: false })
  window.history.replaceState(null, '', '/')
})

describe('the stage’s corner in the distraction-free build', () => {
  it('is not there while the mode is off: the top bar has the switch and the warning', () => {
    expect(host.textContent).toBe('')
  })

  it('has the 2D and 3D switch while the mode has the top bar away', () => {
    act(() => useUI.setState({ buildOnly: true }))
    expect(options()).toEqual(['2D', '3D'])
    expect(host.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toBe('2D')
  })

  it('is named for a screen reader by what it holds, not by the top bar, which is away', () => {
    act(() => useUI.setState({ buildOnly: true }))
    expect(host.querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe('View and saving')
  })

  it('switches the view through the view’s own command at a press', () => {
    act(() => useUI.setState({ buildOnly: true }))
    act(() => host.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1].click())
    expect(ran).toEqual(['view.3d'])
  })

  it('is not there while the interface is hidden in the mode: the stage is alone', () => {
    act(() => useUI.setState({ buildOnly: true, showUI: false }))
    expect(host.textContent).toBe('')
  })

  it('says nothing of where the drawing is kept while no work would be lost', () => {
    act(() => useUI.setState({ buildOnly: true }))
    expect(warning()).toBeNull()
  })

  it('carries the top bar’s warning for as long as work would be lost: a changed drawing that nothing keeps', () => {
    // A drawing opened from an example's link is kept nowhere (src/ui/chrome/useKeeping.ts reads the address).
    window.history.replaceState(null, '', '/?sample=tiny')
    act(() => useUI.setState({ buildOnly: true }))
    act(() => useDoc.setState({ dirty: true }))
    expect(warning()?.getAttribute('data-tone')).toBe('risk')
    expect(warning()?.textContent).toBe('Not kept: save to a file')
    act(() => useDoc.setState({ dirty: false }))
    expect(warning()).toBeNull()
  })
})

/*
 * The simple UI (UI-v2): its foot line stays in the mode and holds "3D" and the warning itself, so the corner
 * on the drawing is not drawn while that line stands. Each case ends with the classic UI in use and no folder come.
 */
describe('the stage’s corner and the foot line of the simple UI', () => {
  afterEach(() => {
    act(() => {
      startShell(null)
      asWhereNoFolderCame()
    })
  })

  it('is not drawn while the foot line stands, though the mode has the top bar away and work would be lost; it is drawn again the moment that line fails', () => {
    window.history.replaceState(null, '', '/?sample=tiny')
    act(() => {
      useUI.setState({ buildOnly: true })
      useDoc.setState({ dirty: true })
    })
    expect(options()).toEqual(['2D', '3D'])
    act(() => {
      startShell('lean')
      folderHasCome()
    })
    expect([options(), warning(), host.textContent]).toEqual([[], null, ''])
    act(() => footLineFailed())
    expect(options()).toEqual(['2D', '3D'])
  })

  it('stands as before with no foot line: in the classic UI, and in the simple UI until its folder has come (a guard)', () => {
    act(() => {
      startShell('lean')
      useUI.setState({ buildOnly: true })
    })
    expect(options()).toEqual(['2D', '3D'])
    act(() => useUI.setState({ buildOnly: false }))
    expect(options()).toEqual([])
  })
})
