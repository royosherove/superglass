import { describe, expect, it } from 'vitest'
import { stateSaid } from '../../cornerMark/said'
import { renderSvg } from '../../export/svg'
import { ACCOUNT_ID_MAX_LENGTH } from '../../model/accountId'
import { createDocument, createNode } from '../../model/defaults'
import { flattenToRoot } from '../../model/diagrams'
import { STATE_MAX_LENGTH } from '../../model/shapeState'
import type { ArchDocument, NodeItem } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { designDocument, documentHtml, documentMarkdown, picturesAsked } from '.'
import { htmlText } from './html'
import { mdText } from './markdown'

const MADE = '2026-11-27T04:00:00.000Z'

const QUOTE = String.fromCodePoint(0x22)
const AND = String.fromCodePoint(0x26)
const LESS = String.fromCodePoint(0x3c)
const MORE = String.fromCodePoint(0x3e)
const BELL = String.fromCodePoint(0x07)
const OVERRIDE = String.fromCodePoint(0x202e)
const LEFT_TO_RIGHT = String.fromCodePoint(0x200e)
const PIPE = String.fromCodePoint(0x7c)
const BACKTICK = String.fromCodePoint(0x60)
const STAR = String.fromCodePoint(0x2a)
const LINE_BREAK = String.fromCodePoint(0x0a)

/** A shape of the first layer by its name, with a state where one is given and a fact where it is to have a block of its own. */
function shape(doc: ArchDocument, label: string, told: { state?: string; fact?: true } = {}): NodeItem {
  const node: NodeItem = { ...createNode({ layerId: doc.layers[0].id, label, x: Object.keys(doc.nodes).length * 400 }) }
  if (told.state !== undefined) node.state = told.state
  if (told.fact) node.factory = { facts: { Owner: 'Ana' } }
  doc.nodes[node.id] = node
  return node
}

/** A drawing of four shapes: one with a block of its own and a state, one with a block and none, one quiet with a state, one quiet with none. */
function drawing(): ArchDocument {
  const doc = createDocument('Orders')
  shape(doc, 'Intake', { state: 'planned', fact: true })
  shape(doc, 'Billing', { fact: true })
  shape(doc, 'Shipping', { state: 'built' })
  shape(doc, 'Returns')
  return doc
}

const written = (doc: ArchDocument): { markdown: string; html: string } => {
  const document = designDocument(doc, { made: MADE })
  return { markdown: documentMarkdown(document), html: documentHtml(document) }
}

describe('the state of a shape in the design document', () => {
  it('says the state after the name of a shape, in its heading and in the line of the others, in the same words in Markdown and in HTML', () => {
    const { markdown, html } = written(drawing())
    expect(markdown).toContain('### "Intake" (planned)\n')
    expect(markdown).toContain('Also on this layer: "Shipping" (built), "Returns".')
    expect(html).toContain('<h3>Intake (planned)</h3>')
    expect(html).toContain('<p>Also on this layer: Shipping (built), Returns.</p>')
  })

  it('names a shape with no state, and one whose state says nothing, as before', () => {
    const doc = drawing()
    shape(doc, 'Archive', { state: `  ${LEFT_TO_RIGHT} ` })
    const { markdown, html } = written(doc)
    expect(markdown).toContain('### "Billing"\n')
    expect(markdown).toContain('"Shipping" (built), "Returns", "Archive".')
    expect(html).toContain('<h3>Billing</h3>')
    expect(html).toContain('Shipping (built), Returns, Archive.')
  })

  it('says the state of a shape of a diagram inside the same way', () => {
    const doc = drawing()
    const inner = createDocument('In')
    shape(inner, 'Scan', { state: 'tested', fact: true })
    shape(inner, 'Pack', { state: 'open' })
    const holder = shape(doc, 'Warehouse')
    holder.explodesTo = 'd1'
    doc.diagrams = { d1: { ...inner, id: 'd1', name: 'Warehouse floor' } }
    const { markdown, html } = written(doc)
    expect(markdown).toContain('##### "Scan" (tested)\n')
    expect(markdown).toContain('Also on this layer: "Pack" (open).')
    expect(html).toContain('<h5>Scan (tested)</h5>')
    expect(html).toContain('<p>Also on this layer: Pack (open).</p>')
  })

  it('counts the states in one line at a glance: the ready words first, eight named, then how many more, the diagrams inside counted', () => {
    const doc = createDocument('Many states')
    for (const state of ['zeta', 'built', 'alpha', 'open', 'closed', 'tested', 'planned', 'b5', 'b4', 'b3', 'b2', 'b1']) shape(doc, `Shape ${state}`, { state })
    shape(doc, 'No state')
    const inner = createDocument('In')
    shape(inner, 'Second built', { state: ' BUILT ' })
    const holder = shape(doc, 'Holder')
    holder.explodesTo = 'd1'
    doc.diagrams = { d1: { ...inner, id: 'd1', name: 'Inside' } }
    const line = 'States: planned (1), built (2), tested (1), open (1), closed (1), alpha (1), b1 (1), b2 (1), and 4 more.'
    const { markdown, html } = written(doc)
    expect(markdown).toContain(`\n\n${line}\n\n`)
    expect(html).toContain(`<p>${line}</p>`)
    expect(markdown.match(/^States: /gm)).toHaveLength(1)
    const glance = designDocument(doc, { made: MADE, sections: ['glance'] }).sections[0].blocks
    expect(glance.map((block) => block.block)).toEqual(['heading', 'picture', 'table', 'words', 'heading', 'list'])
  })

  it('counts nothing where no shape has a state', () => {
    const doc = createDocument('No state')
    shape(doc, 'One', { fact: true })
    shape(doc, 'Two')
    const { markdown, html } = written(doc)
    expect(markdown).not.toContain('States:')
    expect(html).not.toContain('States:')
    expect(markdown).not.toContain('(')
  })

  it('writes a state into HTML through the one escaper of the document, in a row and in the line of counts', () => {
    const hostile = `a${QUOTE}b${AND}c${LESS}i${MORE}d${BELL}e${OVERRIDE}f`
    const doc = createDocument('Hostile')
    shape(doc, 'Own block', { state: hostile, fact: true })
    shape(doc, 'Quiet', { state: hostile })
    const { html } = written(doc)
    const safe = 'a&quot;b&amp;c&lt;i&gt;def'
    expect(htmlText(stateSaid(hostile))).toBe(safe)
    expect(html).toContain(`<h3>Own block (${safe})</h3>`)
    expect(html).toContain(`<p>Also on this layer: Quiet (${safe}).</p>`)
    expect(html).toContain(`<p>States: ${safe} (2).</p>`)
    for (const raw of [`${LESS}i${MORE}`, BELL, OVERRIDE, `b${AND}c`]) expect(html).not.toContain(raw)
  })

  it('writes a state into Markdown as it writes a name that holds the same marks', () => {
    const marks = `a${PIPE}b${BACKTICK}c${STAR}d${LINE_BREAK}e`
    const doc = createDocument('Marks')
    shape(doc, marks, { state: marks, fact: true })
    shape(doc, marks, { state: marks })
    const { markdown } = written(doc)
    const safe = `a\\${PIPE}b\\${BACKTICK}c\\${STAR}d e`
    expect(mdText(stateSaid(marks))).toBe(safe)
    expect(markdown).toContain(`### "${safe}" (${safe})\n`)
    expect(markdown).toContain(`Also on this layer: "${safe}" (${safe}).`)
    expect(markdown).toContain(`States: ${safe} (2).`)
    for (const raw of [`a${PIPE}b`, `b${BACKTICK}c`, `c${STAR}d`, `d${LINE_BREAK}e`]) expect(markdown).not.toContain(raw)
  })

  it('cuts a state of a megabyte where a state ends, and says none where the reader of a file kept none', () => {
    const doc = createDocument('Long')
    shape(doc, 'Long one', { state: 'x'.repeat(1_000_000) })
    const cut = written(doc)
    expect(cut.markdown).toContain(`On this layer: "Long one" (${'x'.repeat(STATE_MAX_LENGTH)}).`)
    expect(cut.markdown.length + cut.html.length).toBeLessThan(20_000)
    const read = parseDocument(serializeDocument(doc)).doc
    const kept = Object.values(read.nodes)[0].state
    expect(written(read).markdown).toContain(kept === undefined ? 'On this layer: "Long one".' : `On this layer: "Long one" (${stateSaid(kept)}).`)
    expect(written(read).html.length).toBeLessThan(20_000)
  })

  it('shows in the picture of the page what an exported drawing shows: the mark of each state and the key of the states', () => {
    const doc = drawing()
    const document = designDocument(doc, { made: MADE })
    const shown = flattenToRoot(doc)
    const pictures = Object.fromEntries(picturesAsked(document).map((picture) => [picture.key, renderSvg(shown, { layerIds: shown.layers.map((layer) => layer.id) }).svg]))
    expect(Object.keys(pictures)).toEqual(['main'])
    const figure = /<figure>[^]*<\/figure>/.exec(documentHtml(document, pictures))?.[0] ?? ''
    expect(figure).toContain('<title>State: planned</title>')
    expect(figure).toContain('<title>State: built</title>')
    expect(figure.match(/<title>State: /g)).toHaveLength(2)
    expect(figure).toMatch(/>States<\/tspan>/)
    expect(figure).toMatch(/>planned \(1\)<\/tspan>/)
    expect(figure).toMatch(/>built \(1\)<\/tspan>/)
  })
})

/** An account zone of the first layer by its name, with an id and a state where they are given, and a fact where it is to have a block of its own. */
function zone(doc: ArchDocument, label: string, told: { id?: string; state?: string; fact?: true; concept?: string } = {}): NodeItem {
  const node = shape(doc, label, told)
  node.concept = told.concept ?? 'aws-account'
  if (told.id !== undefined) node.accountId = told.id
  return node
}

/** An id of AWS's own examples. */
const EXAMPLE_ID = '123456789012'

describe('the id of an account zone in the design document', () => {
  it('says the id after the name of the zone, after its state where it has one, in its heading and in the line of the others, in Markdown and in HTML', () => {
    const doc = createDocument('Accounts')
    zone(doc, 'Ledger', { id: '123456789012', state: 'planned', fact: true })
    zone(doc, 'Vault', { id: 'acct-vault-0007', concept: 'cloud-account' })
    zone(doc, 'Archive', { id: '111122223333', state: 'built' })
    const { markdown, html } = written(doc)
    expect(markdown).toContain('### "Ledger" (planned, account id 123456789012)\n')
    expect(markdown).toContain('Also on this layer: "Vault" (account id acct-vault-0007), "Archive" (built, account id 111122223333).')
    expect(html).toContain('<h3>Ledger (planned, account id 123456789012)</h3>')
    expect(html).toContain('<p>Also on this layer: Vault (account id acct-vault-0007), Archive (built, account id 111122223333).</p>')
  })

  it('names a zone with no id, a zone whose id says nothing, and a shape that is no account zone but keeps an id, as before', () => {
    const doc = createDocument('Accounts')
    zone(doc, 'Ledger', { state: 'planned', fact: true })
    zone(doc, 'Vault', { id: `  ${LEFT_TO_RIGHT} ` })
    const plain = shape(doc, 'Sorter', { state: 'tested' })
    plain.accountId = EXAMPLE_ID
    const { markdown, html } = written(doc)
    expect(markdown).toContain('### "Ledger" (planned)\n')
    expect(markdown).toContain('Also on this layer: "Vault", "Sorter" (tested).')
    expect(html).toContain('<h3>Ledger (planned)</h3>')
    expect(markdown).not.toContain('account id')
    expect(html).not.toContain('account id')
  })

  it('says the id of a zone of a diagram inside the same way', () => {
    const doc = drawing()
    const inner = createDocument('In')
    zone(inner, 'Ledger', { id: '123456789012', fact: true })
    zone(inner, 'Vault', { id: 'acct-vault-0007', state: 'open' })
    const holder = shape(doc, 'Warehouse')
    holder.explodesTo = 'd1'
    doc.diagrams = { d1: { ...inner, id: 'd1', name: 'Warehouse floor' } }
    const { markdown, html } = written(doc)
    expect(markdown).toContain('##### "Ledger" (account id 123456789012)\n')
    expect(markdown).toContain('Also on this layer: "Vault" (open, account id acct-vault-0007).')
    expect(html).toContain('<h5>Ledger (account id 123456789012)</h5>')
  })

  it('writes an id into HTML through the one escaper of the document, with no mark that is not seen', () => {
    const hostile = `a${QUOTE}b${AND}c${LESS}i${MORE}d${BELL}e${OVERRIDE}f`
    const doc = createDocument('Hostile')
    zone(doc, 'Own block', { id: hostile, fact: true })
    zone(doc, 'Quiet', { id: hostile })
    const { html } = written(doc)
    const safe = 'a&quot;b&amp;c&lt;i&gt;def'
    expect(html).toContain(`<h3>Own block (account id ${safe})</h3>`)
    expect(html).toContain(`<p>Also on this layer: Quiet (account id ${safe}).</p>`)
    for (const raw of [`${LESS}i${MORE}`, BELL, OVERRIDE, `b${AND}c`]) expect(html).not.toContain(raw)
  })

  it('writes an id into Markdown as it writes a name that holds the same marks', () => {
    const marks = `a${PIPE}b${BACKTICK}c${STAR}d${LINE_BREAK}e`
    const doc = createDocument('Marks')
    zone(doc, 'Own block', { id: marks, fact: true })
    zone(doc, 'Quiet', { id: marks })
    const { markdown } = written(doc)
    const safe = `a\\${PIPE}b\\${BACKTICK}c\\${STAR}d e`
    expect(markdown).toContain(`### "Own block" (account id ${safe})\n`)
    expect(markdown).toContain(`Also on this layer: "Quiet" (account id ${safe}).`)
    for (const raw of [`a${PIPE}b`, `b${BACKTICK}c`, `c${STAR}d`, `d${LINE_BREAK}e`]) expect(markdown).not.toContain(raw)
  })

  it('cuts an id of a megabyte where an id ends', () => {
    const doc = createDocument('Long')
    zone(doc, 'Long one', { id: '7'.repeat(1_000_000) })
    const cut = written(doc)
    expect(cut.markdown).toContain(`On this layer: "Long one" (account id ${'7'.repeat(ACCOUNT_ID_MAX_LENGTH)}).`)
    expect(cut.markdown.length + cut.html.length).toBeLessThan(20_000)
  })

  it('writes the same document for a zone with no id as for the zone before an id was typed and taken off again', () => {
    const before = createDocument('Accounts')
    zone(before, 'Ledger', { state: 'planned', fact: true })
    const after = structuredClone(before)
    const [ledger] = Object.values(after.nodes)
    ledger.accountId = EXAMPLE_ID
    expect(written(after)).not.toEqual(written(before))
    delete ledger.accountId
    expect(written(after)).toEqual(written(before))
  })
})
