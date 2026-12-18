// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { duplicateOf } from '../docTabs/duplicate'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { clearClipboard, copySelection, duplicateSelection, pasteText } from './clipboard'
import { doc, node, resetApp, select } from './defs/testkit'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/*
 * The account id of an account zone (src/model/accountId.ts) in a copy: every copy of the zone keeps it, and a
 * copied text that somebody else wrote brings the id that a file with the same value would bring.
 */

function drawing(): ArchDocument {
  const made = createDocument('Test')
  made.layers = [createLayer('Base', 0, 'base')]
  made.groundLayerId = 'base'
  made.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0, concept: 'aws-account', label: 'Production' })
  return made
}

/** The copied text of the zone `a` with `id` written into it as it is, by whoever wrote the text. */
function copiedWith(id: unknown): string {
  const written = JSON.parse(serializeFragment(buildFragment(drawing(), ['a'], 'base')!))
  written.nodes[0].accountId = id
  return JSON.stringify(written)
}

const byPaste = (id: unknown) => parseFragment(copiedWith(id))!.nodes[0].accountId
function byFile(id: unknown): string | undefined {
  const written = JSON.parse(serializeDocument(drawing()))
  written.nodes.a.accountId = id
  return parseDocument(written).doc.nodes.a.accountId
}

const from = (...codes: number[]) => String.fromCodePoint(...codes)

/** Values that somebody else may write as an account id. */
const WRITTEN: Array<[string, unknown]> = [
  ['12 digits', '123456789012'],
  ['digits that begin with 0', '001234'],
  ['a number', 123456789012],
  ['an object', { id: '1' }],
  ['a list', ['1']],
  ['null', null],
  ['an empty text', ''],
  ['blanks alone', '   '],
  ['a mark of direction alone', from(0x202e)],
  ['blanks around an id', '  1234  '],
  ['an id with controls', `1${from(0)}2${from(0x1b)}3${from(0x7f)}4`],
  ['an id with a mark of direction', `12${from(0x202e)}34`],
  ['two lines', `1234${from(0x0a)}5678`],
  ['tag letters', `1234${from(0xe0041, 0xe0042)}`],
  ['markup', '<b onclick=x>'],
  ['40 characters', '1'.repeat(40)],
  ['41 characters', '1'.repeat(41)],
  ['a megabyte', '1'.repeat(1_000_000)],
  ['the first half of a pair', `1234${from(0xd83d)}`],
]

describe('the account id of a zone in a copied text', () => {
  it.each(WRITTEN)('%s is read as a file reads it', (_what, id) => {
    expect(byPaste(id)).toBe(byFile(id))
  })

  it('is read: the rows above do not hold two readers that read nothing', () => {
    expect(byPaste('001234')).toBe('001234')
    expect(byPaste('1'.repeat(41))).toBe('1'.repeat(40))
    expect(byPaste(`12${from(0x202e)}34`)).toBe('1234')
    expect(byPaste('   ')).toBeUndefined()
  })
})

describe('a copy that a person makes keeps the account id', () => {
  const copies = (of: string) => Object.values(doc().nodes).filter((shape) => shape.id !== of && shape.label === node(of).label)
  /** The first shape of the drawing in hand, with that account id. */
  function withId(id: string): string {
    resetApp(drawing())
    clearClipboard()
    useDoc.getState().apply((draft) => {
      draft.nodes.a.accountId = id
    })
    select(['a'])
    return 'a'
  }

  beforeEach(() => clearClipboard())

  it('copy and paste', () => {
    const id = withId('123456789012')
    expect(pasteText(copySelection()!)).toBe(true)
    expect(copies(id).map((shape) => shape.accountId)).toEqual(['123456789012'])
  })

  it('duplicate', () => {
    const id = withId('001234')
    expect(duplicateSelection()).toBe(true)
    expect(copies(id).map((shape) => shape.accountId)).toEqual(['001234'])
    expect(node(id).accountId).toBe('001234')
  })

  it('a copy of the whole drawing in a new tab', () => {
    const id = withId('my-project-42')
    expect(duplicateOf(doc(), []).nodes[id].accountId).toBe('my-project-42')
  })

  it('Undo takes the id back, and Redo lays it again', () => {
    const id = withId('123456789012')
    useDoc.getState().undo()
    expect('accountId' in node(id)).toBe(false)
    useDoc.getState().redo()
    expect(node(id).accountId).toBe('123456789012')
  })
})
