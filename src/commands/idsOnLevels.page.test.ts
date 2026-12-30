import { beforeEach, describe, expect, it } from 'vitest'
import { standsOnStage } from '../flags/flagRules'
import { whatChanged } from '../flags/whatChanged'
import { flattenToRoot } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { levelsDrawing } from '../testing/idsOnLevels'
import { standsOn } from '../visited/history'
import { diagramAt } from '../visited/standing'
import { buildFragment, planPaste, retargetFragment } from './fragment'

/** What a page keeps of a drawing whose levels give their shapes the same ids: the flags, the places visited, a copy and an edit. */
beforeEach(() => {
  useDoc.getState().setDocument(levelsDrawing('alike'))
  useUI.getState().clearSelection()
})

const doc = (): ArchDocument => useDoc.getState().doc
const enter = (id: ID): void => expect(useDoc.getState().enterDiagram(id)).toBe(true)
const labels = (content: DiagramContent): string[] => Object.values(content.nodes).map((node) => node.label)

describe('a drawing that wears one id on three levels, on the page', () => {
  it('changes the shape of the open level alone', () => {
    const [root, , innermost] = [labels(doc()), labels(doc().diagrams!.g1), labels(doc().diagrams!.g2)]
    enter('n2')
    useDoc.getState().updateNodes(['n1'], { label: 'Desk inside' })
    const whole = flattenToRoot(doc())
    expect([labels(whole), labels(whole.diagrams!.g2)]).toEqual([root, innermost])
    expect(whole.diagrams!.g1.nodes.n1.label).toBe('Desk inside')
  })

  it('flags the shape of the level that changed, and says it is inside where another is open', () => {
    const before = doc()
    const after = structuredClone(before)
    after.diagrams!.g1.nodes.n1.label = 'Desk inside'
    const [changed, ...more] = whatChanged(before, after)
    expect([changed.id, changed.way, more]).toEqual(['n1', ['n2'], []])
    expect(standsOnStage(changed, after)).toBe('inside')
    enter('n2')
    expect(standsOnStage(changed, doc())).toBe('here')
    enter('n2')
    expect(standsOnStage(changed, doc())).toBe('elsewhere')
  })

  it('takes a place that was visited by the way to its diagram', () => {
    const place = { drawing: 'd_shop', way: ['n2'], nodeIds: ['n1'], edgeIds: [], said: 'Intake' }
    const at = (way: ID[]): boolean => standsOn(place, { drawing: 'd_shop', way, nodeIds: ['n1'], edgeIds: [] }, () => true)
    expect([at([]), at(['n2']), at(['n2', 'n2'])]).toEqual([false, true, false])
    expect([[], ['n2'], ['n2', 'n2']].map((way) => diagramAt(doc(), way)!.content.nodes.n1.label)).toEqual(['Front desk', 'Intake', 'Take apart'])
  })

  it('copies the shape of the open level with its own diagram, and gives the copy an id that stands nowhere in that level', () => {
    enter('n2')
    const copied = buildFragment(doc(), ['n2'], doc().layers[0].id)!
    expect(copied.nodes.map((node) => node.label)).toEqual(['Repair'])
    const plan = planPaste(copied, doc(), doc().layers[0].id)
    expect(plan.diagrams).toEqual([])
    expect(retargetFragment(copied, doc(), doc().layers[0].id).nodes.map((node) => node.label)).toEqual(['Repair'])
  })
})
