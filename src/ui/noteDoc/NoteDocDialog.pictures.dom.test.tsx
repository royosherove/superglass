// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encode, pickFiles, TOO_MANY_PIXELS } from '../../commands/images'
import { createDocument, createNode } from '../../model/defaults'
import { EXPLAIN_LIMITS } from '../../model/explanationRead'
import { PICTURE_GONE } from '../../model/noteDocPictures'
import { JPEG_ONE_PIXEL, PNG } from '../../model/testing/pictures'
import type { ArchDocument, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ADD_PICTURE, PICTURE_HELP, PICTURE_MISSING, PICTURE_SHOWS } from '../explain/words'
import { pointOf } from './asLooks/noteLooksPlaces'
import { NOTE_HAS_AS_MANY, PICTURE_TROUBLES } from './noteDocBound'
import { NOTE_DOC } from './noteDocCommands'
import { NoteDocDialog } from './NoteDocDialog'
import { PICTURE_TYPES } from './noteDocHand'
import { DRAWING_IS_FULL, MODES, NOT_OF_FOUR_KINDS } from './noteDocWords'

/*
 * How a picture comes into the dialog of a sticky note, in a DOM without layout: by the button and by a paste,
 * under "Markdown" and under "As it looks", through the app's one door for pictures (`encode`, which draws on a
 * canvas: a stand-in here). What the field holds, what the look shows, what is said of a picture that did not
 * come in, and what a way out writes. The real door and a real clipboard are tried in the running app
 * (e2e/note-doc.spec.ts).
 */

vi.mock('../../commands/images', async (original) => ({ ...(await original<typeof import('../../commands/images')>()), encode: vi.fn(), pickFiles: vi.fn() }))

const BEGAN = 'Ask the night shift'
const FILE = new File(['a picture'], 'gate.png', { type: 'image/png' })
const HEAD = 'data:image/png;base64,iVBORw0KGgo'
/** A picture of so many characters, as the door might write a photograph; `last` tells two of one size apart. */
const large = (characters: number, last = 'A'): string => `${HEAD}${'A'.repeat(characters - HEAD.length - 1)}${last}`
const THIRD = large(HEAD.length + 4, 'B')
const line = (n: number, shows = 'seen'): string => `![${shows}](picture ${n})`
const from = (dataUrl: string) => ({ dataUrl, natural: { width: 1, height: 1 } })

function drawing(note: Partial<NodeItem> = {}, others: string[][] = []): ArchDocument {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  doc.nodes.note = { ...createNode({ layerId, id: 'note', kind: 'note', label: BEGAN }), ...note }
  others.forEach((pictures, n) => {
    doc.nodes[`other${n}`] = { ...createNode({ layerId, id: `other${n}`, kind: 'note', label: pictures.map((_, at) => line(at + 1)).join('\n') }), labelAs: 'markdown', pictures }
  })
  return doc
}

let root: Root
let host: HTMLElement
const note = () => useDoc.getState().doc.nodes.note
const steps = () => useDoc.getState().past.length
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const field = () => dialog().querySelector('textarea')!
const look = () => dialog().querySelector<HTMLElement>('[data-testid="note-doc-look"]')!
const looks = () => dialog().querySelector<HTMLElement>('[data-testid="note-looks"]')!
const shown = (within: HTMLElement) => [...within.querySelectorAll('img')].map((img) => img.getAttribute('src'))
const said = () => [...dialog().querySelectorAll('p')].map((one) => one.textContent ?? '')
const button = (words: string) => [...dialog().querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!
/** What the door answers, and the pictures it then lays, have arrived. */
const arrived = () =>
  act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
const press = async (words: string): Promise<void> => {
  act(() => button(words).click())
  await arrived()
}
/**
 * Types into the field as a person does: the browser's own setter, then the event React listens for. With
 * `inputType` the text is what a step of the browser's own history comes to (historyUndo, historyRedo).
 */
function type(value: string, inputType = 'insertText'): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => {
    setter.call(field(), value)
    field().dispatchEvent(new InputEvent('input', { bubbles: true, inputType }))
  })
}
/** A paste that carries these files and these words; answers whether what it was pasted into was kept from pasting words of its own. */
async function paste(into: HTMLElement, files: File[], words = ''): Promise<boolean> {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files, getData: () => words } })
  act(() => void into.dispatchEvent(event))
  await arrived()
  return event.defaultPrevented
}
const key = (init: KeyboardEventInit) => act(() => void dialog().querySelector('.note-doc')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })))
const done = () => key({ key: 'Enter', ctrlKey: true })

async function open(doc: ArchDocument = drawing()): Promise<void> {
  act(() => {
    useDoc.getState().setDocument(doc)
    useUI.getState().select({ nodeIds: ['note'] })
    useUI.getState().openDialog(NOTE_DOC)
  })
  await act(async () => {
    await import('./NoteDocBody')
    await Promise.resolve()
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  vi.mocked(encode).mockReset().mockResolvedValue(from(PNG))
  vi.mocked(pickFiles).mockReset().mockResolvedValue([FILE])
  useUI.setState({ dialog: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<NoteDocDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('a picture that comes into the dialog of a sticky note', () => {
  it('by "Add a picture": the field gets a line of its own that names it with what it shows selected, the look shows it, and Done keeps the line and the picture in one step of Undo', async () => {
    await open()
    await press(ADD_PICTURE)
    expect(vi.mocked(pickFiles)).toHaveBeenCalledWith(PICTURE_TYPES.join(','))
    expect(field().value).toBe(`${BEGAN}\n${line(1, PICTURE_SHOWS)}`)
    expect(field().value.slice(field().selectionStart, field().selectionEnd)).toBe(PICTURE_SHOWS)
    expect(shown(look())).toEqual([PNG])
    expect(said()).toContain(PICTURE_HELP)
    const before = steps()
    done()
    expect(note()).toMatchObject({ label: `${BEGAN}\n${line(1, PICTURE_SHOWS)}`, labelAs: 'markdown', pictures: [PNG] })
    expect(steps()).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect([note().label, note().labelAs, note().pictures]).toEqual([BEGAN, undefined, undefined])
  })

  it('by a paste that carries a picture: the picture is added and no words are pasted; a paste that carries words of its own beside a picture is the field\'s alone', async () => {
    await open()
    expect(await paste(field(), [FILE])).toBe(true)
    expect(field().value).toBe(`${BEGAN}\n${line(1, PICTURE_SHOWS)}`)
    expect(await paste(field(), [FILE], 'Totals of the night')).toBe(false)
    expect(vi.mocked(encode)).toHaveBeenCalledTimes(1)
    expect(shown(look())).toEqual([PNG])
  })

  it('opens with the pictures of the note in hand: the look shows each that is there and says of one that is gone and named that it is missing; a way out with nothing typed writes nothing', async () => {
    const pictures = [PNG, '']
    await open(drawing({ label: `${line(1)}\n${line(2)}`, labelAs: 'markdown', pictures }))
    expect(shown(look())).toEqual([PNG])
    expect(look().textContent).toContain(PICTURE_MISSING)
    const before = steps()
    key({ key: 'Escape' })
    expect([steps(), note().pictures]).toEqual([before, pictures])
  })

  it('Done turns a picture that no line names into one that is gone, keeps the place of every other, and leaves no list on a note of plain words', async () => {
    await open(drawing({ label: `${line(1)}\n${line(2)}`, labelAs: 'markdown', pictures: [PNG, JPEG_ONE_PIXEL] }))
    type(line(2))
    done()
    expect(note()).toMatchObject({ label: line(2), labelAs: 'markdown', pictures: ['', JPEG_ONE_PIXEL] })
    await open(useDoc.getState().doc)
    expect(shown(look())).toEqual([JPEG_ONE_PIXEL])
    type('Plain words')
    done()
    expect(['labelAs' in note(), 'pictures' in note()]).toEqual([false, false])
  })
})

describe('a picture that does not come in', () => {
  it.each([
    ['a file that is none of the four kinds, which the door is never handed', new File(['drawn'], 'plan.svg', { type: 'image/svg+xml' }), undefined, NOT_OF_FOUR_KINDS],
    ['a file that cannot be read as a picture', FILE, () => vi.mocked(encode).mockRejectedValue(new Error('The picture could not be decoded')), PICTURE_TROUBLES.unreadable],
    ['a picture that is too large for a note even as the door wrote it', FILE, () => vi.mocked(encode).mockResolvedValue(from(large(1_500_001))), PICTURE_TROUBLES['too large']],
    ['a picture of more pixels than the door draws', FILE, () => vi.mocked(encode).mockRejectedValue(new Error('too many', { cause: TOO_MANY_PIXELS })), PICTURE_TROUBLES['too heavy']],
  ])('%s: nothing is added, and one sentence says why', async (_what, file, door, sentence) => {
    door?.()
    await open()
    await paste(field(), [file])
    expect([field().value, shown(look())]).toEqual([BEGAN, []])
    expect(said()).toContain(sentence)
    expect(sentence).toContain('nothing was added')
    if (door === undefined) expect(vi.mocked(encode)).not.toHaveBeenCalled()
  })

  it('a fifth picture: nothing is added and the dialog says how many a note holds; once a line is taken out, the next picture takes that place', async () => {
    const four = [1, 2, 3, 4].map((n) => line(n)).join('\n')
    await open(drawing({ label: four, labelAs: 'markdown', pictures: [PNG, JPEG_ONE_PIXEL, PNG, JPEG_ONE_PIXEL] }))
    await paste(field(), [FILE])
    expect([field().value, said().includes(NOTE_HAS_AS_MANY)]).toEqual([four, true])
    type([1, 3, 4].map((n) => line(n)).join('\n'))
    vi.mocked(encode).mockResolvedValue(from(THIRD))
    await paste(field(), [FILE])
    expect(field().value).toBe(`${[1, 3, 4].map((n) => line(n)).join('\n')}\n${line(2, PICTURE_SHOWS)}`)
    expect(said()).not.toContain(NOTE_HAS_AS_MANY)
    done()
    expect(note().pictures).toEqual([PNG, THIRD, PNG, JPEG_ONE_PIXEL])
  })

  it('a picture that the pictures of the drawing leave no room for: nothing is added and the dialog says so; one that fits what is left is added', async () => {
    const full = [large(1_500_000), large(1_500_000), large(1_500_000), large(1_500_000)]
    await open(drawing({}, [full, full, full, [large(1_400_000)]]))
    vi.mocked(encode).mockResolvedValue(from(large(600_001)))
    await paste(field(), [FILE])
    expect([field().value, said().includes(DRAWING_IS_FULL)]).toEqual([BEGAN, true])
    vi.mocked(encode).mockResolvedValue(from(large(600_000)))
    await paste(field(), [FILE])
    expect([field().value, said().includes(DRAWING_IS_FULL)]).toEqual([`${BEGAN}\n${line(1, PICTURE_SHOWS)}`, false])
  })
})

describe('under "As it looks"', () => {
  const TYPED = `${line(2, 'yard')}\n\nAsk Dana\n\n${line(1, 'gate')}`
  const asItLooks = async (): Promise<void> => {
    await open(drawing({ label: TYPED, labelAs: 'markdown', pictures: [PNG, JPEG_ONE_PIXEL] }))
    act(() => button(MODES[0].label).click())
  }

  it('a note with pictures is typed as it looks, and "Add a picture" lays the picture as a line of its own: the Markdown names every picture by its place in the list', async () => {
    await asItLooks()
    expect(shown(looks())).toEqual([JPEG_ONE_PIXEL, PNG])
    vi.mocked(encode).mockResolvedValue(from(THIRD))
    await press(ADD_PICTURE)
    expect(shown(looks())).toEqual([JPEG_ONE_PIXEL, PNG, THIRD])
    act(() => button(MODES[1].label).click())
    expect(field().value).toBe(`${TYPED}\n\n${line(3, '')}`)
    done()
    expect(note()).toMatchObject({ label: `${TYPED}\n\n${line(3, '')}`, pictures: [PNG, JPEG_ONE_PIXEL, THIRD] })
  })

  it('a paste that carries a picture lays the picture and no words, and a picture that does not come in is said there too', async () => {
    await asItLooks()
    vi.mocked(encode).mockResolvedValue(from(THIRD))
    expect(await paste(looks(), [FILE])).toBe(true)
    expect(shown(looks())).toEqual([JPEG_ONE_PIXEL, PNG, THIRD])
    await paste(looks(), [new File(['drawn'], 'plan.svg', { type: 'image/svg+xml' })])
    expect([shown(looks()).length, said().includes(NOT_OF_FOUR_KINDS)]).toEqual([3, true])
  })
})

describe('a step back in the dialog of a sticky note brings its pictures back with its words', () => {
  const THREE = `Ask Dana\n\n${line(1, 'gate')}\n\n${line(2, 'yard')}\n\n${line(3, 'dock')}`
  const HAND = [PNG, JPEG_ONE_PIXEL, THIRD]
  const FOURTH = large(HEAD.length + 4, 'C')
  const opens = async (asItLooks: boolean): Promise<void> => {
    await open(drawing({ label: THREE, labelAs: 'markdown', pictures: HAND }))
    vi.mocked(encode).mockResolvedValue(from(FOURTH))
    if (asItLooks) act(() => button(MODES[0].label).click())
  }
  /** The caret of the page at a place of a line of the look, or a selection from there to a second place. */
  function stand(at: number, offset: number, toLine = at, toOffset = offset): void {
    const [start, end] = [pointOf(looks(), { line: at, offset })!, pointOf(looks(), { line: toLine, offset: toOffset })!]
    act(() => window.getSelection()!.setBaseAndExtent(start[0], start[1], end[0], end[1]))
  }
  /** A change that a browser is about to make in the look. */
  const about = (inputType: string, data: string | null = null) => act(() => void looks().dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data })))
  /** So many steps of the look back, or `forward` again. */
  const retake = (times: number, forward = false): void => {
    for (let n = 0; n < times; n += 1) act(() => void looks().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: forward ? 'y' : 'z', ctrlKey: true })))
  }
  /** Two letters, then Backspace right after the second picture and a paste of another: four steps of the look. */
  const takenAndPasted = async (): Promise<void> => {
    stand(0, 8)
    about('insertText', '!')
    about('insertText', '?')
    stand(2, 1)
    about('deleteContentBackward')
    await paste(looks(), [FILE])
  }

  it('in the look, after Backspace behind the second of three pictures and a paste of another: back at the start the pictures are those of the start, and Done keeps them', async () => {
    await opens(true)
    await takenAndPasted()
    expect([...shown(looks())].sort()).toEqual([PNG, THIRD, FOURTH].sort())
    retake(4)
    expect(shown(looks())).toEqual(HAND)
    const before = steps()
    done()
    expect([note().label, note().pictures, steps()]).toEqual([THREE, HAND, before])
  })

  it('in the look, a step ahead again brings the pasted picture back, and Done keeps the pictures that the words name', async () => {
    await opens(true)
    await takenAndPasted()
    const pasted = shown(looks())
    retake(4)
    retake(4, true)
    expect(shown(looks())).toEqual(pasted)
    done()
    expect(note().pictures).toEqual([PNG, FOURTH, THIRD])
  })

  it('in the look, after a selection across two pictures was typed over and another pasted: back at the start the pictures are those of the start, and Escape keeps the note as it began', async () => {
    await opens(true)
    stand(0, 4, 2, 1)
    about('insertText', 'x')
    await paste(looks(), [FILE])
    expect([...shown(looks())].sort()).toEqual([THIRD, FOURTH].sort())
    retake(2)
    expect(shown(looks())).toEqual(HAND)
    const before = steps()
    key({ key: 'Escape' })
    expect([note().label, note().pictures, steps()]).toEqual([THREE, HAND, before])
  })

  it('in the Markdown field, after the line of the second picture was taken out and another pasted: the steps of the browser back and ahead bring each text with its own pictures', async () => {
    await opens(false)
    const without = THREE.replace(`\n\n${line(2, 'yard')}`, '')
    type(`${THREE} `)
    type(`${without} `, 'deleteContentBackward')
    await paste(field(), [FILE])
    const pasted = field().value
    expect(shown(look())).toEqual([PNG, THIRD, FOURTH])
    type(`${THREE} `, 'historyUndo')
    expect(shown(look())).toEqual(HAND)
    type(THREE, 'historyUndo')
    expect(shown(look())).toEqual(HAND)
    type(pasted, 'historyRedo')
    expect(shown(look())).toEqual([PNG, THIRD, FOURTH])
    done()
    expect(note().pictures).toEqual([PNG, FOURTH, THIRD])
  })

  it('in the Markdown field, after more large pictures came and went at one place than the dialog keeps for its steps: a step back to the oldest of them keeps its words and says that picture missing, the pictures that the note came with are drawn at the start, and Done keeps what is drawn', async () => {
    await opens(false)
    const without = THREE.replace(`\n\n${line(2, 'yard')}`, '')
    const texts: string[] = []
    let newest = ''
    for (let n = 0; n < 17; n += 1) {
      newest = large(EXPLAIN_LIMITS.picture, String.fromCharCode(66 + n))
      vi.mocked(encode).mockResolvedValue(from(newest))
      type(without.replace('Dana', `Dana at ${n}`), 'deleteContentBackward')
      await paste(field(), [FILE])
      texts.push(field().value)
    }
    expect(shown(look())).toEqual([PNG, THIRD, newest])
    type(THREE, 'historyUndo')
    expect(shown(look())).toEqual(HAND)
    type(texts[0], 'historyRedo')
    expect([field().value, shown(look()), look().textContent?.includes(PICTURE_MISSING)]).toEqual([texts[0], [PNG, THIRD], true])
    done()
    expect([note().label, note().pictures]).toEqual([texts[0], [PNG, PICTURE_GONE, THIRD]])
  })
})
