// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Take } from '../../record/take'
import { useTake } from '../../record/takeSession'
import { stillTake } from '../../record/takeWrittenTestkit'
import type { RecordingOnWindow } from './hooks'
import { RecordingPanel } from './RecordingPanel'
import { POINTER_SHOWS, useRecordingEntry } from './recordingEntry'
import { useExportSettings } from './settings'

/** The panel The recording as the Export window draws it: the tick Pointer under the sizes. */

let host: HTMLDivElement
let root: Root
const ON_WINDOW: RecordingOnWindow = { inHand: true, drawing: 'Yard', choice: { kind: 'mp4', size: 'recorded' }, said: '1 s, 1280 × 720, 30 frames a second', rests: undefined }
/** A take in which a hand moved the pointer over the canvas. */
const POINTED: Take = { ...stillTake(), pointer: [{ ms: 100, is: { x: 0.5, y: 0.5, down: false } }] }

function draw(take: Take | null): void {
  act(() => {
    useTake.setState({ phase: take ? 'taken' : 'idle', take })
    root.render(<RecordingPanel recording={ON_WINDOW} error={null} />)
  })
}
const tick = () => host.querySelector<HTMLInputElement>('input[role="switch"]')
const labels = () => [...host.querySelectorAll('label, .k-field__label')].map((label) => label.textContent)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  act(() => {
    useTake.setState({ phase: 'idle', take: null })
    useRecordingEntry.getState().rest()
    useExportSettings.setState({ recording: { kind: 'mp4', size: 'recorded' } })
  })
})

describe('the tick Pointer of The recording', () => {
  it('stands under the sizes for a take that holds where the pointer went: off, named Pointer, with what it draws', () => {
    draw(POINTED)
    expect(tick()?.checked).toBe(false)
    expect(host.textContent).toContain(POINTER_SHOWS)
    expect(labels().join(' | ')).toMatch(/Size.*Pointer/)
    // After the sizes in the order of the page: the tick follows the last size.
    const sizes = host.querySelector('[aria-label="Size"]')
    expect(sizes && tick() && sizes.compareDocumentPosition(tick() as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('is turned by a press, for this window', () => {
    draw(POINTED)
    act(() => tick()?.click())
    expect([tick()?.checked, useRecordingEntry.getState().pointer, useExportSettings.getState().recording.pointer]).toEqual([true, true, undefined])
  })

  it('stands as the last film was saved', () => {
    act(() => useExportSettings.getState().keepRecording({ kind: 'gif', size: 'recorded', pointer: true }))
    draw(POINTED)
    expect(tick()?.checked).toBe(true)
  })

  it.each([
    ['a take of before the pointer was noted', stillTake()],
    ['a take in which no hand moved, as one that a program records on a tab that nobody touches', { ...stillTake(), pointer: [] }],
  ])('is not offered for %s', (_, take) => {
    draw(take)
    expect([tick(), host.textContent?.includes('Pointer')]).toEqual([null, false])
    expect(host.querySelector('[aria-label="Size"]')).not.toBeNull()
  })
})
