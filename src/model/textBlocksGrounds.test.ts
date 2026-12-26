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
import { monoText } from '../look/mono'
import { readCopiedShape } from '../packs/copied'
import { copiedShapeId } from '../packs/id'
import type { ShapeLists } from '../packs/shape'
import { shippedPacks } from '../packs/shipped'
import { displayText } from '../scene/nodes/labelText'
import { isDark, resolveTextColor } from './colors'
import { conceptById, conceptLook, createDocument, createNode, KINDS, PALETTE } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { isStickyNote, readsAsMarkdown } from './noteDoc'
import { restyleNode } from './themes'
import { parseDocument, serializeDocument } from './validate'

/**
 * The Code block and the Terminal of the pack "Text blocks" (builtin/text-blocks): several lines in the monospace font on a ground of
 * their own. Each is an entry of the Library and no outline of its own: a new one is a note whose file sets the font, the fill and the
 * room, so every file, export and reader takes it as a note. A note draws its fill as its ground, picks dark or light letters by it,
 * and in the monospace font keeps every space of a line and sets its lines from one left edge. Each stays what it is in every icon
 * set: its file says `plain`, no set draws a picture of it and the table of signs has no row for it. Neither takes part when a
 * diagram runs.
 */
const CODE = 'text-blocks-code-block'
const TERMINAL = 'text-blocks-terminal'
const BOTH = [CODE, TERMINAL] as const
const swatch = (id: string): string => PALETTE.find((one) => one.id === id)!.color
/** The two grounds: a pale quiet one and a dark one, colours of the palette. */
const GROUND = { [CODE]: swatch('smoke'), [TERMINAL]: swatch('ink') }
/** What a new one is on a drawing, whatever the icon set: a note, with the font, its ground and its room, each with the inks of its label, and the Terminal with the prompt that its label keeps. */
const LAID = {
  [CODE]: { kind: 'note', label: 'Code block', size: { width: 420, depth: 180 }, style: { font: 'mono', fill: GROUND[CODE], inks: 'code' } },
  [TERMINAL]: { kind: 'note', label: '$', size: { width: 420, depth: 140 }, style: { font: 'mono', fill: GROUND[TERMINAL], prompt: '$', inks: 'shell' } },
}
const HINT = {
  [CODE]: 'Lines of code in the monospace font on a pale ground of their own, every space kept',
  [TERMINAL]: 'The lines of a shell, in the monospace font on a dark ground: the first begins with a prompt',
}
const WORDS = { [CODE]: ['snippet'], [TERMINAL]: ['console'] }
const concept = (id: string): ConceptSpec => conceptById(id)!
const said = (id: string) => JSON.parse(shippedPacks().find((taken) => taken.id === 'text-blocks')!.shapes.find((file) => file.id === id)!.text) as Record<string, unknown>
const first = (typed: string): string | undefined => findConcepts(typed)[0]?.id
const put = (written: string, more: Record<string, unknown> = {}) => Object.values(applyOps(createDocument('Named'), [{ op: 'addShape', concept: written, ...more } as never]).doc.nodes)
/** A set that the app does not have: Icon tiles stands in for whatever such a set would draw. */
const AWAY = 'x-nowhere'
const PICTURE = '<svg viewBox="0 0 100 100" data-height="20"><rect x="2" y="2" width="96" height="96" fill="#825cf6" data-role="body"/></svg>'
const SETS = shapeThemes().map((set) => set.id)
/** Lines of a made-up bakery: the second and the third stand in from the left, and one holds a run of three spaces. */
const LINES = ['for loaf in oven:', '    if loaf.golden:', '        shelf.add(loaf)   # cool first', 'bake(next_tray)'].join('\n')
/** Commands of a made-up bakery at a prompt, with two answers in columns. */
const TYPED = ['$ bakery status', '  oven    2 trays', '  shelf   14 loaves', '$ bakery bake --tray 3'].join('\n')
/** The space that neither breaks nor collapses, by its number. */
const NO_BREAK = String.fromCharCode(160)
/** The canvases of the dark and of the light theme, and a paper white: the ink of a note is picked against none of them. */
const CANVASES = ['#0b0e14', '#f4f6fa', '#ffffff']

describe('the Code block and the Terminal of the pack "Text blocks"', () => {
  it.each(BOTH)('says in the file of %s the outline of a note, plain, the font mono, a fill of the palette, its room, a run of the role none and its order', (id) => {
    expect(said(id)).toMatchObject({ kind: 'note', plain: true, group: 'Architecture', style: { font: 'mono', fill: GROUND[id] }, size: LAID[id].size, run: { role: 'none' } })
    expect([said(CODE).name, said(CODE).order, said(TERMINAL).name, said(TERMINAL).order]).toEqual(['Code block', 5150, 'Terminal', 5160])
    expect(Object.keys(said(id).style as object).sort()).toEqual(Object.keys(LAID[id].style).sort())
    expect(Object.keys(said(id).size as object).sort()).toEqual(['depth', 'width'])
    expect(Object.keys(said(id)).filter((key) => ['like', 'glyph', 'sim', 'aws'].includes(key))).toEqual([])
  })

  it('says a label in the file of the Terminal, the sign of a prompt alone, and none in the file of the Code block, whose name is its label', () => {
    expect([said(TERMINAL).label, said(CODE).label]).toEqual([String.fromCharCode(36), undefined])
    expect([concept(TERMINAL).label, concept(CODE).label]).toEqual(['$', 'Code block'])
  })

  it('says in the file of the Terminal the prompt that its label keeps, the sign that is its label, and the inks of a shell; in the file of the Code block the inks of code and no prompt', () => {
    expect([said(TERMINAL).style, said(CODE).style]).toEqual([{ fill: GROUND[TERMINAL], font: 'mono', prompt: said(TERMINAL).label, inks: 'shell' }, { fill: GROUND[CODE], font: 'mono', inks: 'code' }])
    const layerId = createDocument('Named').layers[0].id
    expect([createNode({ concept: TERMINAL, layerId }).style.prompt, Object.hasOwn(createNode({ concept: CODE, layerId }).style, 'prompt')]).toEqual(['$', false])
    expect([createNode({ concept: TERMINAL, layerId }).style.inks, createNode({ concept: CODE, layerId }).style.inks]).toEqual(['shell', 'code'])
  })

  it.each(BOTH)('says for %s a hint of one sentence that fits with its name under a lit tile of the Library, and no word of the hint a second time in its words', (id) => {
    const hint = concept(id).hint
    expect(hint).toBe(HINT[id])
    expect(`${concept(id).name} ${hint}`.length).toBeLessThanOrEqual(117)
    const words = (concept(id).words ?? '').split(' ')
    expect(words).toEqual(WORDS[id])
    expect(words.filter((word) => hint.toLowerCase().split(/[^a-z0-9]+/).includes(word))).toEqual([])
  })

  it.each(BOTH)('gives %s no work in a run, as a Boundary is given none', (id) => {
    const drawing = createDocument()
    const layerId = drawing.layers[0].id
    const laid = resolveNodeFactory(drawing, createNode({ concept: id, layerId }))
    expect(laid).toEqual(resolveNodeFactory(drawing, createNode({ concept: 'boundary', layerId })))
    expect(laid.role).toBe('none')
  })
})

describe('a new Code block and a new Terminal on a drawing', () => {
  it.each(BOTH)('is, for %s, a note in the font mono on its ground in its room, in each of the nine looks and in a set that the app does not have', (id) => {
    expect(SETS).toHaveLength(9)
    for (const theme of [...SETS, AWAY]) {
      const look = conceptLook(concept(id), theme)
      expect({ kind: look.kind, art: look.art, fill: look.style.fill, font: look.style.font }, theme).toEqual({ kind: 'note', art: undefined, fill: GROUND[id], font: 'mono' })
      const node = createNode({ id: 'n', layerId: 'l', concept: id, theme })
      expect(node, theme).toMatchObject({ ...LAID[id], concept: id })
      expect(node.artSvg ?? node.art, theme).toBeUndefined()
    }
  })

  it.each(BOTH)('is, for %s, a note as thin as a sticky note, not bold and with no line around it, at the size of the words of every new shape', (id) => {
    const [laid, note] = [createNode({ id: 'n', layerId: 'l', concept: id }), createNode({ id: 's', layerId: 'l', kind: 'note' })]
    expect([laid.size.height, laid.style.bold, laid.style.strokeWidth, laid.style.fontSize, laid.style.textColor]).toEqual([KINDS.note.size.height, note.style.bold, note.style.strokeWidth, note.style.fontSize, 'auto'])
  })

  it('has dark letters on the pale ground and light letters on the dark ground, whatever the canvas', () => {
    for (const canvas of CANVASES) {
      const [code, terminal] = BOTH.map((id) => resolveTextColor(createNode({ id: 'n', layerId: 'l', concept: id }), canvas))
      expect([isDark(code), isDark(terminal)], canvas).toEqual([true, false])
    }
    expect([isDark(GROUND[CODE]), isDark(GROUND[TERMINAL])]).toEqual([false, true])
  })

  it.each(BOTH)('is, for %s, a note in a set that brings a picture of it', (id) => {
    const giveBack = registerShapeTheme({ id: 'x-drawn', name: 'Drawn', description: '' }, { [id]: PICTURE, service: PICTURE })
    try {
      expect(conceptLook(concept('service'), 'x-drawn')).toMatchObject({ kind: 'art', art: 'x-drawn/service' })
      expect(conceptLook(concept(id), 'x-drawn')).toEqual(conceptLook(concept(id), 'classic'))
    } finally {
      giveBack()
    }
  })

  it.each(BOTH)('is left as it is, for %s, when the drawing changes its icon set', (id) => {
    for (const from of SETS) {
      const node = createNode({ id: 'n', layerId: 'l', concept: id, theme: from })
      for (const to of SETS) expect(restyleNode(node, from, to), `from ${from} to ${to}`).toBe(node)
    }
  })

  it.each(BOTH)('is, for %s, none of the concepts that a set can draw: no sign, no tile and no worn picture came with it', (id) => {
    expect(concept(id).plain).toBe(true)
    expect(drawableConcepts().map((spec) => spec.id)).not.toContain(id)
    expect(Object.keys(signs)).not.toContain(id)
    expect(wearsPictureOf(id)).toBeUndefined()
    expect(MORE_IN_ICON_TILES).not.toContain(id)
    for (const set of SETS) expect(packArtwork(`${set}/${id}`), set).toBeNull()
    expect(readdirSync(resolve('builtin/tiles/iconSet')).filter((file) => file.includes('text-blocks'))).toEqual([])
    expect(readFileSync(resolve('src/art/kept/art-ids.txt'), 'utf8').split('\n').filter((line) => line.includes('text-blocks'))).toEqual([])
  })

  it.each(BOTH)('is refused, for %s, as a picture of an icon set of a person, with the sentence that says it stays plain', (id) => {
    expect(checkIconSet({ pictures: { [id]: PICTURE } })).toEqual([`"${id}" stays a plain shape in every shape theme: a set has no picture for it.`])
  })

  it.each(BOTH)('is, for %s, a shape of a pack and no sticky note: its words are never read as a small document', (id) => {
    const [laid] = put(id, { label: '# bake\n- one tray' })
    expect([isStickyNote(laid), readsAsMarkdown(laid), laid.labelAs]).toEqual([false, false, undefined])
  })
})

describe('the lines of a Code block and of a Terminal', () => {
  it.each([[CODE, LINES], [TERMINAL, TYPED]] as const)('are kept to the letter in %s when an agent lays them: every line, the spaces before a line and the runs of spaces inside it', (id, lines) => {
    const [laid, ...more] = put(id, { label: lines })
    expect(more).toEqual([])
    expect(laid).toMatchObject({ ...LAID[id], concept: id, label: lines })
  })

  it('are kept to the letter by a save and an opening, and the drawing opens as the same drawing with nothing mended', () => {
    const drawn = applyOps(createDocument('The ovens of a made-up bakery'), [{ op: 'addShape', concept: CODE }, { op: 'addShape', concept: TERMINAL }, { op: 'addShape', concept: CODE, label: LINES }, { op: 'addShape', concept: TERMINAL, label: TYPED }])
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    expect(Object.values(opened.doc.nodes)).toEqual(Object.values(drawn.doc.nodes))
    expect(Object.values(opened.doc.nodes).map((node) => node.label)).toEqual(['Code block', '$', LINES, TYPED])
  })

  it('are drawn with their columns: the spaces before a line and a run of spaces inside it neither break nor collapse, and a single space between two words may break', () => {
    const [laid] = put(CODE, { label: LINES })
    const drawn = displayText(laid.label, laid.style.font).split('\n')
    expect(drawn).toEqual(monoText(LINES).split('\n'))
    expect(drawn.map((line) => line.length)).toEqual(LINES.split('\n').map((line) => line.length))
    expect(drawn[1]).toBe(`${NO_BREAK.repeat(4)}if loaf.golden:`)
    expect(drawn[2]).toBe(`${NO_BREAK.repeat(8)}shelf.add(loaf)${NO_BREAK.repeat(3)}# cool first`)
    expect(drawn[0]).toBe('for loaf in oven:')
  })

  it('stay a note in its font, its ground, its room and its lines for a reader that does not know the concept: the concept alone is dropped, and said', () => {
    for (const [id, lines] of [[CODE, LINES], [TERMINAL, TYPED]] as const) {
      const drawn = applyOps(createDocument('The ovens of a made-up bakery'), [{ op: 'addShape', concept: id, label: lines }])
      const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc).replaceAll(id, 'a-shape-of-a-later-copy')))
      expect(opened.repairs, id).toBe(1)
      const [node] = Object.values(opened.doc.nodes)
      expect(node.concept, id).toBeUndefined()
      expect(node, id).toMatchObject({ ...LAID[id], label: lines })
    }
  })
})

describe('finding and placing a Code block and a Terminal', () => {
  it('puts each on a drawing for an agent that names it: by its id, and by its name in any capitals', () => {
    for (const [id, written] of [[CODE, CODE], [CODE, 'Code block'], [CODE, 'code block'], [CODE, 'CODE BLOCK'], [TERMINAL, TERMINAL], [TERMINAL, 'Terminal'], [TERMINAL, 'terminal'], [TERMINAL, 'TERMINAL']] as const) {
      const [node, ...more] = put(written)
      expect(more, written).toEqual([])
      expect(node, written).toMatchObject({ ...LAID[id], concept: id })
    }
  })

  it('answers an agent first with the Code block for “code block” and “snippet”, which found no shape of that name, and lists the Terminal for “terminal” under the two older shapes that it listed first', () => {
    expect(['code block', 'Code Block', 'snippet'].map(first)).toEqual([CODE, CODE, CODE])
    expect(findConcepts('terminal').slice(0, 3).map((one) => one.id)).toEqual(['terminal-agent', 'programs-terminal-session', TERMINAL])
  })

  it('leaves the first answer of the catalogue as it was for the words that an agent or a script asked before the two came', () => {
    expect(['code', 'terminal', 'shell', 'text', 'note', 'header', 'label', 'name', 'console', 'prompt', 'source', 'lines', 'typed', 'ground', 'first', 'space', 'kept'].map(first)).toEqual([
      'code-push', 'terminal-agent', 'strands-shell', 'context-compaction', 'notebook', 'abstract-definition', 'triage-agent', 'domain-owner', 'agent-console', 'spec', 'source-control', 'azure-pipelines', 'programs-script', 'context-graph', 'dev-environment', 'sandbox', 'conversation',
    ])
  })

  it('puts the older shapes on a drawing still where an agent names one of them, and refuses still a word that is no name of a shape', () => {
    expect([['Terminal agent', 'terminal-agent'], ['terminal-agent', 'terminal-agent'], ['Terminal session', 'programs-terminal-session'], ['code-push', 'code-push'], ['Code push', 'code-push']].map(([written]) => put(written)[0].concept)).toEqual(['terminal-agent', 'terminal-agent', 'programs-terminal-session', 'code-push', 'code-push'])
    for (const written of ['code', 'shell', 'snippet', 'console', 'prompt', 'block']) expect(() => put(written), written).toThrow('is not in the catalogue')
  })
})

describe('what was there before the Code block and the Terminal', () => {
  /** The lists that a pack of a person is read with here: the outlines and the families of the app. */
  const LISTS: ShapeLists<string, string> = {
    kinds: Object.keys(KINDS),
    groups: ['Architecture'],
    hasGlyph: () => false,
    shipped: () => undefined,
  }

  it('reads a shape named Terminal or Code block of a pack of a person as before, and keeps it under the id of its own pack', () => {
    for (const [file, name] of [['terminal', 'Terminal'], ['code-block', 'Code block']] as const) {
      const read = readCopiedShape(file, JSON.stringify({ name, hint: 'The till of a made-up bakery', group: 'Architecture', kind: 'box' }), LISTS)
      expect(read, name).toMatchObject({ ok: true, shape: { id: file, name } })
      for (const folder of ['bakery', 'text-blocks']) {
        const id = copiedShapeId(folder, file)
        expect(id, folder).toBe(`x-${folder}.${file}`)
        expect(conceptById(id!), folder).toBeUndefined()
      }
    }
  })

  it('opens a drawing that holds a sticky note and a box with the label Terminal or Code block, and a shape under the id terminal, with the same shapes and nothing mended', () => {
    const drawn = applyOps(createDocument('The ovens of a made-up bakery'), [
      { op: 'addShape', id: 'terminal', kind: 'note', label: 'Terminal' } as never,
      { op: 'addShape', kind: 'note', label: 'Code block' } as never,
      { op: 'addShape', kind: 'box', label: 'Terminal' } as never,
      { op: 'addShape', kind: 'box', label: 'Code block' } as never,
    ])
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    expect(Object.values(opened.doc.nodes)).toEqual(Object.values(drawn.doc.nodes))
    expect(Object.values(opened.doc.nodes).map((node) => [node.kind, node.label, node.concept, node.style.font])).toEqual([['note', 'Terminal', undefined, undefined], ['note', 'Code block', undefined, undefined], ['box', 'Terminal', undefined, undefined], ['box', 'Code block', undefined, undefined]])
  })

  it('keeps a note that is asked by its outline with the label Terminal a sticky note of no concept, in the usual font and its own colour', () => {
    const [node] = Object.values(applyOps(createDocument('Asked by outline'), [{ op: 'addShape', kind: 'note', label: 'Terminal' } as never]).doc.nodes)
    expect([node.kind, node.label, node.concept, node.style.font, node.style.fill, isStickyNote(node)]).toEqual(['note', 'Terminal', undefined, undefined, KINDS.note.style?.fill, true])
  })
})
