import { describe, expect, it } from 'vitest'
import { explanationOf, wordsOf } from '../../../model/explanation'
import type { ArchDocument, NodeItem } from '../../../model/types'
import { flowShape } from '../../quality'
import { c4Model } from '../c4Model'

/** The rows that hold the components of one container of the bike share to the letter, for the test file beside each diagram. */

/** The components of one container, as a person reads them in "A bike share in three levels". */
export interface ComponentsAsDrawn {
  /** The key of the diagram's row in the list of the diagrams inside. */
  key: string
  /** Its name, as the path over the drawing says it. */
  name: string
  /** The container that opens it, by its name. */
  openedBy: string
  /** Its boxes from west to east: the name of each, its second line and what a person reads who asks about it. */
  boxes: ReadonlyArray<readonly [name: string, kind: string, says: string]>
  /** Its lines in the order they are drawn: from, to and the words on the line. */
  lines: ReadonlyArray<readonly [from: string, to: string, words: string]>
  /** Where its data flow starts and where it ends, by the names of the boxes. */
  starts: readonly string[]
  ends: readonly string[]
}

/** The first line of a shape's name: what the thing is called. */
export const called = (node: NodeItem): string => node.label.split('\n')[0]

/** What a person reads who asks about a shape. */
const said = (drawing: ArchDocument, node: NodeItem): string => wordsOf(explanationOf(drawing, node.explainedBy)?.blocks ?? [])

export function describeComponents(expected: ComponentsAsDrawn): void {
  const drawing = c4Model()
  const id = `g_${expected.key}`
  const inside = (drawing.diagrams ?? {})[id]
  /** Its boxes from west to east. */
  const boxes = (): NodeItem[] => Object.values(inside.nodes).sort((a, b) => a.position.x - b.position.x)

  describe(`${expected.name}, in the three levels of the bike share`, () => {
    it(`is opened by the container ${expected.openedBy}, whose explanation ends with what is inside, and none of its own boxes opens again`, () => {
      const opener = Object.values(drawing.diagrams?.g_containers.nodes ?? {}).find((node) => called(node) === expected.openedBy) as NodeItem
      expect(opener.explodesTo).toBe(id)
      expect(inside.name).toBe(expected.name)
      expect(said(drawing, opener)).toMatch(/ Open it to see its components\.$/)
      expect(boxes().map((node) => node.explodesTo)).toEqual(boxes().map(() => undefined))
    })

    it('draws its components on one sheet in one row, west to east, each with its name and its kind of part', () => {
      expect(inside.layers.map((layer) => layer.name)).toEqual(['Components'])
      expect(boxes().map((node) => [node.concept, node.position.z])).toEqual(boxes().map(() => ['c4-component', 0]))
      expect(boxes().map((node) => node.label.split('\n'))).toEqual(expected.boxes.map(([name, kind]) => [name, kind]))
    })

    it('joins them with lines that each say what goes over them: a verb and one to three small words', () => {
      const lines = Object.values(inside.edges).map((edge) => [called(inside.nodes[edge.source.nodeId]), called(inside.nodes[edge.target.nodeId]), edge.label ?? ''])
      expect(lines).toEqual(expected.lines)
      for (const [, , words] of lines) expect(words).toMatch(/^[A-Z][a-z]+s( [a-z]+){1,3}$/)
    })

    it('leaves the south side of every box free: where the drawing is seen small the app writes the name of a box under it', () => {
      expect(Object.values(inside.edges).flatMap((edge) => [edge.source.side, edge.target.side])).not.toContain('s')
    })

    it('says in one sentence what each component does', () => {
      expect(boxes().map((node) => [called(node), said(drawing, node)])).toEqual(expected.boxes.map(([name, , says]) => [name, says]))
      for (const [, , says] of expected.boxes) expect(says).toMatch(/^[A-Z][^.]+\.$/)
    })

    it(`has a data flow that starts at ${expected.starts.join(' and ')}, ends at ${expected.ends.join(' and ')} and strands nothing on the way`, () => {
      const flow = flowShape({ ...drawing, ...inside })
      expect(flow.sources.map(called)).toEqual(expected.starts)
      expect(flow.sinks.map(called)).toEqual(expected.ends)
      const ends = new Set(flow.sinks.map((node) => node.id))
      for (const reached of flow.reachable) {
        if (!ends.has(reached)) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
      }
      expect(flow.reachable.size).toBe(expected.boxes.length)
    })
  })
}
