import { describe, expect, it } from 'vitest'
import { notMeantToRun } from '../../model/notMeantToRun'
import { parseDocument } from '../../model/validate'
import { IMPORT_LIMITS } from '../limits'
import type { ImportProgress } from '../result'
import { box, file, group, layer, line, opened, read, refused, rowsOf, shape, text } from './testing/file'
import type { Drawn } from './testing/file'

/** The middle of each shape, in the order of the diagram. */
const middles = (nodes: ReadonlyArray<{ position: { x: number; z: number } }>): Array<[number, number]> => nodes.map(({ position }) => [position.x, position.z])

describe('a Gliffy file that is opened', () => {
  it('makes two boxes and the line that is bound to them two shapes and one connector, each where the file says', async () => {
    const { doc, nodes, ends, counts, leftOut } = await opened(file([box(1, 100, 50, 'Intake'), box(2, 400, 50, 'Review'), line(3, 1, 2, {}, { startArrow: 0, endArrow: 2 })]), 'Release plan.gliffy')
    expect(nodes.map(({ kind, label, size }) => [kind, label, size.width, size.depth])).toEqual([['box', 'Intake', 120, 60], ['box', 'Review', 120, 60]])
    expect(middles(nodes)).toEqual([[160, 80], [460, 80]])
    expect(ends).toEqual([['n1', 'n2']])
    expect(counts).toEqual({ parts: 1, shapes: 2, connectors: 1 })
    expect(leftOut).toEqual([])
    expect(doc.name).toBe('Release plan')
    expect(notMeantToRun(doc)).toBe(true)
    expect(parseDocument(JSON.parse(JSON.stringify(doc))).doc).toEqual(doc)
  })

  it('names the diagram as the file and never as the title that the file says', async () => {
    const { doc } = await opened(file([box(1, 0, 0)], {}, { metadata: { title: 'Zebrawood' } }), 'plan.gliffy')
    expect(JSON.stringify(doc)).not.toContain('Zebrawood')
  })

  it('counts the place of a child from the corner of its parent, through every parent', async () => {
    const inner = group(2, 10, 20, [box(3, 5, 5)])
    const { nodes } = await opened(file([group(1, 200, 100, [inner, shape(4, 'hexagon', 0, 0, '', { children: [box(5, 30, 40)] })])]))
    expect(nodes.map(({ kind }) => kind)).toEqual(['box', 'hexagon', 'box'])
    expect(middles(nodes)).toEqual([[200 + 10 + 5 + 60, 100 + 20 + 5 + 30], [260, 130], [200 + 30 + 60, 100 + 40 + 30]])
  })

  it.each([
    ['rectangle', 'box'],
    ['square', 'box'],
    ['round_rectangle', 'roundedBox'],
    ['hexagon', 'hexagon'],
    ['ellipse', 'ellipse'],
    ['circle', 'ellipse'],
    ['diamond', 'diamond'],
    ['decision', 'diamond'],
    ['cylinder', 'cylinder'],
    ['database', 'cylinder'],
    ['cloud', 'cloud'],
    ['parallelogram', 'parallelogram'],
    ['input_output', 'parallelogram'],
  ])('reads the last word %s of a uid as the kind %s, and counts nothing', async (word, kind) => {
    const { nodes, leftOut } = await opened(file([shape(1, word, 0, 0)]))
    expect(nodes.map((node) => node.kind)).toEqual([kind])
    expect(leftOut).toEqual([])
  })

  it('makes a text that stands alone a shape of text', async () => {
    const { nodes } = await opened(file([text('<p>Legend</p>', { id: 1, x: 10, y: 10 })]))
    expect(nodes.map(({ kind, label }) => [kind, label])).toEqual([['text', 'Legend']])
  })

  it('makes a shape of any other word, of no uid and of a uid that is too long a plain box, and counts each', async () => {
    const long = `gliffy.${'a'.repeat(300)}.hexagon`
    const { nodes, leftOut } = await opened(file([shape(1, 'laptop', 0, 0), shape(2, 'hexagon', 200, 0, '', { uid: null }), shape(3, 'hexagon', 400, 0, '', { uid: long }), shape(4, 'Hexagon', 600, 0)]))
    expect(nodes.map((node) => node.kind)).toEqual(['box', 'box', 'box', 'box'])
    expect(leftOut).toEqual([{ kind: 'otherShapes', count: 4 }])
  })

  it('makes a label of HTML plain words, and no word of what stands in a script', async () => {
    const { nodes } = await opened(file([box(1, 0, 0, '<p style="text-align:center"><span>Order <b>desk</b></span></p><script>var stolen = 1</script>')]))
    expect(nodes[0].label).toBe('Order desk')
  })

  it('makes a parent with no graphic and three rows ONE box whose label has three lines, and keeps a line that is bound to it or to a row of it', async () => {
    const entity = rowsOf(1, 100, 100, ['<b>Customer</b>', 'id', 'name'], 10)
    const { nodes, ends, leftOut } = await opened(file([entity, box(2, 500, 100), line(3, 1, 2), line(4, 2, 11)]))
    expect(nodes.map(({ kind, label }) => [kind, label])).toEqual([['box', 'Customer\nid\nname'], ['box', '']])
    expect(nodes[0].size).toMatchObject({ width: 170, depth: 54 })
    expect(middles(nodes)[0]).toEqual([185, 127])
    expect(ends).toEqual([['n1', 'n2'], ['n2', 'n1']])
    expect(leftOut).toEqual([])
  })

  it('reads the rows of such a parent from the top to the bottom, whatever their order in the file', async () => {
    const entity = rowsOf(1, 0, 0, ['first', 'second', 'third'])
    const { nodes } = await opened(file([{ ...entity, children: [...(entity.children as Drawn[])].reverse() }]))
    expect(nodes[0].label).toBe('first\nsecond\nthird')
  })

  it('never makes a box of rows a zone, though it holds a shape', async () => {
    const entity = { ...rowsOf(1, 0, 0, ['a', 'b', 'c', 'd', 'e', 'f']), width: 400, height: 400 }
    const { nodes } = await opened(file([entity, box(2, 100, 200)]))
    expect(nodes.map((node) => node.kind)).toEqual(['box', 'box'])
  })

  it('makes a box that holds another shape a zone round it', async () => {
    const { nodes } = await opened(file([box(1, 0, 0, 'Lane', { width: 600, height: 400 }), box(2, 100, 100)]))
    expect(nodes.map((node) => node.kind)).toEqual(['zone', 'box'])
  })

  it('makes no shape of a group, stands its children at its corner and counts it as merged', async () => {
    const { nodes, leftOut } = await opened(file([group(1, 200, 100, [box(2, 0, 0), box(3, 150, 0)])]))
    expect(middles(nodes)).toEqual([[260, 130], [410, 130]])
    expect(nodes.every((node) => node.groupId === undefined)).toBe(true)
    expect(leftOut).toEqual([{ kind: 'merged', count: 1 }])
  })

  it('ties a loose end of a line that lies 5 units from one box to that box', async () => {
    const { ends, leftOut } = await opened(file([box(1, 0, 0), box(2, 400, 0), line(3, 1, [395, 30])]))
    expect(ends).toEqual([['n1', 'n2']])
    expect(leftOut).toEqual([])
  })

  it('leaves out a line with an end near no box, and a line that is bound to itself, and counts them', async () => {
    const { edges, leftOut } = await opened(file([box(1, 0, 0), box(2, 400, 0), line(3, 1, [300, 300]), line(4, 4, 2, {}, { controlPath: [[900, 900], [0, 0]] })]))
    expect(edges).toEqual([])
    expect(leftOut).toEqual([{ kind: 'looseConnectors', count: 2 }])
  })

  it('keeps a line that the file binds to one shape at both ends as a loop on that shape', async () => {
    const { ends } = await opened(file([box(1, 0, 0), line(2, 1, 1)]))
    expect(ends).toEqual([['n1', 'n1']])
  })

  it('leaves out a loose line whose two ends lie at one shape, and counts it', async () => {
    const { ends, leftOut } = await opened(file([box(1, 0, 0), line(2, [10, 10], [100, 50]), line(3, 1, [100, 50])]))
    expect(ends).toEqual([])
    expect(leftOut).toEqual([{ kind: 'looseConnectors', count: 2 }])
  })

  it('reads the arrow 0 at an end as no head and any other as an arrow, and a dash style that is set as a dashed line', async () => {
    const heads = (startArrow: unknown, endArrow: unknown, dashStyle: unknown = null): Drawn => line(9, 1, 2, {}, { startArrow, endArrow, dashStyle })
    const styleOf = async (drawn: Drawn): Promise<unknown[]> => {
      const { edges } = await opened(file([box(1, 0, 0), box(2, 400, 0), drawn]))
      return [edges[0].style.arrowStart, edges[0].style.arrowEnd, edges[0].style.dash]
    }
    expect(await styleOf(heads(0, 0))).toEqual(['none', 'none', 'solid'])
    expect(await styleOf(heads(3, 0))).toEqual(['arrow', 'none', 'solid'])
    expect(await styleOf(heads(0, 17, '8.0,2.0'))).toEqual(['none', 'arrow', 'dashed'])
    expect(await styleOf(heads('1', null, 0))).toEqual(['none', 'none', 'dashed'])
  })

  it('reads the label of a line from its first text', async () => {
    const { edges } = await opened(file([box(1, 0, 0), box(2, 400, 0), line(3, 1, 2, { children: [text('<i>approves</i>')] })]))
    expect(edges[0].label).toBe('approves')
  })

  it('lays two layers in their order, the lowest first: a hidden one hidden, a locked one locked, each shape on its own', async () => {
    const layers = [layer('top', 1, 'Notes', { visible: false }), layer('ground', 0, 'Machines', { locked: true })]
    const { doc, nodes } = await opened(file([box(1, 0, 0, '', { layerId: 'top' }), box(2, 300, 0, '', { layerId: 'ground' })], { layers }))
    expect(doc.layers.map(({ name, visible, locked }) => [name, visible, locked])).toEqual([['Machines', true, true], ['Notes', false, false]])
    expect(nodes.map((node) => node.layerId)).toEqual([doc.layers[1].id, doc.layers[0].id])
  })

  it('opens a file with no layers on one layer, and stands a shape whose layer is not there on the first, counted', async () => {
    const plain = await opened(file([box(1, 0, 0, '', { layerId: 'gone' })]))
    expect(plain.doc.layers).toHaveLength(1)
    expect(plain.leftOut).toEqual([])
    const named = await opened(file([box(1, 0, 0, '', { layerId: 'gone' })], { layers: [layer('here', 0, 'Base'), layer('there', 1, 'Upper')] }))
    expect(named.nodes[0].layerId).toBe(named.doc.layers[0].id)
    expect(named.leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('opens 1,000 shapes with 1,000 lines, and refuses one more of either whole with both counts', async () => {
    const boxes = (count: number): Drawn[] => Array.from({ length: count }, (_, at) => box(at + 1, at * 200, 0))
    const lines = (count: number): Drawn[] => Array.from({ length: count }, (_, at) => line(10_000 + at, 1, 2))
    const most = IMPORT_LIMITS.ofEach
    expect((await opened(file([...boxes(most), ...lines(most)]))).counts).toEqual({ parts: 1, shapes: most, connectors: most })
    expect(await refused(file([...boxes(most + 1), ...lines(3)]))).toEqual({ kind: 'tooMany', shapes: most + 1, connectors: 3, most })
    expect(await refused(file([...boxes(2), ...lines(most + 1)]))).toEqual({ kind: 'tooMany', shapes: 2, connectors: most + 1, most })
  })

  it('says what was left out, the largest count first', async () => {
    const others = [shape(1, 'laptop', 0, 0), shape(2, 'server', 200, 0), shape(3, 'printer', 400, 0)]
    const loose = [line(4, [900, 900], 1), line(5, [900, 900], 2)]
    const { leftOut } = await opened(file([...others, ...loose, group(6, 0, 300, [box(7, 0, 0)])]))
    expect(leftOut).toEqual([{ kind: 'otherShapes', count: 3 }, { kind: 'looseConnectors', count: 2 }, { kind: 'merged', count: 1 }])
  })

  it('stands a turned shape unturned and counts it as a style', async () => {
    const { nodes, leftOut } = await opened(file([box(1, 0, 0, '', { rotation: 90 }), box(2, 300, 0, '', { rotation: 360 })]))
    expect(nodes.map((node) => node.rotation)).toEqual([0, 0])
    expect(leftOut).toEqual([{ kind: 'styles', count: 1 }])
  })

  it('counts a shape that carries a link, and keeps no address of it', async () => {
    const { doc, leftOut } = await opened(file([box(1, 0, 0, '', { linkMap: [{ url: 'https://wiki.invalid/page' }] }), box(2, 300, 0, '', { linkMap: [] })]))
    expect(leftOut).toEqual([{ kind: 'links', count: 1 }])
    expect(JSON.stringify(doc)).not.toContain('wiki.invalid')
  })

  it('counts once an object that says a key that is none of Gliffy, with a link or without, and keeps no word of it', async () => {
    const id = '123456789012'
    const objects = [
      box(1, 0, 0, '', { state: 'planned', accountId: id }),
      box(2, 300, 0, '', { linkMap: [{ url: 'https://wiki.invalid/page' }], team: 'ledger' }),
      box(3, 600, 0, '', { lockAspectRatio: false, lockShape: false, order: 3, hidden: false }),
      line(4, 1, 2, { owner: 'desk' }),
    ]
    const { doc, leftOut } = await opened(file(objects))
    expect(leftOut).toEqual([{ kind: 'links', count: 3 }])
    expect(['planned', id, 'ledger', 'desk'].filter((word) => JSON.stringify(doc).includes(word))).toEqual([])
  })

  it('opens two boxes of a file that carries two pictures of 5 MB each', async () => {
    const picture = { id: 1, mimeType: 'image/png', data: 'A'.repeat(5 * IMPORT_LIMITS.megabyte) }
    const { nodes } = await opened(file([box(1, 0, 0), box(2, 300, 0)], {}, { embeddedResources: { index: 2, resources: [picture, { ...picture, id: 2 }] } }))
    expect(nodes).toHaveLength(2)
  })

  it('tells a listener how far it is: before the first byte, and with the counts once the diagram stands', async () => {
    const told: ImportProgress[] = []
    const value = file([box(1, 0, 0), box(2, 300, 0), line(3, 1, 2)])
    await read(value, 'plan.gliffy', (at) => void told.push(at))
    const of = JSON.stringify(value).length
    expect(told[0]).toEqual({ read: 0, of, shapes: 0, connectors: 0 })
    expect(told.at(-1)).toEqual({ read: of, of, shapes: 2, connectors: 1 })
  })
})
