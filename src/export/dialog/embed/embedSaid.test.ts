import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VIEWER_BASE } from '../../../embed/block/blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_BOUND } from '../../../embed/block/blockForm'
import type { BlockOptions } from '../../../embed/block/blockOptions'
import { bodyOf, HOSTILE } from '../../../embed/block/blockTestkit'
import { makeBlock } from '../../../embed/block/makeBlock'
import type { BlockMade } from '../../../embed/block/makeBlock'
import { readBlock } from '../../../embed/block/readBlock'
import { CONNECTORS_BOUND, SHAPES_BOUND } from '../../../embed/viewer/stillBound'
import type { DocFile } from '../../../files/table'
import { sizeWords } from '../../../files/words'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { contentOf, flattenToRoot, newSubDiagram } from '../../../model/diagrams'
import type { ArchDocument } from '../../../model/types'
import { serializeDocument } from '../../../model/validate'
import { NAME } from '../../../name.mjs'
import { embedSaid, FIELD_SHOWS, fieldOf, HEAVY_FROM } from './embedSaid'
import type { EmbedMade } from './embedSaid'
import { EMBED_WORDS } from './embedWords'

vi.mock('../../../embed/block/makeBlock', async (original) => {
  const real = await original<typeof import('../../../embed/block/makeBlock')>()
  return { ...real, makeBlock: vi.fn(real.makeBlock) }
})

/** What the panel of the row Embed in HTML shows for a drawing: the three texts of the maker, or why there is none, and the lines that hold. */

/** A made-up drawing of a few shapes on its first layer. */
function orchard(shapes = 3, name = 'Orchard rounds'): ArchDocument {
  const doc = createDocument(name)
  for (let index = 0; index < shapes; index++) doc.nodes[`tree_${index}`] = createNode({ id: `tree_${index}`, kind: 'box', layerId: doc.layers[0].id, x: index * 4 })
  return doc
}

/** The text that is handed to the maker: the file of the drawing on one line. */
const compact = (doc: ArchDocument): string => serializeDocument(flattenToRoot(doc), { compact: true })

/** What the maker makes of a drawing, asked as the panel asks it. */
const ofTheMaker = (doc: ArchDocument): BlockMade => makeBlock(JSON.parse(compact(doc)) as object) as BlockMade

/** The drawing with a name as long as makes its block's attribute exactly so long. A name of plain letters is as long in the attribute as in the file. */
function withBlockOf(length: number): ArchDocument {
  const bare = (ofTheMaker(orchard(3, '')) as BlockMade).length
  return orchard(3, 'k'.repeat(length - bare))
}

const made = (doc: ArchDocument, options?: BlockOptions): EmbedMade => {
  const said = embedSaid(doc, options)
  if ('refused' in said) throw new Error(said.refused)
  return said
}

/** The text of the attribute of a block, as a parser of HTML hands it over. */
const attributeOf = (block: string): string => bodyOf(block).querySelector('div')!.getAttribute(BLOCK_ATTRIBUTE.written)!

beforeEach(() => {
  vi.mocked(makeBlock).mockClear()
})

describe('the words of the row and of its panel', () => {
  it('name the product and the host of the viewer by reading them, and say them once', () => {
    const host = new URL(VIEWER_BASE).host
    expect(EMBED_WORDS.loads).toBe(`A page with this block needs the internet: it loads the ${NAME.display} viewer from ${host} when it opens.`)
    const others = Object.entries(EMBED_WORDS).filter(([key]) => key !== 'loads')
    expect(others.filter(([, words]) => words.includes(host) || words.includes(NAME.display))).toEqual([])
  })

  it('are sentences that end, and names of rows and buttons that do not', () => {
    const { lead, loads, notYet, holds, pastViewer, pageIs, pageNotYet, ...names } = EMBED_WORDS
    for (const sentence of [lead, loads, notYet, holds, pastViewer, pageIs, pageNotYet]) expect(sentence).toMatch(/^[A-Z].*\.$/)
    for (const name of Object.values(names)) expect(name).toMatch(/^[A-Z][A-Za-z ]+$/)
  })
})

describe('the block in hand', () => {
  it('is the three texts of the maker to the letter: the div, a line break and the script line', () => {
    const doc = orchard()
    const said = made(doc)
    const maker = ofTheMaker(doc)
    expect([said.block, said.div, said.scriptLine, said.length]).toEqual([maker.block, maker.div, maker.scriptLine, maker.length])
    expect(said.name).toBe(doc.name)
    expect(said.block).toBe(`${said.div}\n${said.scriptLine}`)
    expect(said.lines).toEqual([])
  })

  it('holds the diagram alone: no option stands in the attribute', () => {
    expect(Object.keys(JSON.parse(attributeOf(made(orchard()).block)) as object)).toEqual(['diagram'])
  })

  it('holds beside the diagram the options that are handed over, as the maker writes them', () => {
    const doc = orchard()
    const options = { view: '3d', height: 480 } as const
    const said = made(doc, options)
    expect(JSON.parse(attributeOf(said.block))).toEqual({ ...(JSON.parse(attributeOf(made(doc).block)) as object), ...options })
    expect(said.block).toBe((makeBlock(JSON.parse(compact(doc)) as object, options) as BlockMade).block)
    expect(said.scriptLine).toBe(made(doc).scriptLine)
  })

  it('reads back as the object that the text of the JSON export parses to', () => {
    const doc = orchard(5)
    const read = readBlock(attributeOf(made(doc).block))
    expect('refused' in read ? read.refused : read.diagram).toEqual(JSON.parse(serializeDocument(flattenToRoot(doc))))
  })

  it('holds the whole document of a drawing that is open inside a shape', () => {
    const root = orchard(2)
    const inner = { ...newSubDiagram('Under the bark', 'g_bark'), nodes: { beetle: createNode({ id: 'beetle', kind: 'box', layerId: root.layers[0].id }) } }
    const whole: ArchDocument = { ...root, diagrams: { g_bark: inner } }
    const inside: ArchDocument = { ...whole, ...contentOf(inner), openDiagramId: 'g_bark', trail: [{ ...contentOf(root), diagramId: null, viaNodeId: 'tree_0' }] }
    expect(made(inside).block).toBe(made(whole).block)
    const held = JSON.stringify((readBlock(attributeOf(made(inside).block)) as { diagram: unknown }).diagram)
    expect(['tree_0', 'tree_1', 'beetle'].filter((id) => !held.includes(`"${id}"`))).toEqual([])
  })
})

describe('the line of a heavy block', () => {
  it('does not stand one letter under 256 KB', () => {
    const said = made(withBlockOf(HEAVY_FROM - 1))
    expect([said.length, said.lines]).toEqual([HEAVY_FROM - 1, []])
  })

  it('stands at 256 KB and says how heavy the block is', () => {
    const said = made(withBlockOf(HEAVY_FROM))
    expect([said.length, said.lines]).toEqual([HEAVY_FROM, [`This block is ${sizeWords(HEAVY_FROM)}: a page with it opens slower.`]])
    expect(HEAVY_FROM).toBe(256 * 1024)
  })
})

describe('a drawing past the bound of a block', () => {
  it('is refused by the maker with both numbers said, and no block', () => {
    // Letters outside ASCII are written by their numbers in a block: six letters each, where the file holds one.
    const doc = orchard(3, String.fromCodePoint(0xe9).repeat(BLOCK_BOUND / 4))
    const maker = makeBlock(JSON.parse(compact(doc)) as object)
    const length = 'refused' in maker ? maker.length : 0
    expect(length).toBeGreaterThan(BLOCK_BOUND * 1.4)
    vi.mocked(makeBlock).mockClear()
    const said = embedSaid(doc)
    expect(said).toEqual({ refused: `This diagram makes a block of ${sizeWords(length)}, and a block holds ${sizeWords(BLOCK_BOUND)} at the most. Export a picture instead.` })
    expect(makeBlock).toHaveBeenCalledTimes(1)
  })

  it('says a little more than the bound where the two sizes would read alike', () => {
    const said = embedSaid(withBlockOf(BLOCK_BOUND + 1))
    expect(said).toEqual({ refused: `This diagram makes a block of a little more than ${sizeWords(BLOCK_BOUND)}, and a block holds ${sizeWords(BLOCK_BOUND)} at the most. Export a picture instead.` })
  })

  it('does not ask the maker where the text on one line alone is longer than a block', () => {
    const doc = orchard(3, 'k'.repeat(BLOCK_BOUND + 300_000))
    vi.mocked(makeBlock).mockClear()
    const said = embedSaid(doc)
    expect(makeBlock).toHaveBeenCalledTimes(0)
    expect(said).toEqual({ refused: `This diagram makes a block of more than ${sizeWords(compact(doc).length)}, and a block holds ${sizeWords(BLOCK_BOUND)} at the most. Export a picture instead.` })
  })

  it('has its block where the laid-out file passes the bound and the text on one line does not', () => {
    const laid = (shapes: number): number => serializeDocument(orchard(shapes)).length
    const each = (laid(101) - laid(1)) / 100
    const doc = orchard(Math.ceil((BLOCK_BOUND - laid(1)) / each) + 2)
    expect(serializeDocument(doc).length).toBeGreaterThan(BLOCK_BOUND)
    const said = made(doc)
    expect(said.length).toBeLessThan(BLOCK_BOUND)
    expect(said.block).toBe(ofTheMaker(doc).block)
  })
})

describe('pictures and 3D models whose bytes are stored outside the drawing', () => {
  /** An entry of the table whose bytes are not in the drawing, under a made-up hash. */
  const stored = (name: string, type: DocFile['type'], digit: string): DocFile => ({ name, type, bytes: 5120, hash: digit.repeat(64) })
  /** The entry of a 3D model that a custom shape stands as. */
  const model = (name: string, digit: string): DocFile => ({ ...stored(name, 'model/gltf-binary', digit), solid: { triangles: 12, box: [2, 1, 3] } })

  /** A made-up drawing with a table of files and a shape for each entry: a custom shape for a 3D model, a picture shape for any other. */
  function album(files: Record<string, DocFile>): ArchDocument {
    const doc = orchard(1, 'Album')
    doc.files = files
    for (const [index, [id, file]] of Object.entries(files).entries()) doc.nodes[`leaf_${id}`] = { ...createNode({ id: `leaf_${id}`, kind: file.solid ? 'art' : 'image', layerId: doc.layers[0].id, x: index * 4 }), file: id }
    return doc
  }

  it('count a 3D model in the singular for one', () => {
    expect(made(album({ f_mill: model('mill.glb', '4') })).lines).toEqual([
      '1 3D model that this diagram shows is stored outside the diagram and is not in the block: the embedded diagram shows its place without the 3D model.',
    ])
  })

  it('count 3D models in the plural for two', () => {
    expect(made(album({ f_mill: model('mill.glb', '4'), f_weir: model('weir.glb', '5') })).lines).toEqual([
      '2 3D models that this diagram shows are stored outside the diagram and are not in the block: the embedded diagram shows their places without the 3D models.',
    ])
  })

  it('count pictures and 3D models in one sentence, each by its name', () => {
    expect(made(album({ f_pear: stored('pear.png', 'image/png', '1'), f_mill: model('mill.glb', '4'), f_weir: model('weir.glb', '5') })).lines).toEqual([
      '1 picture and 2 3D models that this diagram shows are stored outside the diagram and are not in the block: the embedded diagram shows their places without them.',
    ])
  })

  it('do not count a 3D model whose bytes are in the drawing, nor one that no shape stands as', () => {
    const inside: DocFile = { ...model('mill.glb', '4'), data: 'data:model/gltf-binary;base64,Z2xURg==' }
    expect(made(album({ f_mill: inside })).lines).toEqual([])
    const unused = album({ f_weir: model('weir.glb', '5') })
    delete unused.nodes.leaf_f_weir
    expect(made(unused).lines).toEqual([])
  })

  it('are not said where there is none: a stored file that is no picture is not counted', () => {
    expect(made(album({ f_notes: stored('notes.pdf', 'application/pdf', '3') })).lines).toEqual([])
  })

  it('are said in the singular for one', () => {
    expect(made(album({ f_pear: stored('pear.png', 'image/png', '1') })).lines).toEqual([
      '1 picture that this diagram shows is stored outside the diagram and is not in the block: the embedded diagram shows its place without the picture.',
    ])
  })

  it('are said in the plural for two', () => {
    expect(made(album({ f_pear: stored('pear.png', 'image/png', '1'), f_plum: stored('plum.jpg', 'image/jpeg', '2') })).lines).toEqual([
      '2 pictures that this diagram shows are stored outside the diagram and are not in the block: the embedded diagram shows their places without the pictures.',
    ])
  })
})

describe('a drawing past what the embedded viewer draws', () => {
  /** The orchard with a connector from each tree to the next, up to so many. */
  function joined(shapes: number, connectors: number): ArchDocument {
    const doc = orchard(shapes)
    for (let index = 0; index < connectors; index++) doc.edges[`path_${index}`] = createEdge({ id: `path_${index}`, source: `tree_${index % shapes}`, target: `tree_${(index + 1) % shapes}` })
    return doc
  }

  it('is not said of a drawing at the two counts of the viewer', () => {
    expect(made(orchard(3)).pastViewer).toBe(false)
    expect(made(orchard(SHAPES_BOUND)).pastViewer).toBe(false)
  })

  it('is said of one shape more than the viewer draws, and the block is the block of the maker all the same', () => {
    const doc = orchard(SHAPES_BOUND + 1)
    expect(made(doc)).toMatchObject({ pastViewer: true, block: ofTheMaker(doc).block })
  })

  it('is said of one connector more than the viewer draws', () => {
    expect(made(joined(40, CONNECTORS_BOUND)).pastViewer).toBe(false)
    expect(made(joined(40, CONNECTORS_BOUND + 1)).pastViewer).toBe(true)
  })

  it('is asked of the main diagram, which the viewer draws, whichever diagram is open', () => {
    const [large, small] = [orchard(SHAPES_BOUND + 1), orchard(2)]
    const within = (root: ArchDocument, held: ArchDocument): ArchDocument => {
      const inner = { ...newSubDiagram('Under the bark', 'g_bark'), nodes: held.nodes }
      return { ...root, diagrams: { g_bark: inner }, ...contentOf(inner), openDiagramId: 'g_bark', trail: [{ ...contentOf(root), diagramId: null, viaNodeId: 'tree_0' }] }
    }
    expect(made(within(large, small)).pastViewer).toBe(true)
    expect(made(within(small, large)).pastViewer).toBe(false)
  })

  it('names no number', () => {
    expect(EMBED_WORDS.pastViewer).toMatch(/^[^0-9]+\.$/)
  })
})

describe('a drawing whose names are those of a stranger', () => {
  it.each(HOSTILE)('%s: the block is that of the maker and no sentence holds the name', (_what, text) => {
    const heavy = { ...withBlockOf(HEAVY_FROM), name: text }
    heavy.nodes.tree_0 = { ...heavy.nodes.tree_0, label: `${text}${'k'.repeat(HEAVY_FROM)}` }
    heavy.files = { f_fig: { name: text, type: 'image/png', bytes: 5120, hash: '4'.repeat(64) } }
    heavy.nodes.tree_1 = { ...heavy.nodes.tree_1, file: 'f_fig' }
    const said = made(heavy)
    expect(said.block).toBe(ofTheMaker(heavy).block)
    expect(said.lines.map((line) => line.slice(0, 12))).toEqual(['This block i', '1 picture th'])
    const tooLong = embedSaid({ ...heavy, name: `${text}${'k'.repeat(BLOCK_BOUND)}` })
    const sentences = [...said.lines, 'refused' in tooLong ? tooLong.refused : '']
    expect(sentences.filter((sentence) => sentence === '' || sentence.includes(text) || /[^\x20-\x7e]/.test(sentence))).toEqual([])
  })
})

describe('what the field draws of a block', () => {
  it('is the div whole up to the count of letters that the field shows', () => {
    const div = 'd'.repeat(FIELD_SHOWS)
    expect(fieldOf(div)).toEqual({ whole: div })
  })

  it('is the head and the foot of a longer div, with the count of the letters between said', () => {
    const div = `${'h'.repeat(FIELD_SHOWS / 2)}${'m'.repeat(1234)}${'f'.repeat(FIELD_SHOWS / 2)}`
    expect(fieldOf(div)).toEqual({
      head: 'h'.repeat(FIELD_SHOWS / 2),
      between: '1,234 letters in the middle are not shown here. The button copies all of it.',
      foot: 'f'.repeat(FIELD_SHOWS / 2),
    })
  })

  it('says one letter in the singular', () => {
    const cut = fieldOf('d'.repeat(FIELD_SHOWS + 1))
    expect('between' in cut && cut.between).toBe('1 letter in the middle is not shown here. The button copies all of it.')
  })
})
