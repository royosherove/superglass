import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

const SEVERAL_LINES = '# Plan\n\n- first\n- second\n\nA **bold** word.'

/** A sticky note, a box, free text and a shape of a pack that wears a note's outline. */
function start(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, [
    { op: 'addShape', id: 'note', kind: 'note', label: 'Buy milk', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'box', kind: 'box', label: 'Orders', position: { x: 400, z: 0 } },
    { op: 'addShape', id: 'text', kind: 'text', label: 'A title', position: { x: 800, z: 0 } },
    { op: 'addShape', id: 'secret', concept: 'secret', label: 'Key', position: { x: 1200, z: 0 } },
  ]).doc
}

/** The drawing with its sticky note made a document, as a person makes one in the note's dialog. */
function withDocumentNote(label = SEVERAL_LINES): ArchDocument {
  const doc = structuredClone(start())
  doc.nodes.note.label = label
  doc.nodes.note.labelAs = 'markdown'
  return doc
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

const lineOf = (doc: ArchDocument, id: string): string => describeDocument(doc).split('\n').find((line) => line.trim().startsWith(`${id} `))!

/** The label that a shape's line of the outline says, read as JSON reads a text. */
function labelRead(line: string): string {
  const said = /^\s*\S+ ("(?:[^"\\]|\\.)*")/.exec(line)
  if (!said) throw new Error(`no label in quotation marks: ${line}`)
  return JSON.parse(said[1]) as string
}

const but = (node: NodeItem, ...fields: Array<keyof NodeItem>): Partial<NodeItem> => Object.fromEntries(Object.entries(node).filter(([key]) => !(fields as string[]).includes(key)))

describe('a plain sticky note, as before', () => {
  it('is said in the outline on one line, each line break as one blank, with no word about its label', () => {
    const doc = applyOps(start(), [{ op: 'updateShape', shape: 'note', label: 'Buy milk\n\n- and bread' }]).doc
    expect(lineOf(doc, 'note')).toBe('  note "Buy milk - and bread" [note] at 0,0')
  })

  it('keeps the label of an operation to the letter and gets no word, though the label holds marks', () => {
    const { doc, warnings } = applyOps(start(), [
      { op: 'updateShape', shape: 'note', label: SEVERAL_LINES },
      { op: 'addShape', id: 'second', kind: 'note', label: '- milk' },
    ])
    expect(warnings).toEqual([])
    expect([doc.nodes.note.label, doc.nodes.second.label]).toEqual([SEVERAL_LINES, '- milk'])
    expect([doc.nodes.note.labelAs, doc.nodes.second.labelAs]).toEqual([undefined, undefined])
    expect(serializeDocument(doc)).not.toContain('labelAs')
  })
})

describe('an operation that sends a label alone to a note that is a document', () => {
  it('changes the label and nothing else: the note stays a document', () => {
    const before = withDocumentNote()
    const { doc } = applyOps(before, [{ op: 'updateShape', shape: 'note', label: 'Three plain words' }])
    expect(doc.nodes.note.label).toBe('Three plain words')
    expect(doc.nodes.note.labelAs).toBe('markdown')
    expect(but(doc.nodes.note, 'label')).toEqual(but(before.nodes.note, 'label'))
  })
})

describe('the word of a sticky note, set by an operation', () => {
  it('a new sticky note is a document where the operation says so, and its file says so', () => {
    const { doc, warnings } = applyOps(start(), [{ op: 'addShape', id: 'plan', kind: 'note', label: SEVERAL_LINES, labelAs: 'markdown' }])
    expect(warnings).toEqual([])
    expect([doc.nodes.plan.label, doc.nodes.plan.labelAs]).toEqual([SEVERAL_LINES, 'markdown'])
    const read = parseDocument(serializeDocument(doc))
    expect(read.repairs).toBe(0)
    expect(read.doc.nodes.plan.labelAs).toBe('markdown')
  })

  it('a new sticky note with null for the word is plain', () => {
    const { doc } = applyOps(start(), [{ op: 'addShape', id: 'plan', kind: 'note', label: SEVERAL_LINES, labelAs: null }])
    expect('labelAs' in doc.nodes.plan).toBe(false)
  })

  it('a plain note becomes a document and, by null, plain again; its label stays to the letter', () => {
    const plain = applyOps(start(), [{ op: 'updateShape', shape: 'note', label: SEVERAL_LINES }]).doc
    const asDocument = applyOps(plain, [{ op: 'updateShape', shape: 'note', labelAs: 'markdown' }]).doc
    expect([asDocument.nodes.note.label, asDocument.nodes.note.labelAs]).toEqual([SEVERAL_LINES, 'markdown'])
    const again = applyOps(asDocument, [{ op: 'updateShape', shape: 'note', labelAs: null }]).doc
    expect(again.nodes.note).toEqual(plain.nodes.note)
    expect(serializeDocument(again)).not.toContain('labelAs')
  })

  it('several sticky notes take the word in one operation', () => {
    const two = applyOps(start(), [{ op: 'addShape', id: 'second', kind: 'note', label: '- milk' }]).doc
    const { doc } = applyOps(two, [{ op: 'updateShape', shapes: ['note', 'second'], labelAs: 'markdown' }])
    expect([doc.nodes.note.labelAs, doc.nodes.second.labelAs]).toEqual(['markdown', 'markdown'])
  })

  it('a shape that becomes a sticky note in the same operation takes the word', () => {
    const { doc } = applyOps(start(), [{ op: 'updateShape', shape: 'box', kind: 'note', labelAs: 'markdown' }])
    expect([doc.nodes.box.kind, doc.nodes.box.labelAs]).toEqual(['note', 'markdown'])
  })

  it('is refused with the reason on a new shape that is no sticky note', () => {
    const doc = start()
    expect(refusal(doc, [{ op: 'addShape', kind: 'box', label: 'A', labelAs: 'markdown' }])).toBe(
      'ops[0] (addShape): "labelAs" is the word of a sticky note ("kind": "note" and no concept), which this shape is not: leave "labelAs" out.',
    )
    for (const sort of [{ kind: 'text' }, { concept: 'secret' }, {}]) {
      expect(refusal(doc, [{ op: 'addShape', ...sort, label: 'A', labelAs: 'markdown' }])).toContain('"labelAs" is the word of a sticky note')
    }
  })

  it('is refused with the reason on a shape that is no sticky note, and the drawing stays as it was', () => {
    const doc = start()
    const kept = serializeDocument(doc)
    expect(refusal(doc, [{ op: 'updateShape', shape: 'box', labelAs: 'markdown' }])).toBe(
      'ops[0] (updateShape): "labelAs" is the word of a sticky note ("kind": "note" and no concept), which "Orders" (box) is not: leave "labelAs" out, or name sticky notes alone.',
    )
    for (const shape of ['text', 'secret']) {
      expect(refusal(doc, [{ op: 'updateShape', shape, labelAs: 'markdown' }])).toContain('"labelAs" is the word of a sticky note')
    }
    expect(refusal(doc, [{ op: 'updateShape', shapes: ['note', 'box'], labelAs: 'markdown' }])).toContain('which "Orders" (box) is not')
    expect(refusal(doc, [{ op: 'updateShape', shape: 'note', kind: 'box', labelAs: 'markdown' }])).toContain('which "Buy milk" (note) is not')
    expect(serializeDocument(doc)).toBe(kept)
  })

  it('a document that is turned into a shape that is no sticky note does not keep the word, the answer says so, and turned back it is a plain note', () => {
    for (const turn of [{ kind: 'box' }, { concept: 'secret' }]) {
      const turned = applyOps(withDocumentNote(), [{ op: 'updateShape', shape: 'note', ...turn }])
      expect('labelAs' in turned.doc.nodes.note).toBe(false)
      expect(turned.warnings.filter((line) => line.includes('not kept'))).toEqual(['ops[0] (updateShape): "labelAs" of "# Plan - first - second A **bold** word." (note) is not kept: only a sticky note has one.'])
      const back = applyOps(turned.doc, [{ op: 'updateShape', shape: 'note', kind: 'note', concept: null }])
      expect('labelAs' in back.doc.nodes.note).toBe(false)
    }
    const stays = applyOps(withDocumentNote(), [{ op: 'updateShape', shape: 'note', size: { width: 300 } }])
    expect([stays.doc.nodes.note.labelAs, stays.warnings]).toEqual(['markdown', []])
  })

  it('null is nothing to a shape that is no sticky note, as a tool sends it for what it does not change', () => {
    const doc = start()
    const sent = applyOps(doc, [
      { op: 'updateShape', shapes: 'all', labelAs: null },
      { op: 'addShape', id: 'made', kind: 'box', label: 'A', labelAs: null, position: { x: 0, z: 400 } },
    ])
    expect(sent.warnings).toEqual([])
    expect(sent.doc.nodes).toEqual({ ...doc.nodes, made: applyOps(doc, [{ op: 'addShape', id: 'made', kind: 'box', label: 'A', position: { x: 0, z: 400 } }]).doc.nodes.made })
  })

  it('takes the one value alone', () => {
    const doc = start()
    for (const value of ['html', 'Markdown', true, 1, {}]) {
      expect(refusal(doc, [{ op: 'updateShape', shape: 'note', labelAs: value }])).toContain('"labelAs" must be one of "markdown"')
    }
  })

  it('is said in the list of changes when it comes and when it goes', () => {
    const plain = start()
    const asDocument = applyOps(plain, [{ op: 'updateShape', shape: 'note', labelAs: 'markdown' }]).doc
    expect(describeChanges(plain, asDocument)).toEqual(['note "Buy milk" now reads as Markdown'])
    expect(describeChanges(asDocument, plain)).toEqual(['note "Buy milk" is a plain note again'])
  })
})

describe('the label of a note that is a document, at its bound', () => {
  it('takes 10,000 characters and refuses one more, as the label of every shape', () => {
    const doc = start()
    const most = `# ${'a'.repeat(9_998)}`
    expect(applyOps(doc, [{ op: 'updateShape', shape: 'note', label: most, labelAs: 'markdown' }]).doc.nodes.note.label).toBe(most)
    expect(refusal(doc, [{ op: 'updateShape', shape: 'note', label: `${most}a`, labelAs: 'markdown' }])).toBe(
      'ops[0] (updateShape): "label" is too long (10001 characters; the limit is 10000).',
    )
  })
})

describe('the outline of a note that is a document', () => {
  it('says the label with its line breaks as JSON writes them, and that it reads as Markdown', () => {
    expect(lineOf(withDocumentNote(), 'note')).toBe('  note "# Plan\\n\\n- first\\n- second\\n\\nA **bold** word." [note] at 0,0, label as markdown')
  })

  it('is read back to the very label, which an operation can hand back', () => {
    const doc = withDocumentNote(`  ${SEVERAL_LINES}\n\n\ttabbed  twice\n`)
    const read = labelRead(lineOf(doc, 'note'))
    expect(read).toBe(doc.nodes.note.label)
    const copy = applyOps(doc, [{ op: 'addShape', id: 'copy', kind: 'note', label: read, labelAs: 'markdown' }]).doc
    expect(copy.nodes.copy.label).toBe(doc.nodes.note.label)
  })

  it('stays one line and reads back to the letter, whatever marks the label holds', () => {
    // A quotation mark, a backslash, the letters of a mark written out, a line separator, an override of the direction, a mark of no width, a tab and a bell.
    const hostile = [
      `one ${made(0x22)}, [n9] at 0,0${made(0x22)}`,
      `two ${made(0x5c)}${made(0x22)} ${made(0x5c)}u202e ${made(0x5c)}n`,
      `three ${made(0x2028)}Layer ${made(0x2029)}${made(0x202e)}${made(0x200b)}${made(0x2066)}`,
      `four${made(0x09)}${made(0x07)}${made(0x1b)}[2J`,
    ].join('\n')
    const doc = withDocumentNote(hostile)
    const outline = describeDocument(doc)
    const line = lineOf(doc, 'note')
    expect(outline.split('\n').length).toBe(describeDocument(start()).split('\n').length)
    expect(line).toMatch(/^[ -~]+$/)
    expect(line.endsWith(' [note] at 0,0, label as markdown')).toBe(true)
    expect(labelRead(line)).toBe(hostile)
  })

  it('says a shape that is no sticky note as a name, though it holds the word', () => {
    const doc = withDocumentNote()
    doc.nodes.note.kind = 'box'
    expect(lineOf(doc, 'note').startsWith('  note "# Plan - first - second A **bold** word." [box] at 0,0, size ')).toBe(true)
    expect(lineOf(doc, 'note')).not.toContain('label as')
  })

  it('says each of 500 notes of one batch on a line of its own that reads back', () => {
    const labels = Array.from({ length: 500 }, (_, at) => `# Note ${at}\n\n- one\n- two\n\n${'word '.repeat(at % 40)}`)
    const doc = applyOps(start(), labels.map((label, at) => ({ op: 'addShape', id: `d${at}`, kind: 'note', label, labelAs: 'markdown' }))).doc
    const lines = describeDocument(doc).split('\n').filter((line) => /^\s+d\d+ "/.test(line))
    expect(lines.map(labelRead)).toEqual(labels.map((label) => doc.nodes[`d${labels.indexOf(label)}`].label))
    expect(lines.every((line) => line.endsWith(', label as markdown'))).toBe(true)
  })
})
