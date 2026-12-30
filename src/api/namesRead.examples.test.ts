import { describe, expect, it } from 'vitest'
import { shapeThemes } from '../art/registry'
import { applyLook } from '../look/palette'
import type { LookAsked } from '../look/palette'
import { CONCEPTS, createDocument, createNode } from '../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { makeFrom } from '../patterns/make'
import { PATTERNS, REFERENCES } from '../patterns/registry'
import { loadSample, SAMPLES } from '../samples'
import { checkSteps } from './checkBound'
import { unreadNames, unreadSaid } from './namesRead'
import { opened } from './pictureNames'

/**
 * Every name of every drawing that ships can be read: the examples, the patterns, the reference factories and each
 * ready-made shape of the packs, in every shape theme, as drawn and in both looks.
 */

const THEMES = shapeThemes().map((theme) => theme.id)
const LOOKS: readonly LookAsked[] = ['none', 'dark', 'neon']

/** What cannot be read in any diagram of a drawing, in any look, each with where. */
function unreadIn(where: string, doc: ArchDocument): string[] {
  return LOOKS.flatMap((look) => {
    const flat = flattenToRoot(look === 'none' ? doc : applyLook(doc, look).doc)
    return [null, ...Object.keys(subDiagramsOf(flat))].flatMap((diagram) => {
      const open = opened(flat, diagram)
      return open ? [...unreadNames(open, checkSteps())].map((name) => `${where}, ${look}, ${diagram ?? 'main'}: ${unreadSaid(name)}`) : []
    })
  })
}

describe('the names of what ships', () => {
  it.each(THEMES)('can be read in every example drawn in %s', (theme) => {
    const drawn = SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id, theme)
      return doc ? [{ id, doc }] : []
    })
    expect(drawn).toHaveLength(SAMPLES.length)
    expect(drawn.flatMap(({ id, doc }) => unreadIn(id, doc))).toEqual([])
  })

  it.each(THEMES)('can be read in every pattern and every reference factory made in %s', (theme) => {
    const made = [...PATTERNS.map(({ id }) => ({ id, answer: makeFrom({ pattern: id }, { theme }) })), ...REFERENCES.map(({ id }) => ({ id, answer: makeFrom({ reference: id }, { theme }) }))]
    expect(made.flatMap(({ id, answer }) => ('doc' in answer ? unreadIn(id, answer.doc) : [`${id} was not made`]))).toEqual([])
  })

  it.each(THEMES)('can be read on every ready-made shape in %s', (theme) => {
    const doc = createDocument('Every shape')
    const [layer] = doc.layers
    const nodes = CONCEPTS.map(({ id }, at) => ({ ...createNode({ id: `s${at}`, concept: id, theme, layerId: layer.id, label: id }), position: { x: (at % 40) * 2_000, z: Math.floor(at / 40) * 2_000 } }))
    expect(nodes.length).toBeGreaterThan(0)
    expect(unreadIn('the packs', { ...doc, nodes: Object.fromEntries(nodes.map((node) => [node.id, node])) })).toEqual([])
  })
})
