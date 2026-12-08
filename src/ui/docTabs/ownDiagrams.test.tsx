// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pasteText } from '../../commands/clipboard'
import { fileCommands } from '../../commands/defs/file'
import { splitDefs } from '../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { serializeDocument } from '../../model/validate'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { keepRecent } from '../../persistence/recent'
import { recentRows } from '../../persistence/recentList'
import { diagram } from '../../persistence/testing/app'
import { takeChosenFiles } from '../../scene/overlay/FileDrop'
import { useUI } from '../../store/uiStore'
import { AllRecentDialog } from '../recentAll/AllRecentDialog'
import { freshPage, open, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

const recentCommands = fileCommands().filter((command) => command.id.startsWith('file.recent.'))

/** Puts a diagram called `name` on the list of recent diagrams, as one that was open earlier. */
const listed = (name: string): void => void keepRecent(diagram(name), true)

const pressRowOfDialog = (name: string): void => {
  act(() => useUI.getState().openDialog('recentAll'))
  const rows = [...document.querySelectorAll<HTMLButtonElement>('[data-recent-all] [role="option"]')]
  act(() => rows.find((row) => row.textContent?.includes(name))?.click())
}

/** Each door by which a person opens a diagram of their own, on its real road. */
const DOORS: ReadonlyArray<[door: string, opens: (name: string) => unknown]> = [
  [
    'a row of File, Recent diagrams',
    (name) => {
      listed(name)
      runCommand(`file.recent.${recentRows().find((row) => row.name === name)?.slot}`)
    },
  ],
  [
    'a row of the dialog “All recent diagrams”',
    (name) => {
      listed(name)
      pressRowOfDialog(name)
    },
  ],
  ['a file dropped on the window', (name) => takeChosenFiles([new File([serializeDocument(diagram(name))], `${name}.superglass.json`, { type: 'application/json' })])],
  ['a diagram pasted as text', (name) => pasteText(serializeDocument(diagram(name)))],
]

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  freshPage()
  registerCommands(splitDefs(recentCommands))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<AllRecentDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.getState().openDialog(null)
  unregisterCommands(recentCommands.map((command) => command.id))
  shutdownPersistence()
})

describe.each(DOORS)('a diagram of a person’s own, by %s', (_door, opens) => {
  it('opens in a new tab beside the diagram in front, which stays as it was though it has no changes', async () => {
    open(diagram('Plan'))
    await opens('Mine')
    await vi.waitFor(() => expect(tabNames()).toEqual(['Plan', 'Mine*']))
  })

  it('takes the tab of a blank diagram, as the app opens with: no empty tab is left', async () => {
    startNewDocument()
    await opens('Mine')
    await vi.waitFor(() => expect(tabNames()).toEqual(['Mine*']))
  })
})
