import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, packArtwork, registerShapeTheme, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { wearsPictureOf } from '../art/wears'
import { ALWAYS_ON, NAMED_AGENTS } from '../testing/namedAgents'
import { contrast, resolveTextColor } from './colors'
import { conceptById, conceptLook, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import { resolveNodeFactory } from './factory'
import { productFacts } from './productFacts'

/**
 * The named always-on agents that have a shape of their own (../testing/namedAgents.ts): each stands at the end
 * of the pack Agents and does in a run what Always-on agent does. Each is our own drawing: the cloud of an agent
 * in a colour of its own with a sign of what the product does, or, for Grok Bot and Meta Muse, with a mark that
 * recalls the logo of its maker.
 */
const DRAWING = createDocument()
const aNew = (id: string) => createNode({ concept: id, layerId: DRAWING.layers[0].id })
const runOf = (id: string) => resolveNodeFactory(DRAWING, aNew(id))
const fileOf = (id: string): Record<string, unknown> => JSON.parse(readFileSync(new URL(`../../builtin/agents/shapes/${id}.json`, import.meta.url), 'utf8'))
const SETS = shapeThemes().filter((theme) => theme.id !== CLASSIC_THEME)
const SIGNS = signs as Record<string, { glyph: string }>
/** A set from outside that drew Always-on agent and nothing else. */
const OUTSIDE = { id: 'x-agents', name: 'Agents', description: 'For tests: a set from outside that drew Always-on agent.' }
const ITS_PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 70" data-height="30"><rect x="5" y="5" width="140" height="60" fill="#0b3d91" data-role="body"/></svg>'

describe('a named always-on agent that has a shape of its own', () => {
  it('the named agents are the last shapes of the pack Agents, after Watchdog, in their own order', () => {
    const shapes = SHIPPED_PACKS.find((pack) => pack.id === 'agents')?.shapes.map((shape) => shape.id) ?? []
    expect(shapes.slice(shapes.indexOf('watchdog') + 1)).toEqual(NAMED_AGENTS.map((agent) => agent.id))
    expect(shapes[0]).toBe('ephemeral-agent')
  })

  it.each(NAMED_AGENTS)('$name is found under its own name and by the name of its maker, and by no other word', ({ id, name, words }) => {
    expect(conceptById(id)?.name).toBe(name)
    expect(conceptById(id)?.label).toBe(name)
    expect(fileOf(id).words).toBe(words)
  })

  it.each(NAMED_AGENTS)('the file of $name says the outline, the size and the delay that the file of Always-on agent says, and no number of its own', ({ id }) => {
    const { kind, size, sim } = fileOf(ALWAYS_ON)
    expect(fileOf(id)).toMatchObject({ kind, size, sim, group: 'Agents' })
    expect(Object.keys(fileOf(id)).filter((key) => ['run', 'label', 'like', 'plain'].includes(key))).toEqual([])
  })

  it.each(NAMED_AGENTS)('a new $name does in a run exactly what a new Always-on agent does', ({ id }) => {
    expect(runOf(id)).toEqual(runOf(ALWAYS_ON))
  })

  it.each(NAMED_AGENTS)('in Classic shapes the name on a new $name stands out from its colour by 4.5 to 1 or more', ({ id }) => {
    const shape = createNode({ concept: id, kind: conceptById(id)?.kind, layerId: DRAWING.layers[0].id })
    expect(contrast(resolveTextColor(shape, DRAWING.settings.background), shape.style.fill)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(NAMED_AGENTS)('the sign of $name is its own in its pack: no other shape of Agents carries it, and it is not the sign of Always-on agent', ({ id }) => {
    const agents = SHIPPED_PACKS.find((pack) => pack.id === 'agents')?.shapes.map((shape) => shape.id) ?? []
    const sign = conceptById(id)?.glyph
    expect(SIGNS[id].glyph).toBe(sign)
    expect(agents.filter((other) => SIGNS[other]?.glyph === sign)).toEqual([id])
    expect(sign).not.toBe(SIGNS[ALWAYS_ON].glyph)
  })

  it.each(NAMED_AGENTS)('$name is drawn in every icon set, and in a set from outside that drew Always-on agent, as a tile of its own that holds its own colour, and never as the picture of Always-on agent; in Classic shapes it is its cloud', ({ id }) => {
    const fill = conceptById(id)?.style?.fill
    expect(wearsPictureOf(id)).toBe(ALWAYS_ON)
    const giveBack = registerShapeTheme(OUTSIDE, { [ALWAYS_ON]: ITS_PICTURE })
    try {
      for (const set of [...SETS, OUTSIDE]) {
        expect(conceptLook(conceptById(id)!, set.id), set.id).toMatchObject({ kind: 'art', art: `${set.id}/${id}` })
        expect(JSON.stringify(packArtwork(`${set.id}/${id}`)), set.id).toContain(fill)
        expect(packArtwork(`${set.id}/${id}`), set.id).not.toEqual(packArtwork(`${set.id}/${ALWAYS_ON}`))
      }
    } finally {
      giveBack()
    }
    expect(conceptLook(conceptById(id)!, CLASSIC_THEME)).toMatchObject({ kind: 'cloud', style: { fill } })
  })

  it.each(NAMED_AGENTS)('the page of the pack can say what $name is and where its maker\'s page is', ({ id }) => {
    expect(productFacts(id)).toBeDefined()
  })
})
