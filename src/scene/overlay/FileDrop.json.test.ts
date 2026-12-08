// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TELL_BYTES } from '../../drop/tell'
import { takenWords } from '../../drop/words'
import { FILE_LIMITS } from '../../files/limits'
import { namedTableOf } from '../../files/tableTestkit'
import { fileWords } from '../../files/words'
import { createDocument } from '../../model/defaults'
import { marksRead } from '../../model/formatMarks'
import { DocumentError, DOCUMENT_FORMAT, RUN_FORMAT, serializeDocument } from '../../model/validate'
import { FILE_EXTENSION } from '../../persistence/fileName'
import { notOpened } from '../../persistence/notify'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takeChosenFiles } from './FileDrop'

/**
 * A file that only its type or its name call a diagram goes the drop's whole road: its text is asked before it is
 * opened. One that is no diagram is kept as a file, like any other file of no known kind; a diagram is opened
 * as before, and so is whatever the opener alone can say of.
 */

const PACKAGE = '{\n  "name": "shop",\n  "version": "1.0.0"\n}'
const json = (name: string, text: string): File => new File([text], name, { type: 'application/json' })

/** A saved diagram behind so much white space that its first bytes tell nothing: only its name calls it a diagram. */
const headTellsNothing = (text: string): string => `${' '.repeat(TELL_BYTES)}${text}`
const checkout = createDocument('Checkout')
const saved = serializeDocument(checkout)

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const shapes = () => Object.values(useDoc.getState().doc.nodes)
/** The sentence of a JSON that was asked and is no diagram: it says so, and where the file is kept. */
const keptAsFile = (file: string, shape: string, kept: 'drawing' | 'server' = 'drawing'): string => takenWords([{ file, shape, as: 'file', kept, noDiagram: true }])

let open: string

beforeEach(() => {
  const doc = createDocument('Test')
  open = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

describe('a JSON file that is no diagram', () => {
  it('stands as a file shape that holds it, and is said in the sentence of every kept file', async () => {
    await takeChosenFiles([json('package.json', PACKAGE)])
    expect(shapes()).toMatchObject([{ kind: 'image', label: 'Package' }])
    expect(said()).toEqual([keptAsFile('package.json', 'Package')])
    expect(said()[0]).toContain('found no diagram to open: it is kept as a file.')
    const { doc } = useDoc.getState()
    expect(doc.id).toBe(open)
    expect(Object.values(doc.files ?? {})).toMatchObject([{ name: 'package.json', bytes: PACKAGE.length }])
  })

  it('no longer takes down what came with it: each file of the drop is added', async () => {
    await takeChosenFiles([json('package.json', PACKAGE), new File(['a text'], 'notes.txt', { type: 'text/plain' })])
    expect(shapes().map((shape) => shape.label)).toEqual(['Package', 'Notes'])
    expect(said()).toEqual([
      takenWords([
        { file: 'package.json', shape: 'Package', as: 'file', kept: 'drawing', noDiagram: true },
        { file: 'notes.txt', shape: 'Notes', as: 'file', kept: 'drawing' },
      ]),
    ])
  })

  it('is kept as a file in AI factory too, once it was asked whether it is a recorded run', async () => {
    useUI.setState({ appMode: 'factory' })
    await takeChosenFiles([json('package.json', PACKAGE)])
    expect(shapes()).toMatchObject([{ kind: 'image', label: 'Package' }])
    expect(said()).toEqual([keptAsFile('package.json', 'Package')])
  })

  it('past the 32 MB of a kept file is not asked: the opener says of it what it said before, and nothing is added', async () => {
    const large = json('large.json', PACKAGE)
    Object.defineProperty(large, 'size', { value: FILE_LIMITS.file + 1 })
    await takeChosenFiles([large])
    expect(shapes()).toEqual([])
    expect(said()).toEqual([notOpened(large, new DocumentError('', 'not-a-diagram'), PACKAGE)])
  })
})

describe('the store\'s two bounds hold for a JSON that is no diagram', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    useRemote.setState({ connected: false })
  })

  /** The Superglass server as the page meets it: the address of every request is kept. */
  function server(): string[] {
    const sent: string[] = []
    vi.stubGlobal('fetch', (address: string) => {
      sent.push(address)
      return Promise.resolve(new Response(JSON.stringify({ hash: 'ab'.repeat(32), bytes: PACKAGE.length, type: 'text/plain', name: 'package.json', known: false }), { status: 201 }))
    })
    useRemote.setState({ connected: true })
    return sent
  }

  it('at a locked layer, where the Superglass server is, nothing is sent: the layer says why, and no card stands', async () => {
    const sent = server()
    const { doc } = useDoc.getState()
    useDoc.getState().updateLayer(doc.layers[0].id, { locked: true })
    await takeChosenFiles([json('package.json', PACKAGE)])
    expect(sent).toEqual([])
    expect(shapes()).toEqual([])
    expect(said()).toEqual([expect.stringContaining('is locked')])
  })

  it.each([
    ['with no server', false],
    ['where the Superglass server is', true],
  ])('%s, a drawing whose table holds its bound of entries keeps nothing more: nothing is sent, the sentence says why, and no card stands', async (_where, connected) => {
    const sent = connected ? server() : []
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    await takeChosenFiles([json('package.json', PACKAGE)])
    expect(sent).toEqual([])
    expect(shapes()).toEqual([])
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toHaveLength(FILE_LIMITS.entries)
    expect(said()).toEqual([fileWords.tableFullNamed('package.json')])
  })

  it.each([
    ['with no server', false],
    ['where the Superglass server is', true],
  ])('%s, at one entry under the bound three JSON files give one card: the table\'s sentence names each of the two that were not added, and nothing of them is sent', async (_where, connected) => {
    const sent = connected ? server() : []
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries - 1)))
    await takeChosenFiles([json('first.json', PACKAGE), json('second.json', '[2]'), json('third.json', '[3]')])
    expect(sent).toHaveLength(connected ? 1 : 0)
    expect(shapes().map((shape) => shape.label)).toEqual(['First'])
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toHaveLength(FILE_LIMITS.entries)
    expect(said()).toEqual([fileWords.tableFullNamed('second.json'), fileWords.tableFullNamed('third.json'), keptAsFile('first.json', 'First', connected ? 'server' : 'drawing')])
  })
})

/** A saved diagram longer than the 4,096 characters within which the reader looks for the mark of a broken one. */
const long = serializeDocument(createDocument(`Checkout ${'of a long name '.repeat(300)}`))
const withKeys = (text: string, turn: (raw: Record<string, unknown>) => Record<string, unknown>): string => JSON.stringify(turn(JSON.parse(text) as Record<string, unknown>))
const markLast = (text: string): string => withKeys(text, ({ format, ...rest }) => ({ ...rest, format }))

/** The forms of a diagram that is slightly broken which the reader refuses as no diagram at all. */
const SLIGHTLY_BROKEN: ReadonlyArray<[what: string, text: string]> = [
  ['its mark in capitals', withKeys(long, (raw) => ({ ...raw, format: DOCUMENT_FORMAT.toUpperCase() }))],
  ['a space after its mark', withKeys(long, (raw) => ({ ...raw, format: `${DOCUMENT_FORMAT} ` }))],
  ['its mark under another key', withKeys(long, ({ format, ...rest }) => ({ Format: format, ...rest }))],
  ['no mark', withKeys(long, ({ format: _mark, ...rest }) => rest)],
  ['its mark null', withKeys(long, (raw) => ({ ...raw, format: null }))],
  ['a list around it', `[${long}]`],
  ['itself as a JSON text', JSON.stringify(long)],
  ['its mark last and its second half lost', markLast(long).slice(0, long.length / 2)],
  ['its mark last and its last brace lost', markLast(long).slice(0, -1)],
  ['its mark last and a comma too many', markLast(long).replace(/\}$/, ',}')],
  ['5,000 spaces first and its second half lost', `${' '.repeat(5000)}${long.slice(0, long.length / 2)}`],
]

describe('a diagram that is slightly broken', () => {
  it.each(SLIGHTLY_BROKEN)('with %s, under the ending of a saved diagram, is not asked: the opener says what it said before, and it is no card', async (_what, text) => {
    const file = json(`checkout${FILE_EXTENSION}`, text)
    await takeChosenFiles([file])
    expect(shapes()).toEqual([])
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toEqual([])
    expect(said()).toEqual([notOpened(file, new DocumentError('', 'not-a-diagram'))])
  })

  it.each(SLIGHTLY_BROKEN)('with %s, under a plain .json name, is kept as a file, and its sentence says that no diagram was found: no name tells it from any other JSON', async (_what, text) => {
    await takeChosenFiles([json('backup.json', text)])
    expect(shapes()).toMatchObject([{ kind: 'image', label: 'Backup' }])
    expect(said()).toEqual([keptAsFile('backup.json', 'Backup')])
  })
})

/** A saved diagram as another program may leave it, its mark lost or no longer first: the reader refuses each as no diagram at all. */
const LEFT_BY_A_PROGRAM: ReadonlyArray<[what: string, body: BlobPart]> = [
  ['written again as UTF-16', new Uint16Array([0xfeff, ...Array.from(long, (letter) => letter.charCodeAt(0))])],
  ['behind a line of comment', `// saved on Monday\n${long}`],
  ['its keys sorted and its second half lost', markLast(long).slice(0, long.length / 2)],
]
const SECOND_COPY = `backup${FILE_EXTENSION.replace(/(\.[^.]+)$/, ' (1)$1')}`

describe('a saved diagram as another program left it', () => {
  it.each(LEFT_BY_A_PROGRAM)('%s, under a plain .json name, is a card whose sentence says that no diagram was found', async (_what, body) => {
    await takeChosenFiles([new File([body], 'backup.json', { type: 'application/json' })])
    expect(shapes()).toMatchObject([{ kind: 'image', label: 'Backup' }])
    expect(said()).toEqual([keptAsFile('backup.json', 'Backup')])
  })

  it.each(LEFT_BY_A_PROGRAM)('%s, under the name that a browser gives a second copy of a saved diagram, goes to the opener: its error, and no card', async (_what, body) => {
    await takeChosenFiles([new File([body], SECOND_COPY, { type: 'application/json' })])
    expect(shapes()).toEqual([])
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toEqual([])
    expect(useUI.getState().toasts.map((toast) => toast.tone)).toEqual(['error'])
  })

  it('a diagram that is whole opens under the name of a second copy, as under every name', async () => {
    await takeChosenFiles([json(SECOND_COPY, headTellsNothing(saved))])
    expect(useDoc.getState().doc.id).toBe(checkout.id)
  })
})

describe('what is opened as before', () => {
  it('a diagram whose first bytes tell nothing still opens', async () => {
    await takeChosenFiles([json('checkout.json', headTellsNothing(saved))])
    const { doc } = useDoc.getState()
    expect([doc.id, doc.name]).toEqual([checkout.id, 'Checkout'])
    expect(shapes()).toEqual([])
  })

  it('a diagram of either mark that is let go on the stage is opened, under a plain .json name too', async () => {
    for (const mark of marksRead('drawing')) {
      for (const name of [`checkout${FILE_EXTENSION}`, 'checkout.json']) {
        useDoc.setState({ doc: createDocument('Test') })
        await takeChosenFiles([json(name, withKeys(saved, (raw) => ({ ...raw, format: mark })))])
        const { doc } = useDoc.getState()
        expect([mark, name, doc.id, doc.name]).toEqual([mark, name, checkout.id, 'Checkout'])
        expect(shapes()).toEqual([])
      }
    }
  })

  it('a diagram that is cut short is no file to keep: the opener says that it is damaged', async () => {
    const broken = json('broken.json', headTellsNothing(saved.slice(0, saved.length / 2)))
    await takeChosenFiles([broken])
    expect(useDoc.getState().doc.id).toBe(open)
    expect(shapes()).toEqual([])
    expect(said()).toEqual([notOpened(broken, new DocumentError('', 'damaged'))])
  })

  it('a file whose text cannot be read is left to the opener: it is no card', async () => {
    const unread = json('package.json', PACKAGE)
    unread.text = () => Promise.reject(new Error('The file could not be read'))
    await takeChosenFiles([unread])
    expect(shapes()).toEqual([])
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toEqual([])
    expect(said()).toHaveLength(1)
    expect(said()).not.toContain(keptAsFile('package.json', 'Package'))
  })

  it('in AI factory a recorded run is taken before the question is asked: it is no file shape', async () => {
    useUI.setState({ appMode: 'factory' })
    await takeChosenFiles([json('run.json', JSON.stringify({ format: RUN_FORMAT, version: 1 }))])
    expect(shapes()).toEqual([])
    expect(said()).not.toContain(keptAsFile('run.json', 'Run'))
  })
})
