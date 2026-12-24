// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SMALL_JPEG } from '../../art/testing/madePhotos'
import { encode, pickImageFiles, TOO_MANY_PIXELS } from '../../commands/images'
import { createDocument, createNode } from '../../model/defaults'
import { PICTURES_AT_MOST } from '../../model/explanationRead'
import type { ArchDocument, ExplanationBlock } from '../../model/types'
import { PNG } from '../../model/testing/pictures'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ExplainDialog } from './ExplainDialog'
import { PICTURE_HELP, PICTURE_TROUBLE, VIDEO_HELP } from './words'

/*
 * How a picture comes into the dialog of "Add an explanation…", in a DOM without layout: by the button and by a
 * paste, through the app's one door for pictures (`encode`, which draws on a canvas: a stand-in here). What the
 * field holds, what the dialog keeps in its hand, and what "Done" writes. The real door is tried in the running
 * app (e2e/explain-rich.spec.ts).
 */

vi.mock('../../commands/images', async (original) => ({ ...(await original<typeof import('../../commands/images')>()), encode: vi.fn(), pickImageFiles: vi.fn() }))

const FILE = new File(['a picture'], 'gate.png', { type: 'image/png' })

function drawing(): ArchDocument {
  const doc = createDocument()
  doc.nodes.a = createNode({ layerId: doc.layers[0].id, id: 'a' })
  return doc
}

let root: Root
let host: HTMLElement
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const field = () => dialog().querySelector('textarea')!
const button = (words: string) => [...dialog().querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!
const look = () => dialog().querySelector<HTMLElement>('[data-testid="explain-look"]')!
const said = () => [...dialog().querySelectorAll('.explain-dialog__mind, .explain-dialog__help')].map((one) => one.textContent)
const shown = (): ExplanationBlock[] => Object.values(useDoc.getState().doc.explanations ?? {}).flatMap((one) => one.blocks)
/** What the door answers, and the pictures it then lays, have arrived. */
const arrived = () =>
  act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
/** Types into the field as a person does: the browser's own setter, then the event React listens for. */
function type(value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => {
    setter.call(field(), value)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** A paste into the field that carries these files; answers whether the field was kept from pasting words of its own. */
function paste(files: File[]): boolean {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files, getData: () => '' } })
  act(() => void field().dispatchEvent(event))
  return event.defaultPrevented
}
const done = () => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true })))

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.mocked(encode).mockReset().mockResolvedValue({ dataUrl: PNG, natural: { width: 1, height: 1 } })
  vi.mocked(pickImageFiles).mockReset().mockResolvedValue([FILE])
  useDoc.getState().setDocument(drawing())
  useUI.setState({ dialog: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ExplainDialog />))
  act(() => {
    useUI.getState().select({ nodeIds: ['a'] })
    useUI.getState().openDialog('explain')
  })
  await act(async () => {
    await import('./ExplainBody')
    await Promise.resolve()
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('a picture in the dialog of an explanation', () => {
  it('"Add a picture" takes it into the dialog’s hand: the field names it on a line of its own, and never holds the picture', async () => {
    type('The gate, as it is today:')
    act(() => button('Add a picture').click())
    await arrived()
    expect(encode).toHaveBeenCalledWith(FILE)
    expect(field().value).toBe('The gate, as it is today:\n![what it shows](picture 1)')
    // What it shows is selected, with the keyboard in the field: the next key says it.
    expect(field().value.slice(field().selectionStart, field().selectionEnd)).toBe('what it shows')
    expect(document.activeElement).toBe(field())
    expect(field().value).not.toContain('base64')
    expect(look().querySelector('img')?.getAttribute('src')).toBe(PNG)
    expect(said()).toContain(PICTURE_HELP)
  })

  it('"Done" writes the picture with what it shows, where the line stands among the words', async () => {
    act(() => button('Add a picture').click())
    await arrived()
    type('Before.\n\n![The gate](picture 1)\n\nAfter.')
    done()
    expect(shown()).toEqual([{ block: 'text', runs: [{ text: 'Before.' }] }, { block: 'picture', src: PNG, alt: 'The gate' }, { block: 'text', runs: [{ text: 'After.' }] }])
  })

  it('a second picture is "picture 2", and each line shows its own', async () => {
    act(() => button('Add a picture').click())
    await arrived()
    vi.mocked(encode).mockResolvedValue({ dataUrl: SMALL_JPEG, natural: { width: 1, height: 1 } })
    act(() => button('Add a picture').click())
    await arrived()
    expect(field().value).toBe('![what it shows](picture 1)\n![what it shows](picture 2)')
    expect([...look().querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual([PNG, SMALL_JPEG])
  })

  it('a paste that carries a picture adds the picture; a paste of words is the field’s own', async () => {
    expect(paste([])).toBe(false)
    expect(encode).not.toHaveBeenCalled()
    expect(paste([new File(['words'], 'notes.txt', { type: 'text/plain' })])).toBe(false)
    expect(paste([FILE])).toBe(true)
    await arrived()
    expect(field().value).toBe('![what it shows](picture 1)')
    expect(look().querySelectorAll('img')).toHaveLength(1)
  })

  it('a file that cannot be read as a picture adds nothing, and one sentence under the field says so', async () => {
    vi.mocked(encode).mockRejectedValue(new Error('The picture could not be decoded'))
    act(() => button('Add a picture').click())
    await arrived()
    expect(field().value).toBe('')
    expect(look().querySelector('img')).toBeNull()
    expect(said()).toContain(PICTURE_TROUBLE.unreadable)
    // The next picture that comes in takes the sentence away.
    vi.mocked(encode).mockResolvedValue({ dataUrl: PNG, natural: { width: 1, height: 1 } })
    act(() => button('Add a picture').click())
    await arrived()
    expect(said()).not.toContain(PICTURE_TROUBLE.unreadable)
    expect(field().value).toBe('![what it shows](picture 1)')
  })

  it('a picture that is too large for an explanation even as the door wrote it adds nothing, and says so', async () => {
    vi.mocked(encode).mockResolvedValue({ dataUrl: `data:image/png;base64,iVBORw0KGgo${'A'.repeat(1_500_000)}`, natural: { width: 1600, height: 1600 } })
    act(() => button('Add a picture').click())
    await arrived()
    expect(field().value).toBe('')
    expect(said()).toContain(PICTURE_TROUBLE['too large'])
  })

  it('a picture the door does not draw for its pixels adds nothing, and the sentence advises what helps: to crop it or save it smaller, not to save it as a JPEG', async () => {
    vi.mocked(encode).mockRejectedValue(new Error('The picture has more pixels than this page draws', { cause: TOO_MANY_PIXELS }))
    act(() => button('Add a picture').click())
    await arrived()
    expect(field().value).toBe('')
    expect(said()).toContain('That picture is too large for an explanation (over 120 million pixels), so nothing was added. Crop it, or save it smaller.')
  })

  it('nothing is chosen in the file picker: nothing is added and nothing is said', async () => {
    vi.mocked(pickImageFiles).mockResolvedValue([])
    act(() => button('Add a picture').click())
    await arrived()
    expect(field().value).toBe('')
    expect(said().filter((one) => one !== null && Object.values(PICTURE_TROUBLE).includes(one as never))).toEqual([])
  })
})

describe('an explanation with a picture, opened to be changed', () => {
  it('lays the marks back into the field and takes the pictures into its hand: unchanged, "Done" writes nothing new', async () => {
    act(() => useUI.getState().openDialog(null))
    act(() => useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'See:' }] }, { block: 'picture', src: PNG, alt: 'The gate' }] }))
    const before = useDoc.getState().doc
    act(() => useUI.getState().openDialog('explain'))
    await arrived()
    expect(field().value).toBe('See:\n\n![The gate](picture 1)')
    expect(look().querySelector('img')?.getAttribute('alt')).toBe('The gate')
    done()
    expect(useDoc.getState().doc).toBe(before)
  })

  it('with four pictures there a fifth gets no line in the field: it would not be kept, and the dialog says so', async () => {
    act(() => useUI.getState().openDialog(null))
    const four: ExplanationBlock[] = ['one', 'two', 'three', 'four'].map((alt) => ({ block: 'picture', src: PNG, alt }))
    act(() => useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: four }))
    act(() => useUI.getState().openDialog('explain'))
    await arrived()
    const before = field().value
    expect(before).toContain('(picture 4)')
    act(() => button('Add a picture').click())
    await arrived()
    expect(field().value).toBe(before)
    expect(said()).toContain(PICTURES_AT_MOST)
    // A paste of two more: no line either, and "Done" has nothing new to write.
    expect(paste([FILE, FILE])).toBe(true)
    await arrived()
    expect(field().value).toBe(before)
    const kept = useDoc.getState().doc
    done()
    expect(useDoc.getState().doc).toBe(kept)
  })
})

describe('a video in the dialog of an explanation', () => {
  /** Eleven letters that name no video. */
  const ID = 'k3_Zq-7Lm0p'
  const TO_PASTE_OVER = 'paste the address of a video on YouTube'

  it('"Add a video" lays its line with the place of the address selected, and the help stands only while the field holds the line', () => {
    expect(said()).not.toContain(VIDEO_HELP)
    type('Reads the plan.')
    act(() => button('Add a video').click())
    expect(field().value).toBe(`Reads the plan.\n![](${TO_PASTE_OVER})`)
    expect(field().value.slice(field().selectionStart, field().selectionEnd)).toBe(TO_PASTE_OVER)
    expect(said()).toContain(VIDEO_HELP)
    type('Reads the plan.')
    expect(said()).not.toContain(VIDEO_HELP)
  })

  it('the pasted address makes the line the video: a plate in the look, its link counted among the new links, and "Done" keeps the letters alone', () => {
    type(`![A talk](https://youtu.be/${ID}?t=90&list=PLmadeUp0001)`)
    expect(look().querySelector('.explain__video strong')?.textContent).toBe('A talk')
    expect(look().querySelectorAll('iframe, img')).toHaveLength(0)
    expect(said()).toContain(VIDEO_HELP)
    expect(said().filter((line) => line?.includes('www.youtube.com'))).toEqual(['1 new link: www.youtube.com'])
    done()
    expect(shown()).toEqual([{ block: 'video', id: ID, name: 'A talk', start: 90 }])
  })

  it('says under the field that a name of 121 letters was cut, until the person cuts it back to 120', () => {
    const cut = 'The name of a video has 120 characters at most: the rest was left out.'
    type(`![${'n'.repeat(121)}](https://youtu.be/${ID})`)
    expect(said()).toContain(cut)
    expect(look().querySelector('.explain__video strong')?.textContent).toBe('n'.repeat(120))
    type(`![${'n'.repeat(120)}](https://youtu.be/${ID})`)
    expect(said()).not.toContain(cut)
    expect(look().querySelector('.explain__video strong')?.textContent).toBe('n'.repeat(120))
  })

  it('lays no line for a third video, and says why in the reader’s own sentence', () => {
    const two = `![One](https://youtu.be/${ID})\n![Two](https://youtu.be/${ID}?t=5)`
    type(two)
    act(() => button('Add a video').click())
    expect(field().value).toBe(two)
    expect(said()).toContain('An explanation has 2 videos at most: the rest were left out.')
  })
})
