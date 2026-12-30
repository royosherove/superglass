import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { checkIconSet } from '../art/check'
import { drawableConcepts } from '../art/grammar'
import { packArtwork, registerShapeTheme, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { MORE_IN_ICON_TILES } from '../art/testing/setSizes'
import { wearsPictureOf } from '../art/wears'
import { EXTENSION_LIMITS } from '../extend/format'
import { readCopiedShape } from '../packs/copied'
import { copiedShapeId } from '../packs/id'
import type { ShapeLists } from '../packs/shape'
import { shippedPacks } from '../packs/shipped'
import { cameAfterEveryPack, ofAPackAfter } from '../testing/cameAfterAPack'
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, KINDS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { labelFloats } from './labelFloats'
import { newShapeTextSize } from './textSize'
import { restyleNode } from './themes'
import { parseDocument, serializeDocument } from './validate'

/**
 * Title, the first of the three shapes of the pack "Text blocks" (builtin/text-blocks): one large line in the monospace font that
 * names a drawing or a part of it. The Code block and the Terminal that stand behind it have their rows in ./textBlocksGrounds.test.ts. It is an entry of the Library and no outline of its own: a new Title is a text shape whose file
 * sets the font, the size of the letters and the room of the line, so every file, export and reader takes it as a text. It
 * stays a line of letters in every icon set: its file says `plain`, no set draws a picture of it and the table of signs has
 * no row for it. It takes no part when a diagram runs.
 */
const ID = 'text-blocks-title'
/** The pack in its own order. */
const ALL = [ID, 'text-blocks-code-block', 'text-blocks-terminal']
/** What a new Title is on a drawing, whatever the icon set: a text, with the font, the size of its letters and its room, whose words stand and face the reader in 3D. */
const LAID = { kind: 'text', label: 'Title', size: { width: 480, depth: 60 }, style: { font: 'mono', fontSize: 28, labelMode: 'billboard' } }
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'text-blocks')
const files = () => shippedPacks().find((taken) => taken.id === 'text-blocks')?.shapes ?? []
const first = (typed: string): string | undefined => findConcepts(typed)[0]?.id
const put = (written: string, more: Record<string, unknown> = {}) => Object.values(applyOps(createDocument('Named'), [{ op: 'addShape', concept: written, ...more } as never]).doc.nodes)
/** A set that the app does not have: Icon tiles stands in for whatever such a set would draw. */
const AWAY = 'x-nowhere'
const PICTURE = '<svg viewBox="0 0 100 100" data-height="20"><rect x="2" y="2" width="96" height="96" fill="#825cf6" data-role="body"/></svg>'
const SETS = shapeThemes().map((set) => set.id)

describe('the first shape of the pack "Text blocks"', () => {
  it('is the first of the three files of the pack, Title, Code block and Terminal, each id beginning with the folder’s name', () => {
    expect(pack()?.name).toBe('Text blocks')
    expect(files().map((file) => file.id).sort()).toEqual([...ALL].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('text-blocks-')).map((spec) => spec.id)).toEqual(ALL)
  })

  it('comes with a pack whose small file says its three sentences to the letter, each inside its room', () => {
    expect(pack()?.about).toBe('Words that stand on a drawing by themselves: a title, a block of code, the lines of a terminal.')
    expect(pack()?.use).toBe('When a drawing needs a name that reads from far, or lines of code or of a shell as they were typed. For free words in the usual font, take Text.')
    expect(pack()?.together).toBe('A Title is one large line. A Code block and a Terminal hold several lines and keep every space. Type over the words that each comes with: size, colour and font are changed as those of any text or note.')
    expect([pack()!.about.length <= EXTENSION_LIMITS.about, (pack()!.use ?? '').length <= 160, (pack()!.together ?? '').length <= 240]).toEqual([true, true, true])
  })

  it('comes in a pack that stays off the left bar and is no cloud maker’s: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('text-blocks')
  })

  it('stands with the two behind it last in Architecture but for the packs that came later, the services of a cloud maker left out, under its name, which is its label', () => {
    expect(concept(ID)).toMatchObject({ name: 'Title', label: 'Title', group: 'Architecture', kind: 'text' })
    const cameLater = ofAPackAfter('text-blocks')
    expect(CONCEPTS.filter((spec) => spec.group === 'Architecture' && !cameLater(spec.id) && !cameAfterEveryPack(spec.id) && !cloudMakers().some((maker) => maker.shapes.some((one) => one.id === spec.id))).map((spec) => spec.id).slice(-3)).toEqual(ALL)
  })

  it('says in its file the outline of a text, plain, the font mono at 28 in a room of 480 by 60, words that stand and a run of the role none; no colour, sign, likeness or label', () => {
    const said = JSON.parse(files().find((file) => file.id === ID)!.text) as Record<string, unknown>
    expect(said).toMatchObject({ name: 'Title', kind: 'text', plain: true, style: { font: 'mono', fontSize: 28, labelMode: 'billboard' }, size: { width: 480, depth: 60 }, run: { role: 'none' }, order: 5140 })
    expect(Object.keys(said).filter((key) => ['like', 'glyph', 'label', 'sim', 'aws'].includes(key))).toEqual([])
    expect(Object.keys(said.style as object).sort()).toEqual(['font', 'fontSize', 'labelMode'])
  })

  it('says a hint of one sentence that fits with its name under a lit tile of the Library, and no word of the hint a second time in its words', () => {
    const hint = concept(ID).hint
    expect(hint).toBe('One large line in the monospace font: the name of a drawing or of a part of it')
    expect(`${concept(ID).name} ${hint}`.length).toBeLessThanOrEqual(117)
    const words = (concept(ID).words ?? '').split(' ')
    expect(words).toEqual(['heading', 'headline', 'blocks'])
    expect(words.filter((word) => hint.toLowerCase().split(/[^a-z0-9]+/).includes(word))).toEqual([])
  })

  it('is given no work by a run, as a plain Text and a Boundary are given none', () => {
    const drawing = createDocument()
    const layerId = drawing.layers[0].id
    const title = resolveNodeFactory(drawing, createNode({ concept: ID, layerId }))
    expect(title).toEqual(resolveNodeFactory(drawing, createNode({ concept: 'boundary', layerId })))
    expect([title.role, resolveNodeFactory(drawing, createNode({ kind: 'text', layerId })).role]).toEqual(['none', 'none'])
  })
})

describe('a new Title on a drawing', () => {
  it('is a text shape with the label Title in the font mono at 28, 480 by 60, in each of the nine looks and in a set that the app does not have', () => {
    expect(SETS).toHaveLength(9)
    for (const theme of [...SETS, AWAY]) {
      const look = conceptLook(concept(ID), theme)
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, theme).toEqual({ kind: 'text', art: undefined, fill: KINDS.text.style?.fill })
      const node = createNode({ id: 'n', layerId: 'l', concept: ID, theme })
      expect(node, theme).toMatchObject({ ...LAID, concept: ID })
      expect(node.artSvg ?? node.art, theme).toBeUndefined()
    }
  })

  it('stands and faces the reader in 3D on a drawing whose names lie, and keeps the word through its file', () => {
    const drawn = applyOps(createDocument('The quay of a made-up boat hire'), [{ op: 'addShape', concept: ID } as never]).doc
    const [title] = Object.values(drawn.nodes)
    expect([drawn.settings.labelMode, title.style.labelMode, labelFloats(drawn, title)]).toEqual(['flat', 'billboard', true])
    const opened = parseDocument(JSON.parse(serializeDocument(drawn)))
    expect([opened.repairs, opened.doc.nodes[title.id].style.labelMode]).toEqual([0, 'billboard'])
  })

  it('lies where its shape says flat, as the row that lays a name down writes it', () => {
    const drawing = createDocument()
    const title = createNode({ concept: ID, layerId: drawing.layers[0].id })
    expect(labelFloats(drawing, { style: { ...title.style, labelMode: 'flat' } })).toBe(false)
  })

  it('lies as before where the file of a drawing says no word for it: nothing is filled in from its entry, and the file is written back letter for letter', () => {
    const drawn = applyOps(createDocument('The quay of a made-up boat hire'), [{ op: 'addShape', concept: ID } as never]).doc
    const [title] = Object.values(drawn.nodes)
    const { labelMode: _stands, ...lying } = title.style
    const ofToday = serializeDocument({ ...drawn, nodes: { [title.id]: { ...title, style: lying } } })
    expect(ofToday).not.toContain('labelMode": "billboard')
    const opened = parseDocument(JSON.parse(ofToday))
    const again = opened.doc.nodes[title.id]
    expect([opened.repairs, again.concept, again.style.labelMode, labelFloats(opened.doc, again)]).toEqual([0, ID, undefined, false])
    expect(serializeDocument(opened.doc)).toBe(ofToday)
  })

  it('wears the colours of a plain Text: its file says none, so its ink follows the canvas', () => {
    const [title, text] = [createNode({ id: 'n', layerId: 'l', concept: ID }), createNode({ id: 't', layerId: 'l', kind: 'text' })]
    expect([title.style.fill, title.style.stroke, title.style.textColor, title.style.opacity]).toEqual([text.style.fill, text.style.stroke, text.style.textColor, text.style.opacity])
  })

  it('is a line of letters in a set that brings a picture of it', () => {
    const giveBack = registerShapeTheme({ id: 'x-drawn', name: 'Drawn', description: '' }, { [ID]: PICTURE, service: PICTURE })
    try {
      expect(conceptLook(concept('service'), 'x-drawn')).toMatchObject({ kind: 'art', art: 'x-drawn/service' })
      expect(conceptLook(concept(ID), 'x-drawn')).toEqual(conceptLook(concept(ID), 'classic'))
    } finally {
      giveBack()
    }
  })

  it('is left as it is when the drawing changes its icon set', () => {
    for (const from of SETS) {
      const node = createNode({ id: 'n', layerId: 'l', concept: ID, theme: from })
      for (const to of SETS) expect(restyleNode(node, from, to), `from ${from} to ${to}`).toBe(node)
    }
  })

  it('has letters of its share of the size that a drawing says for the text on its shapes, as every new shape has', () => {
    const drawing = { shapeFontSize: 30 }
    const node = createNode({ id: 'n', layerId: 'l', concept: ID, drawing })
    expect(node.style.fontSize).toBe(newShapeTextSize(28, drawing))
    expect(node.style.fontSize).toBeGreaterThan(28)
  })

  it('is none of the concepts that a set can draw: no sign, no tile and no worn picture came with it', () => {
    expect(concept(ID).plain).toBe(true)
    expect(drawableConcepts().map((spec) => spec.id)).not.toContain(ID)
    expect(Object.keys(signs)).not.toContain(ID)
    expect(wearsPictureOf(ID)).toBeUndefined()
    expect(MORE_IN_ICON_TILES).not.toContain(ID)
    for (const set of SETS) expect(packArtwork(`${set}/${ID}`), set).toBeNull()
    expect(readdirSync(resolve('builtin/tiles/iconSet')).filter((file) => file.includes('text-blocks'))).toEqual([])
    expect(readFileSync(resolve('src/art/kept/art-ids.txt'), 'utf8').split('\n').filter((line) => line.includes('text-blocks'))).toEqual([])
  })

  it('is refused as a picture of an icon set of a person, with the sentence that says it stays plain', () => {
    expect(checkIconSet({ pictures: { [ID]: PICTURE } })).toEqual([`"${ID}" stays a plain shape in every shape theme: a set has no picture for it.`])
  })
})

describe('finding and placing a Title', () => {
  it('answers an agent first for “title”, “heading” and “headline” and for the words of its hint that found nothing, “monospace”, “font” and “drawing”: six of the words that it says', () => {
    expect(['title', 'Title', 'heading', 'headline'].map(first)).toEqual([ID, ID, ID, ID])
    const said = new Set(`${concept(ID).name} ${concept(ID).hint} ${concept(ID).words ?? ''}`.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word !== ''))
    expect([...said].filter((word) => first(word) === ID).sort()).toEqual(['drawing', 'font', 'heading', 'headline', 'monospace', 'title'])
  })

  it('leaves the first answer of the catalogue as it was for the words that an agent or a script asked before it came', () => {
    expect(['text', 'note', 'header', 'label', 'name', 'line', 'large', 'part', 'code', 'terminal'].map(first)).toEqual([
      'context-compaction', 'notebook', 'abstract-definition', 'triage-agent', 'domain-owner', 'azure-pipelines', 'data-warehouse', 'data-parts-record', 'code-push', 'terminal-agent',
    ])
  })

  it('answers an agent with the Code block first for “bloc” and “block”, which its name says, and with Title first for “text blocks”, the name of its pack', () => {
    expect(['bloc', 'block', 'text blocks'].map(first)).toEqual([ALL[1], ALL[1], ID])
  })

  it('is put on a drawing by an agent that names it: by its id, and by its name in any capitals', () => {
    for (const written of [ID, 'Title', 'title', 'TITLE']) {
      const [node, ...more] = put(written)
      expect(more, written).toEqual([])
      expect(node, written).toMatchObject({ ...LAID, concept: ID })
    }
  })

  it('bears the words that an agent gives it as its label, in the same font, size and room', () => {
    const [node] = put(ID, { label: 'The night jobs of a made-up boat hire' })
    expect(node).toMatchObject({ ...LAID, concept: ID, label: 'The night jobs of a made-up boat hire' })
  })

  it('is saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('The jetty of a made-up boat hire'), [{ op: 'addShape', concept: ID }, { op: 'addShape', concept: ID, label: 'Moorings' }])
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    expect(Object.values(opened.doc.nodes)).toEqual(Object.values(drawn.doc.nodes))
    expect(Object.values(opened.doc.nodes).map((node) => node.label)).toEqual(['Title', 'Moorings'])
  })

  it('stays a text in its font, its size and its words for a reader that does not know its concept: the concept alone is dropped, and said', () => {
    const drawn = applyOps(createDocument('The jetty of a made-up boat hire'), [{ op: 'addShape', concept: ID, label: 'Moorings' }])
    const older = JSON.parse(serializeDocument(drawn.doc).replaceAll(ID, 'a-shape-of-a-later-copy'))
    const opened = parseDocument(older)
    expect(opened.repairs).toBe(1)
    const [node] = Object.values(opened.doc.nodes)
    expect(node.concept).toBeUndefined()
    expect(node).toMatchObject({ ...LAID, label: 'Moorings' })
  })
})

describe('what was there before the pack "Text blocks"', () => {
  /** The lists that a pack of a person is read with here: the outlines and the families of the app. */
  const LISTS: ShapeLists<string, string> = {
    kinds: Object.keys(KINDS),
    groups: ['Architecture'],
    hasGlyph: () => false,
    shipped: () => undefined,
  }

  it('reads a shape named Title of a pack of a person as before, and keeps it under the id of its own pack, a folder named text-blocks too', () => {
    const read = readCopiedShape('title', JSON.stringify({ name: 'Title', hint: 'The name board of a made-up boat hire', group: 'Architecture', kind: 'box' }), LISTS)
    expect(read).toMatchObject({ ok: true, shape: { id: 'title', name: 'Title' } })
    for (const folder of ['boat-hire', 'text-blocks']) {
      const id = copiedShapeId(folder, 'title')
      expect(id, folder).toBe(`x-${folder}.title`)
      expect(conceptById(id!), folder).toBeUndefined()
    }
  })

  it('opens a drawing that holds a plain text with the label Title under the id title with the same shape, and nothing mended', () => {
    const drawn = applyOps(createDocument('The jetty of a made-up boat hire'), [{ op: 'addShape', id: 'title', kind: 'text', label: 'Title', size: { width: 480, depth: 60 }, style: { font: 'mono', fontSize: 28 } } as never])
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    expect(opened.doc.nodes.title).toEqual(drawn.doc.nodes.title)
    expect(opened.doc.nodes.title).toMatchObject({ ...LAID, style: { font: 'mono', fontSize: 28 }, id: 'title' })
    expect(opened.doc.nodes.title.style.labelMode).toBeUndefined()
    expect(opened.doc.nodes.title.concept).toBeUndefined()
  })

  it('keeps a text that is asked by its outline with the label Title a plain text of no concept, in the usual font', () => {
    const [node] = Object.values(applyOps(createDocument('Asked by outline'), [{ op: 'addShape', kind: 'text', label: 'Title' } as never]).doc.nodes)
    expect([node.kind, node.label, node.concept, node.style.font]).toEqual(['text', 'Title', undefined, undefined])
  })

  it('refuses, as before, a word of its hint and an everyday word that an agent writes as the name of a shape', () => {
    for (const written of ['heading', 'headline', 'monospace', 'font', 'line']) expect(() => put(written), written).toThrow('is not in the catalogue')
    expect(() => put('text')).toThrow('"text" is a kind, not a concept')
  })
})
