// @vitest-environment jsdom
import { act, createRef, Profiler } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import type { ModelRead } from '../../solid/model'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { KEPT_AT_MOST_MS, useDropSpot } from './dropSpot'
import { FileDrop } from './FileDrop'
import { mountFakeStage } from './testing/fakeStage'
import { holdFrames } from './testing/frames'
import type { TestFrames } from './testing/frames'

/**
 * Files held over the stage, as a browser tells a page of them: where the square that marks their place stands,
 * when it goes, and what a hover costs. The stage is the tests' own (800 by 600 from above, a pixel a unit, the
 * origin in its middle), so the pointer 37 right of the middle and 22 below it is over (40, 20) of the grid.
 */

// The tabs' keeper would bring the playback's listener with it.
vi.mock('../../ui/docTabs/openTabs', () => ({ inNewTab: (open: () => unknown) => open() }))
// The reader of 3D models is stood in: a case says what it answers, and when.
const reader = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('../../solid/model', async (original) => ({ ...(await original<typeof import('../../solid/model')>()), readModelFile: reader.read }))
vi.mock('../nodes/modelsHeld', () => ({ modelArrives: () => {}, arrivalOver: () => {} }))

const OVER = { x: 437, y: 322 }
const PLACE = { x: 40, z: 20 }

let stage: HTMLDivElement
let root: Root
let frames: TestFrames
/** How often the frame and its line were rendered. */
let rendered = 0
const host = createRef<HTMLDivElement>()

const place = () => useDropSpot.getState().at
const hint = () => stage.querySelector('[data-testid="drop-hint"]')?.textContent ?? null
const shapes = () => Object.values(useDoc.getState().doc.nodes)
const said = () => useUI.getState().toasts.map((toast) => toast.message)

/** What a browser hands a page of files that are held: their types and no file. `asked` counts every ask for a file. */
function held(types: string[]) {
  const asked = { files: 0 }
  const none = (): null => {
    asked.files += 1
    return null
  }
  const items = types.map((type) => ({ kind: 'file', type, getAsFile: none, webkitGetAsEntry: none }))
  const carried = {
    types: ['Files'],
    items,
    dropEffect: 'none',
    get files(): File[] {
      asked.files += 1
      return []
    },
  }
  return { carried, asked }
}

/** What it hands over once they are let go: the files themselves. */
function letGoOf(files: File[]) {
  return { types: ['Files'], items: files.map((file) => ({ kind: 'file', type: file.type, webkitGetAsEntry: () => null })), files, dropEffect: 'none' }
}

/** Tells the element of a drag's event at a point of the window, as the browser does. */
function tell(type: 'dragenter' | 'dragover' | 'dragleave' | 'drop', carried: object, at = OVER, target: Element = stage): void {
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: carried, clientX: at.x, clientY: at.y, altKey: false })
  act(() => void target.dispatchEvent(event))
}

/** Files of these types come over the stage at `at`, and the frame they asked for comes. */
function hover(types: string[], at = OVER) {
  const files = held(types)
  tell('dragenter', files.carried, at)
  tell('dragover', files.carried, at)
  frames.come()
  return files
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = createDocument('Test')
  useDoc.setState({ doc: { ...doc, settings: { ...doc.settings, snapToGrid: true, gridSize: 20 } } })
  useUI.setState({ activeLayerId: doc.layers[0].id, appMode: 'basic', presenting: false, exporting: false, diagramTransition: null, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
  useDropSpot.setState({ at: null })
  mountFakeStage()
  frames = holdFrames()
  rendered = 0
  stage = document.createElement('div')
  stage.className = 'app__stage'
  document.body.append(stage)
  root = createRoot(stage)
  act(() =>
    root.render(
      <Profiler id="drop" onRender={() => (rendered += 1)}>
        <div ref={host} />
        <FileDrop host={host} />
      </Profiler>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  stage.remove()
  bridge.store = null
  vi.unstubAllGlobals()
  vi.useRealTimers()
  reader.read.mockReset()
})

describe('files held over the stage', () => {
  it('show their place under the pointer, and the place follows the pointer', () => {
    const { carried } = hover(['model/stl'])
    expect(place()).toEqual(PLACE)
    tell('dragover', carried, { x: 600, y: 200 })
    frames.come()
    expect(place()).toEqual({ x: 200, z: -100 })
  })

  it('show it for a file of no kind too, which a 3D model often is', () => {
    hover([''])
    expect(place()).toEqual(PLACE)
  })

  it('a held text that is no file shows no place', () => {
    tell('dragenter', { types: ['text/plain'], items: [{ kind: 'string', type: 'text/plain' }] })
    tell('dragover', { types: ['text/plain'], items: [{ kind: 'string', type: 'text/plain' }] })
    frames.come()
    expect(place()).toBeNull()
    expect(hint()).toBeNull()
  })

  it('the hover asks nothing of a file', () => {
    const { carried, asked } = hover(['model/stl'])
    for (let move = 1; move <= 3; move++) {
      tell('dragover', carried, { x: OVER.x + move * 50, y: OVER.y })
      frames.come()
    }
    expect(asked.files).toBe(0)
  })

  it('ten moves of the pointer render the frame and its line no further', () => {
    const { carried } = hover(['model/stl'])
    const before = rendered
    for (let move = 1; move <= 10; move++) {
      tell('dragover', carried, { x: OVER.x + move * 30, y: OVER.y })
      frames.come()
    }
    expect(place()).toEqual({ x: 340, z: 20 })
    expect(rendered).toBe(before)
  })

  it('leave the drawing as it was: the place is nothing to save and nothing to undo', () => {
    const before = useDoc.getState().doc
    hover(['model/stl'])
    expect(place()).toEqual(PLACE)
    expect(useDoc.getState().doc).toBe(before)
  })
})

describe('the place of held files goes', () => {
  it('when the files leave the stage', () => {
    const { carried } = hover(['model/stl'])
    tell('dragleave', carried)
    expect(place()).toBeNull()
    expect(hint()).toBeNull()
  })

  it('when they are held over a panel beside the stage', () => {
    const { carried } = hover(['model/stl'])
    const panel = document.body.appendChild(document.createElement('aside'))
    tell('dragover', carried, { x: 900, y: 300 }, panel)
    panel.remove()
    expect(place()).toBeNull()
    expect(hint()).toBeNull()
  })

  it('when Escape is pressed', () => {
    hover(['model/stl'])
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(place()).toBeNull()
    expect(hint()).toBeNull()
  })

  it('when they are let go and nothing of the drop comes to stand (an empty file is told so), and a frame that was still asked for does not bring it back', async () => {
    const { carried } = hover([''])
    tell('dragover', carried, { x: 600, y: 200 })
    tell('drop', letGoOf([new File([], 'nothing.bin')]), { x: 600, y: 200 })
    expect(place()).toEqual({ x: 200, z: -100 })
    await vi.waitFor(() => expect(said()).toContain('“nothing.bin” is empty, so nothing was added.'))
    await vi.waitFor(() => expect(place()).toBeNull())
    frames.come()
    expect(place()).toBeNull()
  })
})

describe('a file that is let go', () => {
  const PARTS = JSON.stringify({ superglass: 'shape/1', name: 'Post', parts: [{ is: 'box', at: [0, 10, 0], size: [10, 20, 10], colour: '#d01c1f' }] })

  it('stands where its place was shown: the point of the square at the last hover is the point of the shape', async () => {
    hover([''])
    const shown = place()
    tell('drop', letGoOf([new File([PARTS], 'post.shape.json')]))
    await vi.waitFor(() => expect(shapes()).toHaveLength(1))
    expect(shown).toEqual(PLACE)
    expect(shapes()[0].position).toMatchObject(PLACE)
  })

  it('is named on one line and cut where its parts cannot be used, and without a mark that turns the direction of the words after it', async () => {
    const wrong = JSON.stringify({ superglass: 'shape/1', parts: [{ is: 'cylinder', at: [0, 0, 0], size: [1, 2, 3] }] })
    hover([''])
    tell('drop', letGoOf([new File([wrong], `first\nsecond ${'a'.repeat(60)}.shape.json`)]))
    await vi.waitFor(() => expect(said().at(-1)?.startsWith(`“first second ${'a'.repeat(26)}…” was not added. "parts" cannot be used:`)).toBe(true))
    hover([''])
    tell('drop', letGoOf([new File([wrong], '\u202e \u200b.shape.json')]))
    await vi.waitFor(() => expect(said().at(-1)?.startsWith('“.shape.json” was not added. "parts" cannot be used:')).toBe(true))
    expect(shapes()).toEqual([])
  })
})

describe('the square after a 3D model is let go', () => {
  /** A form as the reader hands it back: twelve triangles. The bytes are stand-ins. */
  const read: ModelRead = { ok: true, stored: new Uint8Array(32 + 18 * 12).fill(7), triangles: 12, had: 12, box: [1, 1, 1], plain: true }
  const stl = (): File => new File([new Uint8Array(684)], 'part.stl', { type: 'model/stl' })
  /** The reader is asked and answers when the case says. */
  function reading(): (answer: ModelRead) => void {
    let answer: (read: ModelRead) => void = () => {}
    reader.read.mockReturnValue(new Promise<ModelRead>((resolve) => (answer = resolve)))
    return (read) => answer(read)
  }
  /**
   * The road of a 3D model is fetched when the first model is let go, and the model is read once that road has come:
   * a case waits for the fetch itself (`vi.dynamicImportSettled`), not for a span of time.
   */
  const isRead = async (): Promise<void> => {
    await vi.dynamicImportSettled()
    expect(said()).toContain('Reading “part.stl”…')
  }

  it('stays while the model is read and goes when the model stands in it: the place is never empty', async () => {
    const answer = reading()
    hover(['model/stl'])
    tell('drop', letGoOf([stl()]))
    await isRead()
    expect(place()).toEqual(PLACE)
    expect(shapes()).toEqual([])
    // At every change of the place and of the drawing from here on, the square or the shape is there.
    const empty: boolean[] = []
    const look = () => void empty.push(place() === null && shapes().length === 0)
    const stops = [useDropSpot.subscribe(look), useDoc.subscribe(look)]
    answer(read)
    await vi.waitFor(() => expect(place()).toBeNull())
    stops.forEach((stop) => stop())
    expect(shapes()).toHaveLength(1)
    expect(shapes()[0].position).toMatchObject(PLACE)
    expect(empty).not.toContain(true)
  })

  it('goes with the sentence that says why, where the file is refused as a model', async () => {
    const answer = reading()
    hover(['model/stl'])
    tell('drop', letGoOf([stl()]))
    await isRead()
    expect(place()).toEqual(PLACE)
    answer({ ok: false, why: 'cut-short' })
    await vi.waitFor(() => expect(place()).toBeNull())
    await vi.waitFor(() => expect(said().join(' ')).toContain('It could not be read as a 3D model (it ends in the middle of a triangle): it is kept as a file.'))
  })

  it('goes with the sentence that says why, where the reading is cut short by its clock', async () => {
    const answer = reading()
    hover(['model/stl'])
    tell('drop', letGoOf([stl()]))
    await isRead()
    expect(place()).toEqual(PLACE)
    answer({ ok: false, why: 'too-slow' })
    await vi.waitFor(() => expect(place()).toBeNull())
    await vi.waitFor(() => expect(said().join(' ')).toContain('Reading it took longer than 10 seconds and was stopped'))
  })

  it('goes by its own clock where the file never gives its first bytes', async () => {
    vi.useFakeTimers()
    const never = Object.assign(stl(), { slice: () => ({ arrayBuffer: () => new Promise<ArrayBuffer>(() => {}) }) })
    hover(['model/stl'])
    tell('drop', letGoOf([never]))
    await vi.advanceTimersByTimeAsync(KEPT_AT_MOST_MS - 1)
    expect(place()).toEqual(PLACE)
    expect(reader.read).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(place()).toBeNull()
  })

  it('is taken over by the next files that are held, and the model that then stands takes nothing away', async () => {
    const answer = reading()
    hover(['model/stl'])
    tell('drop', letGoOf([stl()]))
    await isRead()
    hover(['image/png'], { x: 600, y: 200 })
    expect(place()).toEqual({ x: 200, z: -100 })
    answer(read)
    await vi.waitFor(() => expect(shapes()).toHaveLength(1))
    expect(place()).toEqual({ x: 200, z: -100 })
  })

  it('of two models let go together it goes when the first stands, while the second is still read', async () => {
    const answers: Array<(read: ModelRead) => void> = []
    reader.read.mockImplementation(() => new Promise<ModelRead>((resolve) => answers.push(resolve)))
    hover(['model/stl', 'model/stl'])
    tell('drop', letGoOf([stl(), new File([new Uint8Array(684)], 'second.stl', { type: 'model/stl' })]))
    await vi.dynamicImportSettled()
    expect(answers).toHaveLength(1)
    expect(place()).toEqual(PLACE)
    answers[0](read)
    await vi.waitFor(() => expect(answers).toHaveLength(2))
    expect(shapes()).toHaveLength(1)
    expect(place()).toBeNull()
  })

  it('goes at Escape while the model is still read', async () => {
    reading()
    hover(['model/stl'])
    tell('drop', letGoOf([stl()]))
    await isRead()
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(place()).toBeNull()
  })
})
