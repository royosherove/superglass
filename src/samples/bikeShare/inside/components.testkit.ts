import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../../api/check'
import { CLASSIC_THEME, shapeThemes } from '../../../art/registry'
import { explanationOf, wordsOf } from '../../../model/explanation'
import type { ArchDocument, NodeItem } from '../../../model/types'
import { everyDiagram, flowShape } from '../../quality'
import { registerTestThemes } from '../../testThemes'
import { c4Model } from '../c4Model'

/**
 * For the tests of a diagram that shows the components of one container of the bike share: the rows that hold
 * such a diagram to its table, to the words of a C4 component and, in every shape theme, to a drawing that the
 * app's check finds nothing in and a data flow that starts and ends.
 */

/** The diagram as its test words it. */
export interface ComponentsInside {
  /** The key of its row in the list of the diagrams inside. */
  key: string
  /** Its name, as the path over the drawing says it. */
  name: string
  /** The container that opens it, by the first line of its words. */
  openedBy: string
  /** How its components stand: west to east in one row, or north to south in one column. */
  stands: 'row' | 'column'
  /** Its components in that order: the name of each and the kind of part it is. */
  components: ReadonlyArray<readonly [name: string, kind: string]>
  /** Its lines: from, to and the words on the line. */
  lines: ReadonlyArray<readonly [from: string, to: string, words: string]>
  /** What each component does, in the order of the components. */
  says: readonly string[]
  /** Where its data flow starts and where it ends, by the components' names. */
  starts: readonly string[]
  ends: readonly string[]
}

/** The first line of a shape's words: what the thing is called. */
const called = (node: NodeItem): string => node.label.split('\n')[0]

/** The diagram inside the model as a drawing of its own, in a shape theme. */
function inside(key: string, theme: string): ArchDocument {
  const found = everyDiagram(c4Model(theme)).find((diagram) => diagram.diagramId === `g_${key}`)
  if (!found) throw new Error(`the model has no diagram inside under the key ${key}`)
  return found.doc
}

/** The rows that hold one diagram of components: to the letter of its table, then in every shape theme. */
export function describeComponentsInside(expected: ComponentsInside): void {
  registerTestThemes()
  const themes = [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]

  describe(`"${expected.name}", the diagram inside ${expected.openedBy}`, () => {
    it('is opened by its container alone, under its name, and draws one layer named Components', () => {
      const model = c4Model(CLASSIC_THEME)
      const opening = everyDiagram(model).flatMap((diagram) => Object.values(diagram.doc.nodes).filter((node) => node.explodesTo === `g_${expected.key}`))
      expect(opening.map(called)).toEqual([expected.openedBy])
      expect(model.diagrams?.[`g_${expected.key}`].name).toBe(expected.name)
      expect(inside(expected.key, CLASSIC_THEME).layers.map((layer) => layer.name)).toEqual(['Components'])
    })

    it(`draws its components ${expected.stands === 'row' ? 'west to east in one row' : 'north to south in one column'}, each as a C4 component named on its first line with the kind of part it is on its second`, () => {
      const nodes = Object.values(inside(expected.key, CLASSIC_THEME).nodes)
      expect(nodes.map((node) => [node.concept, node.label])).toEqual(expected.components.map(([name, kind]) => ['c4-component', `${name}\n[Component: ${kind}]`]))
      const [along, across] = expected.stands === 'row' ? (['x', 'z'] as const) : (['z', 'x'] as const)
      expect(nodes.map((node) => node.position[across])).toEqual(nodes.map(() => 0))
      expect(nodes.map((node) => node.position[along])).toEqual(nodes.map((node) => node.position[along]).sort((a, b) => a - b))
    })

    it('says the kind of each component in one or two short words, no longer than “middleware”, so that the brackets stay on one line', () => {
      for (const [name, kind] of expected.components) {
        expect(name).toMatch(/^[A-Z][A-Za-z' ]+$/)
        expect(kind, name).toMatch(/^[a-z]{1,10}( [a-z]{1,10})?$/)
        expect(kind.length, name).toBeLessThanOrEqual('middleware'.length)
      }
    })

    it('joins them by solid lines that say what goes over each in a few words that begin with a verb', () => {
      const { nodes, edges } = inside(expected.key, CLASSIC_THEME)
      expect(Object.values(edges).map((edge) => [called(nodes[edge.source.nodeId]), called(nodes[edge.target.nodeId]), edge.label])).toEqual(expected.lines)
      for (const edge of Object.values(edges)) {
        expect(edge.label, edge.id).toMatch(/^[A-Z][a-z]+s( [a-z]+){1,3}$/)
        expect([edge.style.dash, edge.phase, edge.until, edge.source.inside, edge.target.inside], edge.id).toEqual(['solid', undefined, undefined, undefined, undefined])
      }
    })

    // A row alone: in a column each line runs from one component south to the next, and the app writes the names beside it.
    if (expected.stands === 'row') {
      it('runs no line by the south side of a component of its row: where the drawing is seen small the app writes the name of each under it', () => {
        const { edges } = inside(expected.key, CLASSIC_THEME)
        expect(Object.values(edges).flatMap((edge) => [edge.source.side, edge.target.side])).not.toContain('s')
      })
    }

    it('explains each component in one sentence, and no component opens a diagram of its own', () => {
      const model = c4Model(CLASSIC_THEME)
      const nodes = Object.values(inside(expected.key, CLASSIC_THEME).nodes)
      expect(nodes.map((node) => wordsOf(explanationOf(model, node.explainedBy)?.blocks ?? []))).toEqual(expected.says)
      for (const sentence of expected.says) expect(sentence).toMatch(/^[A-Z][^.]+\.$/)
      expect(nodes.map((node) => node.explodesTo)).toEqual(nodes.map(() => undefined))
    })

    describe.each(themes)('in the %s theme', (theme) => {
      it('leaves the check of a drawing nothing to say', () => {
        expect(checkDocument(inside(expected.key, theme)).map((finding) => finding.message)).toEqual([])
      })

      it('stays the plain C4 outline: every component is drawn as its own kind, with no picture', () => {
        const plain = Object.values(inside(expected.key, CLASSIC_THEME).nodes)
        const themed = Object.values(inside(expected.key, theme).nodes)
        expect(themed.map((node) => [node.label, node.kind, node.size, node.art])).toEqual(plain.map((node) => [node.label, node.kind, node.size, undefined]))
      })

      it('has a data flow that starts and ends where its table says and strands nothing on the way', () => {
        const drawing = inside(expected.key, theme)
        const flow = flowShape(drawing)
        expect(flow.sources.map(called)).toEqual(expected.starts)
        expect(flow.sinks.map(called)).toEqual(expected.ends)
        const ends = new Set(flow.sinks.map((node) => node.id))
        for (const reached of flow.reachable) {
          if (!ends.has(reached)) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
        }
        expect(flow.reachable.size).toBe(Object.keys(drawing.nodes).length)
      })
    })
  })
}
