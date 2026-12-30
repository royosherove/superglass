import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BOLD_HASH, fileMade, fontSaid, REGULAR_HASH, typeSaid } from '../look/testing/fontsMadeUp'
import type { BrandType } from '../look/brandType'
import { useUI } from '../store/uiStore'
import { labelFont } from './fonts'

/** The addresses that were asked, and the faces that the page was given. */
const asked: string[] = []
const given: { family: string; weight?: string }[] = []
let answer: (hash: string) => Response

const fontCame = () => new Response(fileMade(), { headers: { 'content-type': 'font/ttf' } })

/** The module anew: a page that has asked for nothing yet. */
const page = async () => (vi.resetModules(), import('./brandFaces'))
const said = async (): Promise<string[]> => (await import('../store/uiStore')).useUI.getState().toasts.map(({ message }) => message)

beforeEach(() => {
  asked.length = 0
  given.length = 0
  answer = fontCame
  useUI.setState({ toasts: [] })
  vi.stubGlobal('fetch', async (url: string) => (asked.push(url), answer(url.slice(url.lastIndexOf('/') + 1))))
  vi.stubGlobal(
    'FontFace',
    class {
      family: string
      weight: string
      constructor(family: string, _bytes: ArrayBuffer, { weight }: { weight: string }) {
        this.family = family
        this.weight = weight
      }
      load = async () => this
    },
  )
  vi.stubGlobal('document', { fonts: { add: ({ family, weight }: { family: string; weight: string }) => given.push({ family, weight }) } })
  let made = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:font-${++made}`)
})

describe('the font of a brand on the page', () => {
  const one: BrandType = typeSaid(fontSaid(420))
  const two: BrandType = typeSaid(fontSaid(420, 610))

  it('is asked for once by the hash of its file, and named by what it is', async () => {
    const { brandFace, brandFaceNow } = await page()
    expect(brandFaceNow(one)).toBeNull()
    const [first, second] = await Promise.all([brandFace(one), brandFace(one)])
    expect(first).toEqual({ regular: 'blob:font-1', bold: 'blob:font-1' })
    expect(second).toBe(first)
    expect(brandFaceNow(one)).toBe(first)
    expect(asked).toEqual([`/api/fonts/${REGULAR_HASH}`])
    expect(given).toEqual([{ family: one.id, weight: '1 1000' }])
    expect(await said()).toEqual([])
  })

  it('brings its bold cut with it where the brand has one', async () => {
    const { brandFace, wordFile } = await page()
    const face = await brandFace(two)
    expect([...asked].sort()).toEqual([`/api/fonts/${REGULAR_HASH}`, `/api/fonts/${BOLD_HASH}`])
    expect(given.map(({ weight }) => weight).sort()).toEqual(['1 599', '600 1000'])
    expect([wordFile(false, false, two, face), wordFile(true, true, two, face)]).toEqual([face!.regular, face!.bold])
  })

  it.each([
    ['the server has no such file', () => new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })],
    ['a page comes back in its place', () => new Response('<p>', { headers: { 'content-type': 'text/html' } })],
  ])('gives way to the usual font, and the page says so once, where %s', async (_, comes) => {
    answer = comes
    const { brandFace, notHere, wordFile } = await page()
    expect(await brandFace(one)).toBeNull()
    expect(await brandFace(one)).toBeNull()
    expect(asked).toHaveLength(1)
    expect(wordFile(true, false, one, null)).toBe(labelFont(true, false))
    expect(await said()).toEqual([notHere(one)])
  })

  it('is not drawn in where it lacks a letter that the drawing says it has, and the page says so once', async () => {
    answer = () => new Response(fileMade('Oven'), { headers: { 'content-type': 'font/ttf' } })
    const { brandFace, brandFaceNow, lacksLetters, wordFile } = await page()
    expect(await brandFace(one)).toBeNull()
    expect([await brandFace(one), brandFaceNow(one)]).toEqual([null, null])
    expect(wordFile(false, false, one, brandFaceNow(one))).toBe(labelFont(false, false))
    expect(await said()).toEqual([lacksLetters(one)])
    // Another drawing says of the same font what it has.
    const honest = fontSaid(420)
    honest.cuts!.regular!.widths = [[0x4f, [420]], [0x65, [420]], [0x6e, [420]], [0x76, [420]]]
    expect(await brandFace(typeSaid(honest))).toEqual({ regular: 'blob:font-1', bold: 'blob:font-1' })
    expect(asked).toHaveLength(1)
  })

  it('is another font where only the end of its hash is another', async () => {
    const [like, other] = [fontSaid(420), fontSaid(420)]
    other.cuts!.regular!.hash = `${REGULAR_HASH.slice(0, 63)}0`
    answer = (hash) => (hash === REGULAR_HASH ? fontCame() : new Response('{}', { status: 404 }))
    const { brandFace } = await page()
    expect(await brandFace(typeSaid(other))).toBeNull()
    expect(await brandFace(typeSaid(like))).not.toBeNull()
    expect(asked).toHaveLength(2)
  })

  it('says the name of a font without the marks that turn a line round', async () => {
    const { lacksLetters, notHere } = await page()
    const turned = typeSaid({ ...fontSaid(420), name: `Kettle${String.fromCodePoint(0x202e)} Sans` })
    for (const says of [notHere, lacksLetters]) expect(says(turned)).toContain('"Kettle Sans"')
  })

  it('leaves the usual font and the monospace one where they were', async () => {
    const { wordFile } = await page()
    expect(wordFile(true, true, undefined, null)).toBe(labelFont(true, true))
    expect(wordFile(false, false, 'mono', null)).toBe(labelFont(false, false, 'mono'))
    expect(asked).toEqual([])
  })
})
