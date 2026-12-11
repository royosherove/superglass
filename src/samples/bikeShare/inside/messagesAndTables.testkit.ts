import { CLASSIC_THEME, shapeThemes } from '../../../art/registry'
import { explanationOf, wordsOf } from '../../../model/explanation'
import type { ArchDocument, DiagramContent, NodeItem } from '../../../model/types'
import { registerTestThemes } from '../../testThemes'
import { c4Model } from '../c4Model'

/**
 * For the tests of the messages on the queue and of the tables of the database: one diagram inside the model
 * of the bike share, read as a row says it.
 */

registerTestThemes()

/** The shape themes every example is checked in: the classic shapes, the two made up for the tests and every built-in theme. */
export const THEMES = [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]

/** The model of the bike share with one of its diagrams inside, by the key of that diagram's row in the list. */
export function inside(key: string, theme: string = CLASSIC_THEME): { drawing: ArchDocument; diagram: DiagramContent & { name: string } } {
  const drawing = c4Model(theme)
  const diagram = drawing.diagrams?.[`g_${key}`]
  if (!diagram) throw new Error(`the model of the bike share has no diagram "${key}" inside`)
  return { drawing, diagram }
}

/** The first line of a shape's name: what the thing is called. */
export const called = (node: NodeItem): string => node.label.split('\n')[0]

/** A diagram's shapes as a row says them: the two lines of each, the C4 shape it is drawn with or none, and where it stands. */
export const boxes = (diagram: DiagramContent): unknown[][] =>
  Object.values(diagram.nodes).map((node) => [node.label.replace('\n', ' / '), node.concept ?? 'no concept', [node.position.x, node.position.z]])

/** A diagram's lines as a row says them: from, to, the words on the line, and the sides it leaves and arrives by. */
export const lines = (diagram: DiagramContent): string[][] =>
  Object.values(diagram.edges).map((edge) => [called(diagram.nodes[edge.source.nodeId]), called(diagram.nodes[edge.target.nodeId]), edge.label ?? '', `${edge.source.side} -> ${edge.target.side}`])

/** What a person reads who asks about a shape, or nothing where the shape says nothing. */
export const said = (drawing: ArchDocument, node: NodeItem): string => wordsOf(explanationOf(drawing, node.explainedBy)?.blocks ?? [])

/** The shape of the containers that a row names, by its name. */
export function container(drawing: ArchDocument, name: string): NodeItem {
  const found = Object.values(drawing.diagrams?.g_containers.nodes ?? {}).find((node) => called(node) === name)
  if (!found) throw new Error(`the bike share has no container "${name}"`)
  return found
}
