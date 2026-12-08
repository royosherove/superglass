import { describe, expect, it } from 'vitest'
import { MODEL_LIMITS, SLICE_BYTES } from './limits'
import { readStl } from './stl'
import { ball, binaryStl, cube, endless, textStl, watched } from './testing/figures'
import { lengthsMadeIn } from './testing/made'

const SIDE = 40
const asFile = (text: string): Blob => new Blob([text])
/** What the cube gives when it is read from a binary file. */
const cubeRead = (): ReturnType<typeof readStl> => readStl(binaryStl(cube(SIDE)))
const bytesAsked = (asked: Array<[number, number]>): number => asked.reduce((sum, [from, to]) => sum + to - from, 0)

/** One triangle as text, the first number of its first corner written as `number`. */
const triangleWith = (number: string): string => `solid one\nfacet normal 0 0 1\nouter loop\nvertex ${number} 0 0\nvertex 4 0 0\nvertex 0 4 0\nendloop\nendfacet\nendsolid one\n`

/** The cube as text with a line of filler, so long that the edge of the first two slices falls `into` the first `word` after it. */
function withEdgeIn(word: string, into: number): string {
  const text = textStl(cube(SIDE))
  const after = text.indexOf('\n', text.indexOf('facet')) + 1
  const filler = SLICE_BYTES - after - 1 - (text.indexOf(word, after) - after) - into
  return `${text.slice(0, after)}${'#'.repeat(filler)}\n${text.slice(after)}`
}

describe('a text STL is read', () => {
  it('a cube as text gives what the same cube gives as a binary file', async () => {
    expect(await readStl(asFile(textStl(cube(SIDE))))).toEqual(await cubeRead())
  })

  it.each([
    ['with no endsolid', textStl(cube(SIDE), { ends: false })],
    ['with Windows line ends', textStl(cube(SIDE), { lineEnd: '\r\n' })],
    ['with line ends of a carriage return alone', textStl(cube(SIDE), { lineEnd: '\r' })],
    ['with a name of several words after solid, the word vertex among them', textStl(cube(SIDE), { name: 'a part of mine: vertex 1 2 3' })],
    ['with no name after solid', textStl(cube(SIDE), { name: '' })],
    ['in capital letters', textStl(cube(SIDE)).toUpperCase()],
    ['with blank lines before it and tabs for its spaces', `\n \n${textStl(cube(SIDE)).split(' ').join('\t')}`],
    ['with a byte-order mark before it', `\ufeff${textStl(cube(SIDE))}`],
    ['with no line end after its last corner', textStl(cube(SIDE), { ends: false }).split('\n').slice(0, -3).join('\n')],
    ['with words after the three numbers of a corner', textStl(cube(SIDE)).split(' 0\n').join(' 0 and more\n')],
    ['with two solids in it', textStl(cube(SIDE).slice(0, 54)) + textStl(cube(SIDE).slice(54))],
  ])('%s', async (_, text) => {
    expect(await readStl(asFile(text))).toEqual(await cubeRead())
  })

  it('a ball as text gives the same model as the ball as a binary file, corner for corner', async () => {
    const corners = ball(48, 20)
    expect(await readStl(asFile(textStl(corners)))).toEqual(await readStl(binaryStl(corners)))
  })

  it.each([
    ['4e1', 40],
    ['1e5', 100_000],
    ['-0', 0],
    ['+.5', 0.5],
    ['1.', 1],
    ['2.5E-1', 0.25],
    ['-12.75', -12.75],
    [`0.${'0'.repeat(29)}1`, 1e-30],
  ])('a number written as %s', async (number, value) => {
    expect(await readStl(asFile(triangleWith(number)))).toEqual(await readStl(binaryStl([value, 0, 0, 4, 0, 0, 0, 4, 0])))
  })

  it('of one triangle in fewer bytes than a binary STL begins with', async () => {
    const read = await readStl(asFile('solid\nfacet\nvertex 0 0 0\nvertex 4 0 0\nvertex 0 4 0\n'))
    expect(read).toMatchObject({ ok: true, model: { box: [1, 1, 0.001], had: 1 } })
  })

  it('by slices, twice: never more than 819,200 bytes are asked at once, and one array is made', async () => {
    const text = asFile(textStl(ball(100, 51)))
    const { file, asked } = watched(text)
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readStl(file)
    })
    expect(read).toMatchObject({ ok: true, model: { had: 10_000 } })
    expect(asked.slice(0, 2)).toEqual([
      [0, 84],
      [0, 1024],
    ])
    expect(text.size).toBeGreaterThan(2 * SLICE_BYTES)
    expect(Math.max(...asked.map(([from, to]) => to - from))).toBe(SLICE_BYTES)
    expect(bytesAsked(asked)).toBe(84 + 1024 + 2 * text.size)
    expect(made).toEqual([9 * 10_000])
  })

  it.each([1, 2, 3, 4, 5])("the walk goes on over a slice's edge %d letters into the word vertex", async (into) => {
    const text = withEdgeIn('vertex', into)
    expect(text.slice(SLICE_BYTES - into, SLICE_BYTES - into + 6)).toBe('vertex')
    expect(await readStl(asFile(text))).toEqual(await cubeRead())
  })

  it("the walk goes on over a slice's edge in the middle of a number", async () => {
    const text = withEdgeIn('40', 1)
    expect(text.slice(SLICE_BYTES - 1, SLICE_BYTES + 1)).toBe('40')
    expect(await readStl(asFile(text))).toEqual(await cubeRead())
  })
})

describe('a text STL that gives no model is refused', () => {
  it.each(['NaN', 'Infinity', '-Infinity', 'abc', '1e', '.', '-', '1e5.', '--1', '1,5', '0x10', `1.${'0'.repeat(31)}`, '1e39'])('a corner whose number is written as %s is not a number', async (number) => {
    expect(await readStl(asFile(triangleWith(number)))).toEqual({ ok: false, why: 'not-finite' })
  })

  it('a number of 32 characters is the longest that is read', async () => {
    expect(await readStl(asFile(triangleWith(`1.${'0'.repeat(30)}`)))).toEqual(await readStl(binaryStl([1, 0, 0, 4, 0, 0, 0, 4, 0])))
  })

  it.each([
    ['two numbers', 'vertex 4 0'],
    ['two numbers and a third on the next line', 'vertex 4 0\n0'],
    ['no number', 'vertex'],
  ])('a corner of %s is not a number', async (_, line) => {
    expect(await readStl(asFile(triangleWith('0').split('vertex 4 0 0').join(line)))).toEqual({ ok: false, why: 'not-finite' })
  })

  it.each([
    ['after the first corner of a triangle', 'vertex 0 0 0\n'],
    ['after the second corner of a triangle', 'vertex 4 0 0\n'],
    ['after the word vertex', 'vertex 4 0 0\nvertex'],
    ['after the second number of a corner', 'vertex 0 4'],
    ['in the exponent of a number', 'vertex 0 4 1e'],
  ])('a file that ends %s is cut short', async (_, last) => {
    const whole = 'solid one\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 4 0 0\nvertex 0 4 1e0'
    expect(await readStl(asFile(whole.slice(0, whole.lastIndexOf(last) + last.length)))).toEqual({ ok: false, why: 'cut-short' })
  })

  it('a file that ends between two triangles gives the triangles before its end', async () => {
    const text = textStl(cube(SIDE))
    const whole = text.slice(0, text.lastIndexOf('  facet'))
    expect(await readStl(asFile(whole))).toMatchObject({ ok: true, model: { had: 11 } })
  })

  it('no corner at all: empty', async () => {
    expect(await readStl(asFile('solid none\nfacet normal 0 0 1\nouter loop\nendloop\nendfacet\nendsolid none\n'))).toEqual({ ok: false, why: 'empty' })
  })

  it('every corner in one point: empty', async () => {
    expect(await readStl(asFile(textStl(new Array(18).fill(2.5))))).toEqual({ ok: false, why: 'empty' })
  })

  it('1.2 MB of the word solid is no STL at all, by the 1,108 bytes of its head', async () => {
    const { file, asked } = watched(asFile('solid '.repeat(200_000)))
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readStl(file)
    })
    expect(read).toEqual({ ok: false, why: 'not-binary-stl' })
    expect(asked).toEqual([
      [0, 84],
      [0, 1024],
    ])
    expect(made).toEqual([])
  })

  it('1.2 MB on one line that never ends is walked once, and nothing of it is held', async () => {
    const text = asFile(`solid ${'facet '.repeat(200_000)}`)
    const { file, asked } = watched(text)
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readStl(file)
    })
    expect(read).toEqual({ ok: false, why: 'empty' })
    expect(bytesAsked(asked)).toBe(84 + 1024 + text.size)
    expect(made).toEqual([])
  })

  it('more corners than are read: too many the moment the bound is passed, where the walk stops', async () => {
    const [first, line] = ['solid many\nfacet\n', 'vertex 0 0 0\n']
    const { file, asked } = endless(first, line, MODEL_LIMITS.bytesRead)
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readStl(file)
    })
    expect(read).toEqual({ ok: false, why: 'too-many' })
    const walked = first.length + line.length * (3 * MODEL_LIMITS.trianglesRead + 1)
    expect(asked).toHaveLength(2 + Math.ceil(walked / SLICE_BYTES))
    expect(made.filter((length) => length !== SLICE_BYTES)).toEqual([84, 1024])
  })

  it('more bytes than are read: too many, by its head alone', async () => {
    const { file, asked } = endless('solid long\nfacet\n', 'vertex 0 0 0\n', MODEL_LIMITS.bytesRead + 1)
    expect(await readStl(file)).toEqual({ ok: false, why: 'too-many' })
    expect(asked).toEqual([
      [0, 84],
      [0, 1024],
    ])
  })

  it('a file that is not the same at its second walk has failed', async () => {
    const first = textStl(cube(SIDE))
    const then = first.split('vertex 0 0 0').join('vertex 0 0 x')
    let asks = 0
    const slice = (from: number, to: number): Blob => asFile(++asks < 4 ? first : then).slice(from, to)
    expect(await readStl({ size: first.length, slice } as unknown as Blob)).toEqual({ ok: false, why: 'failed' })
  })
})

describe('a binary STL is told before a text one', () => {
  it('a binary file whose head begins with the words of a text one is read by its count: the size test goes first', async () => {
    const bytes = new Uint8Array(await binaryStl(cube(SIDE)).arrayBuffer())
    bytes.set(new TextEncoder().encode('solid cube facet normal 0 0 1 outer loop vertex 1 2 3'))
    const { file, asked } = watched(new Blob([bytes]))
    expect(await readStl(file)).toEqual(await cubeRead())
    expect(asked).not.toContainEqual([0, 1024])
  })
})

describe('a binary STL with bytes after its last triangle', () => {
  const padded = async (then: number, begins = ''): Promise<Blob> => {
    const bytes = new Uint8Array(await binaryStl(cube(SIDE)).arrayBuffer())
    bytes.set(new TextEncoder().encode(begins))
    return new Blob([bytes, new Uint8Array(then).fill(7)])
  }

  it('is read by its count, and no byte after its last triangle is asked', async () => {
    const { file, asked } = watched(await padded(5000))
    expect(await readStl(file)).toEqual(await cubeRead())
    expect(Math.max(...asked.map(([, to]) => to))).toBe(84 + 50 * 12)
  })

  it('is read as binary where it begins solid and names no facet', async () => {
    expect(await readStl(await padded(10, 'solid made by a program'))).toEqual(await cubeRead())
  })

  it('is read as binary where it begins solid and names a facet, and no line of it is a corner', async () => {
    expect(await readStl(await padded(5000, 'solid cube facet normal 0 0 1'))).toEqual(await cubeRead())
  })

  it('whose head reads as text and whose tail is too long has no triangle, as the text it then is', async () => {
    expect(await readStl(await padded(65_537, 'solid cube facet normal 0 0 1'))).toEqual({ ok: false, why: 'empty' })
  })

  it('of 65,536 bytes is the longest that is read', async () => {
    expect(await readStl(await padded(65_536))).toEqual(await cubeRead())
    expect(await readStl(await padded(65_537))).toEqual({ ok: false, why: 'not-binary-stl' })
  })

  it('a megabyte after one triangle is no STL at all, by the 84 bytes of its head: a count that fits by chance draws nothing', async () => {
    const { file, asked } = watched(new Blob([binaryStl([0, 0, 0, 4, 0, 0, 0, 4, 0]), new Uint8Array(1_000_000)]))
    expect(await readStl(file)).toEqual({ ok: false, why: 'not-binary-stl' })
    expect(asked).toEqual([[0, 84]])
  })

  it('and no triangle counted: empty', async () => {
    expect(await readStl(new Blob([new Uint8Array(84 + 300)]))).toEqual({ ok: false, why: 'empty' })
  })
})
