import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../name.mjs'
import { conceptById, createDocument, createNode } from './defaults'
import { LINK_ADDRESS_SAYS } from './linkAddress'
import type { LinkAddressRule } from './linkAddress'
import { documentAsDrawn, hasLineUnderName, isLinkedDiagramShape, isLinkText, LINK_MAX_LENGTH, LINKED_DIAGRAM_CONCEPT, linkAsKept, linkLine, nameAsDrawn, opensItsLink, placeOfLink } from './linkedDiagram'
import type { ArchDocument, NodeItem } from './types'
import { parseDocument, serializeDocument } from './validate'

const NAMES = new Map([['payments', 'Payments']])

/** It begins with a capital, ends with a full stop and no sentence ends inside it (a file's name has full stops of its own). */
const ONE_SENTENCE = /^[A-Z](?:(?![.!?]\s).)*\.$/

/** A drawing with one "Diagram" shape, linked as given. */
function drawing(linkedDiagram?: string): ArchDocument {
  const doc = createDocument()
  const shape = createNode({ layerId: doc.layers[0].id, id: 'sheet', concept: LINKED_DIAGRAM_CONCEPT })
  doc.nodes.sheet = linkedDiagram === undefined ? shape : { ...shape, linkedDiagram }
  doc.nodes.plain = createNode({ layerId: doc.layers[0].id, id: 'plain', label: 'Plain' })
  return doc
}

const reread = (doc: ArchDocument) => parseDocument(JSON.parse(serializeDocument(doc)) as unknown)

describe('the shape "Diagram" of the catalogue', () => {
  it('is a sheet called Diagram, in the general shapes of a flow', () => {
    expect(conceptById(LINKED_DIAGRAM_CONCEPT)).toMatchObject({ name: 'Diagram', label: 'Diagram', group: 'Flow', kind: 'note' })
  })

  it('says in its hint that it links to another diagram', () => {
    expect(conceptById(LINKED_DIAGRAM_CONCEPT)?.hint).toMatch(/^Links to another diagram/)
  })

  it('is told from every other shape by its concept', () => {
    const doc = drawing()
    expect([isLinkedDiagramShape(doc.nodes.sheet), isLinkedDiagramShape(doc.nodes.plain)]).toEqual([true, false])
  })
})

describe('a link as a document keeps it', () => {
  it('is a path of the workspace, kept as it was written', () => {
    expect(reread(drawing('payments.superglass.json')).doc.nodes.sheet.linkedDiagram).toBe('payments.superglass.json')
  })

  it('is absent from a document that has none, which reads as it did before', () => {
    const { doc, warnings } = reread(drawing())
    expect('linkedDiagram' in doc.nodes.sheet).toBe(false)
    expect(warnings).toEqual([])
  })

  it.each([
    ['301 characters', 'a'.repeat(LINK_MAX_LENGTH + 1)],
    ['a line break', 'pay\nments.superglass.json'],
    ['a control character', 'pay\u0007ments.superglass.json'],
    ['nothing', ''],
  ])('is dropped with a warning when it holds %s', (_what, text) => {
    const { doc, warnings } = reread(drawing(text))
    expect('linkedDiagram' in doc.nodes.sheet).toBe(false)
    expect(warnings.join(' ')).toContain('"linkedDiagram"')
  })

  it('is dropped with a warning when it is no text at all', () => {
    const raw = JSON.parse(serializeDocument(drawing('payments.superglass.json'))) as { nodes: Record<string, Record<string, unknown>> }
    raw.nodes.sheet.linkedDiagram = 7
    const { doc, warnings } = parseDocument(raw)
    expect('linkedDiagram' in doc.nodes.sheet).toBe(false)
    expect(warnings.join(' ')).toContain('"linkedDiagram"')
  })

  it('may be as long as 300 characters', () => {
    expect([isLinkText('a'.repeat(LINK_MAX_LENGTH)), isLinkText('a'.repeat(LINK_MAX_LENGTH + 1))]).toEqual([true, false])
  })
})

describe('the place a link names', () => {
  it('is a diagram of the workspace, by the name of its file', () => {
    for (const end of TECH.drawing.read) expect(placeOfLink(`payments${end}`)).toEqual({ kind: 'file', file: `payments${end}`, id: 'payments' })
  })

  it('names the diagram that a link of either ending leads to, and takes no ending in other capitals', () => {
    for (const end of TECH.drawing.read) {
      expect(linkLine(drawing(`payments${end}`).nodes.sheet, NAMES)).toBe('Payments')
      // A link is read to the letter, and an ending by itself is no diagram's file.
      const none = [`payments${end.toUpperCase()}`, end]
      expect(none.map(placeOfLink)).toEqual(none.map((file) => ({ kind: 'file', file })))
    }
  })

  describe('with made-up technical words in the declaration’s place', () => {
    afterEach(() => {
      vi.doUnmock('../name.mjs')
      vi.resetModules()
    })

    it('offers a diagram’s file, and says a path in its two refusals, with the ending that the declaration writes', async () => {
      const declared = await vi.importActual<typeof import('../name.mjs')>('../name.mjs')
      for (const [notYet, written] of [
        [['drawing'], '.quib.json'],
        [[], '.kit.json'],
      ] as const) {
        vi.resetModules()
        vi.doMock('../name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet: [...notYet] }) }))
        const link = await import('./linkedDiagram')
        expect(link.fileOfDiagram('payments')).toBe(`payments${written}`)
        const refusals = ['', '../x'].map(link.placeOfLink).map((place) => (place.kind === 'refused' ? place.why : ''))
        expect(refusals.map((why) => why.includes(` such as payments${written}, or `))).toEqual([true, true])
      }
    })
  })

  it('reads a path that begins at the folder itself as the same file', () => {
    expect(placeOfLink(' ./payments.superglass.json ')).toEqual({ kind: 'file', file: 'payments.superglass.json', id: 'payments' })
  })

  it('is no diagram of the workspace where the path names a folder in it or another kind of file', () => {
    expect(placeOfLink('team/payments.superglass.json')).toEqual({ kind: 'file', file: 'team/payments.superglass.json' })
    expect(placeOfLink('payments.json')).toEqual({ kind: 'file', file: 'payments.json' })
  })

  it.each([
    ['the folder above', '../x.superglass.json'],
    ['the root of the disk', '/etc/passwd'],
    ['a drive', 'C:\\x'],
    ['a drive, with forward slashes', 'c:/x.superglass.json'],
    ['a folder above, further in', 'a/../../b'],
    ['a folder above, the other way round', 'a\\..\\..\\b'],
    ['a network share', '\\\\host\\share\\x.superglass.json'],
    ['a web address that is not https', 'http://example.com/x.superglass.json'],
    ['a web address with one slash', 'https:/example.com/x.superglass.json'],
    ['a web address with backslashes', 'https:\\\\example.com\\x.superglass.json'],
    ['a web address with no scheme', '//example.com/x.superglass.json'],
    ['a script', 'javascript:alert(1)'],
    ['a file address', 'file:///etc/passwd'],
    ['the home folder', '~/x.superglass.json'],
  ])('is refused in one sentence where the path leads to %s', (_where, text) => {
    const place = placeOfLink(text)
    expect(place.kind).toBe('refused')
    expect(place.kind === 'refused' && place.why).toMatch(ONE_SENTENCE)
  })

  it.each([
    ['a control character', 'pay\u0007ments.superglass.json'],
    ['301 characters', `${'a'.repeat(LINK_MAX_LENGTH - 15)}.superglass.json`],
    ['nothing', '   '],
  ])('is refused in one sentence where the text holds %s', (_what, text) => {
    const place = placeOfLink(text)
    expect(place.kind).toBe('refused')
    expect(place.kind === 'refused' && place.why).toMatch(ONE_SENTENCE)
  })
})

describe('a link that is an address of the web', () => {
  it('is the address as it is kept, without its fragment, and its host', () => {
    expect(placeOfLink('https://Example.com/team/payments.superglass.json#top')).toEqual({ kind: 'address', address: 'https://example.com/team/payments.superglass.json', host: 'example.com' })
  })

  it('is read whatever the case of https, with the blanks around it left off', () => {
    expect(placeOfLink('  HTTPS://example.com/d.json ')).toEqual({ kind: 'address', address: 'https://example.com/d.json', host: 'example.com' })
  })

  it('shows a host with letters of another script as the computer reads it', () => {
    expect(placeOfLink('https://exаmple.com/d.json')).toMatchObject({ kind: 'address', host: 'xn--exmple-4nf.com' })
  })

  it.each<[LinkAddressRule, string]>([
    ['unseen', 'https://example.com/a b.json'],
    ['unseen', 'https://exam\u200bple.com/d.json'],
    ['unreadable', 'https://'],
    ['credentials', 'https://user:secret@example.com/d.json'],
    ['credentials', 'https://user@example.com/d.json'],
    ['port', 'https://example.com:8443/d.json'],
    ['number', 'https://127.0.0.1/d.json'],
    ['number', 'https://2130706433/d.json'],
    ['number', 'https://0x7f.1/d.json'],
    ['number', 'https://[::1]/d.json'],
    ['trailing-dot', 'https://example.com./d.json'],
    ['local-name', 'https://localhost/d.json'],
    ['local-name', 'https://printer.local/d.json'],
    ['local-name', 'https://wiki.internal/d.json'],
    ['no-dot', 'https://intranet/d.json'],
    ['host-letters', 'https://diagrams..example/d.json'],
    ['host-letters', 'https://dia*grams.example/d.json'],
  ])('is refused in the sentence of the rule "%s": %s', (rule, text) => {
    expect(placeOfLink(text)).toEqual({ kind: 'refused', why: LINK_ADDRESS_SAYS[rule] })
  })

  it('is refused in the link’s own sentence where it is longer than a document keeps of a link', () => {
    const place = placeOfLink(`https://example.com/${'a'.repeat(LINK_MAX_LENGTH)}`)
    expect(place.kind === 'refused' && place.why).toMatch(/^A link is at most 300 characters on one line: .* or a web address that begins with https:\/\/\.$/)
  })

  it('is refused where its kept spelling is longer than a document keeps, though what was typed is not', () => {
    const typed = `https://example.com/${'é'.repeat(60)}`
    expect(typed.length).toBeLessThan(LINK_MAX_LENGTH)
    expect(placeOfLink(typed).kind).toBe('refused')
  })

  it('is kept by a document as it is spelled, and a path as its file', () => {
    const address = placeOfLink('https://Example.com/d.json#top')
    const file = placeOfLink('./payments.superglass.json')
    expect([address.kind !== 'refused' && linkAsKept(address), file.kind !== 'refused' && linkAsKept(file)]).toEqual(['https://example.com/d.json', 'payments.superglass.json'])
  })

  it('stays in a document that is written and read again', () => {
    expect(reread(drawing('https://example.com/d.json')).doc.nodes.sheet.linkedDiagram).toBe('https://example.com/d.json')
  })

  it('says both forms of a link where a path leaves the workspace', () => {
    const place = placeOfLink('../x.superglass.json')
    expect(place.kind === 'refused' && place.why).toBe("That path leaves the workspace's folder: a Diagram shape links to a diagram inside it, such as payments.superglass.json, or to a web address that begins with https://.")
  })
})

describe('what a Diagram shape says under its own name', () => {
  it('is the host of the address it links to, whatever the workspace holds', () => {
    const linked: NodeItem = drawing('https://raw.example.com/team/payments.superglass.json').nodes.sheet
    expect([linkLine(linked, NAMES), linkLine(linked, null), linkLine(linked, undefined)]).toEqual(['raw.example.com', 'raw.example.com', 'raw.example.com'])
    expect(nameAsDrawn({ ...linked, label: 'Payments' }, NAMES)).toBe('Payments\nraw.example.com')
  })

  const sheet = (linkedDiagram?: string): NodeItem => drawing(linkedDiagram).nodes.sheet

  it('is the name of the diagram it links to', () => {
    expect(linkLine(sheet('payments.superglass.json'), NAMES)).toBe('Payments')
  })

  it('is "No diagram yet" while it has no link', () => {
    expect(linkLine(sheet(), NAMES)).toBe('No diagram yet')
  })

  it('is "Not found" with the file where the workspace has no such diagram', () => {
    expect(linkLine(sheet('gone.superglass.json'), NAMES)).toBe('Not found: gone.superglass.json')
    expect(linkLine(sheet('team/payments.superglass.json'), NAMES)).toBe('Not found: team/payments.superglass.json')
  })

  it('is "Not found" for a link that leaves the workspace, which nobody reads', () => {
    expect(linkLine(sheet('../secret.superglass.json'), NAMES)).toBe('Not found: ../secret.superglass.json')
  })

  it('is the file itself where nobody knows the workspace', () => {
    expect([linkLine(sheet('payments.superglass.json'), null), linkLine(sheet('payments.superglass.json'), undefined)]).toEqual(['payments.superglass.json', 'payments.superglass.json'])
  })

  it('is nothing for any other shape, which is drawn with its name alone', () => {
    const { plain } = drawing().nodes
    expect(linkLine(plain, NAMES)).toBeUndefined()
    expect(nameAsDrawn(plain, NAMES)).toBe('Plain')
  })

  it('stands on a line of its own under the name', () => {
    expect(nameAsDrawn(sheet('payments.superglass.json'), NAMES)).toBe('Diagram\nPayments')
    expect(nameAsDrawn({ ...sheet(), label: ' ' }, NAMES)).toBe('No diagram yet')
  })

  it('is drawn as one clean line, whatever the link holds', () => {
    // Made from numbers: a control of the upper range, a next-line mark, a line separator and a direction mark.
    const marks = [0x9b, 0x85, 0x2028, 0x202e].map((code) => String.fromCharCode(code))
    for (const names of [NAMES, null]) {
      for (const link of [`pay${marks.join('')}ments.superglass.json`, `../${marks.join('se')}cret.superglass.json`, `https://exa${marks[0]}mple.com/a.superglass.json`]) {
        const drawn = nameAsDrawn(sheet(link), names)
        expect(marks.filter((mark) => drawn.includes(mark))).toEqual([])
        expect(drawn.split('\n')).toHaveLength(2)
      }
    }
    expect(nameAsDrawn(sheet(marks.join('')), null).split('\n').length).toBeLessThanOrEqual(2)
  })

  it('is drawn in a picture of the drawing, whose document stays as it is', () => {
    const doc = drawing('payments.superglass.json')
    const drawn = documentAsDrawn(doc, NAMES)
    expect([drawn.nodes.sheet.label, drawn.nodes.plain, doc.nodes.sheet.label]).toEqual(['Diagram\nPayments', doc.nodes.plain, 'Diagram'])
  })

  it('leaves a drawing with no Diagram shape the very document it was', () => {
    const doc = createDocument()
    expect(documentAsDrawn(doc, NAMES)).toBe(doc)
  })
})

describe('a shape that is drawn with a line under its name', () => {
  const sheet = (linkedDiagram?: string): NodeItem => drawing(linkedDiagram).nodes.sheet
  const account = { ...createNode({ layerId: 'l', id: 'account', concept: 'aws-account', label: 'Payments' }), accountId: 'acct-prod-0042' }

  it('is a Diagram shape with a link or without one, and an account zone that says an id', () => {
    const { accountId: _, ...bare } = account
    expect([sheet('payments.superglass.json'), sheet(), account, bare, drawing().nodes.plain].map(hasLineUnderName)).toEqual([true, true, true, false, false])
  })

  it('is one in the document as it is drawn too', () => {
    const drawn = documentAsDrawn(drawing('payments.superglass.json'), NAMES)
    expect([drawn.nodes.sheet, drawn.nodes.plain].map(hasLineUnderName)).toEqual([true, false])
  })
})

describe('the name of an account zone as it is drawn', () => {
  const account = (more: Partial<NodeItem> = {}): NodeItem => ({ ...createNode({ layerId: 'l', id: 'account', concept: 'aws-account', label: 'Payments' }), accountId: 'acct-prod-0042', ...more })

  it('has the id of the account on a line of its own under the name', () => {
    expect(nameAsDrawn(account(), NAMES)).toBe('Payments\nacct-prod-0042')
    expect(nameAsDrawn(account({ concept: 'cloud-account', accountId: 'my-project-42' }), null)).toBe('Payments\nmy-project-42')
  })

  it('is the id alone where the zone has no name of its own', () => {
    expect(nameAsDrawn(account({ label: ' ' }), NAMES)).toBe('acct-prod-0042')
  })

  it('is the name alone for a zone with no id, and for a zone of another concept that keeps one', () => {
    const { accountId: _none, ...bare } = account()
    expect(nameAsDrawn(bare, NAMES)).toBe('Payments')
    expect(nameAsDrawn(account({ concept: 'service' }), NAMES)).toBe('Payments')
    expect(nameAsDrawn({ ...createNode({ layerId: 'l', id: 'plain', kind: 'zone', label: 'Plain' }), accountId: 'acct-prod-0042' }, NAMES)).toBe('Plain')
  })

  it('is drawn in a picture of the drawing, in the open diagram and in a diagram inside a shape, and the document stays as it is', () => {
    const doc = createDocument()
    doc.nodes.account = account()
    doc.nodes.plain = createNode({ layerId: doc.layers[0].id, id: 'plain', label: 'Plain' })
    const inner = createDocument('Inside')
    doc.diagrams = { d1: { id: 'd1', name: 'Inside', layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: { deep: account({ id: 'deep', label: 'Ledger' }) }, edges: {}, views: [] } }
    const drawn = documentAsDrawn(doc, NAMES)
    expect([drawn.nodes.account.label, drawn.diagrams?.d1.nodes.deep.label]).toEqual(['Payments\nacct-prod-0042', 'Ledger\nacct-prod-0042'])
    expect(drawn.nodes.plain).toBe(doc.nodes.plain)
    expect([doc.nodes.account.label, doc.diagrams?.d1.nodes.deep.label]).toEqual(['Payments', 'Ledger'])
  })

  it('leaves a drawing in which no account zone has an id the very document it was, with its diagrams inside', () => {
    const doc = createDocument()
    const { accountId: _none, ...bare } = account()
    doc.nodes.account = bare
    doc.nodes.other = account({ id: 'other', concept: 'service' })
    const inner = createDocument('Inside')
    doc.diagrams = { d1: { id: 'd1', name: 'Inside', layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: { deep: bare }, edges: {}, views: [] } }
    expect(documentAsDrawn(doc, NAMES)).toBe(doc)
  })
})

describe('which gesture a Diagram shape answers', () => {
  it('opens its link where another shape would open the diagram inside it', () => {
    const { sheet, plain } = drawing().nodes
    expect([opensItsLink(sheet), opensItsLink(plain)]).toEqual([true, false])
  })

  it('opens the diagram inside it where a person gave it one', () => {
    expect(opensItsLink({ ...drawing().nodes.sheet, explodesTo: 'g_1' })).toBe(false)
  })
})
