import { describe, expect, it } from 'vitest'
import { applyOps } from '../api'
import { createDocument, createNode } from '../model/defaults'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample } from '../samples'
import { at, full, problems } from './testing/documents'

/** The fixture with the look of its drawing and the canvas colour that the look replaced written as given; left out for undefined. */
function withLook(palette: unknown, paletteOver: unknown): ReturnType<typeof full> {
  const doc = full()
  const settings = at(doc, 'settings')
  for (const [key, value] of Object.entries({ palette, paletteOver })) {
    if (value === undefined) delete settings[key]
    else settings[key] = value
  }
  return doc
}

const read = (palette: unknown, paletteOver?: unknown) => {
  const { doc, warnings, kept } = parseDocument(withLook(palette, paletteOver))
  return {
    palette: doc.settings.palette,
    paletteOver: doc.settings.paletteOver,
    said: warnings.filter((warning) => warning.includes('palette')),
    keptUnread: kept.filter((name) => name.startsWith('palette')),
  }
}

type Styles = Record<string, { style: Record<string, unknown> }>

/** The file of a drawing in the dark look: a box, a zone, a shape that its shape theme draws and a zone that its shape theme draws. */
function fileInALook(): { nodes: Styles; settings: Record<string, unknown> } {
  const { doc } = applyOps(createDocument('Kept by kind'), [
    { op: 'addShape', id: 'box', kind: 'box', label: 'Box' },
    { op: 'addShape', id: 'zone', kind: 'zone', label: 'Zone' },
    { op: 'addShape', id: 'db', concept: 'database', label: 'Orders' },
    { op: 'addShape', id: 'ci', concept: 'ci-pipeline', kind: 'zone', label: 'CI' },
    { op: 'setSettings', palette: 'dark' },
  ])
  return JSON.parse(serializeDocument(doc))
}

/** A value under each of the five names that a look keeps a value of a shape under. */
const ALL_FIVE = { fillDrawn: '#45B6FF', strokeDrawn: '#333333', textColorDrawn: 'auto', markColorDrawn: 'none', opacityDrawn: 0.5 }
const keptOn = (nodes: Record<string, { style: object }>, id: string): string[] => Object.keys(nodes[id].style).filter((name) => name.endsWith('Drawn')).sort()
const saidOfKept = (warnings: readonly string[]): string[] => warnings.filter((warning) => warning.includes('kept from before a drawing look'))

describe('what a look kept, by the kind of shape that holds it', () => {
  it('is taken only under the names that the kind of shape can hold: every colour on a plain shape and its wash where it is a zone, and on a shape that its shape theme draws the wash of a zone alone; the rest is dropped and said in one line', () => {
    const file = fileInALook()
    for (const node of Object.values(file.nodes)) Object.assign(node.style, ALL_FIVE)
    const { doc, warnings } = parseDocument(file)
    expect(['box', 'zone', 'db', 'ci'].map((id) => keptOn(doc.nodes, id))).toEqual([
      ['fillDrawn', 'markColorDrawn', 'strokeDrawn', 'textColorDrawn'],
      ['fillDrawn', 'markColorDrawn', 'opacityDrawn', 'strokeDrawn', 'textColorDrawn'],
      [],
      ['opacityDrawn'],
    ])
    expect(saidOfKept(warnings)).toEqual(['Dropped 10 values kept from before a drawing look that could not be read (the first: "opacityDrawn": 0.5).'])
    expect(problems(doc)).toEqual([])
    const again = parseDocument(JSON.parse(serializeDocument(doc)))
    expect([again.warnings, serializeDocument(again.doc)]).toEqual([[], serializeDocument(doc)])
  })

  it('goes whole where the drawing says no look, with the one line of a drawing in no look', () => {
    const file = fileInALook()
    for (const node of Object.values(file.nodes)) Object.assign(node.style, ALL_FIVE)
    delete file.settings.palette
    delete file.settings.paletteOver
    const { doc, warnings } = parseDocument(file)
    expect(Object.keys(doc.nodes).flatMap((id) => keptOn(doc.nodes, id))).toEqual([])
    expect(saidOfKept(warnings)).toEqual(['Dropped 20 values kept from before a drawing look: this drawing is in no look.'])
  })

  it('the judge of a kept document refuses a kept value under a name that its shape cannot hold', () => {
    const kept = parseDocument(fileInALook()).doc
    expect(problems(kept)).toEqual([])
    const styled = (id: string, style: Record<string, unknown>) => ({ ...kept, nodes: { ...kept.nodes, [id]: { ...kept.nodes[id], style: { ...kept.nodes[id].style, ...style } } } })
    expect(problems(styled('db', { strokeDrawn: '#333333' })).length).toBeGreaterThan(0)
    expect(problems(styled('box', { opacityDrawn: 0.5 })).length).toBeGreaterThan(0)
    expect(problems(styled('ci', { fillDrawn: '#45B6FF' })).length).toBeGreaterThan(0)
    expect(problems(styled('box', { strokeDrawn: '#333333' }))).toEqual([])
  })
})

describe('the look of a drawing, in a file', () => {
  it('a look and the canvas colour that it replaced are read as they are written, and written back', () => {
    expect(read('neon', '#ffffff')).toEqual({ palette: 'neon', paletteOver: '#ffffff', said: [], keptUnread: [] })
    expect(read('dark')).toEqual({ palette: 'dark', paletteOver: undefined, said: [], keptUnread: [] })
    const written = JSON.parse(serializeDocument(parseDocument(withLook('neon', '#ffffff')).doc)).settings
    expect([written.palette, written.paletteOver]).toEqual(['neon', '#ffffff'])
  })

  it('a look that is no word of the list is dropped with its canvas colour, and said', () => {
    expect(read('sepia', '#ffffff')).toEqual({
      palette: undefined,
      paletteOver: undefined,
      said: ['Settings: "palette" was "sepia", which is not allowed; ignored.', 'Settings: "paletteOver" is kept only beside "palette"; ignored.'],
      keptUnread: [],
    })
    expect(read({ look: 'dark' }).palette).toBeUndefined()
  })

  it('a canvas colour that is no colour is dropped, and said', () => {
    expect(read('dark', 'white')).toEqual({ palette: 'dark', paletteOver: undefined, said: ['Settings: "paletteOver" was "white", not a colour like "#3d6dff"; ignored.'], keptUnread: [] })
    expect(read('dark', ['#ffffff']).paletteOver).toBeUndefined()
  })

  it('a canvas colour with no look is dropped, and said', () => {
    expect(read(undefined, '#ffffff')).toEqual({ palette: undefined, paletteOver: undefined, said: ['Settings: "paletteOver" is kept only beside "palette"; ignored.'], keptUnread: [] })
  })

  it('a drawing with neither is read and written with neither', () => {
    for (const drawing of [withLook(undefined, undefined), JSON.parse(serializeDocument(loadSample('tiny')!))]) {
      const { doc, warnings } = parseDocument(drawing)
      expect(warnings.filter((warning) => warning.includes('palette'))).toEqual([])
      const written = serializeDocument(doc)
      expect(written).not.toContain('palette')
      expect(serializeDocument(parseDocument(JSON.parse(written)).doc)).toBe(written)
    }
  })

  it('the judge of a kept document refuses a look that is no word of the list and a canvas colour that is no colour', () => {
    const kept = parseDocument(withLook('dark', '#ffffff')).doc
    expect(problems(kept)).toEqual([])
    expect(problems({ ...kept, settings: { ...kept.settings, palette: 'sepia' as never } }).length).toBeGreaterThan(0)
    expect(problems({ ...kept, settings: { ...kept.settings, paletteOver: 'white' } }).length).toBeGreaterThan(0)
  })

  it('what a look kept beside a colour is read as it is written, and written back in the same letters', () => {
    const file = fileInALook()
    Object.assign(file.nodes.zone.style, ALL_FIVE)
    const { doc, warnings, repairs } = parseDocument(file)
    expect([warnings, repairs]).toEqual([[], 0])
    const { style } = doc.nodes.zone
    expect([style.fillDrawn, style.markColorDrawn, style.opacityDrawn, style.strokeDrawn, style.textColorDrawn]).toEqual(['#45B6FF', 'none', 0.5, '#333333', 'auto'])
    expect(serializeDocument(parseDocument(JSON.parse(serializeDocument(doc))).doc)).toBe(serializeDocument(doc))
    const connectors = parseDocument(withLook('dark', '#ffffff'))
    expect([connectors.warnings, connectors.repairs, Object.values(connectors.doc.edges)[0].style.colorDrawn]).toEqual([[], 0, '#101060'])
  })

  it.each([{ an: 'object' }, ['a list'], 7, true, '', 'red', '#12345', ' #333333 ', 'x'.repeat(100_000)])('a kept colour that is no colour (%#) is dropped, and the drawing says so in one line that shows it short', (wrong) => {
    const file = fileInALook()
    file.nodes.box.style.strokeDrawn = wrong
    const { doc, warnings } = parseDocument(file)
    expect('strokeDrawn' in doc.nodes.box.style).toBe(false)
    const said = warnings.filter((warning) => warning.includes('kept from before a drawing look'))
    expect(said).toHaveLength(1)
    expect(said[0]).toMatch(/^Dropped 1 value kept from before a drawing look that could not be read \(the first: "strokeDrawn": .{1,60}\)\.$/)
  })

  it('a drawing that says no look keeps none of them, and says so in one line', () => {
    const { doc, warnings } = parseDocument(withLook(undefined, undefined))
    const styles = [doc, ...Object.values(doc.diagrams ?? {})].flatMap((one) => [...Object.values(one.nodes), ...Object.values(one.edges)]).map((item) => Object.keys(item.style))
    expect(styles.flat().filter((name) => name.endsWith('Drawn'))).toEqual([])
    expect(warnings.filter((warning) => warning.includes('kept from before a drawing look'))).toEqual([expect.stringMatching(/^Dropped \d+ values kept from before a drawing look: this drawing is in no look\.$/)])
  })

  it('20,000 shapes with a wrong one each and a good one each, in a drawing that says no look, are two lines', () => {
    const drawn = createDocument('Twenty thousand')
    for (let index = 0; index < 20_000; index += 1) {
      const node = createNode({ id: `n${index}`, kind: 'box', layerId: drawn.groundLayerId })
      Object.assign(node.style, { strokeDrawn: { wrong: index }, fillDrawn: '#ffffff' })
      drawn.nodes[node.id] = node
    }
    const { warnings } = parseDocument(JSON.parse(JSON.stringify(drawn)))
    expect(warnings).toEqual([
      'Dropped 20,000 values kept from before a drawing look that could not be read (the first: "strokeDrawn": an object).',
      'Dropped 20,000 values kept from before a drawing look: this drawing is in no look.',
    ])
  })
})
