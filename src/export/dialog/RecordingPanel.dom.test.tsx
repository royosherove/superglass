// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Take } from '../../record/take'
import { useTake } from '../../record/takeSession'
import { stillTake, yard } from '../../record/takeWrittenTestkit'
import type { RecordingOnWindow } from './hooks'
import { RecordingPanel } from './RecordingPanel'
import { GRID_SHOWS, POINTER_SHOWS, useRecordingEntry } from './recordingEntry'
import { useExportSettings } from './settings'

/** The panel The recording as the Export window draws it: the tick Pointer under the sizes, and the tick Grid under it. */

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
/** The tick of this name, as its field names it; null where none stands. */
const tick = (name = 'Pointer') => [...host.querySelectorAll<HTMLInputElement>('input[role="switch"]')].find((input) => document.getElementById(input.getAttribute('aria-labelledby') ?? '')?.textContent === name) ?? null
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

describe('the tick Grid of The recording', () => {
  /** The yard with its grid hidden: no film of a take on it can show one. */
  const bare = { ...yard(), settings: { ...yard().settings, showGrid: false } }
  const grid = () => tick('Grid')

  it('stands under the tick Pointer for a take whose drawing showed its grid: off, named Grid, with what it draws', () => {
    draw(POINTED)
    expect([tick()?.checked, grid()?.checked]).toEqual([false, false])
    expect(host.textContent).toContain(GRID_SHOWS)
    expect(labels().join(' | ')).toMatch(/Size.*Pointer.*Grid/)
    expect(tick() && grid() && (tick() as Node).compareDocumentPosition(grid() as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('is turned by a press, for this window, and turns no other tick', () => {
    draw(POINTED)
    act(() => grid()?.click())
    expect([grid()?.checked, tick()?.checked, useRecordingEntry.getState().canvasTools, useRecordingEntry.getState().pointer, useExportSettings.getState().recording.canvasTools]).toEqual([true, false, true, null, undefined])
  })

  it('stands as the last film was saved', () => {
    act(() => useExportSettings.getState().keepRecording({ kind: 'gif', size: 'recorded', canvasTools: true }))
    draw(POINTED)
    expect([grid()?.checked, tick()?.checked]).toEqual([true, false])
  })

  it('stands alone for a take whose drawing showed its grid and that holds no pointer', () => {
    draw(stillTake())
    expect([grid()?.checked, tick()]).toEqual([false, null])
  })

  it('is not offered for a take whose drawing never showed its grid, with a pointer or without', () => {
    draw({ ...POINTED, drawing: bare })
    expect([grid(), tick()?.checked, host.textContent?.includes('Grid')]).toEqual([null, false, false])
    draw(stillTake(bare))
    expect([grid(), tick()]).toEqual([null, null])
    expect(host.querySelector('[aria-label="Size"]')).not.toBeNull()
  })

  it('reads the states of a take when the panel is first drawn and none when it is drawn again', () => {
    let read = 0
    const states = Array.from({ length: 300 }, (_, index) => ({
      ms: index + 1,
      get is() {
        read += 1
        return bare
      },
    }))
    const take: Take = { ...stillTake(bare), states }
    draw(take)
    expect([grid(), read]).toEqual([null, 300])
    draw(take)
    act(() => useRecordingEntry.getState().setSize('fullHd'))
    expect(read).toBe(300)
  })
})

describe('the tick of the tools of the canvas for a recording that holds a selected shape', () => {
  const bare = { ...yard(), settings: { ...yard().settings, showGrid: false } }
  const selected = [{ ms: 100, is: { nodeIds: ['silo'], edgeIds: [] } }]

  it.each([
    ['Handles', 'Draws the highlight and handles of what you selected.', { ...stillTake(bare), selection: selected }],
    ['Handles and grid', 'Draws the grid, and the highlight and handles of what you selected.', { ...stillTake(), selection: selected }],
  ])('is named %s and says what the film draws: one tick, off, in the place of the tick Grid', (word, hint, take) => {
    draw({ ...POINTED, ...take })
    expect([tick()?.checked, tick(word)?.checked, tick('Grid')]).toEqual([false, false, null])
    expect(host.textContent).toContain(hint)
    expect(host.textContent).not.toContain(GRID_SHOWS)
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(2)
    expect(labels().filter(Boolean)).toEqual(['Size', 'Pointer', word])
  })

  it('is turned by a press and is on where the browser kept the tick Grid on', () => {
    draw({ ...stillTake(bare), selection: selected })
    act(() => tick('Handles')?.click())
    expect([tick('Handles')?.checked, useRecordingEntry.getState().canvasTools]).toEqual([true, true])
    act(() => useRecordingEntry.getState().rest())
    act(() => useExportSettings.getState().keepRecording({ kind: 'mp4', size: 'recorded', canvasTools: true }))
    draw({ ...stillTake(), selection: selected })
    expect(tick('Handles and grid')?.checked).toBe(true)
  })

  const chute = [{ ms: 100, is: { nodeIds: [], edgeIds: ['chute'] } }]

  it.each([
    ['Handles', 'a drawing that never showed its grid', { ...stillTake(bare), selection: chute }],
    ['Handles and grid', 'a drawing that showed its grid', { ...stillTake(), selection: chute }],
  ])('is offered as %s, off, for a recording that holds connectors alone on %s', (word, _, take) => {
    draw(take)
    expect([tick(word)?.checked, tick('Grid')]).toEqual([false, null])
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(1)
  })

  const onSilo = [{ ms: 100, is: { nodeId: 'silo', edgeId: null, loopId: null } }]

  it.each([
    ['Handles', 'Draws the highlight and handles of what you pointed at or selected.', { ...stillTake(bare), hover: onSilo }],
    ['Handles', 'Draws the highlight and handles of what you pointed at or selected.', { ...stillTake(bare), hover: onSilo, selection: selected }],
    ['Handles and grid', 'Draws the grid, and highlights what you pointed at or selected.', { ...stillTake(), hover: onSilo }],
  ])('is offered as %s, off, with the hint that names what was pointed at, for a recording that holds a shape that was under the pointer', (word, hint, take) => {
    draw(take)
    expect([tick(word)?.checked, tick('Grid')]).toEqual([false, null])
    expect(host.textContent).toContain(hint)
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(1)
  })

  const in3d = { flat: false, projection: 'perspective' } as const

  it.each([
    ['View cube', 'Draws the view cube where the recording showed it.', { ...stillTake(bare), look: in3d }],
    ['View cube', 'Draws the view cube where the recording showed it.', { ...stillTake(bare), looks: [{ ms: 200, is: in3d }] }],
    ['Grid', 'Draws the grid and view cube where the recording showed them.', { ...stillTake(), look: in3d }],
    ['Handles', 'Draws the view cube and handles of what you pointed at or selected.', { ...stillTake(bare), look: in3d, selection: selected }],
    ['Handles', 'Draws the view cube and handles of what you pointed at or selected.', { ...stillTake(bare), look: in3d, hover: onSilo }],
    ['Handles and grid', 'Draws the grid, the view cube and what you pointed at or selected.', { ...stillTake(), look: in3d, hover: onSilo }],
  ])('is offered as %s, off, with the hint that names the view cube, for a recording that stood in the 3D view', (word, hint, take) => {
    draw(take)
    expect(tick(word)?.checked).toBe(false)
    expect(host.textContent).toContain(hint)
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(1)
  })

  it('is not offered for a recording in the flat view that holds nothing selected or pointed at, on a drawing that never showed its grid', () => {
    draw(stillTake(bare))
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(0)
  })

  it('is not offered for a recording whose hover holds only that the pointer left, on a drawing that never showed its grid', () => {
    draw({ ...stillTake(bare), hover: [{ ms: 100, is: { nodeId: null, edgeId: null, loopId: null } }] })
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(0)
  })

  it('is not offered for a recording that holds only that a selection was let go, on a drawing that never showed its grid', () => {
    draw({ ...stillTake(bare), selection: [{ ms: 100, is: { nodeIds: [], edgeIds: [] } }] })
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(0)
  })
})
