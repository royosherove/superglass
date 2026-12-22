import { describe, expect, it, vi } from 'vitest'
import { encode, TOO_MANY_PIXELS } from '../../commands/images'
import { droppedWithWords, pastedPictures, pastedWithWords, pictureFromFile } from './pictures'

vi.mock('../../commands/images', async (original) => ({ ...(await original<typeof import('../../commands/images')>()), encode: vi.fn() }))

/** What a paste carries, as far as the dialog asks it: its files, and its words as plain text. */
const paste = (files: Array<{ name: string; type: string }>, words = ''): DataTransfer =>
  ({ files, getData: (kind: string) => (kind === 'text/plain' ? words : '') }) as unknown as DataTransfer

const SHOT = { name: 'image.png', type: 'image/png' }

describe('a file the door does not bring in', () => {
  it('for its px is too heavy to read, which is not "too large for an explanation": saving it as a JPEG would not help; one the door could not read is a file that could not be read', async () => {
    vi.mocked(encode)
      .mockRejectedValueOnce(new Error('The picture has more pixels than this page draws', { cause: TOO_MANY_PIXELS }))
      .mockRejectedValueOnce(new Error('The picture is empty'))
    const file = new Blob(['picture'])
    expect([await pictureFromFile(file), await pictureFromFile(file)]).toEqual([{ trouble: 'too heavy' }, { trouble: 'unreadable' }])
  })
})

describe('the pictures a paste carries', () => {
  it('are its files that are pictures: a copied screenshot, a picture copied in another program', () => {
    expect(pastedPictures(paste([SHOT]))).toEqual([SHOT])
    expect(pastedPictures(paste([SHOT, { name: 'notes.txt', type: 'text/plain' }, { name: 'gate.jpg', type: 'image/jpeg' }]))).toEqual([SHOT, { name: 'gate.jpg', type: 'image/jpeg' }])
    expect(pastedPictures(paste([]))).toEqual([])
  })

  it('are none where the paste carries words of its own: cells and slides come with a picture of themselves, and the words were copied', () => {
    expect(pastedPictures(paste([SHOT], 'Words copied from a spreadsheet'))).toEqual([])
    expect(pastedPictures(paste([SHOT], 'Review\nMerge'))).toEqual([])
  })

  it('a copied file carries its own name or path as its words: it is still the picture that was copied', () => {
    expect(pastedPictures(paste([SHOT], 'image.png'))).toEqual([SHOT])
    expect(pastedPictures(paste([SHOT], ' /home/me/Pictures/image.png\n'))).toEqual([SHOT])
    expect(pastedPictures(paste([SHOT, { name: 'gate.jpg', type: 'image/jpeg' }], 'image.png\r\ngate.jpg'))).toHaveLength(2)
    expect(pastedPictures(paste([SHOT], 'image.png and a word of my own'))).toEqual([])
  })
})

describe('a line of a paste that is an address alone', () => {
  it('is no words of the person\'s: a picture copied in a browser comes with its address beside it', () => {
    for (const address of ['https://example.com/arch.png', 'http://example.com/arch.png', 'blob:https://example.com/9f2c', 'data:image/png;base64,iVBORw0KGgo=', 'file:///Users/ada/arch.png', ' HTTPS://EXAMPLE.COM/A.PNG ']) {
      expect(pastedPictures(paste([SHOT], address)), address).toEqual([SHOT])
    }
    expect(pastedPictures(paste([SHOT], 'image.png\nhttps://example.com/arch.png'))).toEqual([SHOT])
  })

  it('words beside an address are still words', () => {
    expect(pastedPictures(paste([SHOT], 'see https://example.com'))).toEqual([])
    expect(pastedPictures(paste([SHOT], 'https://example.com and more'))).toEqual([])
    expect(pastedPictures(paste([SHOT], 'mailto:ada@example.com'))).toEqual([])
  })
})

describe('what a paste brings into a box that takes pictures AND words', () => {
  const PDF = { name: 'plan.pdf', type: 'application/pdf' }
  /** A paste whose files come as items alone, as some browsers hand a copied picture over. */
  const asItems = (files: Array<{ name: string; type: string }>, words = ''): DataTransfer =>
    ({ files: [], items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }, ...files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file }))], getData: (kind: string) => (kind === 'text/plain' ? words : '') }) as unknown as DataTransfer

  it.each<[string, DataTransfer, { pictures: unknown[]; others: unknown[]; ownWords: boolean }]>([
    ['a screenshot copied to the clipboard', paste([SHOT]), { pictures: [SHOT], others: [], ownWords: false }],
    ['a picture copied in a browser, with its address', paste([SHOT], 'https://example.com/arch.png'), { pictures: [SHOT], others: [], ownWords: false }],
    ['a picture file copied in the Finder, with its name', paste([SHOT], 'image.png'), { pictures: [SHOT], others: [], ownWords: false }],
    ['boxes copied with their words out of a slide', paste([SHOT], 'Review\nMerge'), { pictures: [SHOT], others: [], ownWords: true }],
    ['a file that is no picture, with its name', paste([PDF], 'plan.pdf'), { pictures: [], others: [PDF], ownWords: false }],
    ['a file that is no picture beside words', paste([PDF], 'See the plan'), { pictures: [], others: [PDF], ownWords: true }],
    ['words alone', paste([], 'Add a cache'), { pictures: [], others: [], ownWords: true }],
    ['nothing a page can read', paste([]), { pictures: [], others: [], ownWords: false }],
  ])('%s', (_name, data, brings) => {
    expect(pastedWithWords(data)).toEqual(brings)
  })

  it('a file that says no type is among the pictures: the door tells what it is', () => {
    const untyped = { name: 'capture', type: '' }
    expect(pastedWithWords(paste([untyped, PDF]))).toEqual({ pictures: [untyped], others: [PDF], ownWords: false })
  })

  it('with no file among its files, the files of its items are read', () => {
    expect(pastedWithWords(asItems([SHOT, PDF], 'image.png'))).toEqual({ pictures: [SHOT], others: [PDF], ownWords: false })
  })
})

describe('what a drop of files brings', () => {
  const KILN = { name: 'kiln.png', type: 'image/png' }
  const TARIFF = { name: 'tariff.pdf', type: 'application/pdf' }
  const ON_A_PAGE = 'https://pictures.example/kiln.png'
  /** The markup that a browser lays beside a picture dragged out of a page, its first sign written by its number. */
  const MARKUP = `${String.fromCodePoint(0x3c)}img src="${ON_A_PAGE}">`
  /** A drop as a browser hands it over: its files, its words as plain text and, out of a web page, its markup. */
  const drop = (files: Array<{ name: string; type: string }>, words = '', markup = ''): DataTransfer =>
    ({ files, getData: (kind: string) => (kind === 'text/plain' ? words : kind === 'text/html' ? markup : '') }) as unknown as DataTransfer

  it.each<[string, DataTransfer, { files: unknown[]; ownWords: boolean }]>([
    ['one picture file and no words', drop([KILN]), { files: [KILN], ownWords: false }],
    ['a file with its own name as the words', drop([KILN], 'kiln.png'), { files: [KILN], ownWords: false }],
    ['a file with its path as the words', drop([KILN], '/srv/photos/kiln.png'), { files: [KILN], ownWords: false }],
    ['a file that is no picture with its path as the words', drop([TARIFF], '/opt/papers/tariff.pdf'), { files: [TARIFF], ownWords: false }],
    ['a picture and a file that is none, with both paths as the words', drop([KILN, TARIFF], '/srv/photos/kiln.png\n/opt/papers/tariff.pdf'), { files: [KILN, TARIFF], ownWords: false }],
    ['a picture dragged out of a web page: a file, its address alone as the words, markup beside it', drop([KILN], ON_A_PAGE, MARKUP), { files: [KILN], ownWords: false }],
    ['a picture of a web page that comes with no file', drop([], ON_A_PAGE, MARKUP), { files: [], ownWords: false }],
    ['a sentence of the person beside a file', drop([KILN], 'Fire the kiln at six'), { files: [KILN], ownWords: true }],
    ['a path beside a sentence of the person', drop([TARIFF], '/opt/papers/tariff.pdf\nRead it before Monday'), { files: [TARIFF], ownWords: true }],
  ])('%s', (_name, data, brings) => {
    expect(droppedWithWords(data)).toEqual(brings)
  })

  it('a transfer with no list of files carries none, and nothing is thrown', () => {
    const wordsAlone = { getData: (kind: string) => (kind === 'text/plain' ? 'Soon.' : '') } as unknown as DataTransfer
    expect(droppedWithWords(wordsAlone)).toEqual({ files: [], ownWords: true })
  })
})
