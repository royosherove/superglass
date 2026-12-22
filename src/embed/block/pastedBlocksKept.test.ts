import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { homeLoopsOf } from '../../model/homeLoop'
import { parseDocument, serializeDocument } from '../../model/validate'
import { overTheBound } from '../viewer/stillBound'
import { VIEWER_ADDRESS } from './blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_CLASS } from './blockForm'
import type { BlockOptions } from './blockOptions'
import { bodyOf } from './blockTestkit'
import { readBlock } from './readBlock'

/**
 * Blocks as they were pasted into pages, kept as files: a viewer that is laid on the site must go on showing
 * each of them. A block stands in `<name>.html` as the maker of its day wrote it, and the drawing that the
 * reader gave of it in `<name>.drawing.txt`.
 *
 * A new block is a new line of the table and two new files. A line of the table and the `.html` of a block
 * never change and never go: a page out there holds that text. Where the written form of a drawing changes
 * for a reason, the `.drawing.txt` of a block is written anew, and the change is read line by line first.
 */
const FOLDER = fileURLToPath(new URL('../pastedV1/', import.meta.url))
const BLOCK_FILE = '.html'
const DRAWING_FILE = '.drawing.txt'

interface Kept {
  name: string
  holds: string
  /** The sha256 of the block's file. */
  sha256: string
  /** The options that the block sets. */
  options: BlockOptions
}

const KEPT: readonly Kept[] = [
  { name: 'pastedSmallest', holds: 'a drawing with nothing drawn', sha256: '26d06e9ad0150563270e42218547e8441484c21b82e809fe3bd36e428a356ec2', options: {} },
  { name: 'pastedEveryOption', holds: 'every option of a block', sha256: '7aae0ff08b2de90a9e5b7c8bd39c2da8d2aeea0ecce4f463b8a3750af08397f3', options: { view: '3d', height: 480 } },
  { name: 'pastedDiagramInside', holds: 'a diagram inside a shape', sha256: 'dbea4d24e87f1eb20236078c5ae65cf547217aed6e912b9e7036e8342662dd0f', options: {} },
  { name: 'pastedViewsAndLayers', holds: 'saved views and layers', sha256: 'c75fda611b38eb70aee730f42e85c1c36e89cef0620668cfc0d441f924941142', options: { view: '2d' } },
  { name: 'pastedStoredModel', holds: 'a 3D model stored in the drawing', sha256: '99775829fdea5649c259a990141165b25b9d02e57691135b7ddfd90df26fe1ca', options: {} },
  { name: 'pastedNotShownAtFirst', holds: 'what a page does not show at first', sha256: '50bf08f3dc48ca629b24e7e1fb7bc871ea462dad6c5cb5027386c6f538210339', options: {} },
]

const bytesOf = (file: string): Buffer => readFileSync(`${FOLDER}${file}`)

/**
 * What the viewer makes of a kept block: the address that its script line asks for, the options that it sets
 * and its drawing as a file would hold it. The element and its attribute are found as the loader finds them in
 * a page, and the text is read by the calls of the frame, in the frame's order: the reader of a block, the
 * validator of a drawing, the bound of the still stage. A block that any of them refuses throws here.
 */
function shownOf(name: string): { asks: string | null; options: BlockOptions; drawing: string } {
  const page = bodyOf(bytesOf(`${name}${BLOCK_FILE}`).toString('utf8'))
  const blocks = page.querySelectorAll(BLOCK_CLASS.read.map((word) => `div.${word}`).join(','))
  if (blocks.length !== 1) throw new Error(`${name} holds ${blocks.length} blocks.`)
  const attribute = BLOCK_ATTRIBUTE.read.find((word) => blocks[0].hasAttribute(word))
  const read = readBlock(attribute === undefined ? null : blocks[0].getAttribute(attribute))
  if ('refused' in read) throw new Error(`${name} is refused: ${read.refused}.`)
  const { diagram, ...options } = read
  const { doc } = parseDocument(diagram)
  if (overTheBound(doc, homeLoopsOf(doc).length)) throw new Error(`${name} is past the bound of the still stage.`)
  return { asks: page.querySelector('script')?.getAttribute('src') ?? null, options, drawing: serializeDocument(doc) }
}

describe('the blocks that were pasted into pages before', () => {
  it.each(KEPT)('are still read: $name, with $holds, gives the drawing that is kept beside it', ({ name, options }) => {
    expect(shownOf(name)).toEqual({ asks: VIEWER_ADDRESS, options, drawing: bytesOf(`${name}${DRAWING_FILE}`).toString('utf8') })
  })

  it('are kept as they were laid: no block is edited and none is taken away', () => {
    const laid = readdirSync(FOLDER).filter((file) => file.endsWith(BLOCK_FILE)).sort()
    expect(laid).toEqual(KEPT.map(({ name }) => `${name}${BLOCK_FILE}`).sort())
    expect(KEPT.map(({ name }) => createHash('sha256').update(bytesOf(`${name}${BLOCK_FILE}`)).digest('hex'))).toEqual(KEPT.map(({ sha256 }) => sha256))
  })

  it('stand alone in their folder, each with its drawing', () => {
    expect(readdirSync(FOLDER).sort()).toEqual(KEPT.flatMap(({ name }) => [`${name}${BLOCK_FILE}`, `${name}${DRAWING_FILE}`]).sort())
  })
})
