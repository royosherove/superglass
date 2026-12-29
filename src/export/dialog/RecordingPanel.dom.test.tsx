// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import type { Take } from '../../record/take'
import { useTake } from '../../record/takeSession'
import { REST, stillTake, yard } from '../../record/takeWrittenTestkit'
import { VIDEO_SHOWS, videoHolds } from '../../ui/record/recordWords'
import type { RecordingOnWindow } from './hooks'
import { RecordingPanel } from './RecordingPanel'
import { GRID_SHOWS, HOVER_SHOWS, POINTER_SHOWS, useRecordingEntry } from './recordingEntry'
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
/** The words of the fields: their names, their ticks and their hints, without the sentence under them. */
const fieldsSay = (word: string) => host.querySelector('.xd__fields')?.textContent?.includes(word)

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

describe('the tick Hover of The recording', () => {
  const bare = { ...yard(), settings: { ...yard().settings, showGrid: false } }
  const NO_HOVER = { nodeId: null, edgeId: null, loopId: null }
  const hovering = (is: object): Take => ({ ...stillTake(bare), hover: [{ ms: 100, is: { ...NO_HOVER, ...is } }] })

  it.each([
    ['a shape that was under the pointer', hovering({ nodeId: 'silo' }), ['Hover', 'Handles']],
    ['a connector that was under the pointer', hovering({ edgeId: 'chute' }), ['Hover']],
    ['a loop that lit up', hovering({ litLoopId: 'refill' }), ['Hover']],
  ])('is on, the first under the sizes, for a take that holds %s, with what it draws', (_, take, words) => {
    draw(take)
    expect(tick('Hover')?.checked).toBe(true)
    expect(host.textContent).toContain(HOVER_SHOWS)
    expect(labels().filter(Boolean)).toEqual(['Size', ...words])
  })

  it('stands before Pointer, which stays off', () => {
    draw({ ...hovering({ nodeId: 'silo' }), pointer: POINTED.pointer })
    expect(labels().filter(Boolean)).toEqual(['Size', 'Hover', 'Pointer', 'Handles'])
    expect([tick('Hover')?.checked, tick()?.checked, tick('Handles')?.checked]).toEqual([true, false, false])
  })

  it('is turned off by a press, which the browser keeps at once and which turns no other tick, and stands so in the next window', () => {
    draw({ ...hovering({ nodeId: 'silo' }), pointer: POINTED.pointer })
    act(() => tick('Hover')?.click())
    expect([tick('Hover')?.checked, tick()?.checked, tick('Handles')?.checked, useExportSettings.getState().recording.hover]).toEqual([false, false, false, false])
    act(() => useRecordingEntry.getState().rest())
    expect(tick('Hover')?.checked).toBe(false)
  })

  it.each([
    ['holds no hover', stillTake(bare)],
    ['holds only that the pointer left', hovering({})],
    ['holds a picked loop alone', hovering({ loopId: 'refill' })],
  ])('is not offered for a take that %s', (_, take) => {
    draw(take)
    expect([tick('Hover'), fieldsSay('Hover')]).toEqual([null, false])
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

  it('is turned by a press, and the browser keeps it at once', () => {
    draw(POINTED)
    act(() => tick()?.click())
    expect([tick()?.checked, useRecordingEntry.getState().pointer, useExportSettings.getState().recording.pointer]).toEqual([true, true, true])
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
    expect([tick(), fieldsSay('Pointer')]).toEqual([null, false])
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

  it('is turned by a press, which the browser keeps at once, and turns no other tick', () => {
    draw(POINTED)
    act(() => grid()?.click())
    expect([grid()?.checked, tick()?.checked, useRecordingEntry.getState().canvasTools, useRecordingEntry.getState().pointer, useExportSettings.getState().recording.canvasTools]).toEqual([true, false, true, null, true])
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
    expect([grid(), tick()?.checked, fieldsSay('Grid')]).toEqual([null, false, false])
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
    ['Handles', 'Draws the handles of what you selected and dots to connect from.', { ...stillTake(bare), hover: onSilo }],
    ['Handles', 'Draws the handles of what you selected and dots to connect from.', { ...stillTake(bare), hover: onSilo, selection: selected }],
    ['Handles and grid', 'Draws the grid, the handles and the dots to connect from.', { ...stillTake(), hover: onSilo }],
  ])('is offered as %s, off, with the hint that names the dots to connect from, beside Hover, for a recording that holds a shape that was under the pointer', (word, hint, take) => {
    draw(take)
    expect([tick(word)?.checked, tick('Grid')]).toEqual([false, null])
    expect(host.textContent).toContain(hint)
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(2)
  })

  const in3d = { flat: false, projection: 'perspective' } as const

  it.each([
    ['View cube', 'Draws the view cube where the recording showed it.', { ...stillTake(bare), look: in3d }],
    ['View cube', 'Draws the view cube where the recording showed it.', { ...stillTake(bare), looks: [{ ms: 200, is: in3d }] }],
    ['View cube and layer', 'Draws the view cube and the frame of the layer you were on.', { ...stillTake(bare), look: in3d, layer: [{ ms: 0, is: stillTake(bare).drawing.layers[0].id }] }],
    ['Grid', 'Draws the grid and view cube where the recording showed them.', { ...stillTake(), look: in3d }],
    ['Handles', 'Draws the view cube, the handles and the dots to connect from.', { ...stillTake(bare), look: in3d, selection: selected }],
    ['Handles', 'Draws the view cube, the handles and the dots to connect from.', { ...stillTake(bare), look: in3d, hover: onSilo }],
    ['Handles and grid', 'Draws the grid, view cube, handles and dots to connect from.', { ...stillTake(), look: in3d, hover: onSilo }],
  ])('is offered as %s, off, with the hint that names the view cube, for a recording that stood in the 3D view', (word, hint, take) => {
    draw(take)
    expect(tick(word)?.checked).toBe(false)
    expect(host.textContent).toContain(hint)
    expect([...host.querySelectorAll('input[role="switch"]')].filter((one) => one !== tick('Hover'))).toEqual([tick(word)])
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

describe('the words under the ticks of The recording', () => {
  const bare = { ...yard(), settings: { ...yard().settings, showGrid: false } }
  /** The bare yard with two phases, of which the look of the testkit holds the second. */
  const seasons = { ...bare, phases: [{ id: 'frost', name: 'Frost' }, { id: 'spring', name: 'Thaw' }] }
  const flat = { flat: true, projection: 'perspective' } as const
  const in3d = { flat: false, projection: 'perspective' } as const
  const hand = [{ ms: 100, is: { x: 0.25, y: 0.75, down: false } }]
  const run = (): void => {}
  const BARROW = [
    { id: 'barrow.tip', title: 'Tip the barrow', group: 'Arrange' as const, run },
    { id: 'barrow.inner', title: 'Tip needs a barrow', group: 'Arrange' as const, hidden: true, run },
  ]
  const chosen = (id: string) => [{ ms: 100, is: { id, byKey: false } }]
  registerCommands(BARROW)
  afterAll(() => unregisterCommands(BARROW.map((command) => command.id)))

  const sentence = () => [...host.querySelectorAll('.xd__video-holds')].map((said) => said.textContent)
  const TOOLS = ['Grid', 'Handles', 'Handles and grid', 'View cube', 'View cube and layer']
  const LABELS = ['Phase name', 'Commands', 'Phase name and commands']
  /** The ticks that the panel draws: Hover, Pointer, the one of the tools, the one of the labels. */
  const drawn = () => [tick('Hover') !== null, tick() !== null, TOOLS.some((word) => tick(word)), LABELS.some((word) => tick(word))] as const

  /** A recording for each way in which a tick is offered or not, and the ticks that the panel then draws. */
  const RECORDINGS: [what: string, take: Take, hover: boolean, pointer: boolean, tools: boolean, labels: boolean][] = [
    ['no track of the pointer', stillTake(bare), false, false, false, false],
    ['an empty track of the pointer', { ...stillTake(bare), pointer: [] }, false, false, false, false],
    ['one place of the pointer', { ...stillTake(bare), pointer: hand }, false, true, false, false],
    ['a grid at the press', stillTake(), false, false, true, false],
    ['a grid in a later state alone', { ...stillTake(bare), states: [{ ms: 100, is: yard() }] }, false, false, true, false],
    ['a selection that holds a shape', { ...stillTake(bare), selection: [{ ms: 100, is: { nodeIds: ['silo'], edgeIds: [] } }] }, false, false, true, false],
    ['a selection that only lets go', { ...stillTake(bare), selection: [{ ms: 100, is: { nodeIds: [], edgeIds: [] } }] }, false, false, false, false],
    ['a hover that names a shape', { ...stillTake(bare), hover: [{ ms: 100, is: { nodeId: 'silo', edgeId: null, loopId: null } }] }, true, false, true, false],
    ['a hover where the pointer only left', { ...stillTake(bare), hover: [{ ms: 100, is: { nodeId: null, edgeId: null, loopId: null } }] }, false, false, false, false],
    ['the 3D view at the press', { ...stillTake(bare), look: in3d }, false, false, true, false],
    ['the 3D view at a later look alone', { ...stillTake(bare), looks: [{ ms: 200, is: in3d }] }, false, false, true, false],
    ['a phase that held the stage', { ...stillTake(seasons), look: { ...flat, rest: REST.phase } }, false, false, false, true],
    ['every phase shown from the press', { ...stillTake(seasons), look: { ...flat, rest: REST.press } }, false, false, false, false],
    ['phases and no rest of looking', stillTake(seasons), false, false, false, false],
    ['a command that says its title', { ...stillTake(bare), commands: chosen('barrow.tip') }, false, false, false, true],
    ['only commands that say nothing', { ...stillTake(bare), commands: [...chosen('barrow.inner'), ...chosen('barrow.gone')] }, false, false, false, false],
    ['a pointer, a grid and a phase', { ...stillTake({ ...seasons, settings: yard().settings }), pointer: hand, look: { ...flat, rest: REST.phase } }, false, true, true, true],
    ['a pointer and a command on a bare drawing', { ...stillTake(bare), pointer: hand, commands: chosen('barrow.tip') }, false, true, false, true],
    ['a hover that names a connector alone', { ...stillTake(bare), hover: [{ ms: 100, is: { nodeId: null, edgeId: 'chute', loopId: null } }] }, true, false, false, false],
  ]

  it.each(RECORDINGS)('names as missing each tick that the panel does not draw, and no tick that it draws, for a recording with %s', (_, take, hover, pointer, tools, labels) => {
    draw(take)
    expect(drawn()).toEqual([hover, pointer, tools, labels])
    expect(sentence()).toEqual([videoHolds({ hover, pointer, tools, labels })])
  })

  it('stands once, after the last field, in a paragraph that is no field, no tick and no alert, and the fields stand as they stood', () => {
    draw({ ...stillTake(), pointer: hand })
    const [said, ...more] = host.querySelectorAll('.xd__video-holds')
    const fields = [...host.querySelectorAll('.k-field')]
    expect([more.length, said.tagName, said.textContent]).toEqual([0, 'P', videoHolds({ hover: false, pointer: true, tools: true, labels: false })])
    expect([said.getAttribute('role'), said.closest('.k-field, label'), said.querySelector('input, button, label')]).toEqual([null, null, null])
    expect(fields.at(-1) && (fields.at(-1) as Node).compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(0)
    expect(host.querySelectorAll('input[role="switch"]')).toHaveLength(2)
    expect(labels().filter(Boolean)).toEqual(['Size', 'Pointer', 'Grid'])
  })

  it('turns when the recording in hand turns', () => {
    draw({ ...stillTake(), pointer: hand })
    expect(sentence()).toEqual([videoHolds({ hover: false, pointer: true, tools: true, labels: false })])
    draw({ ...stillTake(bare), pointer: hand })
    expect(sentence()).toEqual([videoHolds({ hover: false, pointer: true, tools: false, labels: false })])
    draw({ ...stillTake({ ...seasons, settings: yard().settings }), pointer: hand, hover: [{ ms: 100, is: { nodeId: 'silo', edgeId: null, loopId: null } }], look: { ...flat, rest: REST.phase } })
    expect(sentence()).toEqual([VIDEO_SHOWS])
  })

  it('is said of a recording of an older copy of the app, which holds none of the later tracks and no rest of looking', () => {
    const older: Take = { drawing: yard(), pose: null, look: flat, states: [], poses: [], looks: [], length: 1000, full: false }
    expect(() => draw(older)).not.toThrow()
    expect(sentence()).toEqual([videoHolds({ hover: false, pointer: false, tools: true, labels: false })])
    expect(labels().filter(Boolean)).toEqual(['Size', 'Grid'])
  })
})
