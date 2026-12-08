// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TOOL_LINE_STOPPED } from '../../factory/words/leanLines'
import { chooseShell, startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome, toolLineFailed } from '../chrome/leanStands'
import { startToolLineFault } from './toolLineFault'

/*
 * What is said of a tool line that failed (./toolLineFault.ts), by the real veto and the interface's real
 * store. That the line is taken out of the window is ./ToolLine.test.tsx's.
 */

const said = () => useUI.getState().toasts.map(({ message, tone }) => [message, tone])

beforeEach(() => {
  localStorage.clear()
  useUI.setState({ showUI: true, buildOnly: false, dialog: null, toasts: [] })
})

afterEach(() => {
  startShell(null)
  asWhereNoFolderCame()
  useUI.setState({ toasts: [] })
})

describe('a tool line that failed', () => {
  it('is said once, as an error, the moment its veto is laid: nothing is said while the line stands, nor again when something else of the simple UI turns; a fault after the interface was chosen anew is said again', () => {
    startToolLineFault()
    folderHasCome()
    chooseShell('lean')
    expect(said()).toEqual([])
    toolLineFailed()
    toolLineFailed()
    useUI.setState({ buildOnly: true })
    expect(said()).toEqual([[TOOL_LINE_STOPPED, 'error']])
    useUI.setState({ buildOnly: false, toasts: [] })
    chooseShell('full')
    chooseShell('lean')
    expect(said()).toEqual([])
    toolLineFailed()
    expect(said()).toEqual([[TOOL_LINE_STOPPED, 'error']])
  })
})
