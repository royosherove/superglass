import { describe, expect, it, vi } from 'vitest'
import { PICTURE_BYTES, PICTURE_FILE_BYTES, PICTURE_PIXELS } from '../../api/chatPictures.mjs'
import { MOST_PIXELS, TOO_MANY_PIXELS } from '../../commands/images'
import { PICTURE_TROUBLE } from '../explain/words'
import { PICTURE_SIDE, takePaste, takePicture } from './pictures'
import type { Door } from './pictures'
import { NOTHING_TO_PASTE } from './words'

/** A pasted picture on its way into the chat: what the door is asked and what comes of its answer, and what a paste brings. No canvas: the door is handed in. */

/** A data address of a JPEG of so many bytes, as the door writes one. */
const jpeg = (bytes: number): string => {
  const made = new Uint8Array(bytes)
  made.set([0xff, 0xd8, 0xff, 0xe0])
  return `data:image/jpeg;base64,${Buffer.from(made).toString('base64')}`
}
const FILE = new Blob(['a picture'], { type: 'image/png' })
/** A door that answers a picture of `natural` px: of `first` bytes at the first side, of `second` at the second. */
const doorOf = (natural: { width: number; height: number }, first: number, second = first): Door => vi.fn<Door>(async (_file, _light, side) => ({ dataUrl: jpeg(side === PICTURE_SIDE ? first : second), natural }))

describe('a picture taken through the door', () => {
  it('is asked for at 2,576 px, on white, and says its kind, its bytes and its px as drawn', async () => {
    const door = doorOf({ width: 1280, height: 720 }, 4000)
    expect(await takePicture(FILE, door)).toEqual({ data: jpeg(4000), type: 'image/jpeg', bytes: 4000, width: 1280, height: 720 })
    expect(door).toHaveBeenCalledTimes(1)
    expect(door).toHaveBeenCalledWith(FILE, false, 2576, true)
  })

  it('says the px it came with where it was made smaller', async () => {
    expect(await takePicture(FILE, doorOf({ width: 5120, height: 2880 }, 4000))).toEqual({ data: jpeg(4000), type: 'image/jpeg', bytes: 4000, width: 2576, height: 1449, from: { width: 5120, height: 2880 } })
  })

  it('what is over 2 MB at 2,576 px is asked for again at 1,600', async () => {
    const door = doorOf({ width: 5120, height: 2880 }, PICTURE_BYTES + 1, PICTURE_BYTES)
    expect(await takePicture(FILE, door)).toEqual({ data: jpeg(PICTURE_BYTES), type: 'image/jpeg', bytes: PICTURE_BYTES, width: 1600, height: 900, from: { width: 5120, height: 2880 } })
    expect(vi.mocked(door).mock.calls.map(([, light, side, onWhite]) => [light, side, onWhite])).toEqual([
      [false, 2576, true],
      [false, 1600, true],
    ])
  })

  it('what is over 2 MB there too is too large', async () => {
    expect(await takePicture(FILE, doorOf({ width: 5120, height: 2880 }, PICTURE_BYTES + 1))).toEqual({ trouble: 'too large' })
  })

  it('a door that refuses a picture for its px says a picture that is too heavy to read here, and not a file that could not be read', async () => {
    const refused = new Error('The picture has more pixels than this page draws', { cause: TOO_MANY_PIXELS })
    expect(await takePicture(FILE, async () => Promise.reject(refused))).toEqual({ trouble: 'too heavy' })
  })

  it('a door that throws, or answers what is no picture, could not read it', async () => {
    expect(await takePicture(FILE, async () => Promise.reject(new Error('The picture is empty')))).toEqual({ trouble: 'unreadable' })
    expect(await takePicture(FILE, async () => ({ dataUrl: 'data:text/plain;base64,aGVsbG8=', natural: { width: 1, height: 1 } }))).toEqual({ trouble: 'unreadable' })
  })
})

describe('a picture the door is not asked for', () => {
  /** A PNG's beginning that says a size in px of itself: a file of a few bytes whatever it says. */
  const pngOf = (width: number, height: number): Blob => {
    const bytes = new Uint8Array(33)
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
    new DataView(bytes.buffer).setUint32(16, width)
    new DataView(bytes.buffer).setUint32(20, height)
    return new Blob([bytes], { type: 'image/png' })
  }
  const door = (): Door => vi.fn<Door>(async () => ({ dataUrl: jpeg(4000), natural: { width: 1280, height: 720 } }))

  it('a file whose own first bytes say more pixels than the door draws is too heavy: the door is not asked', async () => {
    const asked = door()
    expect(await takePicture(pngOf(20000, 20000), asked)).toEqual({ trouble: 'too heavy' })
    expect(asked).not.toHaveBeenCalled()
  })

  it('so is a WebP, whose head says its pixels too: the one reader of a picture\'s head reads all four kinds', async () => {
    const asked = door()
    // Extended: 16,383 x 16,383 px, each side written as its px less one in 24 bits, the low byte first.
    const head = Uint8Array.from([...'RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0'].map((letter) => letter.charCodeAt(0)).concat([0xfe, 0x3f, 0, 0xfe, 0x3f, 0]))
    expect(await takePicture(new Blob([head], { type: 'image/webp' }), asked)).toEqual({ trouble: 'too heavy' })
    expect(asked).not.toHaveBeenCalled()
  })

  it('a file of more bytes than the door reads for a message is too heavy: the door is not asked', async () => {
    const asked = door()
    const heavy = Object.defineProperty(pngOf(640, 400), 'size', { value: PICTURE_FILE_BYTES + 1 })
    expect(await takePicture(heavy, asked)).toEqual({ trouble: 'too heavy' })
    expect(asked).not.toHaveBeenCalled()
  })

  it('a picture at the bounds is asked for as every picture is', async () => {
    const asked = door()
    expect(await takePicture(pngOf(MOST_PIXELS / 10000, 10000), asked)).toMatchObject({ type: 'image/jpeg' })
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('the server takes no picture of more pixels than the door draws, and the door draws every picture the server takes', () => {
    expect(PICTURE_PIXELS).toBe(MOST_PIXELS)
  })
})

describe('what a paste brings into the chat', () => {
  const SHOT = new File(['png'], 'image.png', { type: 'image/png' })
  const BOX = {} as Element
  const BUTTON = {} as Element
  interface Pasted {
    files?: File[]
    items?: File[]
    words?: string
    on?: Element
  }
  /** A paste as the composer hears it, and what came of it: whether it was prevented, what was taken, what was said. */
  function paste({ files = [], items = [], words = '', on = BOX }: Pasted) {
    const prevented = vi.fn()
    const chat = { addPictures: vi.fn(async (_files: File[]) => undefined), refusePaste: vi.fn((_why: string) => undefined) }
    const clipboardData = { files, items: items.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })), getData: (kind: string) => (kind === 'text/plain' ? words : '') } as unknown as DataTransfer
    takePaste({ clipboardData, target: on, preventDefault: prevented }, BOX, chat)
    return { prevented: prevented.mock.calls.length > 0, taken: chat.addPictures.mock.calls[0]?.[0] ?? null, said: chat.refusePaste.mock.calls[0]?.[0] ?? null }
  }

  it.each<[string, Pasted, boolean]>([
    ['a picture alone', { files: [SHOT] }, true],
    ['a picture with words of the person\'s own, in the box: the browser types them', { files: [SHOT], words: 'Review\nMerge' }, false],
    ['the same with the keyboard on a button of the composer, where nothing can be typed', { files: [SHOT], words: 'Review\nMerge', on: BUTTON }, true],
    ['a picture with a line that names its file', { files: [SHOT], words: '/Users/ada/Desktop/image.png' }, true],
    ['a picture with a line that is an https address', { files: [SHOT], words: 'https://example.com/arch.png' }, true],
    ['a picture with a line that is a blob address', { files: [SHOT], words: 'blob:https://example.com/9f2c' }, true],
    ['a picture with a line that is a data address', { files: [SHOT], words: 'data:image/png;base64,iVBORw0KGgo=' }, true],
  ])('%s: taken', (_name, pasted, prevented) => {
    expect(paste(pasted)).toEqual({ prevented, taken: [SHOT], said: null })
  })

  it('a file with no type is taken: the door tells what it is', () => {
    const untyped = new File(['?'], 'capture', { type: '' })
    expect(paste({ files: [untyped] })).toEqual({ prevented: true, taken: [untyped], said: null })
  })

  it('where the paste holds no file of its own, the files of its items are read', () => {
    expect(paste({ items: [SHOT] })).toEqual({ prevented: true, taken: [SHOT], said: null })
  })

  it('a file that is no picture, with its name: prevented, nothing is typed, and one sentence says so', () => {
    const plan = new File(['%PDF-1.7'], 'plan.pdf', { type: 'application/pdf' })
    expect(paste({ files: [plan], words: 'plan.pdf' })).toEqual({ prevented: true, taken: null, said: PICTURE_TROUBLE.unreadable })
  })

  it('nothing at all: one sentence says so, and nothing is prevented', () => {
    expect(paste({})).toEqual({ prevented: false, taken: null, said: NOTHING_TO_PASTE })
    expect(paste({ words: '  \n' })).toEqual({ prevented: false, taken: null, said: NOTHING_TO_PASTE })
  })

  it('words alone are not touched, and neither is a file that is no picture beside words of the person\'s own', () => {
    expect(paste({ words: 'Add a cache in front of the database' })).toEqual({ prevented: false, taken: null, said: null })
    expect(paste({ files: [new File(['%PDF'], 'plan.pdf', { type: 'application/pdf' })], words: 'See the plan' })).toEqual({ prevented: false, taken: null, said: null })
  })

  it('words alone that were heard on a button of the waiting pictures are laid in the message box, and the paste is prevented: the drawing takes nothing', () => {
    const intoBox = vi.fn((_words: string) => undefined)
    const prevented = vi.fn()
    const chat = { addPictures: vi.fn(async (_files: File[]) => undefined), refusePaste: vi.fn((_why: string) => undefined) }
    const clipboardData = { files: [], items: [], getData: (kind: string) => (kind === 'text/plain' ? 'a gate' : '') } as unknown as DataTransfer
    takePaste({ clipboardData, target: BUTTON, preventDefault: prevented }, BOX, chat, intoBox)
    expect([prevented.mock.calls.length, intoBox.mock.calls, chat.addPictures.mock.calls, chat.refusePaste.mock.calls]).toEqual([1, [['a gate']], [], []])
  })

  it('a picture with words of the person\'s own that was heard on a button: the picture is taken, and the words are laid in the message box; a line that is only the picture\'s address is laid nowhere', () => {
    const heard = (words: string) => {
      const intoBox = vi.fn((_words: string) => undefined)
      const prevented = vi.fn()
      const chat = { addPictures: vi.fn(async (_files: File[]) => undefined), refusePaste: vi.fn((_why: string) => undefined) }
      const clipboardData = { files: [SHOT], items: [], getData: (kind: string) => (kind === 'text/plain' ? words : '') } as unknown as DataTransfer
      takePaste({ clipboardData, target: BUTTON, preventDefault: prevented }, BOX, chat, intoBox)
      return [prevented.mock.calls.length, intoBox.mock.calls, chat.addPictures.mock.calls]
    }
    expect(heard('Review\nMerge')).toEqual([1, [['Review\nMerge']], [[[SHOT]]]])
    expect(heard('https://example.com/arch.png')).toEqual([1, [], [[[SHOT]]]])
  })

  it('a paste with no clipboard is left alone', () => {
    const chat = { addPictures: vi.fn(async (_files: File[]) => undefined), refusePaste: vi.fn((_why: string) => undefined) }
    takePaste({ clipboardData: null, target: BOX, preventDefault: () => undefined }, BOX, chat)
    expect([chat.addPictures.mock.calls, chat.refusePaste.mock.calls]).toEqual([[], []])
  })
})
