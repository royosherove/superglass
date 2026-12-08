import { describe, expect, it } from 'vitest'
import { GREY, nameNumber, readMtl } from './mtl'
import { packedColour } from './stored'
import { mtlText } from './testing/figures'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const numberOf = (name: string): number => nameNumber(bytes(name), 0, bytes(name).length)
/** The colours that a file of materials gives these names. */
async function coloursOf(text: string, ...names: string[]): Promise<Array<number | null>> {
  const materials = await readMtl(new Blob([text]))
  return names.map((name) => materials.colourOf(numberOf(name)))
}

const RED = packedColour(255, 0, 0)
const BLUE = packedColour(0, 0, 255)

describe('the materials of an OBJ', () => {
  it('each has the colour of its Kd line: three numbers from 0 to 1', async () => {
    expect(await coloursOf(mtlText({ red: [1, 0, 0], sea: [0, 0.5, 1] }), 'red', 'sea', 'other')).toEqual([RED, packedColour(0, 127.5, 255), null])
  })

  it('as a program writes them: remarks, tabs, Windows line ends, capital letters in the words, and lines of other kinds', async () => {
    const text = '# Blender MTL File\r\n\r\nnewmtl\tred\r\nNs 96.0\r\nKa 1 1 1\r\n  KD 1.000000 0.000000 0.000000  \r\nKs 0.5 0.5 0.5\r\nd 1.0\r\nTr 0\r\nillum 2\r\n\r\nNEWMTL blue\r\nKd 0 0 1'
    expect(await coloursOf(text, 'red', 'blue')).toEqual([RED, BLUE])
  })

  it.each([
    ['no Kd line', 'newmtl plain\nKs 1 0 0\n'],
    ['a Kd of two numbers', 'newmtl plain\nKd 1 0\n'],
    ['a Kd over 1', 'newmtl plain\nKd 255 0 0\n'],
    ['a Kd under nought', 'newmtl plain\nKd -0.5 0 0\n'],
    ['a Kd that is no number', 'newmtl plain\nKd red\n'],
    ['a Kd that names a spectral file', 'newmtl plain\nKd spectral file.rfl 1\n'],
    ['a Kd in other numbers', 'newmtl plain\nKd xyz 0.3 0.3 0.3\n'],
  ])('a material with %s has no colour', async (_, text) => {
    expect(await coloursOf(text, 'plain')).toEqual([null])
  })

  it('a Kd of the grey that a face with no material takes is a colour as any other', async () => {
    expect(await coloursOf('newmtl mid\nKd 0.5 0.5 0.5\n', 'mid')).toEqual([GREY])
  })

  it('a line that is longer than a line may be names no material and gives no colour', async () => {
    const long = ' '.repeat(17_000)
    expect(await coloursOf(`newmtl plain\nKd 1 0 0${long}x\n`, 'plain')).toEqual([null])
    // The colour after a name that was cut is not the colour of the material before it.
    expect(await coloursOf(`newmtl first\nKd 0 0 1\nnewmtl cut${long}x\nKd 1 0 0\n`, 'first', 'cut')).toEqual([BLUE, null])
  })

  it('a Kd line before any material colours nothing', async () => {
    expect(await coloursOf('Kd 1 0 0\nnewmtl late\n', 'late')).toEqual([null])
  })

  it('no line of it goes on in the next: one that ends in a backslash does not swallow the material after it', async () => {
    const text = 'newmtl first\nKd 1 0 0\nmap_Kd C:\\textures\\\nnewmtl second\nKd 0 0 1 \\\nnewmtl third\nKd 1 0 0\n'
    expect(await coloursOf(text, 'first', 'second', 'third')).toEqual([RED, BLUE, RED])
  })

  it('a line that names a picture is never read: the materials are what they are without it', async () => {
    const pictures = 'newmtl red\nmap_Kd ../../secret.png\nKd 1 0 0\nmap_Ka https://elsewhere.invalid/a.png\nmap_bump -bm 1 bump.png\n'
    expect(await coloursOf(pictures, 'red')).toEqual([RED])
  })

  it('a name is met whole, its letters\' case minded, a run of blanks inside it as one space', async () => {
    expect(await coloursOf('newmtl Red  Plastic \nKd 1 0 0\n', 'Red Plastic', 'Red\t Plastic', 'red plastic', 'Red', 'RedPlastic')).toEqual([RED, RED, null, null, null])
  })

  it('of two materials of one name the later one stands', async () => {
    expect(await coloursOf('newmtl paint\nKd 1 0 0\nnewmtl other\nnewmtl paint\nKd 0 0 1\n', 'paint')).toEqual([BLUE])
  })

  it('a name of 255 bytes is the longest: a longer one is no material, and its Kd colours nothing', async () => {
    const [longest, longer] = ['n'.repeat(255), 'n'.repeat(256)]
    expect(await coloursOf(`newmtl short\nnewmtl ${longer}\nKd 1 0 0\nnewmtl ${longest}\nKd 0 0 1\n`, 'short', longer, longest)).toEqual([null, null, BLUE])
  })

  it('4,096 materials at the most: the next one is not kept', async () => {
    const names = Array.from({ length: 4097 }, (_, n) => `m${n}`)
    expect(await coloursOf(mtlText(Object.fromEntries(names.map((name) => [name, [0, 0, 1]]))), 'm0', 'm2047', 'm4095', 'm4096')).toEqual([BLUE, BLUE, BLUE, null])
  })

  it('every material is found whatever its place among the numbers of the names', async () => {
    const names = Array.from({ length: 500 }, (_, n) => `material ${n}`)
    const found = await coloursOf(mtlText(Object.fromEntries(names.map((name, n) => [name, [n % 2, 0, 1 - (n % 2)]]))), ...names)
    expect(found).toEqual(names.map((_, n) => (n % 2 ? RED : BLUE)))
  })
})
