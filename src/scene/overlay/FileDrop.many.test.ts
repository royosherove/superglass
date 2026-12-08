// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MOST_FILES_OF_A_DROP } from '../../drop/plan'
import { takenWords } from '../../drop/words'
import type { Taken } from '../../drop/words'
import { FILE_LIMITS } from '../../files/limits'
import { entry } from '../../files/table'
import { named, namedTableOf } from '../../files/tableTestkit'
import { fileWords } from '../../files/words'
import { createDocument } from '../../model/defaults'
import { serializeDocument } from '../../model/validate'
import { useRemote } from '../../remote/status'
import type { ModelRead } from '../../solid/model'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { unitsWithName } from '../../testing/nameUnits'
import { addingWords, leftOutMessage, stoppedMessage } from './dropFiles'
import { takeChosenFiles } from './FileDrop'

/**
 * A drop of very many files, on the drop's whole road: its first files are taken, up to the most that one drop
 * adds, and one sentence says how many were left out; Esc ends a drop at its next file.
 */

const reader = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('../../solid/model', async (original) => ({ ...(await original<typeof import('../../solid/model')>()), readModelFile: reader.read }))
vi.mock('../nodes/modelsHeld', () => ({ modelArrives: vi.fn(), arrivalOver: vi.fn() }))
/** The opener of diagrams, which a row may make fail as it does where a file goes away while it is read. */
const opener = vi.hoisted(() => ({ fails: false }))
vi.mock('../../persistence', async (original) => {
  const real = await original<typeof import('../../persistence')>()
  return { ...real, openFromFile: (file: File) => (opener.fails ? Promise.reject(new Error('The file went away')) : real.openFromFile(file)) }
})

const notes = (count: number, word = 'note'): File[] => Array.from({ length: count }, (_, at) => new File([`${word} ${at + 1}`], `${word}-${at + 1}.txt`, { type: 'text/plain' }))
const shapes = () => Object.values(useDoc.getState().doc.nodes)
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const selected = () => useUI.getState().selection.nodeIds
/** The sentence of `count` files that were kept as files inside the drawing; of one, by its two names. */
const kept = (count: number, one: Pick<Taken, 'file' | 'shape'> = { file: 'note-1.txt', shape: 'Note 1' }): string => takenWords(Array.from({ length: count }, (): Taken => ({ ...one, as: 'file', kept: 'drawing' })))

/** Every sentence that was said since the row began, also one that has gone again. */
let everSaid: Set<string>
let unhear: () => void = () => {}
/** What stops watching the drawing for the moment at which Esc is pressed. */
let unwatch: () => void = () => {}

/** Esc as a person presses it while a drop is under way, on the drawing or `on` another thing of the page: the app lets the selection go at the key. Answers whether the key was taken from the app. */
function pressEsc(on: EventTarget = window): boolean {
  const key = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true })
  on.dispatchEvent(key)
  useUI.getState().select({ nodeIds: [] })
  return key.defaultPrevented
}

/** A button of the page that says these things of itself, as the button of a menu or of a select says that its list is open. */
function button(says: Record<string, string> = {}, inside: Element = document.body): Element {
  const made = inside.appendChild(document.createElement('button'))
  for (const [name, value] of Object.entries(says)) made.setAttribute(name, value)
  return made
}

/** A button inside a surface that says these things of itself, as the kit's menus, lists, popovers and dialogs do. */
function buttonIn(surfaceSays: Record<string, string>): Element {
  const surface = document.body.appendChild(document.createElement('div'))
  for (const [name, value] of Object.entries(surfaceSays)) surface.setAttribute(name, value)
  return button({}, surface)
}

/** Presses Esc once, at the moment the drawing holds `count` shapes: the file in hand has just become its shape. */
function escWhenShapes(count: number, on?: EventTarget): void {
  let pressed = false
  unwatch = useDoc.subscribe((state) => {
    if (pressed || Object.keys(state.doc.nodes).length !== count) return
    pressed = true
    // After the shape has selected itself, as a key comes between two steps of the page.
    queueMicrotask(() => pressEsc(on))
  })
}

beforeEach(() => {
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
  everSaid = new Set()
  unhear = useUI.subscribe((state) => state.toasts.forEach((toast) => everSaid.add(toast.message)))
  reader.read.mockReset()
  opener.fails = false
})

afterEach(() => {
  unhear()
  unwatch()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useRemote.setState({ connected: false })
  document.body.replaceChildren()
})

describe('a drop of more files than one drop adds', () => {
  it('adds its first 200 files as cards, in the order they came, and says once how many were left out and to add those again', async () => {
    await takeChosenFiles(notes(MOST_FILES_OF_A_DROP + 1))
    expect(shapes()).toHaveLength(MOST_FILES_OF_A_DROP)
    expect([shapes()[0].label, shapes().at(-1)?.label]).toEqual(['Note 1', `Note ${MOST_FILES_OF_A_DROP}`])
    expect(said().slice(-2)).toEqual([kept(MOST_FILES_OF_A_DROP), leftOutMessage(1)])
    expect(useUI.getState().toasts.at(-1)?.tone).toBe('error')
    expect(selected()).toHaveLength(MOST_FILES_OF_A_DROP)
  })

  it('of exactly 200 files leaves none out and says nothing of a bound', async () => {
    await takeChosenFiles(notes(MOST_FILES_OF_A_DROP))
    expect(shapes()).toHaveLength(MOST_FILES_OF_A_DROP)
    expect(said().at(-1)).toBe(kept(MOST_FILES_OF_A_DROP))
    expect([...everSaid].filter((sentence) => sentence.includes('left out'))).toEqual([])
  })

  it('with a diagram among its first 200 opens the diagram, whose own sentence counts every other file that came: nothing is said of a bound', async () => {
    const checkout = createDocument('Checkout')
    const diagram = new File([serializeDocument(checkout)], 'checkout.json', { type: 'application/json' })
    await takeChosenFiles([...notes(5), diagram, ...notes(231, 'more')])
    expect(useDoc.getState().doc.id).toBe(checkout.id)
    expect(shapes()).toEqual([])
    expect(said()).toContain('Only the diagram was opened. The other 236 files were left out.')
    expect([...everSaid].filter((sentence) => sentence.includes('at once'))).toEqual([])
  })

  it('with a diagram past its first 200 leaves the diagram out with the rest: the drawing that was open stays', async () => {
    const open = useDoc.getState().doc.id
    const diagram = new File([serializeDocument(createDocument('Checkout'))], 'checkout.json', { type: 'application/json' })
    await takeChosenFiles([...notes(MOST_FILES_OF_A_DROP), diagram, ...notes(1, 'more')])
    expect(useDoc.getState().doc.id).toBe(open)
    expect(shapes()).toHaveLength(MOST_FILES_OF_A_DROP)
    expect(said().at(-1)).toBe(leftOutMessage(2))
  })

  it('does not part a 3D model among its first 200 from a file past them that the model names: the model reads it, and it is not said to be left out', async () => {
    const [part, materials] = [new File([new Uint8Array(684)], 'part.stl'), new File(['newmtl red'], 'part.mtl')]
    const others = [...notes(MOST_FILES_OF_A_DROP), materials]
    const read: ModelRead = { ok: true, stored: new Uint8Array(248).fill(7), triangles: 12, had: 12, box: [0.5, 0.25, 1], plain: true, took: [others.indexOf(materials)] }
    reader.read.mockResolvedValue(read)
    await takeChosenFiles([part, ...others])
    expect(reader.read).toHaveBeenCalledWith(expect.objectContaining({ name: 'part.stl' }), { beside: others.map((file) => expect.objectContaining({ name: file.name })) })
    expect(shapes()).toHaveLength(MOST_FILES_OF_A_DROP)
    expect(shapes().map((shape) => shape.label)).not.toContain('Part.mtl')
    expect(said().at(-1)).toBe(leftOutMessage(1))
  })
})

describe('Esc while the files of a drop are added', () => {
  it('ends the drop at its next file: the file in hand stands, one sentence says how many of how many were added, and what was added is selected', async () => {
    escWhenShapes(3)
    await takeChosenFiles(notes(12))
    expect(shapes().map((shape) => shape.label)).toEqual(['Note 1', 'Note 2', 'Note 3'])
    expect(said()).toEqual([kept(3), stoppedMessage(3, 12)])
    expect(useUI.getState().toasts.at(-1)?.tone).toBe('info')
    expect(selected()).toEqual(shapes().map((shape) => shape.id))
  })

  it('after the first card leaves that card selected, though the key let the selection go', async () => {
    escWhenShapes(1)
    await takeChosenFiles(notes(12))
    expect(shapes()).toHaveLength(1)
    expect(said()).toEqual([kept(1), stoppedMessage(1, 12)])
    expect(selected()).toEqual([shapes()[0].id])
  })

  it('is said while a drop of more than ten files is under way, in a line that goes with the drop', async () => {
    escWhenShapes(1)
    await takeChosenFiles(notes(11))
    expect([...everSaid]).toContain(addingWords(11))
    expect(said()).not.toContain(addingWords(11))
  })

  it('ends a drop of ten files as well, which is over too soon to say the key', async () => {
    escWhenShapes(1)
    await takeChosenFiles(notes(10))
    expect(shapes()).toHaveLength(1)
    expect(said()).toEqual([kept(1), stoppedMessage(1, 10)])
    expect([...everSaid].filter((sentence) => sentence.includes('Esc'))).toEqual([])
  })

  it('pressed while the last file is in hand ends nothing: every file was added and no stop is said', async () => {
    escWhenShapes(2)
    await takeChosenFiles(notes(2))
    expect(shapes()).toHaveLength(2)
    expect(said()).toEqual([kept(2)])
  })

  it('counts all that came where the drop was also past the most of one drop, and says nothing more of those left out', async () => {
    escWhenShapes(1)
    await takeChosenFiles(notes(MOST_FILES_OF_A_DROP + 37))
    expect(shapes()).toHaveLength(1)
    expect(said()).toEqual([kept(1), stoppedMessage(1, MOST_FILES_OF_A_DROP + 37)])
  })

  it.each([
    ['in a field of the page', (): Element => document.body.appendChild(document.createElement('input'))],
    ['on a button inside a dialog (the list of commands is one)', (): Element => buttonIn({ role: 'dialog' })],
    ['on a row of an open menu (a menu of the top bar and the right-click menu are such)', (): Element => buttonIn({ role: 'menu', 'data-k-layer': '1' })],
    ['on a row of the open list of a select', (): Element => buttonIn({ role: 'listbox', 'data-k-layer': '1' })],
    ['on a button inside a popover', (): Element => buttonIn({ role: 'dialog', 'data-k-layer': '1' })],
    ['on the button of a select whose list is open', (): Element => button({ 'aria-haspopup': 'listbox', 'aria-expanded': 'true' })],
    ['on the button of a menu that is open', (): Element => button({ 'aria-haspopup': 'menu', 'aria-expanded': 'true' })],
  ])('pressed %s is that surface’s and ends nothing: every file is added and no stop is said', async (_where, surface) => {
    escWhenShapes(1, surface())
    await takeChosenFiles(notes(12))
    expect(shapes()).toHaveLength(12)
    expect([...everSaid].filter((sentence) => sentence.startsWith('Stopped'))).toEqual([])
  })

  it.each([
    ['that is no field and stands in no dialog', (): Element => button()],
    ['that folds a part of the page open and has no menu or list of its own', (): Element => button({ 'aria-expanded': 'true' })],
    ['whose menu is closed', (): Element => button({ 'aria-haspopup': 'menu', 'aria-expanded': 'false' })],
  ])('pressed on a button of the page %s ends the drop, as on the drawing', async (_which, surface) => {
    escWhenShapes(1, surface())
    await takeChosenFiles(notes(12))
    expect(shapes()).toHaveLength(1)
    expect(said()).toEqual([kept(1), stoppedMessage(1, 12)])
  })

  it('counts the files that came, the empty ones with them, as its sentence says', async () => {
    escWhenShapes(3)
    await takeChosenFiles([...notes(10), new File([], 'empty-1.txt', { type: 'text/plain' }), new File([], 'empty-2.txt', { type: 'text/plain' })])
    expect(shapes()).toHaveLength(3)
    expect(said()).toEqual([kept(3), '2 files are empty, so nothing was added.', stoppedMessage(3, 12)])
  })

  it('counts among the files that came a file past the most of one drop that a 3D model read as a part of itself', async () => {
    const [part, materials] = [new File([new Uint8Array(684)], 'part.stl'), new File(['newmtl red'], 'part.mtl')]
    const others = [...notes(MOST_FILES_OF_A_DROP), materials]
    const read: ModelRead = { ok: true, stored: new Uint8Array(248).fill(7), triangles: 12, had: 12, box: [0.5, 0.25, 1], plain: true, took: [others.indexOf(materials)] }
    reader.read.mockResolvedValue(read)
    escWhenShapes(1)
    await takeChosenFiles([part, ...others])
    expect(shapes()).toHaveLength(1)
    expect(said().at(-1)).toBe(stoppedMessage(1, MOST_FILES_OF_A_DROP + 2))
  })

  it('is listened for only while files are added, never for a drop of one file, and is taken from nobody', async () => {
    const [on, off] = [vi.spyOn(window, 'addEventListener'), vi.spyOn(window, 'removeEventListener')]
    const keys = (spy: typeof on): number => spy.mock.calls.filter(([type]) => type === 'keydown').length
    await takeChosenFiles(notes(1))
    expect(keys(on)).toBe(0)
    off.mockClear()
    let taken = true
    unwatch = useDoc.subscribe(() => (taken = pressEsc()))
    await takeChosenFiles(notes(3, 'memo'))
    unwatch()
    expect(taken).toBe(false)
    expect([keys(on), keys(off)]).toEqual([1, 1])
    expect(pressEsc()).toBe(false)
    await takeChosenFiles(notes(3, 'word'))
    expect(shapes()).toHaveLength(1 + 1 + 3)
    expect([...everSaid].filter((sentence) => sentence.startsWith('Stopped'))).toEqual([stoppedMessage(1, 3)])
  })
})

describe('a drop whose own sentence is the very one that still stands of a drop before it', () => {
  /** A model that the reader made coarser, so that its sentence says something of it. */
  const coarser: ModelRead = { ok: true, stored: new Uint8Array(248).fill(7), triangles: 12, had: 24, box: [0.5, 0.25, 1], plain: true }
  const models = (count: number, word: string): File[] => Array.from({ length: count }, (_, at) => new File([new Uint8Array(684)], `${word}-${at + 1}.stl`))

  it('says one sentence that counts the files of both: 60 for two drops of 30 that are added at the same time', async () => {
    await Promise.all([takeChosenFiles(notes(30, 'first')), takeChosenFiles(notes(30, 'second'))])
    expect(shapes()).toHaveLength(60)
    expect(said()).toEqual([kept(60)])
  })

  it('counts on for as long as the very same words stand: four drops of 3 in a row say 3, then 6, then 6 and 3, then 12', async () => {
    const heard: string[][] = []
    for (const word of ['first', 'second', 'third', 'fourth']) {
      await takeChosenFiles(notes(3, word))
      heard.push(said())
    }
    expect(heard).toEqual([[kept(3)], [kept(6)], [kept(6), kept(3)], [kept(12)]])
    expect(shapes()).toHaveLength(12)
  })

  it('stands beside the earlier sentence where it reads otherwise, as before: 3 files, then 2', async () => {
    await takeChosenFiles(notes(3, 'first'))
    await takeChosenFiles(notes(2, 'second'))
    expect(said()).toEqual([kept(3), kept(2)])
  })

  it('names three of the files of both drops that have something said about them, and counts the others', async () => {
    reader.read.mockResolvedValue(coarser)
    await takeChosenFiles(models(2, 'part'))
    await takeChosenFiles(models(2, 'part'))
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^4 files were added as shapes\. Kept inside this drawing: a small form of 4 3D models\. “part-1\.stl”: .* “part-2\.stl”: .* “part-1\.stl”: .* And 1 more file has something said about it that is left out here\.$/)
  })

  it('counts its own files alone where the person has closed that sentence', async () => {
    await takeChosenFiles(notes(3, 'first'))
    useUI.getState().dismissToast(useUI.getState().toasts[0].id)
    await takeChosenFiles(notes(3, 'second'))
    expect(said()).toEqual([kept(3)])
  })

  it('counts its own files alone in another drawing, as in a second tab of drawings, and is counted on there', async () => {
    await takeChosenFiles(notes(3, 'first'))
    const other = createDocument('Another drawing')
    useDoc.setState({ doc: other })
    useUI.setState({ activeLayerId: other.layers[0].id })
    await takeChosenFiles(notes(3, 'second'))
    expect(said()).toEqual([kept(3)])
    await takeChosenFiles(notes(3, 'third'))
    expect(shapes()).toHaveLength(6)
    expect(said()).toEqual([kept(6)])
  })
})

describe('the sentence of what a drop added, where a stranger chose the names', () => {
  /** A mark that turns the direction of the words after it, the mark that ends its reach, a separator of lines, and 300 letters. */
  const hard = `invoice\u202egpj.exe\u202c\u2028${'a'.repeat(300)}.txt`
  /** What nobody sees in a sentence: the marks of direction, and whatever ends a line. */
  const UNSEEN = /[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c\u2028\u2029\n\r]/
  /** A model that the reader made coarser, so that its sentence says something of it. */
  const coarser: ModelRead = { ok: true, stored: new Uint8Array(248).fill(7), triangles: 12, had: 24, box: [0.5, 0.25, 1], plain: true }
  const model = (name: string): File => new File([new Uint8Array(684)], name)

  it('says one file by its name cut and on one line, with no mark that nobody sees: 132 units where its name has 321', async () => {
    await takeChosenFiles([new File(['a note'], hard, { type: 'text/plain' })])
    expect(shapes()).toHaveLength(1)
    expect(said()).toEqual([expect.not.stringMatching(UNSEEN)])
    expect([hard.length, said()[0].length]).toEqual([321, 132])
  })

  it('says a model that has something said about it the same way beside another file', async () => {
    reader.read.mockResolvedValue(coarser)
    await takeChosenFiles([model(`${hard}.stl`), ...notes(1)])
    expect(shapes()).toHaveLength(2)
    expect([...everSaid].filter((sentence) => UNSEEN.test(sentence))).toEqual([])
    expect(said().at(-1)).toMatch(/^2 files were added as shapes\. Kept inside this drawing: 1 file as it came and a small form of 1 3D model\. “invoicegpj\.exe a{24}…”: It has 24 triangles: /)
  })

  it('says a diagram that could not be opened by its name cut and with no mark that nobody sees', async () => {
    opener.fails = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await takeChosenFiles([new File([serializeDocument(createDocument('Checkout'))], `${hard}.superglass.json`, { type: 'application/json' })])
    expect(said()).toEqual([`“invoicegpj.exe ${'a'.repeat(24)}…” could not be opened. The file went away.`])
  })

  it('of 200 models of 245 letters that each have something said about them names three and counts 197: one sentence of 413 units and the product’s name three times', async () => {
    reader.read.mockResolvedValue(coarser)
    await takeChosenFiles(Array.from({ length: MOST_FILES_OF_A_DROP }, (_, at) => model(`${at + 1}-${'m'.repeat(240)}.stl`)))
    expect(shapes()).toHaveLength(MOST_FILES_OF_A_DROP)
    expect(said().at(-1)).toMatch(/ And 197 more files have something said about them that is left out here\.$/)
    // The name stands in what is said of each of the three models that are named.
    expect(Math.max(...[...everSaid].map((sentence) => sentence.length))).toBe(unitsWithName(413, 3))
  })
})

describe('a drop of several files into a drawing whose table of files is full', () => {
  const fill = (): void => useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))

  it('names the first three files that were not added, each in the table’s own sentence, and says once at its end how many more were not', async () => {
    fill()
    await takeChosenFiles(notes(7))
    expect(shapes()).toEqual([])
    expect(said()).toEqual([fileWords.tableFullNamed('note-1.txt'), fileWords.tableFullNamed('note-2.txt'), fileWords.tableFullNamed('note-3.txt'), fileWords.tableFullMore(4)])
    expect(useUI.getState().toasts.at(-1)?.tone).toBe('error')
  })

  it('of three files names each and counts nothing', async () => {
    fill()
    await takeChosenFiles(notes(3))
    expect(said()).toEqual([1, 2, 3].map((at) => fileWords.tableFullNamed(`note-${at}.txt`)))
  })
})

describe('a drop of several files into a drawing that keeps no more inside itself', () => {
  /** The drawing keeps all but ten bytes of what it may keep inside itself: one note of six bytes fits, and no second one. */
  beforeEach(() => {
    const held = entry('held.bin', { type: 'application/octet-stream', bytes: FILE_LIMITS.insideAll - 10, hash: 'ab'.repeat(32) }, { data: 'data:application/octet-stream;base64,' })
    useDoc.setState({ doc: { ...useDoc.getState().doc, ...named({ f1: held }) } })
  })

  it('names the first three files that were not added, each in a sentence that says so, and says once at its end how many more were not', async () => {
    await takeChosenFiles(notes(6))
    expect(shapes()).toHaveLength(1)
    // The page keeps four sentences in sight: every one that was said is held here, in the order it was said.
    expect([...everSaid]).toEqual([fileWords.insideFullNamed('note-2.txt'), fileWords.insideFullNamed('note-3.txt'), fileWords.insideFullNamed('note-4.txt'), kept(1), fileWords.insideFullMore(2)])
  })

  it('of two files that do not fit names each and counts nothing', async () => {
    await takeChosenFiles(notes(3))
    expect(said()).toEqual([fileWords.insideFullNamed('note-2.txt'), fileWords.insideFullNamed('note-3.txt'), kept(1)])
  })
})

describe('a drop where the Superglass server takes no more files this minute', () => {
  it('says once, at its end, how many files the server did not take and to add them again in a minute: the server’s own sentence is said of none', async () => {
    let asked = 0
    vi.stubGlobal('fetch', (address: string) => {
      asked += 1
      const name = new URL(address, 'http://page.test').searchParams.get('name')
      const card = { hash: asked.toString(16).padStart(64, '0'), bytes: 6, type: 'text/plain', name, known: false }
      return Promise.resolve(asked <= 2 ? new Response(JSON.stringify(card), { status: 201 }) : new Response(JSON.stringify({ error: fileWords.tooMany }), { status: 429 }))
    })
    useRemote.setState({ connected: true })
    await takeChosenFiles(notes(5))
    expect(asked).toBe(5)
    expect(shapes().map((shape) => shape.label)).toEqual(['Note 1', 'Note 2'])
    expect(said()).toEqual([takenWords([1, 2].map((at): Taken => ({ file: `note-${at}.txt`, shape: `Note ${at}`, as: 'file', kept: 'server' }))), fileWords.tooManyOf(3)])
    expect([...everSaid]).not.toContain(fileWords.tooMany)
  })
})

describe('a drop onto a layer that takes no shapes', () => {
  it.each([
    ['locked', { locked: true }],
    ['hidden', { visible: false }],
  ])('that is %s takes nothing of 250 files, and the layer’s own sentence is all that is said: no line of a drop under way, no word of a bound', async (_how, state) => {
    useDoc.getState().updateLayer(useDoc.getState().doc.layers[0].id, state)
    await takeChosenFiles(notes(MOST_FILES_OF_A_DROP + 50))
    expect(shapes()).toEqual([])
    expect([...everSaid]).toEqual([expect.stringMatching(/ is (locked|hidden)\. /)])
  })
})

describe('files that the drawing keeps inside already, let go again where the Superglass server is', () => {
  /** A server that takes every file, and the names of the files that it was sent. */
  function serverTakes(): string[] {
    const sent: string[] = []
    vi.stubGlobal('fetch', (address: string) => {
      const name = new URL(address, 'http://page.test').searchParams.get('name') ?? ''
      sent.push(name)
      return Promise.resolve(new Response(JSON.stringify({ hash: sent.length.toString(16).padStart(64, '0'), bytes: 6, type: 'text/plain', name, known: false }), { status: 201 }))
    })
    useRemote.setState({ connected: true })
    return sent
  }

  it('are not sent, and the one sentence says what is so: kept inside this drawing', async () => {
    await takeChosenFiles(notes(3))
    useUI.setState({ toasts: [] })
    const sent = serverTakes()
    await takeChosenFiles(notes(3))
    expect(sent).toEqual([])
    expect(shapes()).toHaveLength(6)
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toHaveLength(3)
    expect(said()).toEqual([kept(3)])
  })

  it('beside a file that the drawing does not hold: that one alone is sent, and the sentence counts it as uploaded', async () => {
    await takeChosenFiles(notes(2))
    useUI.setState({ toasts: [] })
    const sent = serverTakes()
    await takeChosenFiles(notes(3))
    expect(sent).toEqual(['note-3.txt'])
    expect(said()).toEqual([takenWords([1, 2, 3].map((at): Taken => ({ file: `note-${at}.txt`, shape: `Note ${at}`, as: 'file', kept: at === 3 ? 'server' : 'drawing' })))])
  })
})
