import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FREEHAND_FULL, freehandLoad, freehandPlan, freehandSet } from '../../freehand/on'
import { createDocument, KINDS } from '../../model/defaults'
import type { EdgeItem, NodeItem } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { IMPORT_LIMITS } from '../limits'
import type { ImportProgress, Refused } from '../result'
import { importer } from './index'
import { EXCALIDRAW_LIMITS } from './limits'
import { arrow, box, bytesOf, frame, scene, shape, text } from './testing/file'
import type { Element } from './testing/file'
import { sample } from './testing/sample'

afterEach(() => vi.restoreAllMocks())

const read = (written: string, name = 'plan.excalidraw'): ReturnType<typeof importer.read> => importer.read(bytesOf(written), name)

/** The diagram of a file that is opened: its shapes, its lines, and the count of each kind that was left out. */
async function opened(written: string): Promise<{ nodes: NodeItem[]; edges: EdgeItem[]; left: Record<string, number>; said: string; set: string }> {
  const answer = await read(written)
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  expect(parseDocument(JSON.parse(JSON.stringify(answer.doc))).warnings).toEqual([])
  return { nodes: Object.values(answer.doc.nodes), edges: Object.values(answer.doc.edges), left: Object.fromEntries(answer.leftOut.map(({ kind, count }) => [kind, count])), said: JSON.stringify(answer), set: answer.doc.settings.shapeTheme }
}

const drawn = (...elements: Element[]): ReturnType<typeof opened> => opened(scene(elements))

async function refused(written: string | Uint8Array): Promise<Refused> {
  const answer = await importer.read(typeof written === 'string' ? bytesOf(written) : written, 'plan.excalidraw')
  if (!('refused' in answer)) throw new Error('opened')
  return answer.refused
}

const places = (nodes: readonly NodeItem[]): Array<[string, number, number]> => nodes.map((node) => [node.kind, node.position.x, node.position.z])
const ends = (edges: readonly EdgeItem[]): string[][] => edges.map((edge) => [edge.source.nodeId, edge.target.nodeId])
const kinds = (nodes: readonly NodeItem[]): string[] => nodes.map((node) => node.kind)

/** Lists inside one another, this many. */
const nest = (deep: number): string => '['.repeat(deep) + ']'.repeat(deep)

describe('what an Excalidraw drawing becomes', () => {
  it('opens two boxes and an arrow tied to both as two shapes and one connector, as far apart as they stood', async () => {
    const { nodes, edges, left } = await drawn(box('a', 1000, 500), box('b', 1300, 700), arrow('ab', 'a', 'b'))
    expect(places(nodes)).toEqual([['box', -150, -100], ['box', 150, 100]])
    expect([nodes.map((node) => [node.size.width, node.size.depth]), ends(edges), left]).toEqual([[[160, 80], [160, 80]], [['n1', 'n2']], {}])
  })

  it('reads a text with a container as the label of its shape, and makes no shape of it', async () => {
    const { nodes } = await drawn(text('t', 'Billing', { containerId: 'a', text: 'Bil\nling' }), box('a', 0, 0), text('t2', 'again', { containerId: 'a' }))
    expect(nodes.map((node) => [node.kind, node.label])).toEqual([['box', 'Billing']])
  })

  it('counts a second text of one container as not read, and reads the text as it is wrapped where no other is written', async () => {
    const { nodes, left } = await drawn(box('a', 0, 0), text('t', 'x', { containerId: 'a', originalText: undefined, text: 'wrapped' }), text('t2', 'again', { containerId: 'a' }))
    expect([nodes.map((node) => node.label), left]).toEqual([['wrapped'], { notRead: 1 }])
  })

  it('reads a text whose container is an arrow as the label of the connector', async () => {
    const { nodes, edges } = await drawn(box('a', 0, 0), box('b', 300, 0), arrow('ab', 'a', 'b'), text('t', 'then', { containerId: 'ab' }))
    expect([nodes.length, edges.map((edge) => edge.label)]).toEqual([2, ['then']])
  })

  it('makes a text with no container a text shape at its place and of its size, and skips one with no words', async () => {
    const { nodes } = await drawn(box('a', 0, 0), text('t', 'A remark', { x: 400, y: 200, width: 120, height: 30 }), text('none', '  ', { x: 9000 }), text('lost', 'Far', { containerId: 'gone', x: 0, y: 100 }))
    expect(nodes.map((node) => [node.kind, node.label, node.position.x - nodes[0].position.x, node.position.z - nodes[0].position.z, node.size.width, node.size.depth])).toEqual([
      ['box', '', 0, 0, 160, 80],
      ['text', 'A remark', 380, 175, 120, 30],
      ['text', 'Far', -30, 72.5, 100, 25],
    ])
  })

  it('makes a frame a zone under its name, and a frame with no name a zone with no label', async () => {
    const { nodes } = await drawn(frame('f', 'Stage one', 0, 0, 400, 300), frame('g', null, 1000, 0, 400, 300), text('t', 'Loose', { x: 10, y: 10, containerId: 'f' }))
    expect(nodes.map((node) => [node.kind, node.label, node.size.width, node.size.depth])).toEqual([['zone', 'Stage one', 400, 300], ['zone', '', 400, 300], ['text', 'Loose', 100, 25]])
  })

  it('makes a rectangle that wholly holds another box a zone, and leaves one that only overlaps a box', async () => {
    const { nodes } = await drawn(box('round', 0, 0, { width: 600, height: 400 }), box('in', 100, 100), box('over', 500, 300))
    expect(kinds(nodes)).toEqual(['zone', 'box', 'box'])
  })

  it('keeps a picture and a web embed plain boxes where other shapes lie on them', async () => {
    const { nodes, left } = await drawn(shape('image', 'p', 0, 0, { width: 600, height: 400 }), box('in', 100, 100), shape('embeddable', 'w', 1000, 0, { width: 600, height: 400 }), box('on', 1100, 100))
    expect([kinds(nodes), left]).toEqual([['box', 'box', 'box', 'box'], { pictures: 1, otherShapes: 1 }])
  })

  it('never makes a loose text a zone, whatever lies inside it', async () => {
    const { nodes } = await drawn(text('t', 'Title', { x: 0, y: 0, width: 600, height: 400 }), box('in', 100, 100))
    expect(kinds(nodes)).toEqual(['text', 'box'])
  })

  it('keeps an ellipse, a diamond and a sticky note, and makes a round rectangle a rounded box by the new key and by the old', async () => {
    const { nodes } = await drawn(shape('ellipse', 'e', 0, 0), shape('diamond', 'd', 300, 0), shape('stickynote', 's', 600, 0), box('new', 900, 0, { roundness: { type: 3 } }), box('old', 1200, 0, { roundness: undefined, strokeSharpness: 'round' }), box('sharp', 1500, 0, { strokeSharpness: 'sharp' }))
    expect(kinds(nodes)).toEqual(['ellipse', 'diamond', 'note', 'roundedBox', 'roundedBox', 'box'])
  })

  it('ties an arrow whose loose end lies 5 units from one box, and leaves out one whose end lies near no box', async () => {
    const near = arrow('near', 'a', null, { x: 160, y: 40, points: [[0, 0], [60, 10], [135, 0]] })
    const far = arrow('far', 'a', null, { x: 160, y: 40, points: [[0, 0], [70, 300]] })
    const { edges, left } = await drawn(box('a', 0, 0), box('b', 300, 0), near, far)
    expect([ends(edges), left]).toEqual([[['n1', 'n2']], { looseConnectors: 1 }])
  })

  it('leaves out an arrow with a loose end whose points are not written', async () => {
    const { edges, left } = await drawn(box('a', 0, 0), arrow('none', 'a', null, { points: null }), arrow('odd', null, 'a', { points: [0, 0] }))
    expect([edges, left]).toEqual([[], { looseConnectors: 2 }])
  })

  it('leaves out a line and a drawing by hand, counted as drawings', async () => {
    const { nodes, edges, left } = await drawn(box('a', 0, 0), shape('line', 'l', 0, 200, { points: [[0, 0], [90, 0]] }), shape('freedraw', 'h', 0, 300, { points: [[0, 0], [1, 1]] }), shape('laser', 'x', 0, 400))
    expect([nodes.length, edges.length, left]).toEqual([1, 0, { drawings: 2, notRead: 1 }])
  })

  it('reads the heads of both ends, and counts a head of another kind, which becomes an arrow', async () => {
    const heads: Array<[unknown, unknown]> = [[null, null], ['arrow', 'triangle'], ['bar', 'dot'], ['circle', 'triangle_outline'], ['circle_outline', 'crowfoot_many'], [undefined, undefined]]
    const { edges, left } = await drawn(box('a', 0, 0), box('b', 300, 0), ...heads.map(([startArrowhead, endArrowhead], at) => arrow(`h${at}`, 'a', 'b', { startArrowhead, endArrowhead })))
    expect(edges.map((edge) => [edge.style.arrowStart, edge.style.arrowEnd])).toEqual([['none', 'none'], ['arrow', 'arrow'], ['bar', 'dot'], ['dot', 'arrow'], ['dot', 'arrow'], ['none', 'arrow']])
    expect(left).toEqual({ styles: 1 })
  })

  it('keeps the dash of an arrow, and reads an elbowed arrow as orthogonal, a round one as curved and another as straight', async () => {
    const lines = [{ strokeStyle: 'dashed', elbowed: true, roundness: { type: 2 } }, { strokeStyle: 'dotted', roundness: { type: 2 } }, { strokeStyle: 'solid' }, { strokeStyle: 'wavy', roundness: undefined, strokeSharpness: 'round' }]
    const { edges } = await drawn(box('a', 0, 0), box('b', 300, 0), ...lines.map((more, at) => arrow(`l${at}`, 'a', 'b', more)))
    expect(edges.map((edge) => [edge.style.dash, edge.routing])).toEqual([['dashed', 'orthogonal'], ['dotted', 'curved'], ['solid', 'straight'], ['solid', 'curved']])
  })

  it('skips a deleted element and a selection, and counts neither', async () => {
    const { nodes, edges, left } = await drawn(box('a', 0, 0), box('gone', 300, 0, { isDeleted: true }), arrow('ab', 'a', 'gone', { isDeleted: true }), shape('selection', 's', 0, 0))
    expect([nodes.length, edges.length, left]).toEqual([1, 0, {}])
  })

  it('makes a picture and a web embed plain boxes, counted, and never hands the pictures of the file to the parser', async () => {
    const parse = vi.spyOn(JSON, 'parse')
    const answer = await read(scene([shape('image', 'p', 0, 0, { fileId: 'f1' }), shape('embeddable', 'w', 300, 0), shape('iframe', 'i', 600, 0)], { files: { f1: { dataURL: 'data:image/png;base64,QUJDRA==' } } }))
    const parsed = parse.mock.calls.map(([written]) => written).join('')
    expect(['refused' in answer || [Object.values(answer.doc.nodes).map((node) => [node.kind, node.label]), answer.leftOut], parsed.includes('"files":null'), parsed.includes('base64')]).toEqual([
      [[['box', ''], ['box', ''], ['box', '']], [{ kind: 'otherShapes', count: 2 }, { kind: 'pictures', count: 1 }]],
      true,
      false,
    ])
  })

  it('reads the clipboard form as it reads a file', async () => {
    const { nodes, edges } = await opened(scene([box('a', 0, 0), box('b', 300, 0), arrow('ab', 'a', 'b')], { type: 'excalidraw/clipboard', appState: undefined }))
    expect([nodes.length, ends(edges)]).toEqual([2, [['n1', 'n2']]])
  })

  it('moves the whole drawing round the middle and keeps every distance of the file', async () => {
    const { nodes } = await drawn(box('a', 50_000, -20_000), shape('ellipse', 'b', 50_400, -20_000), box('c', 50_000, -19_400, { width: 100, height: 40 }))
    expect(places(nodes)).toEqual([['box', -200, -280], ['ellipse', 200, -280], ['box', -230, 300]])
  })

  it('turns a shape as the file turns it, in degrees', async () => {
    const { nodes } = await drawn(box('a', 0, 0, { angle: Math.PI / 2 }), box('b', 300, 0, { angle: 0.009 }), box('c', 600, 0, { angle: undefined }))
    expect(nodes.map((node) => Math.round(node.rotation))).toEqual([90, 0, 0])
  })

  it('makes one group of the shapes that wear one outermost group, and counts the groups inside it as merged', async () => {
    const { nodes, left } = await drawn(box('a', 0, 0, { groupIds: ['inner', 'outer'] }), box('b', 300, 0, { groupIds: ['inner', 'outer'] }), box('c', 600, 0, { groupIds: ['outer'] }), box('d', 900, 0, { groupIds: 'outer' }))
    expect([nodes.map((node) => node.groupId), left]).toEqual([['g1', 'g1', 'g1', undefined], { merged: 1 }])
  })

  it('makes an arrow that the file ties to one shape at both ends a connector from that shape to itself', async () => {
    const { edges } = await drawn(box('a', 0, 0), arrow('aa', 'a', 'a'))
    expect(ends(edges)).toEqual([['n1', 'n1']])
  })

  it('leaves out an arrow that only lies at one shape with both ends, counted', async () => {
    const lies = arrow('lies', null, null, { x: 0, y: 40, points: [[-5, 0], [-5, 30]] })
    const half = arrow('half', 'a', null, { x: 80, y: 0, points: [[0, 0], [20, -5]] })
    const { edges, left } = await drawn(box('a', 0, 0), lies, half)
    expect([edges, left]).toEqual([[], { looseConnectors: 2 }])
  })

  it('tells a listener before the first byte and when the diagram stands', async () => {
    const told: ImportProgress[] = []
    const bytes = bytesOf(scene([box('a', 0, 0), box('b', 300, 0), arrow('ab', 'a', 'b')]))
    await importer.read(bytes, 'plan.excalidraw', { progress: (at) => void told.push(at) })
    expect(told).toEqual([{ read: 0, of: bytes.length, shapes: 0, connectors: 0 }, { read: bytes.length, of: bytes.length, shapes: 2, connectors: 1 }])
  })

  it('opens a board of four boxes with 2,000 points of handwriting, and hands none of the points to the parser', async () => {
    const parse = vi.spyOn(JSON, 'parse')
    const points = Array.from({ length: 2000 }, (_, at) => [at, at % 7])
    const { nodes, left } = await drawn(box('a', 0, 0), box('b', 300, 0), box('c', 0, 200), box('d', 300, 200), shape('freedraw', 'h', 0, 400, { points }))
    expect([nodes.length, left, parse.mock.calls.map(([written]) => written).join('').includes('"points":null')]).toEqual([4, { drawings: 1 }, true])
  })

  it('keeps the few points of an arrow: its loose end is tied where it lies', async () => {
    const points = Array.from({ length: EXCALIDRAW_LIMITS.points }, (_, at) => [(at * 135) / (EXCALIDRAW_LIMITS.points - 1), 0])
    const { edges } = await drawn(box('a', 0, 0), box('b', 300, 0), arrow('ab', 'a', null, { x: 160, y: 40, points }))
    expect(ends(edges)).toEqual([['n1', 'n2']])
  })
})

describe('what an Excalidraw file cannot do', () => {
  it('refuses a file of 32 MB and a byte before it reads one, and opens one of 32 MB whose pictures are all that is large', async () => {
    const before = bytesOf(`{"type":"excalidraw","elements":[${JSON.stringify(box('a', 0, 0))}],"files":{"f":"`)
    const after = bytesOf('"}}')
    const ofBytes = (size: number): Uint8Array => {
      const bytes = new Uint8Array(size).fill(0x41)
      bytes.set(before)
      bytes.set(after, size - after.length)
      return bytes
    }
    const parse = vi.spyOn(JSON, 'parse')
    expect([await refused(ofBytes(EXCALIDRAW_LIMITS.fileBytes + 1)), parse.mock.calls.length]).toEqual([{ kind: 'tooLarge' }, 0])
    const answer = await importer.read(ofBytes(EXCALIDRAW_LIMITS.fileBytes), 'plan.excalidraw')
    expect('refused' in answer ? answer.refused : answer.counts.shapes).toBe(1)
  })

  it('refuses brackets 65 deep before the parser is asked, and reads 64', async () => {
    const deep = (lists: number): string => `{"type":"excalidraw","elements":[{"id":"a","type":"rectangle","x":0,"y":0,"width":160,"height":80,"customData":${nest(lists)}}]}`
    const parse = vi.spyOn(JSON, 'parse')
    expect([await refused(deep(IMPORT_LIMITS.depth - 2)), parse.mock.calls.length]).toEqual([{ kind: 'tooDeep' }, 0])
    expect((await opened(deep(IMPORT_LIMITS.depth - 3))).nodes.length).toBe(1)
  })

  it('refuses 524,289 brackets that are left after the cuts before the parser is asked', async () => {
    const many = (lists: number): string => `{"type":"excalidraw","files":${nest(40)},"elements":[${'[],'.repeat(lists - 1)}[]]}`
    const parse = vi.spyOn(JSON, 'parse')
    expect([await refused(many(IMPORT_LIMITS.jsonBrackets - 1)), parse.mock.calls.length]).toEqual([{ kind: 'tooManyValues' }, 0])
    expect(await refused(many(IMPORT_LIMITS.jsonBrackets - 2))).toEqual({ kind: 'nothingDrawn' })
  })

  it('gives a shape whose width is no number the usual size at its corner, counted', async () => {
    const { nodes, left } = await opened(scene([box('a', 0, 0), box('wide', 300, 0, { width: 'WIDE' })]).replace('"WIDE"', '1e999'))
    expect([[nodes[1].size.width, nodes[1].size.depth], nodes[1].position.x - nodes[0].position.x, left]).toEqual([[KINDS.box.size.width, 80], 300 + (KINDS.box.size.width - 160) / 2, { notRead: 1 }])
  })

  it('takes an id that names a property of every object as any other id', async () => {
    const proto = ['__proto', '__'].join('')
    const { nodes, edges } = await drawn(box(proto, 0, 0), box('constructor', 300, 0), arrow('ab', proto, 'constructor'), text('t', 'Named', { containerId: proto }))
    expect([nodes.map((node) => node.label), ends(edges), Object.getPrototypeOf(nodes[0]) === Object.prototype]).toEqual([['Named', ''], [['n1', 'n2']], true])
  })

  it('does not read the second of two elements with one id, an element with no id or one that is no object', async () => {
    const { nodes, left } = await opened(scene([box('a', 0, 0), shape('ellipse', 'a', 300, 0), { type: 'rectangle', x: 0, y: 0, width: 160, height: 80 }, 7, null]))
    expect([kinds(nodes), left]).toEqual([['box'], { notRead: 4 }])
  })

  it('treats an arrow that is tied to an arrow as loose at that end', async () => {
    const { edges, left } = await drawn(box('a', 0, 0), box('b', 300, 0), arrow('ab', 'a', 'b'), arrow('onLine', 'a', 'ab', { x: 80, y: 80, points: [[0, 0], [150, 400]] }), arrow('byPlace', 'a', 'ab', { x: 160, y: 40, points: [[0, 0], [135, 0]] }))
    expect([ends(edges), left]).toEqual([[['n1', 'n2'], ['n1', 'n2']], { looseConnectors: 1 }])
  })

  it('refuses a file of 1,001 boxes whole and says the count, and opens 1,000', async () => {
    const boxes = (count: number): Element[] => Array.from({ length: count }, (_, at) => box(`b${at}`, (at % 40) * 200, Math.floor(at / 40) * 120))
    expect(await refused(scene([...boxes(IMPORT_LIMITS.ofEach + 3), arrow('x', 'b0', 'b1')]))).toEqual({ kind: 'tooMany', shapes: IMPORT_LIMITS.ofEach + 3, connectors: 1, most: IMPORT_LIMITS.ofEach })
    expect((await opened(scene(boxes(IMPORT_LIMITS.ofEach)))).nodes.length).toBe(IMPORT_LIMITS.ofEach)
  })

  it('refuses a file of 1,001 arrows whole and says the count', async () => {
    const arrows = Array.from({ length: IMPORT_LIMITS.ofEach + 1 }, (_, at) => arrow(`a${at}`, 'a', 'b'))
    expect(await refused(scene([box('a', 0, 0), box('b', 300, 0), ...arrows]))).toEqual({ kind: 'tooMany', shapes: 2, connectors: IMPORT_LIMITS.ofEach + 1, most: IMPORT_LIMITS.ofEach })
  })

  it('keeps no address of the file in the diagram: links are counted, and neither they nor the source are there', async () => {
    const elements = [box('a', 0, 0, { link: 'https://one.example/a' }), shape('embeddable', 'w', 300, 0, { link: 'https://two.example/embed' }), arrow('ab', 'a', 'w', { link: 'https://three.example/' }), text('t', 'Label', { containerId: 'a', link: '[[wiki link]]' }), box('b', 600, 0, { link: '' })]
    const { said, left } = await opened(scene(elements, { source: 'https://four.example' }))
    expect([left, said.includes('example'), said.includes('wiki')]).toEqual([{ links: 4, otherShapes: 1 }, false, false])
  })

  it('counts once an element that carries data of its own or a link, and keeps no word of the data', async () => {
    const id = '123456789012'
    const elements = [
      box('a', 0, 0, { customData: { state: 'planned', accountId: id } }),
      box('b', 300, 0, { link: 'https://one.example/b', customData: { team: 'ledger' } }),
      box('c', 600, 0, { customData: {} }),
      box('d', 900, 0, { customData: 'no object' }),
    ]
    const { said, left } = await opened(scene(elements))
    expect([left, ['planned', id, 'ledger'].filter((word) => said.includes(word))]).toEqual([{ links: 2 }, []])
  })

  it('refuses a library by a key of its own, and a JSON of another kind as no Excalidraw drawing', async () => {
    const answers = [scene([], { type: 'excalidrawlib', libraryItems: [] }), scene([box('a', 0, 0)], { type: 'other' }), scene([box('a', 0, 0)], { type: 7 }), '[1, 2]', '"excalidraw"']
    expect(await Promise.all(answers.map(refused))).toEqual([{ kind: 'own', key: 'library' }, { kind: 'notThis' }, { kind: 'notThis' }, { kind: 'notThis' }, { kind: 'notThis' }])
    expect(importer.refusals?.library.why).toBe('is a library of Excalidraw shapes, not a drawing')
  })

  it('refuses a file with no type as a library where its name ends as one, in any letter case, and as no Excalidraw drawing under another name', async () => {
    const library = bytesOf(JSON.stringify({ version: 1, library: [[box('a', 0, 0)]] }))
    const answers = await Promise.all(['kit.excalidrawlib', 'KIT.EXCALIDRAWLIB', 'kit.excalidraw', 'excalidrawlib.json'].map((name) => importer.read(library, name)))
    expect(answers).toEqual([{ refused: { kind: 'own', key: 'library' } }, { refused: { kind: 'own', key: 'library' } }, { refused: { kind: 'notThis' } }, { refused: { kind: 'notThis' } }])
  })

  it('reads a drawing by its type under a name that ends as a library ends, and refuses a list under that name as no drawing', async () => {
    const answers = await Promise.all([scene([box('a', 0, 0)]), '[1, 2]'].map((written) => importer.read(bytesOf(written), 'kit.excalidrawlib')))
    expect(answers.map((answer) => ('refused' in answer ? answer.refused.kind : answer.counts.shapes))).toEqual([1, 'notThis'])
  })

  it('refuses half a file and a drawing with no list of elements as damaged, bytes that are no text as such, and an empty drawing as nothing drawn', async () => {
    const whole = scene([box('a', 0, 0)])
    const noText = new Uint8Array([...bytesOf('{"type":"excalidraw","elements":[],"x":"'), 0xff, 0xfe, ...bytesOf('"}')])
    expect([await refused(whole.slice(0, whole.length / 2)), await refused(scene([], { elements: { a: 1 } })), await refused(noText), await refused(scene([])), await refused(scene([arrow('x', null, null), shape('line', 'l', 0, 0)]))]).toEqual([
      { kind: 'damaged' },
      { kind: 'damaged' },
      { kind: 'notText' },
      { kind: 'nothingDrawn' },
      { kind: 'nothingDrawn' },
    ])
  })

  it('says every kind that it leaves out in words of its own or in the shared words', () => {
    const said = Object.entries(importer.leftOut ?? {}).map(([kind, words]) => [kind, words.one, words.several('3')])
    expect(said).toEqual([
      ['drawings', '1 line or drawing by hand', '3 lines and drawings by hand'],
      ['looseConnectors', '1 arrow that ends on no shape', '3 arrows that end on no shape'],
      ['otherShapes', '1 web embed, now a plain box', '3 web embeds, now plain boxes'],
      ['styles', '1 arrowhead of another kind, now a plain arrow', '3 arrowheads of another kind, now plain arrows'],
      ['merged', '1 group inside a group, merged into it', '3 groups inside groups, merged into them'],
    ])
  })
})

/** The set whose lines are drawn by hand, and the set of a new diagram. */
const BY_HAND = freehandSet()
const USUAL = createDocument().settings.shapeTheme

/** The same elements, each with that roughness. */
const withRoughness = (roughness: unknown, ...elements: Element[]): Element[] => elements.map((element) => ({ ...element, roughness }))
const rough = (...elements: Element[]): Element[] => withRoughness(1, ...elements)
const ruled = (...elements: Element[]): Element[] => withRoughness(0, ...elements)

/** Two boxes and an arrow whose roughness is that text of the file, written as it stands. */
const saying = (roughness: string): string => scene(withRoughness('WRITTEN', box('a', 0, 0), box('b', 300, 0), arrow('ab', 'a', 'b'))).split('"WRITTEN"').join(roughness)

/** The answer to a file as text, the same at every reading: the ids that are made anew each time are numbered. */
async function steadyOf(written: string): Promise<string> {
  const answer = await read(written)
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  const fresh = [answer.doc.id, ...answer.doc.layers.map((layer) => layer.id)]
  return fresh.reduce((text, id, at) => text.split(id).join(`fresh${at}`), JSON.stringify(answer))
}

/** That text as one print. */
const printOf = async (written: string): Promise<string> => createHash('sha256').update(await steadyOf(written)).digest('hex')

/** One of everything that the reader reads: every kind of shape, a zone by a frame and one by what it holds, a group, arrows of every way, and what is left out. */
const EVERYTHING: Element[] = [
  frame('f', 'Stage one', -100, -100, 900, 500),
  box('around', 0, 0, { width: 500, height: 300 }),
  box('in', 100, 100, { groupIds: ['inner', 'outer'] }),
  box('soft', 300, 100, { roundness: { type: 3 }, groupIds: ['outer'], angle: Math.PI / 2 }),
  shape('ellipse', 'e', 1000, 0),
  shape('diamond', 'd', 1300, 0, { link: 'https://one.example/d' }),
  shape('stickynote', 's', 1600, 0),
  shape('image', 'p', 1000, 300),
  shape('embeddable', 'w', 1300, 300),
  text('label', 'Billing', { containerId: 'e' }),
  text('loose', 'A remark', { x: 1600, y: 300 }),
  arrow('ed', 'e', 'd', { strokeStyle: 'dashed', elbowed: true }),
  arrow('ds', 'd', 's', { startArrowhead: 'bar', endArrowhead: 'crowfoot_many', roundness: { type: 2 } }),
  arrow('near', 'p', null, { x: 1160, y: 340, points: [[0, 0], [135, 0]] }),
  arrow('far', 'p', null, { x: 1160, y: 340, points: [[0, 0], [70, 900]] }),
  text('then', 'then', { containerId: 'ed' }),
  shape('line', 'l', 0, 600, { points: [[0, 0], [90, 0]] }),
  shape('freedraw', 'h', 0, 700, { points: [[0, 0], [1, 1]] }),
]

describe('which icon set a drawing opens in', () => {
  it('opens a drawing whose shapes and arrows are all rough in the set whose lines are drawn by hand', async () => {
    const { set } = await drawn(...rough(box('a', 0, 0), box('b', 300, 0), arrow('ab', 'a', 'b')))
    expect([BY_HAND === null, set]).toEqual([false, BY_HAND])
  })

  it.each([
    ['the sample of the reader', JSON.parse(new TextDecoder().decode(sample.bytes)).elements as Element[], '1538a00b7d6c36c301f9d831d8d9b06f159c07001cfdf854991dd07d44f507b2'],
    ['one of everything', EVERYTHING, 'f2b3b53e9ee36271eda5cb1921580db65059fe9bbe31e6b75bf0fbe81fa7d462'],
  ])('opens %s, ruled, as it opened before a roughness was read', async (_name, elements, print) => {
    expect(await printOf(scene(ruled(...elements)))).toBe(print)
  })

  it('writes nothing of an element into the diagram: a rough drawing differs from the same drawing ruled by its set alone', async () => {
    const [byHand, exact] = await Promise.all([rough(...EVERYTHING), ruled(...EVERYTHING)].map((elements) => steadyOf(scene(elements))))
    expect([byHand === exact, byHand.includes('roughness')]).toEqual([false, false])
    expect(byHand.split(`"shapeTheme":"${BY_HAND}"`).join(`"shapeTheme":"${USUAL}"`)).toBe(exact)
  })

  it.each(['1', '0.5', '2', '1e308', '1.7976931348623157e308', '"rough"', '"0"', '{}', '{"valueOf":0}', '[0]', 'true', 'false', 'null'])('counts an element whose roughness is written as %s as rough', async (written) => {
    expect((await opened(saying(written))).set).toBe(BY_HAND)
  })

  it.each(['0', '-0', '0.49', '0.49999999999999994', '5e-324', '-1', '-1e308', '1e999', '-1e999'])('counts an element whose roughness is written as %s as ruled', async (written) => {
    expect((await opened(saying(written))).set).toBe(USUAL)
  })

  it('refuses a file that writes a roughness that is no value of a file, as damaged', async () => {
    expect(await Promise.all(['NaN', 'Infinity', 'undefined', '0x1', '1e'].map((written) => refused(saying(written))))).toEqual(Array.from({ length: 5 }, () => ({ kind: 'damaged' })))
  })

  it('counts every element as rough in a file that writes no roughness', async () => {
    expect((await drawn(box('a', 0, 0), box('b', 300, 0), arrow('ab', 'a', 'b'))).set).toBe(BY_HAND)
  })

  it('opens a drawing that is rough by exactly half as before, and one that is rough by one element more in the set by hand', async () => {
    const half = [...rough(box('a', 0, 0), arrow('ab', 'a', 'b')), ...ruled(box('b', 300, 0), box('c', 600, 0))]
    expect([(await drawn(...half)).set, (await drawn(...half, ...rough(shape('ellipse', 'd', 900, 0)))).set]).toEqual([USUAL, BY_HAND])
  })

  it('gives a frame no say: two rough boxes in two ruled frames open in the set by hand, and frames alone open as before', async () => {
    const frames = ruled(frame('f', 'One', 0, 0, 400, 300), frame('g', 'Two', 1000, 0, 400, 300))
    expect([(await drawn(...frames, ...rough(box('a', 100, 100), box('b', 1100, 100)))).set, (await drawn(...withRoughness(2, frame('f', 'One', 0, 0, 400, 300)))).set]).toEqual([BY_HAND, USUAL])
  })

  it('gives no say to what becomes no shape and no arrow: a label, a text with no words, a line, a drawing by hand, a deleted element', async () => {
    const silent = rough(text('t', 'Billing', { containerId: 'a' }), text('none', ' ', { x: 900 }), shape('line', 'l', 0, 200), shape('freedraw', 'h', 0, 300), box('gone', 600, 0, { isDeleted: true }), shape('laser', 'x', 0, 400))
    expect((await drawn(...ruled(box('a', 0, 0), box('b', 300, 0)), ...rough(arrow('ab', 'a', 'b')), ...silent)).set).toBe(USUAL)
  })

  it('counts an arrow that ends on no shape, a picture and a loose text as it counts a box', async () => {
    const counted = rough(arrow('far', null, null, { x: 0, y: 900, points: [[0, 0], [70, 300]] }), shape('image', 'p', 300, 0), text('t', 'A remark', { x: 600 }))
    expect((await drawn(...ruled(box('a', 0, 0), box('b', 0, 300)), ...counted)).set).toBe(BY_HAND)
  })

  it('reads a roughness of hostile text as no number, and keeps none of it', async () => {
    const marks = String.fromCodePoint(0x202e, 0x3c, 0x73, 0x76, 0x67, 0x3e, 0x0, 0xfeff)
    const long = String.fromCodePoint(0x5a).repeat(100_000)
    const key = String.fromCodePoint(0x5f, 0x5f, 0x70, 0x72, 0x6f, 0x74, 0x6f, 0x5f, 0x5f)
    const answers = await Promise.all([marks, long, JSON.parse(`{"${key}":{"roughness":0},"constructor":0}`)].map((roughness) => drawn(...withRoughness(roughness, box('a', 0, 0), box('b', 300, 0)))))
    expect(answers.map(({ set, said }) => [set, said.includes('svg'), said.includes(long.slice(0, 9)), said.includes('constructor')])).toEqual(Array.from({ length: 3 }, () => [BY_HAND, false, false, false]))
  })

  it('opens a file of the most shapes and the most arrows, all rough, in the set by hand, under the plan that its weight gives any drawing', async () => {
    const most = IMPORT_LIMITS.ofEach
    const shapes = Array.from({ length: most }, (_, at) => shape('ellipse', `s${at}`, (at % 40) * 4000, Math.floor(at / 40) * 3000))
    const arrows = Array.from({ length: most }, (_, at) => arrow(`a${at}`, `s${at}`, `s${(at + 41) % most}`))
    const answer = await read(scene(withRoughness(2, ...shapes, ...arrows)))
    if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
    const load = freehandLoad(answer.doc)
    expect([answer.doc.settings.shapeTheme, load.all > FREEHAND_FULL, freehandPlan(answer.doc.settings, load)]).toEqual([BY_HAND, true, { passes: 1, every: false, hatch: false }])
  })
})
