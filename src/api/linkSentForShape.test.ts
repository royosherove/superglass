import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { linkLine } from '../model/linkedDiagram'
import type { ArchDocument } from '../model/types'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { ApplyOptions } from './ops'
import { describeDocument } from './outline'

/*
 * "linkedDiagram" of addShape and updateShape: a Diagram shape links to a diagram of the workspace by its id or by
 * its file, null takes the link off, and an address of the web is left to a person.
 */

const FILE = 'payments.superglass.json'
const ADDRESS = 'https://drawings.example.com/payments.superglass.json'

/** Two Diagram shapes, the second with an address that a person typed, and a box. */
function start(): ArchDocument {
  const { doc } = applyOps(createDocument('Test'), [
    { op: 'addShape', id: 'pay', concept: 'linked-diagram', label: 'Payments' },
    { op: 'addShape', id: 'web', concept: 'linked-diagram', label: 'Partner' },
    { op: 'addShape', id: 'box', kind: 'box', label: 'Orders' },
  ])
  const typed = structuredClone(doc)
  typed.nodes.web.linkedDiagram = ADDRESS
  return typed
}

const linked = (linkedDiagram: unknown, options?: ApplyOptions): { link?: string; warnings: string[] } => {
  const { doc, warnings } = applyOps(start(), [{ op: 'updateShape', shape: 'pay', linkedDiagram }], options)
  return { link: doc.nodes.pay.linkedDiagram, warnings }
}

const refusal = (ops: unknown[]): string => {
  try {
    applyOps(start(), ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

const WEB = '"linkedDiagram" takes a diagram of the workspace, and this is a web address: a person types one in the options of the shape. Give the id of a diagram of the workspace, such as "payments".'

describe('the link of a Diagram shape by an operation', () => {
  it.each([
    ['its id', 'payments', FILE],
    ['its file', FILE, FILE],
    ['its file with blanks around it', `  ${FILE} `, FILE],
    ['its file with a step that stays', `./${FILE}`, FILE],
    ['an id with a dot in it', 'v1.2', 'v1.2.superglass.json'],
    ['an id of digits', 2027, '2027.superglass.json'],
    ['a file in a folder inside', `old\\${FILE}`, `old/${FILE}`],
  ])('is laid by %s and kept as the options of the shape keep it', (_what, sent, kept) => {
    expect(linked(sent)).toEqual({ link: kept, warnings: [] })
  })

  it('is laid on a new shape, on several shapes at once and on a shape that becomes a Diagram shape', () => {
    const { doc } = applyOps(start(), [
      { op: 'addShape', id: 'new', concept: 'linked-diagram', linkedDiagram: 'payments' },
      { op: 'updateShape', shapes: ['pay', 'web'], linkedDiagram: 'stock' },
      { op: 'updateShape', shape: 'box', concept: 'linked-diagram', linkedDiagram: 'orders' },
    ])
    expect(['new', 'pay', 'web', 'box'].map((id) => doc.nodes[id].linkedDiagram)).toEqual([FILE, 'stock.superglass.json', 'stock.superglass.json', 'orders.superglass.json'])
  })

  it('is taken off by null, and null is nothing to a shape with no link', () => {
    const { doc } = applyOps(start(), [{ op: 'updateShape', shapes: 'all', linkedDiagram: null }])
    expect(Object.values(doc.nodes).filter((node) => 'linkedDiagram' in node)).toEqual([])
  })

  it('is said in the outline by the file that an operation takes again', () => {
    const { doc } = applyOps(start(), [{ op: 'updateShape', shape: 'pay', linkedDiagram: 'payments' }])
    expect(describeDocument(doc)).toContain(`links to the diagram "${FILE}"`)
    expect(linkLine(doc.nodes.pay, new Map([['payments', 'The payments']]))).toBe('The payments')
  })
})

describe('a link that an operation may not write', () => {
  it.each([
    ['an address', ADDRESS],
    ['an address in capitals', 'HTTPS://DRAWINGS.EXAMPLE.COM/a'],
    ['an address with no encryption', 'http://drawings.example.com/a'],
    ['an address with blanks around it', ` ${ADDRESS}`],
  ])('is %s: a person types it', (_what, linkedDiagram) => {
    expect(refusal([{ op: 'updateShape', shape: 'pay', linkedDiagram }])).toBe(`ops[0] (updateShape): ${WEB}`)
    expect(refusal([{ op: 'addShape', concept: 'linked-diagram', linkedDiagram }])).toBe(`ops[0] (addShape): ${WEB}`)
  })

  it('is the address that the shape has already', () => {
    expect(refusal([{ op: 'updateShape', shape: 'web', linkedDiagram: ADDRESS }])).toBe(`ops[0] (updateShape): ${WEB}`)
  })

  it.each([
    ['a step out of the folder', `../${FILE}`],
    ['a step out and in again', `old/../${FILE}`],
    ['a root', `/srv/${FILE}`],
    ['a root of two slashes', `//drawings.example.com/${FILE}`],
    ['a drive', `C:\\${FILE}`],
    ['the home folder', `~/${FILE}`],
    ['another scheme', `file:///srv/${FILE}`],
    ['an address behind a step that stays', './https://drawings.example.com/a'],
    ['a scheme behind a step that stays', './mailto:a@example.com'],
    ['a drive behind a step that stays', `./C:/${FILE}`],
    ['the home folder behind a step that stays', './~root'],
  ])('is a path with %s', (_what, linkedDiagram) => {
    expect(refusal([{ op: 'updateShape', shape: 'pay', linkedDiagram }])).toContain('That path leaves the workspace\'s folder')
  })

  it.each([
    ['nothing', ''],
    ['two lines', 'pay\nments'],
    ['more than 300 characters', 'p'.repeat(301)],
  ])('is a text of %s', (_what, linkedDiagram) => {
    expect(refusal([{ op: 'updateShape', shape: 'pay', linkedDiagram }])).toContain('A link is at most 300 characters on one line')
  })

  it('is one on a shape of another kind, and the sentence names the shape to use', () => {
    expect(refusal([{ op: 'addShape', kind: 'box', linkedDiagram: 'payments' }])).toBe(
      'ops[0] (addShape): "linkedDiagram" is the link of a Diagram shape: give "concept": "linked-diagram" with it, or leave "linkedDiagram" out.',
    )
    expect(refusal([{ op: 'updateShape', shapes: ['pay', 'box'], linkedDiagram: 'payments' }])).toBe(
      'ops[0] (updateShape): "linkedDiagram" is the link of a Diagram shape, and "Orders" (box) is none: name Diagram shapes alone, or send "concept": "linked-diagram" with it. To have the diagram INSIDE the shape: insertDiagram.',
    )
  })

  it('is one that counts from a later phase on', () => {
    expect(refusal([{ op: 'setPhase', name: 'One' }, { op: 'setPhase', name: 'Two' }, { op: 'updateShape', shape: 'pay', fromPhase: 'Two', linkedDiagram: 'payments' }])).toContain('"linkedDiagram" counts in every phase')
  })
})

describe('an address that a person typed', () => {
  it('stays to the letter where an operation says nothing of the link', () => {
    const { doc } = applyOps(start(), [
      { op: 'updateShape', shape: 'web', label: 'The partner', style: { fill: '#123456' }, position: { x: 40, z: 40 } },
      { op: 'updateWhere', shapes: { concept: 'linked-diagram' }, set: { locked: true } },
    ])
    expect(doc.nodes.web.linkedDiagram).toBe(ADDRESS)
  })

  it.each([
    ['null', null, undefined],
    ['a diagram of the workspace', 'payments', FILE],
  ])('goes by %s, and the answer says so', (_what, linkedDiagram, kept) => {
    const { doc, warnings } = applyOps(start(), [{ op: 'updateShape', shapes: ['pay', 'web'], linkedDiagram }])
    expect(doc.nodes.web.linkedDiagram).toBe(kept)
    expect(warnings).toEqual(['ops[0] (updateShape): "web" linked to a web address that a person laid, and that link is gone. No operation lays it again; one undo brings it back.'])
  })

  it('is said once for many shapes', () => {
    const many = start()
    many.nodes.pay.linkedDiagram = ADDRESS
    const { warnings } = applyOps(many, [{ op: 'updateShape', shapes: ['pay', 'web'], linkedDiagram: null }])
    expect(warnings).toEqual(['ops[0] (updateShape): "pay", "web" linked to web addresses that a person laid, and those links are gone. No operation lays them again; one undo brings them back.'])
  })
})

describe('whether the workspace has the diagram', () => {
  const NONE = (file: string): string => `ops[0] (updateShape): The workspace has no diagram "${file}". The link is kept, and the shape says that it is not found until there is one.`
  const hasDiagram = (id: string): boolean => id === 'payments'

  it('is said where the caller knows its diagrams and has none of that name, and the link is kept', () => {
    expect(linked('stock', { hasDiagram })).toEqual({ link: 'stock.superglass.json', warnings: [NONE('stock.superglass.json')] })
    expect(linked(`old/${FILE}`, { hasDiagram })).toEqual({ link: `old/${FILE}`, warnings: [NONE(`old/${FILE}`)] })
  })

  it('is not said of one that it has, and of none where the caller does not know them', () => {
    expect(linked('payments', { hasDiagram })).toEqual({ link: FILE, warnings: [] })
    expect(linked('stock').warnings).toEqual([])
  })

  it('is asked of an id alone, and of nothing where no link is written', () => {
    const asked: string[] = []
    const options = { hasDiagram: (id: string): boolean => asked.push(id) > 0 }
    linked(`old/${FILE}`, options)
    linked('.hidden.superglass.json', options)
    linked(null, options)
    applyOps(start(), [{ op: 'updateShape', shape: 'web', label: 'The partner' }], options)
    expect(asked).toEqual([])
    linked('payments', options)
    expect(asked).toEqual(['payments'])
  })
})
