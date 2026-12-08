// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notRead, refusedBound } from '../art/imageText'
import { DRAWN, standInImages } from '../art/testing/browserImages'
import { boundOf, HONEST, OVER_FULL, PNG_ADDRESS, svgAddress, wideBytes } from '../art/testing/madePictures'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { addImageFromFile, encode, footprintOfPicture } from './images'

/**
 * The doors by which a picture file or an address becomes an image (src/commands/images.ts): an SVG picture
 * that breaks a bound of the count is refused before the browser is handed it: the list of the addresses that
 * an image was made of (`standInImages`) stays empty.
 */

let handed: string[] = []

beforeEach(() => {
  handed = standInImages()
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const svgFile = (text: BlobPart, name = 'scribble.svg', type = 'image/svg+xml') => new File([text], name, { type })
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const shapes = () => Object.values(useDoc.getState().doc.nodes)

describe('the name of a file in the sentence that says why it was not added', () => {
  const refused = Object.values(OVER_FULL)[0]

  it('is cut as a shape’s name is', async () => {
    await addImageFromFile(svgFile(refused, `${'a'.repeat(60)}.svg`))
    expect(said()[0].startsWith(`“${'a'.repeat(39)}…” was not read`)).toBe(true)
  })

  it('reads on one line, without a mark that turns the direction of the words after it', async () => {
    await addImageFromFile(svgFile(refused, 'first\nsecond\u202Egvs.svg'))
    expect(said()).toHaveLength(1)
    expect(said()[0]).not.toMatch(/[\n\r\u202e]/)
  })

  it('gives way to "That picture" where the name shows nothing: blanks, a mark of direction, a mark of no width', async () => {
    await addImageFromFile(svgFile(refused, ' \u202e\u200b '))
    expect(said()).toEqual([notRead('That picture', boundOf(Object.keys(OVER_FULL)[0]))])
  })
})

describe.each(Object.entries(OVER_FULL))('an SVG picture that breaks the bound "%s"', (bound, text) => {
  it('is refused by the door of every picture file, and the browser is handed nothing', async () => {
    const refusal = await encode(svgFile(text)).catch((error: unknown) => error)
    expect(refusedBound(refusal)).toBe(boundOf(bound))
    expect(URL.createObjectURL).not.toHaveBeenCalled()
    expect(handed).toEqual([])
  })

  it('is not added as an image: the drawing says why in the words of the reader of SVG pictures', async () => {
    expect(await addImageFromFile(svgFile(text))).toBeNull()
    expect(said()).toEqual([notRead('“scribble.svg”', boundOf(bound))])
    expect(shapes()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is not measured by its address', async () => {
    expect(await footprintOfPicture(svgAddress(text))).toBeNull()
    expect(handed).toEqual([])
  })
})

describe('an SVG picture that hides what it holds', () => {
  it('is counted where its file says no type and its name ends in .svg', async () => {
    expect(await addImageFromFile(svgFile(OVER_FULL['too-many'], 'untyped.svg', ''))).toBeNull()
    expect(said()).toEqual([notRead('“untyped.svg”', 'too-many')])
    expect(handed).toEqual([])
  })

  it('is counted where its text has two bytes a letter', async () => {
    expect(await addImageFromFile(svgFile(wideBytes(OVER_FULL['too-deep'], true, true) as Uint8Array<ArrayBuffer>))).toBeNull()
    expect(said()).toEqual([notRead('“scribble.svg”', 'too-deep')])
    expect(handed).toEqual([])
  })

  it('is named "That picture" where it has no name', async () => {
    expect(await addImageFromFile(new Blob([OVER_FULL.declares], { type: 'image/svg+xml' }))).toBeNull()
    expect(said()).toEqual([notRead('That picture', 'declares')])
  })
})

describe('a picture of a drawing tool that is not taken as an image', () => {
  const svg = (inside: string, first = ''): string => `${first}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">${inside}</svg>`
  const INNER = svgAddress(svg('<rect width="4" height="4"/>'))
  const SHADOW = `<filter id="shadow">${'<feOffset/>'.repeat(7)}</filter>`
  const PLOT = '<defs><path id="dot" d="M0 3L3 0"/><clipPath id="plot"><rect width="400" height="300"/></clipPath></defs>'

  it.each([
    ['writes a style through a name of its DOCTYPE', svg('<rect style="&st0;" width="4" height="4"/>', '<!DOCTYPE svg [<!ENTITY st0 "fill:#1c7ed6;">]>'), 'it is written in a way that hides what it draws'],
    ['holds an SVG picture as the background of a label', svg(`<foreignObject width="40" height="40"><div xmlns="http://www.w3.org/1999/xhtml" style="background:url(${INNER})"/></foreignObject>`), 'it is written in a way that hides what it draws'],
    ['holds an SVG picture in a style sheet', svg(`<style>.logo{mask-image:url("${INNER}")}</style><rect class="logo" width="4" height="4"/>`), 'it is written in a way that hides what it draws'],
    ['has a label with "data:", a slash and a comma', svg('<g id="Data: sales/2024, Q1"><rect width="4" height="4"/></g>'), 'it holds a file that is not a picture'],
    ['has 400 shapes that each wear a drop shadow of seven steps', svg(`${SHADOW}${'<rect width="4" height="4" filter="url(#shadow)"/>'.repeat(400)}`), 'it asks a browser for more drawing than 50,000 copies of a shape'],
    ['is a plot of 10,000 points, each a clipped copy of one mark', svg(`${PLOT}${'<g clip-path="url(#plot)"><use href="#dot"/></g>'.repeat(10_000)}`), 'it asks a browser for more drawing than 50,000 copies of a shape'],
    ['has a mark at every corner of 200 lines whose outline an animation writes', svg(`<marker id="dot"><circle r="1"/></marker>${`<path d="M0 0" marker-mid="url(#dot)"><animate attributeName="d" to="M${' 1 1'.repeat(100)}"/></path>`.repeat(200)}`), 'it asks a browser for more drawing than 50,000 copies of a shape'],
    ['has an animation that names the shape around it', svg('<rect id="box" width="4" height="4"><animate href="#box" attributeName="width" to="8"/></rect>'), 'one of its parts copies itself'],
  ])('says why and how the picture still comes in, where it %s', async (_, text, why) => {
    expect(await addImageFromFile(svgFile(text, 'chart.svg'))).toBeNull()
    expect(said()).toEqual([`“chart.svg” was not read: ${why}. Save a simpler copy of it from a drawing tool, or save it as a PNG.`])
    expect(handed).toEqual([])
  })

  it('says of a picture whose first line names an encoding that is not read to save a copy in UTF-8', async () => {
    expect(await addImageFromFile(svgFile(svg('<rect width="4" height="4"/>', '<?xml version="1.0" encoding="Shift_JIS"?>'), 'chart.svg'))).toBeNull()
    expect(said()).toEqual(['“chart.svg” was not read: it names an encoding that is not read here. Save a UTF-8 copy of it from a drawing tool, or save it as a PNG.'])
    expect(handed).toEqual([])
  })

  it('is taken where its label says "data:" before a comma and names no type', async () => {
    const id = await addImageFromFile(svgFile(svg('<g id="Data: sales, 2024"><rect width="4" height="4"/></g>'), 'chart.svg'))
    expect(shapes()).toMatchObject([{ id, kind: 'image', imageSrc: DRAWN }])
    expect(said()).toEqual([])
  })
})

describe('a picture within the bounds', () => {
  it('an honest SVG file is handed to the browser once and added as the picture drawn of it', async () => {
    const id = await addImageFromFile(svgFile(HONEST, 'logo.svg'))
    expect(handed).toEqual(['blob:made-1'])
    expect(shapes()).toMatchObject([{ id, kind: 'image', imageSrc: DRAWN, label: 'Logo' }])
    expect(said()).toEqual([])
  })

  it('a PNG file goes its way: no byte of it is read to be counted', async () => {
    const png = new File([OVER_FULL['too-many']], 'photo.png', { type: 'image/png' })
    const read = vi.spyOn(png, 'arrayBuffer')
    expect(await encode(png)).toEqual({ dataUrl: DRAWN, natural: { width: 300, height: 150 } })
    expect(read).not.toHaveBeenCalled()
    expect(handed).toEqual(['blob:made-1'])
  })

  it('a PNG and an honest SVG picture are measured by their address as before', async () => {
    expect(await footprintOfPicture(PNG_ADDRESS)).toEqual({ width: 300, depth: 150 })
    expect(await footprintOfPicture(svgAddress(HONEST))).toEqual({ width: 300, depth: 150 })
    expect(handed).toEqual([PNG_ADDRESS, svgAddress(HONEST)])
  })
})
