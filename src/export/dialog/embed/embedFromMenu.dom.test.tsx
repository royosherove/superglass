// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { resetApp } from '../../../commands/defs/testkit'
import { getCommand } from '../../../commands/registry'
import { buildContextMenu } from '../../../scene/overlay/contextMenu'
import { useUI } from '../../../store/uiStore'
import type { MenuActionItem } from '../../../ui/kit/Menu'
import { ExportDialog } from '../../ExportDialog'
import { EMBED_WORDS } from './embedWords'

/** The way to the row Embed in HTML from a right click on an empty place of the drawing. */

let host: HTMLDivElement
let root: Root

beforeAll(() => registerAllCommands())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ExportDialog />))
})

afterEach(() => {
  act(() => useUI.setState({ dialog: null }))
  act(() => root.unmount())
  host.remove()
})

describe('the menu of a right click on an empty place of the drawing', () => {
  it('ends with the row of the command that opens the Export window, and the window lists Embed in HTML', () => {
    const rows = buildContextMenu({ type: 'empty' }, { x: 400, y: 300 }).filter((row): row is MenuActionItem => 'onSelect' in row)
    const last = rows.at(-1)!
    expect([last.id, last.label]).toEqual(['file.export', getCommand('file.export')!.title])
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    act(() => last.onSelect!())
    const listed = [...document.querySelectorAll<HTMLElement>('[role="dialog"] [role="option"]')].map((row) => row.textContent)
    expect(listed.filter((text) => text.startsWith(EMBED_WORDS.row))).toHaveLength(1)
  })
})
