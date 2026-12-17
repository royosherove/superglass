// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tell, TELL_BYTES } from '../../drop/tell'
import { barGoes, waits } from '../../persistence/converting'
import { showPicked } from '../../persistence/files'
import { takeChosenFiles } from '../../scene/overlay/FileDrop'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { importer } from './index'
import { bytesOf } from './testing/file'

/** How the one teller tells a DOT file among the formats of the list, and what the doors make of the files that only look like one. */

const told = (bytes: Uint8Array, name: string): string => tell(bytes.subarray(0, TELL_BYTES), bytes.byteLength, name)
/** The first bytes of a template of a word processor, which is named `.dot` too: a signature, then zero bytes. */
const TEMPLATE = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array<number>(504).fill(0)])
/** A text as UTF-16 with its byte order mark, the low byte first. */
const wide = (text: string) => Uint8Array.from([0xff, 0xfe, ...[...text].flatMap((sign) => [sign.charCodeAt(0) & 0xff, sign.charCodeAt(0) >> 8])])

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const kept = () => Object.values(useDoc.getState().doc.files ?? {}).map((entry) => entry.name)

let open: string

beforeEach(() => {
  barGoes()
  vi.spyOn(waits, 'frame').mockImplementation(async () => undefined)
  vi.spyOn(waits, 'rest').mockImplementation(() => new Promise(() => undefined))
  const doc = createDocument('Test')
  open = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

describe('a DOT file among the formats of the list', () => {
  it('is told by its head whatever its name: a strict digraph after a comment, and a graph whose brace stands on the next line', () => {
    expect(told(bytesOf('// deps\nstrict digraph deps {\n a -> b\n}\n'), 'notes.txt')).toBe('dot')
    expect(told(bytesOf('graph\n{\n a -- b\n}\n'), 'notes.txt')).toBe('dot')
  })

  it('is not told of a flowchart of another tool that begins with the same word', () => {
    expect(told(bytesOf('graph TD\n  A --> B\n'), 'notes.txt')).not.toBe('dot')
  })

  it('leaves the ending to speak where a comment fills the bytes that the teller reads, and the reader opens the file', async () => {
    const late = bytesOf(`/* ${'x'.repeat(TELL_BYTES)} */ digraph { a -> b }`)
    expect(told(late, 'late.gv')).toBe('dot')
    expect(told(late, 'late.dot')).toBe('dot')
    expect(told(late, 'late.txt')).toBe('unknown')
    const read = await importer.read(late, 'late.gv')
    expect('doc' in read && read.counts).toEqual({ parts: 1, shapes: 2, connectors: 1 })
  })

  it('tells nothing of a binary file that is named .dot, which is kept as the file it is with no word of a graph', async () => {
    expect(told(TEMPLATE, 'letter.dot')).toBe('unknown')
    await takeChosenFiles([new File([TEMPLATE], 'letter.dot', { type: 'application/msword' })])
    expect(useDoc.getState().doc.id).toBe(open)
    expect(kept()).toEqual(['letter.dot'])
    expect(said()).toHaveLength(1)
    expect(said()[0]).not.toMatch(/DOT|graph|opened/)
  })

  it('tells a .gv that is saved as UTF-16 with its mark, and says that it is no UTF-8 text', async () => {
    const file = wide('digraph { a -> b }')
    expect(told(file, 'wide.gv')).toBe('dot')
    expect(await showPicked({ file: new File([file], 'wide.gv', { type: '' }), handle: null })).toBe(false)
    expect(said()).toEqual(['“wide.gv” is not UTF-8 text, so nothing was opened: save it as UTF-8 and open that.'])
  })
})
