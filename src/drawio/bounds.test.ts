import { describe, expect, it, vi } from 'vitest'
import { FILE_LIMITS } from '../files/limits'
import { KINDS } from '../model/defaults'
import { EXTENT, LIMITS, WORLD } from '../model/validate'
import { XML_LIMITS } from '../solid/model/xml'
import { readDrawio } from './index'
import { DRAWIO_LIMITS } from './limits'
import { arrow, box, bytesOf, cell, drawn, geometry, holdsOfEveryFixture, opened, read, refused } from './testing/file'
import { refusedSays } from './words'

/** A text of so many bytes: letters of one byte, and at its end, where asked, one letter of three. */
const ofBytes = (bytes: number, last = ''): string => 'L'.repeat(bytes - bytesOf(last).length) + last
const EURO = String.fromCodePoint(0x20ac)

/** Cells one in another: each the parent of the next, the first on the layer. */
const chain = (links: number): string[] => Array.from({ length: links }, (_, at) => box(`c${at}`, `Link ${at}`, 1, 1, '', at === 0 ? '1' : `c${at - 1}`))

describe('the bounds of a draw.io file that is read', () => {
  it('reads each figure of another module from it', () => {
    expect(DRAWIO_LIMITS).toMatchObject({ fileBytes: FILE_LIMITS.file, openElements: XML_LIMITS.depth, valueBytes: XML_LIMITS.valueBytes, place: WORLD, mostSide: EXTENT, name: LIMITS.name })
    expect(DRAWIO_LIMITS).toMatchObject({ ofEach: 1_000, parents: 32, idBytes: 64, numberCharacters: 32, leastSide: 1 })
  })

  it('refuses a file of more bytes than a file may have before the walk takes one', async () => {
    const large = new Uint8Array(DRAWIO_LIMITS.fileBytes + 1)
    const taken = vi.spyOn(large, 'subarray')
    expect(await readDrawio(large, 'big.drawio')).toEqual({ refused: { kind: 'tooLarge' } })
    expect(taken).not.toHaveBeenCalled()
  })

  it('opens 1,000 shapes and 1,000 connectors', { timeout: 60_000 }, async () => {
    const shapes = Array.from({ length: DRAWIO_LIMITS.ofEach }, (_, at) => box(`s${at}`, '', at, 0))
    const connectors = Array.from({ length: DRAWIO_LIMITS.ofEach }, (_, at) => arrow(`e${at}`, 's0', `s${at}`))
    const { counts, leftOut } = await opened(drawn(...shapes, ...connectors))
    expect(counts).toEqual({ pages: 1, shapes: DRAWIO_LIMITS.ofEach, connectors: DRAWIO_LIMITS.ofEach })
    expect(leftOut).toEqual([])
  })

  it('refuses a file of 1,001 shapes, and one of 1,001 connectors, with the counts of the whole file', async () => {
    const shapes = Array.from({ length: DRAWIO_LIMITS.ofEach + 1 }, (_, at) => box(`s${at}`, '', at, 0))
    expect(await refused(drawn(...shapes, arrow('e', 's0', 's1')))).toEqual({ kind: 'tooMany', shapes: DRAWIO_LIMITS.ofEach + 1, connectors: 1 })
    const connectors = Array.from({ length: DRAWIO_LIMITS.ofEach + 1 }, (_, at) => arrow(`e${at}`, 'a', 'a'))
    expect(await refused(drawn(box('a', '', 0, 0), ...connectors))).toEqual({ kind: 'tooMany', shapes: 1, connectors: DRAWIO_LIMITS.ofEach + 1 })
  })

  it('counts a cell that makes no shape and that others may name with the shapes: 20,000 groups are refused', async () => {
    const groups = Array.from({ length: 20_000 }, (_, at) => cell(`id="g${at}" style="group" vertex="1" parent="1"`))
    expect(await refused(drawn(...groups))).toEqual({ kind: 'tooMany', shapes: 20_000, connectors: 0 })
  })

  it('counts the layers after the first with the shapes too, and says what it counted: as many shapes as are opened, on four layers, are refused', async () => {
    const most = DRAWIO_LIMITS.ofEach
    const layers = ['l2', 'l3', 'l4'].map((id) => cell(`id="${id}" parent="0"`))
    const shapes = Array.from({ length: most }, (_, at) => box(`s${at}`, '', at, 0, '', ['1', 'l2', 'l3', 'l4'][at % 4]))
    const why = await refused(drawn(...layers, ...shapes))
    expect(why).toEqual({ kind: 'tooMany', shapes: most + 3, connectors: 0 })
    expect(refusedSays('plan.drawio', why, 'opened')).toBe(
      `“plan.drawio” holds ${(most + 3).toLocaleString('en-US')} shapes, groups and extra layers together, and ${most.toLocaleString('en-US')} is the most that is opened, so nothing was opened.`,
    )
    expect((await opened(drawn(...shapes.map((shape) => shape.replace(/parent="l\d"/, 'parent="1"'))))).counts.shapes).toBe(most)
  })

  it('adds the corners of 32 parents; a cell with 33 stands on the layer at its own numbers', async () => {
    const within = await opened(drawn(...chain(33)))
    expect(within.nodes.at(-1)?.position).toEqual({ x: 33 + 60, z: 33 + 30 })
    expect(within.leftOut).toEqual([])
    const past = await opened(drawn(...chain(34)))
    expect(past.nodes.at(-1)?.position).toEqual({ x: 1 + 60, z: 1 + 30 })
    expect(past.nodes.at(-2)?.position).toEqual({ x: 33 + 60, z: 33 + 30 })
    expect(past.leftOut).toEqual([{ kind: 'merged', count: 1 }])
  })

  it('stands a cell whose parent is itself, one of a ring, or not there on the layer at its own numbers', async () => {
    const { nodes, leftOut } = await opened(drawn(box('a', 'Self', 10, 10, '', 'a'), box('b', 'Ring one', 20, 20, '', 'c'), box('c', 'Ring two', 30, 30, '', 'b'), box('d', 'Orphan', 40, 40, '', 'nowhere')))
    expect(nodes.map((node) => [node.label, node.position.x, node.position.z])).toEqual([
      ['Self', 70, 40],
      ['Ring one', 110, 80],
      ['Ring two', 90, 60],
      ['Orphan', 100, 70],
    ])
    expect(leftOut).toEqual([{ kind: 'merged', count: 3 }])
  })

  it('refuses a file with 65 elements open in each other as damaged, and reads one with 64', async () => {
    const nested = (levels: number): string => `${'<a>'.repeat(levels)}${'</a>'.repeat(levels)}`
    const inRoot = (levels: number): string => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${box('a', 'Alpha', 0, 0)}${nested(levels)}</root></mxGraphModel>`
    expect((await opened(inRoot(XML_LIMITS.depth - 2))).count('notRead')).toBe(1)
    expect(await refused(inRoot(XML_LIMITS.depth - 1))).toEqual({ kind: 'damaged' })
  })

  it('keeps a label of 512 bytes whole; a longer one as far as it was handed, back to a whole character, and counted', async () => {
    const whole = await opened(drawn(box('a', ofBytes(512), 0, 0)))
    expect([whole.labels[0].length, whole.leftOut]).toEqual([512, []])
    const cut = await opened(drawn(box('a', ofBytes(513), 0, 0)))
    expect([cut.labels[0].length, cut.count('notRead')]).toEqual([512, 1])
    const parted = await opened(drawn(box('a', `${ofBytes(513, EURO)}tail`, 0, 0)))
    expect([parted.labels[0], parted.count('notRead')]).toEqual(['L'.repeat(510), 1])
    const ended = await opened(drawn(box('a', ofBytes(512, EURO), 0, 0)))
    expect([ended.labels[0], ended.leftOut]).toEqual([`${'L'.repeat(509)}${EURO}`, []])
  })

  it('reads a style that was cut up to its last whole key, and counts it', async () => {
    const long = `ellipse;${'whiteSpace=wrap;'.repeat(31)}rounded=1;shadow=1;`
    expect(bytesOf(long).length).toBeGreaterThan(XML_LIMITS.valueBytes)
    const { nodes, leftOut } = await opened(drawn(box('a', 'Alpha', 0, 0, long)))
    expect(nodes[0].kind).toBe('ellipse')
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('finds a cell by an id of 64 bytes; one of 65 names nothing, so no connector and no child finds it', async () => {
    const [short, long] = [ofBytes(64), ofBytes(65)]
    const found = await opened(drawn(box(short, 'Alpha', 0, 0), box('b', 'Beta', 5, 5, '', short), arrow('e', short, 'b')))
    expect([found.edges.length, found.nodes[1].position, found.leftOut]).toEqual([1, { x: 65, z: 35 }, []])
    const lost = await opened(drawn(box(long, 'Alpha', 0, 0), box('b', 'Beta', 5, 5, '', long), arrow('e', long, 'b')))
    expect([lost.nodes.length, lost.edges.length, lost.nodes[1].position]).toEqual([2, 0, { x: 65, z: 35 }])
    expect(Object.fromEntries(lost.leftOut.map((one) => [one.kind, one.count]))).toEqual({ notRead: 1, looseConnectors: 1, merged: 1 })
  })

  it('takes a number that is no plain decimal number of 32 characters for none: the shape has its usual size at the top left of its parent', async () => {
    const usual = { width: KINDS.box.size.width, depth: KINDS.box.size.depth }
    const container = box('p', 'Parent', 1000, 2000)
    for (const none of ['NaN', 'Infinity', '1e999', '1e3', '9'.repeat(40), '', '0x10', '1,5', '.5', '5.', '-', '+5']) {
      const { nodes, leftOut } = await opened(drawn(container, cell('id="a" value="Alpha" vertex="1" parent="p"', geometry(none, 7, 50, 50))))
      expect([none, nodes[1].position, nodes[1].size.width, nodes[1].size.depth, leftOut]).toEqual([none, { x: 1000 + usual.width / 2, z: 2000 + usual.depth / 2 }, usual.width, usual.depth, [{ kind: 'notRead', count: 1 }]])
    }
    const plain = await opened(drawn(cell('id="a" vertex="1" parent="1"', '<mxGeometry x="-12.5" width="40.25" height="30" as="geometry"/>')))
    expect([plain.nodes[0].position, plain.nodes[0].size.width, plain.leftOut]).toEqual([{ x: -12.5 + 40.25 / 2, z: 15 }, 40.25, []])
  })

  it('keeps a shape within the bound of a place, also after the corners of its parents are added', async () => {
    const far = await opened(drawn(box('a', 'Alpha', WORLD + 1, 0)))
    expect([far.nodes[0].position, far.count('notRead')]).toEqual([{ x: 60, z: 30 }, 1])
    const added = await opened(drawn(box('p', 'Parent', WORLD - 200, 0), box('a', 'Alpha', 500, 0, '', 'p')))
    expect([added.nodes[1].position, added.count('notRead')]).toEqual([{ x: WORLD - 200 + 60, z: 30 }, 1])
    const edge = await opened(drawn(box('a', 'Alpha', WORLD - 60, 0)))
    expect([edge.nodes[0].position.x, edge.leftOut]).toEqual([WORLD, []])
  })

  it('gives a side under 1 its usual measure and a side over 100,000 that measure, and counts the shape', async () => {
    const { nodes, leftOut } = await opened(drawn(cell('id="a" vertex="1" parent="1"', geometry(0, 0, 0.5, EXTENT + 1)), cell('id="b" vertex="1" parent="1"', geometry(0, 0, 1, EXTENT))))
    expect(nodes.map((node) => [node.size.width, node.size.depth])).toEqual([
      [KINDS.box.size.width, EXTENT],
      [1, EXTENT],
    ])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('cuts the name of the diagram at 200 characters', async () => {
    const { doc } = await opened(drawn(box('a', 'Alpha', 0, 0)), `${'n'.repeat(300)}.drawio`)
    expect(doc.name).toBe('n'.repeat(LIMITS.name))
  })

  it('holds what it keeps of a file to the two figures, however many cells the file has', async () => {
    const kept = vi.spyOn(Map.prototype, 'set')
    const cells = Array.from({ length: 30_000 }, (_, at) => cell(`id="x${at}" parent="1"`))
    await read(drawn(...cells))
    const ids = new Set(kept.mock.calls.map(([key]) => key).filter((key) => typeof key === 'string' && key.startsWith('x')))
    kept.mockRestore()
    expect(ids.size).toBe(DRAWIO_LIMITS.ofEach)
  })

  holdsOfEveryFixture()
})
