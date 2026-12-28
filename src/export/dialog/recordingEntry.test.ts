// @vitest-environment jsdom
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import type { Take } from '../../record/take'
import * as takeSession from '../../record/takeSession'
import { REST, stillTake, yard } from '../../record/takeWrittenTestkit'
import { useUI } from '../../store/uiStore'
import { VIDEO_HOLDS } from '../../ui/record/recordWords'
import { NO_COPY_FOR_LABEL, TAKE_KINDS, takeRefused } from '../recording'
import { formatList, RECORDING, switchEntries, whatName } from './formats'
import { FULL_HD_HOLDS, GRID_SHOWS, GRID_TICK, gridShown, toolsTickSays, kindInHand, kindsRefused, labelsShown, labelsTickSays, NO_KIND, openOnRecording, pointerShown, POINTER_SHOWS, POINTER_TICK, recordingRests, recordingSaid, saveRecording, SIZE_NAMES, useRecordingEntry, videoHolds } from './recordingEntry'
import { useExportRun } from './run'
import { useExportSettings } from './settings'

const NO_MP4 = 'This browser cannot encode MP4. Choose WebM or GIF instead.'
const NO_WEBM = 'This browser cannot encode WebM. Choose MP4 or GIF instead.'
const SECOND = 1000
/** The yard with its grid hidden: no film of a take on it can show one. */
const BARE = { ...yard(), settings: { ...yard().settings, showGrid: false } }
const MINUTE = 60 * SECOND

afterEach(() => {
  useRecordingEntry.getState().rest()
  useUI.getState().openDialog(null)
})

describe('The recording on the switch of the Export window', () => {
  it('is the last entry while a take is held and no entry otherwise, in Basic and in AI factory', () => {
    expect(switchEntries(['diagram'], true)).toEqual(['diagram', RECORDING])
    expect(switchEntries(['diagram'], false)).toEqual(['diagram'])
    expect(switchEntries(['diagram', 'story', 'results'], true)).toEqual(['diagram', 'story', 'results', RECORDING])
    expect(whatName(RECORDING)).toBe('The recording')
  })

  it('lists MP4, GIF and WebM, in the order of the film maker, each said in a line', () => {
    expect(formatList(RECORDING).map((row) => row.id)).toEqual([...TAKE_KINDS])
    expect(formatList(RECORDING).map((row) => [row.name, row.description, row.kind])).toEqual([
      ['MP4', 'A video for slides, it plays everywhere', 'video'],
      ['GIF', 'A looping animation, a minute at most', 'video'],
      ['WebM', 'A smaller video for the web', 'video'],
    ])
  })
})

describe('the kind that the window is on', () => {
  it('is MP4 where the browser writes it and nothing else was kept, and the kind of the last saving where one was kept', () => {
    expect(kindInHand(null, 'mp4', {})).toBe('mp4')
    expect(kindInHand(null, 'gif', {})).toBe('gif')
    expect(kindInHand(null, 'webm', { mp4: NO_MP4 })).toBe('webm')
  })

  it('is the first kind that can be made where the kept one cannot: GIF where MP4 is not written, WebM where the take is also too long for a GIF', () => {
    const short = kindsRefused(5 * SECOND, { mp4: NO_MP4 })
    expect([short, kindInHand(null, 'mp4', short)]).toEqual([{ mp4: NO_MP4 }, 'gif'])
    const long = kindsRefused(MINUTE + 1, { mp4: NO_MP4 })
    expect([long, kindInHand(null, 'mp4', long)]).toEqual([{ mp4: NO_MP4, gif: takeRefused(MINUTE + 1, 'gif') }, 'webm'])
    // A GIF that was kept is left for MP4 where the take is too long for it.
    expect(kindInHand(null, 'gif', kindsRefused(MINUTE + 1, {}))).toBe('mp4')
  })

  it('is the kind that was picked, whatever is said of it: the button then rests on that kind’s own sentence', () => {
    const refused = kindsRefused(MINUTE + 1, { mp4: NO_MP4 })
    expect(kindInHand('mp4', 'webm', refused)).toBe('mp4')
    expect([recordingRests('mp4', refused), recordingRests('gif', refused), recordingRests('webm', refused)]).toEqual([NO_MP4, 'A take of more than one minute cannot be saved as GIF. Save it as MP4.', undefined])
  })

  it('says in one sentence that no kind can be made, on every kind, where the browser writes neither video and the take is too long for a GIF', () => {
    const refused = kindsRefused(MINUTE + 1, { mp4: NO_MP4, webm: NO_WEBM })
    expect(NO_KIND).toBe('This browser writes neither MP4 nor WebM, and the take is too long for a GIF.')
    expect(TAKE_KINDS.map((kind) => recordingRests(kind, refused))).toEqual([NO_KIND, NO_KIND, NO_KIND])
    // The kept kind stays in hand: there is no better one.
    expect(kindInHand(null, 'webm', refused)).toBe('webm')
    // With a GIF that fits, the browser's two are refused each by its own sentence and the GIF by none.
    const fits = kindsRefused(MINUTE, { mp4: NO_MP4, webm: NO_WEBM })
    expect(TAKE_KINDS.map((kind) => recordingRests(kind, fits))).toEqual([NO_MP4, undefined, NO_WEBM])
  })
})

describe('what the window says of the film before it is made', () => {
  const canvas = { width: 1283, height: 547 }

  it('is its length, its pixels and its pictures a second, for each kind and size', () => {
    expect(recordingSaid(12_400, canvas, { kind: 'mp4', size: 'recorded' })).toBe('12 s, 1282 × 546, 30 frames a second')
    expect(recordingSaid(12_400, canvas, { kind: 'gif', size: 'recorded' })).toBe('12 s, 1282 × 546, 15 frames a second')
    expect(recordingSaid(83_000, canvas, { kind: 'webm', size: 'fullHd' })).toBe('1 min 23 s, 1920 × 1080, 30 frames a second')
  })

  it('names the two sizes, and says of Full HD that nothing is cut', () => {
    expect([SIZE_NAMES, FULL_HD_HOLDS]).toEqual([{ recorded: 'As recorded', fullHd: 'Full HD' }, 'The whole canvas fits inside.'])
  })
})

describe('the entry in hand', () => {
  it('is taken with the window by Save of the corner, holds what is picked until the window closes, and takes no format that is no kind of film', () => {
    const entry = () => {
      const { inHand, kind, size } = useRecordingEntry.getState()
      return { inHand, kind, size }
    }
    expect([entry(), useUI.getState().dialog]).toEqual([{ inHand: false, kind: null, size: null }, null])
    openOnRecording()
    expect([entry(), useUI.getState().dialog]).toEqual([{ inHand: true, kind: null, size: null }, 'export'])
    useRecordingEntry.getState().pick('gif')
    useRecordingEntry.getState().pick('pdf')
    useRecordingEntry.getState().setSize('fullHd')
    expect(entry()).toEqual({ inHand: true, kind: 'gif', size: 'fullHd' })
    useRecordingEntry.getState().letGo()
    expect(entry()).toEqual({ inHand: false, kind: 'gif', size: 'fullHd' })
    useRecordingEntry.getState().rest()
    expect(entry()).toEqual({ inHand: false, kind: null, size: null })
  })
})

describe('Export on The recording', () => {
  /** A film maker that waits until it is told how it ends, in the place of the session's. */
  function session() {
    const asked: Array<{ choice: unknown; progress?: (fraction: number) => void }> = []
    let ends: (became: Awaited<ReturnType<typeof takeSession.saveTake>>) => void = () => undefined
    vi.spyOn(takeSession, 'saveTake').mockImplementation((choice, progress) => {
      asked.push({ choice, progress })
      return new Promise((became) => void (ends = became))
    })
    const stops = vi.spyOn(takeSession, 'stopTake').mockImplementation(() => ends('stopped'))
    return { asked, ends: (became: Parameters<typeof ends>[0]) => ends(became), stops }
  }
  /** The export that runs, as the window draws it. */
  const run = () => {
    const { phase, format, progress, message, error } = useExportRun.getState()
    return { phase, format, progress, message, error }
  }
  const says = () => useUI.getState().toasts.map((toast) => [toast.message, toast.tone])

  afterEach(() => {
    useExportRun.getState().finish()
    useUI.setState({ toasts: [] })
    vi.restoreAllMocks()
  })

  it('makes the film as the one export that runs, tells the window how far it is, and closes the window when the file is handed over', async () => {
    const { asked, ends } = session()
    useUI.getState().openDialog('export')
    const saving = saveRecording({ kind: 'gif', size: 'fullHd' })
    expect([asked.map((one) => one.choice), run()]).toEqual([[{ kind: 'gif', size: 'fullHd' }], { phase: 'running', format: 'gif', progress: 0, message: 'Getting ready', error: null }])
    asked[0].progress?.(0.5)
    expect(run()).toMatchObject({ progress: 0.5, message: 'Saving' })
    // What the page does beside the window ends nothing, and a second press makes no second film.
    useUI.setState({ exporting: true })
    useUI.setState({ exporting: false })
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect([asked.length, run().phase]).toEqual([1, 'running'])
    ends('saved')
    await saving
    expect([useUI.getState().dialog, run().phase, says()]).toEqual([null, 'idle', []])
  })

  it('ends the film at Cancel of the window, and where the window goes in its middle', async () => {
    const { ends, stops } = session()
    useUI.getState().openDialog('export')
    let saving = saveRecording({ kind: 'webm', size: 'recorded' })
    useExportRun.getState().cancel()
    await saving
    expect([stops.mock.calls.length, useUI.getState().dialog, run().phase]).toEqual([1, 'export', 'idle'])

    saving = saveRecording({ kind: 'webm', size: 'recorded' })
    useUI.getState().openDialog(null)
    await saving
    expect([stops.mock.calls.length, run().phase]).toEqual([2, 'idle'])
    ends('stopped')
  })

  it('says why a film could not be made in the red line of the window, which stays; beside the window where it has gone; and nothing where no film began', async () => {
    const { ends } = session()
    useUI.getState().openDialog('export')
    let saving = saveRecording({ kind: 'mp4', size: 'recorded' })
    ends({ failed: 'The encoder gave up' })
    await saving
    expect([useUI.getState().dialog, run().phase, run().error, says()]).toEqual(['export', 'failed', 'The encoder gave up', []])
    useExportRun.getState().dismissError()

    useUI.getState().openDialog(null)
    saving = saveRecording({ kind: 'mp4', size: 'recorded' })
    ends({ failed: 'The encoder gave up' })
    await saving
    expect([run().phase, says()]).toEqual(['idle', [['The encoder gave up', 'error']]])

    useUI.setState({ toasts: [] })
    saving = saveRecording({ kind: 'mp4', size: 'recorded' })
    ends('not begun')
    await saving
    expect([run().phase, says()]).toEqual(['idle', []])
  })

  it('makes no film while another export runs, and leaves that export as it is', async () => {
    const { asked } = session()
    useExportRun.getState().start('pdf')
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect([asked.length, run().phase, run().format]).toEqual([0, 'running', 'pdf'])
  })
})

describe('the tick Pointer', () => {
  /** A film maker that says at once that the file was handed over, and what it was asked. */
  function saves(): unknown[] {
    const asked: unknown[] = []
    vi.spyOn(takeSession, 'saveTake').mockImplementation(async (choice) => (asked.push(choice), 'saved'))
    return asked
  }
  const inHand = (take: Take): void => takeSession.useTake.setState({ phase: 'taken', take })
  const POINTED: Take = { ...stillTake(), pointer: [{ ms: 100, is: { x: 0.5, y: 0.5, down: false } }] }

  afterEach(() => {
    takeSession.useTake.setState({ phase: 'idle', take: null })
    useExportSettings.setState({ recording: { kind: 'mp4', size: 'recorded' } })
    useExportRun.getState().finish()
    vi.restoreAllMocks()
  })

  it('is named Pointer and says what it draws', () => {
    expect([POINTER_TICK, POINTER_SHOWS]).toEqual(['Pointer', 'Draws an arrow where the pointer was, with a ring at each press.'])
  })

  it('is off until a person turns it, then as the last film was saved, and as ticked in the window over both', () => {
    expect([pointerShown(null, undefined), pointerShown(null, true), pointerShown(null, false), pointerShown(false, true), pointerShown(true, false)]).toEqual([false, true, false, false, true])
  })

  it('is held by the window until it closes', () => {
    useRecordingEntry.getState().setPointer(true)
    expect(useRecordingEntry.getState().pointer).toBe(true)
    useRecordingEntry.getState().rest()
    expect(useRecordingEntry.getState().pointer).toBeNull()
  })

  it('is kept by the browser the moment it is turned, as a saving keeps it: on by its word and off by leaving it out, beside the kind and the size that were kept', () => {
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd' })
    useRecordingEntry.getState().setPointer(true)
    expect(useExportSettings.getState().recording).toEqual({ kind: 'gif', size: 'fullHd', pointer: true })
    useRecordingEntry.getState().setPointer(false)
    expect(JSON.stringify(useExportSettings.getState().recording)).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd' }))
  })

  it('stands as it was turned in a window that closed without a saving: the next window opens on it', () => {
    useRecordingEntry.getState().setPointer(true)
    useRecordingEntry.getState().rest()
    const { pointer: ticked } = useRecordingEntry.getState()
    expect([ticked, pointerShown(ticked, useExportSettings.getState().recording.pointer)]).toEqual([null, true])
  })

  it('goes into the film of a take that holds a pointer, on or off, and the browser keeps it with the kind and the size', async () => {
    const asked = saves()
    inHand(POINTED)
    await saveRecording({ kind: 'gif', size: 'recorded' })
    useRecordingEntry.getState().setPointer(true)
    await saveRecording({ kind: 'gif', size: 'fullHd' })
    expect(asked).toEqual([
      { kind: 'gif', size: 'recorded', pointer: false },
      { kind: 'gif', size: 'fullHd', pointer: true },
    ])
    expect(useExportSettings.getState().recording).toEqual({ kind: 'gif', size: 'fullHd', pointer: true })
    // The next window is on the tick as it was saved.
    useRecordingEntry.getState().rest()
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(asked[2]).toEqual({ kind: 'mp4', size: 'recorded', pointer: true })
  })

  it('keeps a tick that is off by leaving it out: a saving with the tick as it first stands writes nothing new, and a tick turned off again is gone from what is kept', async () => {
    saves()
    inHand(POINTED)
    const first = JSON.stringify(useExportSettings.getState().recording)
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(JSON.stringify(useExportSettings.getState().recording)).toBe(first)
    useRecordingEntry.getState().setPointer(true)
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    useRecordingEntry.getState().setPointer(false)
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(JSON.stringify(useExportSettings.getState().recording)).toBe(first)
  })

  it('is no part of the film of a take that holds no pointer, and what the browser kept of it stays', async () => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd', pointer: true })
    useRecordingEntry.setState({ pointer: false })
    for (const take of [stillTake(BARE), { ...stillTake(BARE), pointer: [] }]) {
      inHand(take)
      await saveRecording({ kind: 'webm', size: 'recorded' })
    }
    expect(asked).toEqual([
      { kind: 'webm', size: 'recorded' },
      { kind: 'webm', size: 'recorded' },
    ])
    // The saving keeps nothing of the pointer here: what stood stays.
    expect(useExportSettings.getState().recording).toEqual({ kind: 'gif', size: 'fullHd', pointer: true })
  })

  it('stays as it was kept when the window keeps a kind and a size alone', () => {
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd', pointer: true })
    useExportSettings.getState().keepRecording({ kind: 'mp4', size: 'recorded' })
    expect(useExportSettings.getState().recording).toEqual({ kind: 'mp4', size: 'recorded', pointer: true })
  })
})

describe('the tick Grid', () => {
  /** A film maker that says at once that the file was handed over, and what it was asked. */
  function saves(): unknown[] {
    const asked: unknown[] = []
    vi.spyOn(takeSession, 'saveTake').mockImplementation(async (choice) => (asked.push(choice), 'saved'))
    return asked
  }
  const inHand = (take: Take): void => takeSession.useTake.setState({ phase: 'taken', take })
  const HAND = [{ ms: 100, is: { x: 0.5, y: 0.5, down: false } }]
  /** A take on a drawing that shows its grid, in which a hand moved the pointer; one with no hand; and one with a hand on a drawing that never showed a grid. */
  const BOTH: Take = { ...stillTake(), pointer: HAND }
  const GRID_ALONE: Take = stillTake()
  const POINTER_ALONE: Take = { ...stillTake(BARE), pointer: HAND }
  const kept = () => useExportSettings.getState().recording

  afterEach(() => {
    takeSession.useTake.setState({ phase: 'idle', take: null })
    useExportSettings.setState({ recording: { kind: 'mp4', size: 'recorded' } })
    useExportRun.getState().finish()
    vi.restoreAllMocks()
  })

  it('is named Grid and says in a line of 64 letters at the most what the film then shows', () => {
    expect([GRID_TICK, GRID_SHOWS]).toEqual(['Grid', 'Draws the grid where the recording showed it.'])
    expect(GRID_SHOWS.length).toBeLessThanOrEqual(64)
  })

  it('is off until a person turns it, then as the last film was saved, and as ticked in the window over both', () => {
    expect([gridShown(null, undefined), gridShown(null, true), gridShown(null, false), gridShown(false, true), gridShown(true, false)]).toEqual([false, true, false, false, true])
  })

  it('is held by the window until it closes', () => {
    useRecordingEntry.getState().setCanvasTools(true)
    expect(useRecordingEntry.getState().canvasTools).toBe(true)
    useRecordingEntry.getState().rest()
    expect(useRecordingEntry.getState().canvasTools).toBeNull()
  })

  it('is kept by the browser the moment it is turned, as a saving keeps it, and stands in the next window after one that closed without a saving', () => {
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd' })
    useRecordingEntry.getState().setCanvasTools(true)
    expect(useExportSettings.getState().recording).toEqual({ kind: 'gif', size: 'fullHd', canvasTools: true })
    useRecordingEntry.getState().rest()
    expect(gridShown(useRecordingEntry.getState().canvasTools, useExportSettings.getState().recording.canvasTools)).toBe(true)
    useRecordingEntry.getState().setCanvasTools(false)
    expect(JSON.stringify(useExportSettings.getState().recording)).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd' }))
  })

  it('goes into the film where it is on, and the browser keeps it with the kind and the size: the next window is on it', async () => {
    const asked = saves()
    inHand(BOTH)
    await saveRecording({ kind: 'gif', size: 'recorded' })
    useRecordingEntry.getState().setCanvasTools(true)
    await saveRecording({ kind: 'gif', size: 'fullHd' })
    expect(asked).toEqual([
      { kind: 'gif', size: 'recorded', pointer: false },
      { kind: 'gif', size: 'fullHd', pointer: false, canvasTools: true },
    ])
    expect(JSON.stringify(kept())).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd', canvasTools: true }))
    useRecordingEntry.getState().rest()
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(asked[2]).toEqual({ kind: 'mp4', size: 'recorded', pointer: false, canvasTools: true })
  })

  it('keeps a tick that is off by leaving it out: a saving with both ticks as they first stand writes nothing new, and a tick turned off again is gone from what is kept', async () => {
    saves()
    inHand(BOTH)
    const first = JSON.stringify(kept())
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(JSON.stringify(kept())).toBe(first)
    useRecordingEntry.getState().setCanvasTools(true)
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(kept().canvasTools).toBe(true)
    useRecordingEntry.getState().setCanvasTools(false)
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(JSON.stringify(kept())).toBe(first)
  })

  it('is offered alone for a take with a grid and no pointer: the saving keeps it and leaves what the browser held of the pointer', async () => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd', pointer: true })
    useRecordingEntry.setState({ pointer: false })
    useRecordingEntry.getState().setCanvasTools(true)
    inHand(GRID_ALONE)
    await saveRecording({ kind: 'webm', size: 'recorded' })
    expect(asked).toEqual([{ kind: 'webm', size: 'recorded', canvasTools: true }])
    expect(kept()).toEqual({ kind: 'webm', size: 'recorded', pointer: true, canvasTools: true })
  })

  it('is no part of the film of a take whose drawing never showed its grid, and what the browser held of it stays', async () => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd', canvasTools: true })
    useRecordingEntry.setState({ canvasTools: false })
    inHand(POINTER_ALONE)
    await saveRecording({ kind: 'webm', size: 'recorded' })
    expect(asked).toEqual([{ kind: 'webm', size: 'recorded', pointer: false }])
    expect(JSON.stringify(kept())).toBe(JSON.stringify({ kind: 'webm', size: 'recorded', canvasTools: true }))
  })

  it('stays as it was kept when the window keeps a kind and a size alone', () => {
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd', canvasTools: true })
    useExportSettings.getState().keepRecording({ kind: 'mp4', size: 'recorded' })
    expect(kept()).toEqual({ kind: 'mp4', size: 'recorded', canvasTools: true })
  })
})

describe('the tick of the tools of the canvas for a take that holds a selected shape', () => {
  function saves(): unknown[] {
    const asked: unknown[] = []
    vi.spyOn(takeSession, 'saveTake').mockImplementation(async (choice) => (asked.push(choice), 'saved'))
    return asked
  }
  const inHand = (take: Take): void => takeSession.useTake.setState({ phase: 'taken', take })
  const SELECTED = [{ ms: 100, is: { nodeIds: ['silo'], edgeIds: [] } }]
  /** A take with a selected shape on a drawing that never showed its grid, and one on a drawing that shows it. */
  const HANDLES_ALONE: Take = { ...stillTake(BARE), selection: SELECTED }
  const HANDLES_AND_GRID: Take = { ...stillTake(), selection: SELECTED }
  /** The same two with a selected connector and no shape. */
  const CHUTE = [{ ms: 100, is: { nodeIds: [], edgeIds: ['chute'] } }]
  const CONNECTOR_ALONE: Take = { ...stillTake(BARE), selection: CHUTE }
  const CONNECTOR_AND_GRID: Take = { ...stillTake(), selection: CHUTE }
  const kept = () => useExportSettings.getState().recording

  afterEach(() => {
    takeSession.useTake.setState({ phase: 'idle', take: null })
    useExportSettings.setState({ recording: { kind: 'mp4', size: 'recorded' } })
    useRecordingEntry.getState().rest()
    useExportRun.getState().finish()
    vi.restoreAllMocks()
  })

  it.each([
    ['a grid alone', true, false, 'Grid', 'Draws the grid where the recording showed it.'],
    ['a selected shape or connector alone', false, true, 'Handles', 'Draws the highlight and handles of what you selected.'],
    ['both', true, true, 'Handles and grid', 'Draws the grid, and the highlight and handles of what you selected.'],
  ])('is named and says what the film then shows, for a take that holds %s', (_, grid, selected, word, hint) => {
    expect(toolsTickSays(grid, selected)).toEqual({ word, hint })
    // One object for one answer: the panel is handed the same words at each of its drawings.
    expect(toolsTickSays(grid, selected)).toBe(toolsTickSays(grid, selected))
  })

  it('is no tick where the take holds neither', () => {
    expect(toolsTickSays(false, false)).toBeNull()
  })

  it('names the grid alone as the tick Grid is named, to the letter', () => {
    expect(toolsTickSays(true, false)).toEqual({ word: GRID_TICK, hint: GRID_SHOWS })
  })

  it.each([
    ['a selected shape and no grid', HANDLES_ALONE],
    ['a selected shape and a grid', HANDLES_AND_GRID],
    ['a selected connector alone and no grid', CONNECTOR_ALONE],
    ['a selected connector alone and a grid', CONNECTOR_AND_GRID],
  ])('goes into the film of a take with %s where it is on, and the browser keeps it under the word that the tick Grid is kept by', async (_, take) => {
    const asked = saves()
    inHand(take)
    await saveRecording({ kind: 'gif', size: 'recorded' })
    useRecordingEntry.getState().setCanvasTools(true)
    await saveRecording({ kind: 'gif', size: 'fullHd' })
    expect(asked).toEqual([
      { kind: 'gif', size: 'recorded' },
      { kind: 'gif', size: 'fullHd', canvasTools: true },
    ])
    expect(JSON.stringify(kept())).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd', canvasTools: true }))
  })

  it.each([
    ['shape', HANDLES_ALONE],
    ['connector alone', CONNECTOR_ALONE],
  ])('is on for a take with a selected %s where the browser kept the tick Grid on: the choice is read as it was kept, and never dropped', async (_, take) => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'webm', size: 'recorded', canvasTools: true })
    inHand(take)
    await saveRecording({ kind: 'webm', size: 'recorded' })
    expect(asked).toEqual([{ kind: 'webm', size: 'recorded', canvasTools: true }])
    expect(kept()).toEqual({ kind: 'webm', size: 'recorded', canvasTools: true })
  })

  /** A take in which the pointer rested on a shape, on a connector, or a loop was picked, and nothing was selected. */
  const hovering = (is: { nodeId: string | null; edgeId: string | null; loopId: string | null }, drawing = BARE): Take => ({ ...stillTake(drawing), hover: [{ ms: 100, is }] })
  const NOTHING_POINTED_AT = { nodeId: null, edgeId: null, loopId: null }
  const ON_SILO = { ...NOTHING_POINTED_AT, nodeId: 'silo' }
  const HANDLES_HINT_WITH_HOVER = 'Draws the highlight and handles of what you pointed at or selected.'
  const BOTH_HINT_WITH_HOVER = 'Draws the grid, and highlights what you pointed at or selected.'

  it.each([
    ['no grid, nothing selected', false, false, 'Handles', HANDLES_HINT_WITH_HOVER],
    ['no grid, something selected', false, true, 'Handles', HANDLES_HINT_WITH_HOVER],
    ['a grid, nothing selected', true, false, 'Handles and grid', BOTH_HINT_WITH_HOVER],
    ['a grid, something selected', true, true, 'Handles and grid', BOTH_HINT_WITH_HOVER],
  ])('keeps its word and names in its hint what was pointed at, for a take that holds a hover with %s', (_, grid, selected, word, hint) => {
    expect(toolsTickSays(grid, selected, true)).toEqual({ word, hint })
    expect(toolsTickSays(grid, selected, true)).toBe(toolsTickSays(grid, selected, true))
  })

  it('says the two new hints in 67 and 63 letters, no longer than the longest hint of the window', () => {
    expect([HANDLES_HINT_WITH_HOVER.length, BOTH_HINT_WITH_HOVER.length]).toEqual([67, 63])
  })

  it.each([
    ['a shape that was under the pointer', hovering(ON_SILO)],
    ['a connector that was under the pointer', hovering({ ...NOTHING_POINTED_AT, edgeId: 'chute' })],
    ['a picked loop', hovering({ ...NOTHING_POINTED_AT, loopId: 'refill' })],
    ['a shape that was under the pointer, on a drawing that showed its grid', hovering(ON_SILO, yard())],
  ])('goes into the film of a take that holds %s and nothing selected, and the browser keeps it under the word that the tick Grid is kept by', async (_, take) => {
    const asked = saves()
    inHand(take)
    await saveRecording({ kind: 'gif', size: 'recorded' })
    useRecordingEntry.getState().setCanvasTools(true)
    await saveRecording({ kind: 'gif', size: 'fullHd' })
    expect(asked).toEqual([
      { kind: 'gif', size: 'recorded' },
      { kind: 'gif', size: 'fullHd', canvasTools: true },
    ])
    expect(JSON.stringify(kept())).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd', canvasTools: true }))
  })

  it('is on for a take that holds a hover alone where the browser kept the tick on: one tick, one kept word', async () => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'webm', size: 'recorded', canvasTools: true })
    inHand(hovering(ON_SILO))
    await saveRecording({ kind: 'webm', size: 'recorded' })
    expect(asked).toEqual([{ kind: 'webm', size: 'recorded', canvasTools: true }])
  })

  /** A take that stood in the 3D view at the press, and one that turned to it later, on a drawing with no grid; nothing selected or pointed at. */
  const IN_3D: Take = { ...stillTake(BARE), look: { flat: false, projection: 'perspective' } }
  const TURNED_TO_3D: Take = { ...stillTake(BARE), looks: [{ ms: 300, is: { flat: false, projection: 'perspective' } }] }
  const CUBE_HINT = 'Draws the view cube where the recording showed it.'
  const GRID_HINT_WITH_CUBE = 'Draws the grid and view cube where the recording showed them.'
  const HANDLES_HINT_WITH_CUBE = 'Draws the view cube and handles of what you pointed at or selected.'
  const BOTH_HINT_WITH_CUBE = 'Draws the grid, the view cube and what you pointed at or selected.'

  it.each([
    ['nothing else', false, false, false, 'View cube', CUBE_HINT],
    ['a grid', true, false, false, 'Grid', GRID_HINT_WITH_CUBE],
    ['something selected', false, true, false, 'Handles', HANDLES_HINT_WITH_CUBE],
    ['something pointed at', false, false, true, 'Handles', HANDLES_HINT_WITH_CUBE],
    ['something selected and something pointed at', false, true, true, 'Handles', HANDLES_HINT_WITH_CUBE],
    ['a grid and something selected', true, true, false, 'Handles and grid', BOTH_HINT_WITH_CUBE],
    ['a grid and something pointed at', true, false, true, 'Handles and grid', BOTH_HINT_WITH_CUBE],
    ['a grid, something selected and something pointed at', true, true, true, 'Handles and grid', BOTH_HINT_WITH_CUBE],
  ])('names the view cube in its hint for a take that stood in the 3D view and holds %s', (_, grid, selected, hover, word, hint) => {
    expect(toolsTickSays(grid, selected, hover, true)).toEqual({ word, hint })
    expect(toolsTickSays(grid, selected, hover, true)).toBe(toolsTickSays(grid, selected, hover, true))
  })

  it('reads View cube and layer where a film of the take draws the frame of the layer in hand too and the take holds nothing else; every other word and hint stands', () => {
    const says = toolsTickSays(false, false, false, true, true)
    expect(says).toEqual({ word: 'View cube and layer', hint: 'Draws the view cube and the frame of the layer you were on.' })
    expect(says?.hint.length).toBeLessThanOrEqual(67)
    for (const [grid, selected, hover] of [[true, false, false], [false, true, false], [false, false, true], [true, true, true]]) expect(toolsTickSays(grid, selected, hover, true, true)).toBe(toolsTickSays(grid, selected, hover, true))
  })

  it('says the four hints of the view cube in 50, 61, 67 and 66 letters: the one under Grid in 64 at the most, and none longer than the longest hint of the window', () => {
    expect([CUBE_HINT.length, GRID_HINT_WITH_CUBE.length, HANDLES_HINT_WITH_CUBE.length, BOTH_HINT_WITH_CUBE.length]).toEqual([50, 61, 67, 66])
    expect(GRID_HINT_WITH_CUBE.length).toBeLessThanOrEqual(64)
  })

  it('reads as before for a take that never stood in the 3D view: the same words for each of the eight takes', () => {
    for (const grid of [false, true]) for (const selected of [false, true]) for (const hover of [false, true]) expect(toolsTickSays(grid, selected, hover, false)).toBe(toolsTickSays(grid, selected, hover))
  })

  it.each([
    ['stood in the 3D view at the press', IN_3D],
    ['turned to the 3D view at a later look', TURNED_TO_3D],
  ])('goes into the film of a take that %s and holds nothing else, and the browser keeps it under the word that the tick Grid is kept by', async (_, take) => {
    const asked = saves()
    inHand(take)
    await saveRecording({ kind: 'gif', size: 'recorded' })
    useRecordingEntry.getState().setCanvasTools(true)
    await saveRecording({ kind: 'gif', size: 'fullHd' })
    expect(asked).toEqual([
      { kind: 'gif', size: 'recorded' },
      { kind: 'gif', size: 'fullHd', canvasTools: true },
    ])
    expect(JSON.stringify(kept())).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd', canvasTools: true }))
  })

  it('is on for a take in the 3D view that holds nothing else where the browser kept the tick on: one tick, one kept word', async () => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'webm', size: 'recorded', canvasTools: true })
    inHand(IN_3D)
    await saveRecording({ kind: 'webm', size: 'recorded' })
    expect(asked).toEqual([{ kind: 'webm', size: 'recorded', canvasTools: true }])
  })

  it('is no part of the film of a take whose hover holds only that the pointer left, on a drawing with no grid, and what the browser held of it stays', async () => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd', canvasTools: true })
    inHand(hovering(NOTHING_POINTED_AT))
    await saveRecording({ kind: 'webm', size: 'recorded' })
    expect(asked).toEqual([{ kind: 'webm', size: 'recorded' }])
    expect(kept().canvasTools).toBe(true)
  })

  it('is no part of the film of a take that holds only that a selection was let go, on a drawing with no grid, and what the browser held of it stays', async () => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd', canvasTools: true })
    inHand({ ...stillTake(BARE), selection: [{ ms: 100, is: { nodeIds: [], edgeIds: [] } }] })
    await saveRecording({ kind: 'webm', size: 'recorded' })
    expect(asked).toEqual([{ kind: 'webm', size: 'recorded' }])
    expect(kept().canvasTools).toBe(true)
  })
})

describe('the tick Phase name', () => {
  /** A film maker that says at once that the file was handed over, and what it was asked. */
  function saves(): unknown[] {
    const asked: unknown[] = []
    vi.spyOn(takeSession, 'saveTake').mockImplementation(async (choice) => (asked.push(choice), 'saved'))
    return asked
  }
  const inHand = (take: Take): void => takeSession.useTake.setState({ phase: 'taken', take })
  /** The yard with two phases. */
  const PHASED = { ...yard(), phases: [{ id: 'winter', name: 'Winter' }, { id: 'spring', name: 'Spring thaw' }] }
  /** A take in which the second phase held the stage; the same with a hand that moved the pointer; and a take in which every phase was shown, on that drawing with its grid hidden: no tick is offered for it. */
  const NAMED: Take = { ...stillTake(PHASED), look: { flat: true, projection: 'perspective', rest: REST.phase } }
  const NAMED_AND_POINTED: Take = { ...NAMED, pointer: [{ ms: 100, is: { x: 0.5, y: 0.5, down: false } }] }
  const UNNAMED: Take = stillTake({ ...BARE, phases: PHASED.phases })
  const kept = () => useExportSettings.getState().recording

  afterEach(() => {
    takeSession.useTake.setState({ phase: 'idle', take: null })
    useExportSettings.setState({ recording: { kind: 'mp4', size: 'recorded' } })
    useExportRun.getState().finish()
    vi.restoreAllMocks()
  })

  it('is named Phase name for a take in which a phase held the stage and says in one line what the film then shows, and is no tick for a take that holds none', () => {
    expect(labelsTickSays(true, false)).toEqual({ word: 'Phase name', hint: 'Draws the name of the phase you were on.' })
    expect(labelsTickSays(false, false)).toBeNull()
  })

  it('is named Commands for a take that holds a command and no phase, and Phase name and commands for a take that holds both; no hint says a key', () => {
    expect(labelsTickSays(false, true)).toEqual({ word: 'Commands', hint: 'Draws the name of each command you chose.' })
    expect(labelsTickSays(true, true)).toEqual({ word: 'Phase name and commands', hint: 'Draws the name of the phase you were on and each command you chose.' })
    const hints = [labelsTickSays(true, false), labelsTickSays(false, true), labelsTickSays(true, true)].map((says) => says?.hint ?? '')
    expect(hints.filter((hint) => /key|shortcut/i.test(hint))).toEqual([])
    // The longest is as long as the longest that stood in the window: 67 letters.
    expect(Math.max(...hints.map((hint) => hint.length))).toBe(67)
  })

  describe('for a take that holds a command', () => {
    const run = (): void => {}
    const TABLE = [
      { id: 'yard.sweep', title: 'Sweep the yard', group: 'Arrange' as const, run },
      { id: 'yard.inner', title: 'Sweep needs a yard', group: 'Arrange' as const, hidden: true, run },
    ]
    const chosen = (id: string) => [{ ms: 100, is: { id, byKey: false } }]
    registerCommands(TABLE)
    afterAll(() => unregisterCommands(TABLE.map((command) => command.id)))

    it('is offered where every phase was shown: the film is asked for labels and the browser keeps the tick', async () => {
      const asked = saves()
      inHand({ ...UNNAMED, commands: chosen('yard.sweep') })
      useRecordingEntry.getState().setLabels(true)
      await saveRecording({ kind: 'gif', size: 'recorded' })
      expect(asked).toEqual([{ kind: 'gif', size: 'recorded', labels: true }])
      expect(kept().labels).toBe(true)
    })

    it('is not offered where the commands of the take say nothing: a hidden one and one that the table does not know', async () => {
      const asked = saves()
      inHand({ ...UNNAMED, commands: [...chosen('yard.inner'), ...chosen('yard.gone')] })
      useRecordingEntry.setState({ labels: true })
      await saveRecording({ kind: 'gif', size: 'recorded' })
      expect(asked).toEqual([{ kind: 'gif', size: 'recorded' }])
      expect(kept().labels).toBeUndefined()
    })
  })

  it('is off until a person turns it, then as the last film was saved, and as ticked in the window over both', () => {
    expect([labelsShown(null, undefined), labelsShown(null, true), labelsShown(null, false), labelsShown(false, true), labelsShown(true, false)]).toEqual([false, true, false, false, true])
  })

  it('is held by the window until it closes', () => {
    useRecordingEntry.getState().setLabels(true)
    expect(useRecordingEntry.getState().labels).toBe(true)
    useRecordingEntry.getState().rest()
    expect(useRecordingEntry.getState().labels).toBeNull()
  })

  it('is kept by the browser the moment it is turned, as a saving keeps it: on by its word and off by leaving it out, beside the kind and the size that were kept', () => {
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd' })
    useRecordingEntry.getState().setLabels(true)
    expect(useExportSettings.getState().recording).toEqual({ kind: 'gif', size: 'fullHd', labels: true })
    useRecordingEntry.getState().setLabels(false)
    expect(JSON.stringify(useExportSettings.getState().recording)).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd' }))
  })

  it('stands as it was turned in a window that closed without a saving: the next window opens on it', () => {
    useRecordingEntry.getState().setLabels(true)
    useRecordingEntry.getState().rest()
    const { labels: ticked } = useRecordingEntry.getState()
    expect([ticked, labelsShown(ticked, useExportSettings.getState().recording.labels)]).toEqual([null, true])
  })

  it('goes into the film where it is on and is no word of a film where it is off, and the browser keeps it with the kind and the size: the next window is on it', async () => {
    const asked = saves()
    inHand(NAMED)
    await saveRecording({ kind: 'gif', size: 'recorded' })
    useRecordingEntry.getState().setLabels(true)
    await saveRecording({ kind: 'gif', size: 'fullHd' })
    expect(asked).toEqual([
      { kind: 'gif', size: 'recorded' },
      { kind: 'gif', size: 'fullHd', labels: true },
    ])
    expect(JSON.stringify(kept())).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd', labels: true }))
    useRecordingEntry.getState().rest()
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(asked[2]).toEqual({ kind: 'mp4', size: 'recorded', labels: true })
  })

  it('keeps a tick that is off by leaving it out: a saving with the tick as it first stands writes nothing new, and a tick turned off again is gone from what is kept', async () => {
    saves()
    inHand(NAMED)
    const first = JSON.stringify(kept())
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(JSON.stringify(kept())).toBe(first)
    useRecordingEntry.getState().setLabels(true)
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(kept().labels).toBe(true)
    useRecordingEntry.getState().setLabels(false)
    await saveRecording({ kind: 'mp4', size: 'recorded' })
    expect(JSON.stringify(kept())).toBe(first)
  })

  it('is no part of the film of a take in which every phase was shown, and what the browser held of it stays', async () => {
    const asked = saves()
    useExportSettings.getState().keepRecording({ kind: 'gif', size: 'fullHd', labels: true })
    inHand(UNNAMED)
    await saveRecording({ kind: 'webm', size: 'recorded' })
    expect(asked).toEqual([{ kind: 'webm', size: 'recorded' }])
    expect(JSON.stringify(kept())).toBe(JSON.stringify({ kind: 'gif', size: 'fullHd', labels: true }))
  })

  it('stands after the two ticks that were there, which keep their words: the film holds Pointer, then the tools of the canvas, then the phase name, and the browser keeps the three', async () => {
    const asked = saves()
    inHand(NAMED_AND_POINTED)
    expect([POINTER_TICK, toolsTickSays(true, false)?.word, labelsTickSays(true, false)?.word]).toEqual(['Pointer', 'Grid', 'Phase name'])
    useRecordingEntry.getState().setPointer(true)
    useRecordingEntry.getState().setCanvasTools(true)
    useRecordingEntry.getState().setLabels(true)
    await saveRecording({ kind: 'gif', size: 'recorded' })
    const all = JSON.stringify({ kind: 'gif', size: 'recorded', pointer: true, canvasTools: true, labels: true })
    expect([JSON.stringify(asked[0]), kept()]).toEqual([all, JSON.parse(all)])
  })

  it('is named by what it writes, and by none of its three words, in the sentence of a browser that cannot write into a film', () => {
    expect(NO_COPY_FOR_LABEL).toBe('This browser cannot write words into a film. Turn off the tick that writes them and save again.')
  })
})

describe('the words under the ticks of The recording', () => {
  /** What is said whatever the take holds: two short sentences. */
  const ALWAYS = 'The video shows the canvas only. Ticks add the pointer and tools.'
  /** Whether the tick Pointer, the tick of the tools and the tick of the labels are offered, and the words then, to their letter. */
  const SAID: [pointer: boolean, tools: boolean, labels: boolean, sentence: string][] = [
    [true, true, true, ALWAYS],
    [false, true, true, 'The video shows the canvas only. Ticks add the pointer and tools. No Pointer tick here: no pointer movement was recorded.'],
    [true, false, true, 'The video shows the canvas only. Ticks add the pointer and tools. No Handles, Grid or View cube tick here: no grid, selection or 3D view was recorded.'],
    [true, true, false, 'The video shows the canvas only. Ticks add the pointer and tools. No Phase name or Commands tick here: no phase or command was recorded.'],
    [false, false, true, 'The video shows the canvas only. Ticks add the pointer and tools. No Pointer, Handles, Grid or View cube tick here: no pointer movement, grid, selection or 3D view was recorded.'],
    [false, true, false, 'The video shows the canvas only. Ticks add the pointer and tools. No Pointer, Phase name or Commands tick here: no pointer movement, phase or command was recorded.'],
    [true, false, false, 'The video shows the canvas only. Ticks add the pointer and tools. No Handles, Grid, View cube, Phase name or Commands tick here: no grid, selection, 3D view, phase or command was recorded.'],
    [false, false, false, 'The video shows the canvas only. Ticks add the pointer and tools. No ticks here: no pointer movement, grid, selection, 3D view, phase or command was recorded.'],
  ]
  const sentences = SAID.map(([, , , sentence]) => sentence)
  /** The sentence after the two that always stand: empty where every tick is offered. */
  const second = (sentence: string): string => sentence.slice(ALWAYS.length).trimStart()
  /** The ticks that a sentence names as missing: the words between "No" and "tick". */
  const namedMissing = (sentence: string): string => /^No (.*) tick here: /.exec(second(sentence))?.[1] ?? ''
  /** Every word that the tick of the tools and the tick of the labels can bear, whatever a take holds, but for View cube and layer: it is offered and missing where View cube is. */
  const BOOLS = [false, true]
  const toolsWords = BOOLS.flatMap((grid) => BOOLS.flatMap((selected) => BOOLS.flatMap((hover) => BOOLS.map((cube) => toolsTickSays(grid, selected, hover, cube)?.word)))).filter((word) => word !== undefined)
  const labelsWords = BOOLS.flatMap((phase) => BOOLS.map((commands) => labelsTickSays(phase, commands)?.word)).filter((word) => word !== undefined)
  /** The names in a word of a tick: Handles and grid is Handles, and Grid. */
  const namesIn = (word: string): string[] => word.toLowerCase().split(' and ')

  it.each(SAID)('with Pointer %s, the tools %s and the labels %s offered are written whole, to their letter', (pointer, tools, labels, sentence) => {
    expect(videoHolds(pointer, tools, labels)).toBe(sentence)
  })

  it('is one of eight different sentences, which are the table of the words and nothing else', () => {
    expect(new Set(sentences).size).toBe(8)
    expect(Object.values(VIDEO_HOLDS).toSorted()).toEqual(sentences.toSorted())
  })

  it('begin with the same two short sentences, which are all that is said where every tick is offered, and say one sentence more where a tick is missing', () => {
    expect(sentences.filter((sentence) => !sentence.startsWith(ALWAYS))).toEqual([])
    expect(sentences.map(second).filter((more) => more === '')).toHaveLength(1)
    expect(sentences.map(second).filter((more) => more !== '' && !/^No [^.]+: no [^.]+ was recorded\.$/.test(more))).toEqual([])
  })

  it.each(SAID)('with Pointer %s, the tools %s and the labels %s offered names a tick as missing exactly where it is not offered', (pointer, tools, labels, sentence) => {
    if (pointer && tools && labels) return expect(sentence).toBe(ALWAYS)
    if (!pointer && !tools && !labels) return expect(second(sentence)).toMatch(/^No ticks here: /)
    const named = namesIn(namedMissing(sentence).replaceAll(',', ' and').replaceAll(' or ', ' and '))
    expect(named.includes(POINTER_TICK.toLowerCase())).toBe(!pointer)
    expect(toolsWords.flatMap(namesIn).filter((name) => named.includes(name)).length > 0).toBe(!tools)
    expect(labelsWords.flatMap(namesIn).filter((name) => named.includes(name)).length > 0).toBe(!labels)
  })

  it('names a missing tick by every word that the tick can bear: Pointer; Handles, Grid and View cube; Phase name and Commands', () => {
    const named = (pointer: boolean, tools: boolean, labels: boolean) => namesIn(namedMissing(videoHolds(pointer, tools, labels)).replaceAll(',', ' and').replaceAll(' or ', ' and '))
    expect(named(false, true, true)).toEqual([POINTER_TICK.toLowerCase()])
    expect(new Set(named(true, false, true))).toEqual(new Set(toolsWords.flatMap(namesIn)))
    expect(new Set(named(true, true, false))).toEqual(new Set(labelsWords.flatMap(namesIn)))
    // As the ticks bear them, capital letter and all: a tick that is renamed turns the row.
    for (const word of [POINTER_TICK, GRID_TICK, toolsTickSays(false, true)?.word, toolsTickSays(false, false, false, true)?.word]) expect(videoHolds(false, false, true)).toContain(word)
    for (const word of [labelsTickSays(true, false)?.word, labelsTickSays(false, true)?.word]) expect(videoHolds(true, true, false)).toContain(word)
  })

  it('have 65 letters with every tick, and a sentence more of 122 letters at the most with its one full stop as its last letter; plain letters alone', () => {
    const more = sentences.map(second).filter(Boolean)
    expect(videoHolds(true, true, true)).toHaveLength(65)
    expect(Math.max(...more.map((sentence) => sentence.length))).toBe(122)
    expect(more.map((sentence) => sentence.indexOf('.') - sentence.length)).toEqual(more.map(() => -1))
    expect(sentences.filter((sentence) => [...sentence].some((letter) => letter.charCodeAt(0) < 32 || letter.charCodeAt(0) > 126))).toEqual([])
  })
})
