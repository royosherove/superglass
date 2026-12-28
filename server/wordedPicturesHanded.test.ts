import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { LETTERS_SAY } from '../src/art/lettersPath'
import { lookAtPackSets } from '../src/extend/icons/packSetsHere'
import { PACK_FILE, PACK_LIMITS } from '../src/extend/packs/manifest'
import type { PackIcons, PackShapes } from '../src/extend/packs/manifest'
import { IN_A_GROUP } from '../src/extend/packs/wordedPictures'
import { pictureOfShapeHere } from '../src/packs/shapesHere'
import { startServer } from './app'
import type { RunningServer } from './app'
import { lay, smallFile, SVG } from './packInstall/testing/laid'
import { holdPackSetsOf, PACKS_FOLDER, picturesNotDrawn, readPack } from './packs'

/**
 * A pack that stands in the folder of packs of a workspace, copied there by hand, whose pictures hold a word:
 * each place of the server that hands the text of a picture hands it with the word as paths, a picture whose
 * word is not kept whole is handed as it came, and the check of the folder says both. Held with the packs of a
 * made-up tannery.
 */

/** How often the reader of the words was asked, by the text that it was handed. */
const reader = vi.hoisted(() => ({ asked: new Map<string, number>() }))
vi.mock('../src/extend/packs/wordedPictures', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/extend/packs/wordedPictures')>()
  return {
    ...real,
    pictureWorded: (text: string) => {
      reader.asked.set(text, (reader.asked.get(text) ?? 0) + 1)
      return real.pictureWorded(text)
    },
  }
})

const XMLNS = 'xmlns="http://www.w3.org/2000/svg"'
const HIDE = '<rect x="4" y="4" width="112" height="72" fill="#d9c7a8" data-role="body"/>'
const worded = (letters: string, pad = ''): string => `<svg ${XMLNS} viewBox="0 0 120 80">${HIDE}${pad}<text x="12" y="48" font-size="14" fill="#40301f" data-raise="1">${letters}</text></svg>`
const VAT = JSON.stringify({ name: 'Vat', hint: 'One vat of the yard', group: 'Work and code', kind: 'box' })
const HIDES = worded('Hides')
const BARK = worded('Bark 3')
const LONG = worded('b'.repeat(41))
/** A picture that is within the bytes of a picture as it came and past them once its word is paths. */
const FULL = worded('B'.repeat(40), ' '.repeat(PACK_LIMITS.svgBytes - worded('B'.repeat(40)).length))
/** A picture whose word stands inside a group that moves it. */
const GROUPED = BARK.replace(/<text.*<\/text>/, '<g transform="translate(6 6)">$&</g>')
const ONLY_A_LONG_WORD = `<svg ${XMLNS} viewBox="0 0 120 80"><text x="12" y="48" font-size="14">${'b'.repeat(41)}</text></svg>`

let root: string
let server: RunningServer
let dir: string

/** Lays a pack of one shape with its picture and one picture to place under a name in the workspace's folder of packs. */
const stands = (id: string, shapePicture: string, icon: string): string =>
  lay(path.join(dir, PACKS_FOLDER, id), { [PACK_FILE]: smallFile(`Tannery ${id}`, 'shapes', 'icons'), shapes: { 'vat.json': VAT, 'vat.svg': shapePicture }, icons: { 'bark.svg': icon } })

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'worded-pictures-handed-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  for (const folder of [dir, appDir]) fs.mkdirSync(folder)
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  stands('tannery', HIDES, BARK)
  stands('long', LONG, LONG)
  stands('full', FULL, SVG)
  stands('grouped', GROUPED, GROUPED)
  stands('plain', SVG, SVG)
  server = await startServer({ dir, port: 0, appDir, watch: false })
})

beforeEach(() => reader.asked.clear())

afterAll(async () => {
  await server.close()
  // The look of the last row is of a folder that goes now: the next look of this process hands nothing of it.
  holdPackSetsOf(path.join(root, 'nowhere'))
  lookAtPackSets()
  fs.rmSync(root, { recursive: true, force: true })
})

async function iconOf(id: string): Promise<string | undefined> {
  const answer = await fetch(`${server.url}/api/packs/${id}/icons?name=bark`)
  expect(answer.status).toBe(200)
  return ((await answer.json()) as PackIcons).icons[0]?.svg
}

async function shapePictureOf(id: string): Promise<string | null | undefined> {
  const answer = await fetch(`${server.url}/api/packs/${id}/shapes?name=vat&svg=1`)
  expect(answer.status).toBe(200)
  const [shape] = ((await answer.json()) as PackShapes).shapes
  return 'svg' in shape ? shape.svg : undefined
}

/** The picture of the shape as a batch of an agent is handed it, by the way that a look at the packs hands on. */
function readByALook(id: string): string | null {
  holdPackSetsOf(dir)
  lookAtPackSets()
  return pictureOfShapeHere(id, 'vat', dir)
}

/** Whether a text is svg, rect and path elements and nothing else, with a path among them. */
const pathsAlone = (text: string | null | undefined): boolean => typeof text === 'string' && text.includes('<path d="') && text.replace(/<(svg|rect|path)\b[^<>]*>/g, '') === '</svg>'

describe('a pack that stands, with a word in the picture of a shape and in a picture to place', () => {
  it('hands the picture to place with its word as paths and no text element', async () => {
    expect(pathsAlone(await iconOf('tannery'))).toBe(true)
  })

  it('hands the picture of the shape with its word as paths, to a page that asks for the pictures and to a look alike', async () => {
    const toAPage = await shapePictureOf('tannery')
    expect(pathsAlone(toAPage)).toBe(true)
    expect(readByALook('tannery')).toBe(toAPage)
  })

  it('asks the reader of the words once for the same picture, however often a page and a look ask for it, and again for another text under its name', async () => {
    stands('vat-yard', worded('Alum'), worded('Oak'))
    const first = [await iconOf('vat-yard'), await shapePictureOf('vat-yard')]
    expect([await iconOf('vat-yard'), await shapePictureOf('vat-yard')]).toEqual(first)
    expect(readByALook('vat-yard')).toBe(first[1])
    expect([...reader.asked]).toEqual([[worded('Oak'), 1], [worded('Alum'), 1]])

    stands('vat-yard', worded('Alum'), worded('Ash'))
    const other = await iconOf('vat-yard')
    expect([pathsAlone(other), other === first[0], reader.asked.get(worded('Ash'))]).toEqual([true, false, 1])
  })

  it('keeps no more of them than the pictures of one pack may weigh: past that the first is read anew', async () => {
    const heavy = (at: number): string => worded(`No ${at}`, ' '.repeat(190_000))
    const names = Array.from({ length: Math.ceil(PACK_LIMITS.packBytes / 190_000) }, (_, at) => `n${at}`)
    for (const half of [0, 1]) lay(path.join(dir, PACKS_FOLDER, `heavy-${half}`), { [PACK_FILE]: smallFile(`Heavy ${half}`, 'icons'), icons: Object.fromEntries(names.flatMap((name, at) => (at % 2 === half ? [[`${name}.svg`, heavy(at)]] : []))) })
    const ask = async (at: number): Promise<void> => void (await (await fetch(`${server.url}/api/packs/heavy-${at % 2}/icons?name=n${at}`)).text())
    for (const at of names.keys()) await ask(at)
    await ask(names.length - 1)
    await ask(0)
    expect([reader.asked.get(heavy(names.length - 1)), reader.asked.get(heavy(0))]).toEqual([1, 2])
  })

  it('asks the reader once for a picture that is handed as it came for its words, and hands it so each time', async () => {
    stands('stiff', SVG, worded('h'.repeat(42)))
    expect([await iconOf('stiff'), await iconOf('stiff')]).toEqual([worded('h'.repeat(42)), worded('h'.repeat(42))])
    expect(reader.asked.get(worded('h'.repeat(42)))).toBe(1)
  })

  it('hands a picture with a word of 41 letters as it came, at each of the three places', async () => {
    expect([await iconOf('long'), await shapePictureOf('long'), readByALook('long')]).toEqual([LONG, LONG, LONG])
  })

  it('hands a picture that passes the bytes of a picture only once its word is paths as it came', async () => {
    expect(Buffer.byteLength(FULL)).toBe(PACK_LIMITS.svgBytes)
    expect([await shapePictureOf('full'), readByALook('full')]).toEqual([FULL, FULL])
  })

  it('hands a picture without a text element as the very text of its file', async () => {
    expect([await iconOf('plain'), await shapePictureOf('plain'), readByALook('plain')]).toEqual([SVG, SVG, SVG])
  })
})

describe('the check of a folder whose pictures hold a word', () => {
  const checked = (id: string): ReturnType<typeof picturesNotDrawn> => picturesNotDrawn(readPack(path.join(dir, PACKS_FOLDER, id), id))

  it('says what became of the words of both pictures and leaves none out, each picture read once', () => {
    const found = checked('tannery')
    expect(found).toEqual({ icons: [], shapes: [], left: [], redrawn: [], words: expect.stringMatching(/^2 <text> elements were laid as \d+ paths of the outlines of 11 letters /) })
    expect([...reader.asked.values()]).toEqual([1, 1])
  })

  it('says one line to look at for a picture whose word is not kept whole, with the fixed sentence of the walk, and leaves it in', () => {
    const line = (file: string): string => `"${file}" is drawn without its words: a picture keeps a word only as paths of its letters. ${LETTERS_SAY.long}`
    expect(checked('long')).toEqual({ icons: [], shapes: [], left: [], redrawn: [line('icons/bark.svg'), line('shapes/vat.svg')] })
  })

  it('says one line to look at for a picture whose word stands inside a group that moves it, and such a picture is handed as it came', async () => {
    const line = (file: string): string => `"${file}" is drawn without its words: a picture keeps a word only as paths of its letters. ${IN_A_GROUP}`
    expect(checked('grouped')).toEqual({ icons: [], shapes: [], left: [], redrawn: [line('icons/bark.svg'), line('shapes/vat.svg')] })
    expect([await iconOf('grouped'), await shapePictureOf('grouped'), readByALook('grouped')]).toEqual([GROUPED, GROUPED, GROUPED])
  })

  it('leaves a picture that is a word of 41 letters and nothing else out as one that draws nothing', () => {
    stands('bare', ONLY_A_LONG_WORD, SVG)
    const found = checked('bare')
    expect(found.shapes).toEqual(['vat'])
    expect(found.left).toEqual(['"shapes/vat.svg" is not drawn: It has no element that draws: no path, rect, circle, ellipse, line, polyline or polygon.'])
    expect(found.redrawn).toEqual([])
  })

  it('says nothing new of a pack without a text element', () => {
    expect(checked('plain')).toEqual({ icons: [], shapes: [], left: [], redrawn: [] })
  })
})
