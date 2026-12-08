import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { CLASSIC_THEME, registerShapeTheme, shapeThemes, themeArtId } from '../art/registry'
import { conceptById, conceptLook, createDocument, createNode, KINDS } from './defaults'
import { newSubDiagram } from './diagrams'
import { applyShapeTheme, restyleNode, shapeThemeOf } from './themes'
import type { ArchDocument } from './types'

const ROBOT = readFileSync(fileURLToPath(new URL('../art/testing/robot.svg', import.meta.url)), 'utf8')
const BUBBLE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 90" data-height="18"><path d="M10 10 H100 V60 H40 L20 80 V60 H10 Z" fill="#4a154b" data-role="body"/></svg>'

beforeAll(() => {
  registerShapeTheme(
    { id: 'toys', name: 'Toys', description: 'A theme for tests.' },
    { 'always-on-agent': ROBOT, slack: BUBBLE },
  )
})

/** A classic-theme document: two concept shapes the test theme has artwork for, one it has not, and a plain box. */
function classicDoc(): ArchDocument {
  const doc = createDocument('Themes')
  doc.settings.shapeTheme = CLASSIC_THEME
  const layer = doc.layers[0].id
  const add = (id: string, input: Partial<Parameters<typeof createNode>[0]>) => {
    doc.nodes[id] = createNode({ id, layerId: layer, theme: CLASSIC_THEME, ...input })
  }
  add('agent', { concept: 'always-on-agent', x: 100, z: 50, label: 'Orchestrator bot' })
  add('slack', { concept: 'slack' })
  add('db', { concept: 'database' })
  add('box', { kind: 'roundedBox', label: 'Plain' })
  return doc
}

describe('shape themes', () => {
  it('lists themes with the classic shapes last, and knows which concepts a theme has artwork for', () => {
    const themes = shapeThemes()
    expect(themes[themes.length - 1].id).toBe(CLASSIC_THEME)
    expect(themes.some((t) => t.id === 'toys')).toBe(true)
    expect(themeArtId('toys', 'slack')).toBe('toys/slack')
    expect(themeArtId('toys', 'database')).toBeNull()
    expect(themeArtId(CLASSIC_THEME, 'slack')).toBeNull()
  })

  it('describes how a concept looks in each theme', () => {
    const agent = conceptById('always-on-agent')!
    expect(conceptLook(agent, CLASSIC_THEME).kind).toBe('cloud')
    const toy = conceptLook(agent, 'toys')
    expect(toy).toMatchObject({ kind: 'art', art: 'toys/always-on-agent', size: { width: 96, depth: 96, height: 24 } })
    expect(toy.style.fill).toBe('#2fc55e')
    // a concept the theme has no artwork for keeps its basic shape
    expect(conceptLook(conceptById('database')!, 'toys').kind).toBe('cylinder')
  })

  it('creates concept shapes in the theme asked for', () => {
    const themed = createNode({ layerId: 'l', concept: 'slack', theme: 'toys' })
    expect(themed).toMatchObject({ kind: 'art', art: 'toys/slack', concept: 'slack', label: 'Slack', size: { width: 110, depth: 90, height: 18 } })
    expect(themed.style.fill).toBe('#4a154b')
    // an explicit kind wins over the theme
    expect(createNode({ layerId: 'l', concept: 'slack', kind: 'box', theme: 'toys' }).kind).toBe('box')
    // artwork of one's own
    const own = createNode({ layerId: 'l', artSvg: ROBOT, label: 'Mine' })
    expect(own.kind).toBe('art')
    expect(own.artSvg).toBe(ROBOT)
    expect(own.art).toBeUndefined()
  })

  it('re-skins concept shapes and leaves everything else exactly as it was', () => {
    const doc = classicDoc()
    const themed = applyShapeTheme(doc, 'toys')
    expect(shapeThemeOf(themed)).toBe('toys')
    expect(themed.nodes.agent).toMatchObject({ kind: 'art', art: 'toys/always-on-agent', label: 'Orchestrator bot', position: { x: 100, z: 50 } })
    expect(themed.nodes.agent.size).toEqual({ width: 96, depth: 96, height: 24 })
    expect(themed.nodes.agent.style.fill).toBe('#2fc55e')
    expect(themed.nodes.agent.style.strokeWidth).toBe(KINDS.art.style.strokeWidth)
    expect(themed.nodes.slack.kind).toBe('art')
    // no artwork for it in this theme, and not a concept at all: untouched (the very same objects)
    expect(themed.nodes.db).toBe(doc.nodes.db)
    expect(themed.nodes.box).toBe(doc.nodes.box)
    expect(themed.layers).toBe(doc.layers)
    expect(themed.edges).toBe(doc.edges)
    // the original document is not modified
    expect(doc.nodes.agent.kind).toBe('cloud')
  })

  it('switching back gives back the original shapes', () => {
    const doc = classicDoc()
    const back = applyShapeTheme(applyShapeTheme(doc, 'toys'), CLASSIC_THEME)
    expect(back.nodes).toEqual(doc.nodes)
    expect(back.settings).toEqual(doc.settings)
  })

  it('keeps what the user made their own: colour, proportions, a different basic shape', () => {
    const doc = classicDoc()
    doc.nodes.agent.style.fill = '#123456'
    doc.nodes.agent.size.width *= 2
    doc.nodes.slack.kind = 'diamond'
    const themed = applyShapeTheme(doc, 'toys')
    expect(themed.nodes.agent.kind).toBe('art')
    expect(themed.nodes.agent.style.fill).toBe('#123456')
    expect(themed.nodes.agent.size.width).toBe(192)
    expect(themed.nodes.agent.size.depth).toBe(96)
    expect(themed.nodes.slack).toBe(doc.nodes.slack)
  })

  it('reaches inner diagrams and the diagrams underneath the open one', () => {
    const doc = classicDoc()
    const inner = newSubDiagram('Inside', 'g_inner')
    inner.nodes.bot = createNode({ id: 'bot', layerId: inner.layers[0].id, concept: 'always-on-agent', theme: CLASSIC_THEME })
    doc.diagrams = { g_inner: inner }
    doc.trail = [{ ...classicDoc(), diagramId: null, viaNodeId: 'agent' }]
    const themed = applyShapeTheme(doc, 'toys')
    expect(themed.diagrams!.g_inner.nodes.bot.kind).toBe('art')
    expect(themed.trail![0].nodes.agent.kind).toBe('art')
  })

  it('treats documents without a theme, or with an unknown one, as classic', () => {
    const doc = classicDoc()
    delete (doc.settings as { shapeTheme?: string }).shapeTheme
    expect(shapeThemeOf(doc)).toBe(CLASSIC_THEME)
    doc.settings.shapeTheme = 'no-such-theme'
    expect(shapeThemeOf(doc)).toBe(CLASSIC_THEME)
    expect(applyShapeTheme(doc, 'no-such-theme').settings.shapeTheme).toBe(CLASSIC_THEME)
    expect(restyleNode(doc.nodes.agent, 'toys', 'toys')).toBe(doc.nodes.agent)
  })
})
