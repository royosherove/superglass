import { describe, expect, it } from 'vitest'
import type { NodeItem } from '../../../model/types'
import { fill } from '../../palette'
import { c4Model } from '../c4Model'
import { THEMES } from './messagesAndTables.testkit'

/** Every shape of the model of the bike share that is no shape of a pack: of the main diagram and of each diagram inside. */
const withoutConcept = (theme: string): NodeItem[] => {
  const drawing = c4Model(theme)
  return [drawing, ...Object.values(drawing.diagrams ?? {})].flatMap((sheet) => Object.values(sheet.nodes)).filter((node) => !node.concept)
}

describe.each(THEMES)('a thing under the C4 boxes of the bike share, in the %s theme', (theme) => {
  it('is a plain white box with no picture, 200 by 80: its name on the first line, and on the second what it is in square brackets: a message, a table, a class, a record, an enum or an interface', () => {
    for (const node of withoutConcept(theme)) {
      expect([node.kind, node.style.fill, node.size.width, node.size.depth, node.art], node.label).toEqual(['box', fill('white'), 200, 80, undefined])
      const [first, second, ...more] = node.label.split('\n')
      expect(first, node.label).toMatch(/^[A-Z][A-Za-z' ]+$/)
      expect(second, node.label).toMatch(/^\[(Message|Table|Class|Record|Enum|Interface)\]$/)
      expect(more, node.label).toEqual([])
    }
  })
})
