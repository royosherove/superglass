// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { LAYER_TEXT_SIZE } from '../../model/textSize'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { enter, key, undoSteps } from '../factory/build/panel/testkit'
import { LAYER_TEXT_SIZE_PART, LAYER_TEXT_SIZE_PART_ID, LAYER_TEXT_SIZE_TITLE } from './LayerTextSizePart'
import { SettingsDialog } from './SettingsDialog'

/** The part "Text size on layer names" of Settings: a field at the end of its line that writes the drawing, and a small picture of a name under a sheet. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

const said = (): number | undefined => useDoc.getState().doc.settings.layerFontSize
const part = () => document.querySelector<HTMLElement>(`[data-settings-part="${LAYER_TEXT_SIZE_PART_ID}"]`)!
const field = () => part().querySelector<HTMLInputElement>('input')!

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas for the pictures of the other parts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  useDoc.getState().setDocument(createDocument('Drawing'))
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  takeOutOfPage(page)
  act(() => useDoc.getState().setDocument(createDocument()))
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Settings, "Text size on layer names"', () => {
  it('names its field by the heading, shows the usual size where the drawing says none, and draws a name under the sheet of a layer', () => {
    expect([field().getAttribute('aria-label'), field().value]).toEqual([LAYER_TEXT_SIZE_TITLE, String(LAYER_TEXT_SIZE)])
    expect(part().querySelector('svg text')!.getAttribute('font-size')).toBe(String(LAYER_TEXT_SIZE))
  })

  it('writes the drawing as one step of Undo, and the usual size typed takes the setting out again', () => {
    const steps = undoSteps()
    enter(field(), '32')
    expect([said(), undoSteps() - steps, LAYER_TEXT_SIZE_PART.closedSays!()]).toEqual([32, 1, [{ words: 'Text on layer names 32', usual: false }]])
    enter(field(), String(LAYER_TEXT_SIZE))
    expect('layerFontSize' in useDoc.getState().doc.settings).toBe(false)
    expect(LAYER_TEXT_SIZE_PART.closedSays!()).toEqual([{ words: `Text on layer names ${LAYER_TEXT_SIZE}`, usual: true }])
  })

  it('writes at each press of an arrow key', () => {
    act(() => field().focus())
    key(field(), 'ArrowUp')
    expect(said()).toBe(LAYER_TEXT_SIZE + 1)
  })
})
