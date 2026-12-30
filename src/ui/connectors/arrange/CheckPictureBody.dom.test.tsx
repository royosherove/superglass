// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../../api/ops'
import { runCommand } from '../../../commands/registry'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { bicycleShop } from './bicycleShopTestkit'
import { FIX_COMMAND } from './checkCommands'
import CheckPictureBody from './CheckPictureBody'
import { FIX_TITLE } from './foundSaid'

vi.mock('../../../commands/registry', async (real) => ({ ...(await real<typeof import('../../../commands/registry')>()), runCommand: vi.fn(() => true) }))

let host: HTMLDivElement
let root: Root
const rows = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.check-picture__row')]
const fixButton = (): HTMLButtonElement | undefined => [...document.querySelectorAll('button')].find((one) => one.textContent === FIX_TITLE)
const open = (drawing: ArchDocument): void => {
  useDoc.getState().setDocument(drawing)
  useUI.getState().openDialog('checkPicture')
  act(() => root.render(<CheckPictureBody />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.mocked(runCommand).mockClear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.setState({ dialog: null, toasts: [] })
})

describe('the window of Check the picture', () => {
  it('lists what was found, counts it and has the first row in hand', () => {
    open({ ...bicycleShop(), id: 'listed' })
    expect(rows()).toHaveLength(6)
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('6 things to look at')
    expect(document.activeElement).toBe(rows()[0])
  })

  it('goes from row to row by the arrows, and a press closes it and goes to the row', () => {
    open({ ...bicycleShop(), id: 'walked' })
    act(() => void rows()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(rows()[1])
    const sentence = rows()[1].textContent
    act(() => rows()[1].click())
    expect(useUI.getState().dialog).toBeNull()
    expect(useUI.getState().toasts.at(-1)?.message).toBe(`2 of 6: ${sentence}`)
  })

  it('offers the fix where a line or a layer can be mended, and only there', () => {
    open({ ...bicycleShop(), id: 'offered' })
    act(() => fixButton()?.click())
    expect([useUI.getState().dialog, vi.mocked(runCommand).mock.calls]).toEqual([null, [[FIX_COMMAND]]])
    act(() => root.unmount())
    root = createRoot(host)
    open(applyOps(bicycleShop(), [{ op: 'fix' }]).doc)
    expect([rows().length, fixButton()]).toEqual([3, undefined])
  })
})
