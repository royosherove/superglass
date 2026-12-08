// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { gapsDoc } from '../../factory/advice/testkit'
import { createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ONE_COLOUR } from '../../workMark/words'
import { ShapeRunSections } from '../factory/build/panel/ShapeRunSections'
import { choose, mount, prepare, unmountAll } from '../factory/build/panel/testkit'
import { registerInspectorSections } from '../factory/slots'
import { RunSections } from '../inspector/RunSections'
import { MARK_ROW } from './MarkRow'

/**
 * Where the row "What leaves here looks like" stands in AI factory: among the Build view's rows of "In a run",
 * after the rows that lead and before "More". The rows that lead are set on every shape while a factory is
 * built and stay where the hand knows them; a mark is set on a few. The panel's own frame of "In a run" with
 * the Build view's rows in it, on that view's drawing for tests (a factory with gaps).
 */

let host: HTMLElement
let takeBack: () => void

const show = (...nodeIds: string[]) => {
  host = mount(<RunSections nodeIds={nodeIds} edgeIds={[]} />)
}
const markRows = () => [...host.querySelectorAll<HTMLElement>(`.${MARK_ROW}`)]
const marked = (id: string) => useDoc.getState().doc.nodes[id].mark

/** What stands among the Build view's rows, top to bottom: a row that leads, the mark's row, "More". */
function standing(): string[] {
  const rows = host.querySelectorAll<HTMLElement>(`[data-build-run] :is(.bf-row, .${MARK_ROW}, [data-build-fold="shape-more"])`)
  return [...rows].flatMap((el) => {
    if (el.matches(`.${MARK_ROW}`)) return 'the mark'
    if (el.matches('[data-build-fold]')) return 'More'
    // A row behind "More" is no row that leads.
    return el.closest('[data-build-fold]') ? [] : 'a row that leads'
  })
}

beforeEach(() => {
  prepare()
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] } })
  const doc = gapsDoc()
  doc.nodes.memo = createNode({ id: 'memo', kind: 'note', layerId: doc.nodes.coder.layerId, x: 0, z: 400, label: 'Remember' })
  useDoc.getState().setDocument(doc)
  takeBack = registerInspectorSections({ Shape: ShapeRunSections })
})

afterEach(() => {
  unmountAll()
  takeBack()
})

describe('the row "What leaves here looks like" in "In a run"', () => {
  it('stands once, after the rows that lead and before "More"', () => {
    show('coder')
    const leading = standing().filter((part) => part === 'a row that leads')
    expect(leading.length).toBeGreaterThan(0)
    expect(standing()).toEqual([...leading, 'the mark', 'More'])
    expect(markRows()).toHaveLength(1)
  })

  it('marks every selected shape', () => {
    show('coder', 'pr')
    choose(markRows()[0].querySelector('.k-select')!, ONE_COLOUR)
    expect(marked('coder')).toBeDefined()
    expect(marked('pr')).toEqual(marked('coder'))
  })

  it('marks the selected shapes that take part in a run, as the rows around it do: one that takes no part stays as it is', () => {
    show('coder', 'memo')
    choose(markRows()[0].querySelector('.k-select')!, ONE_COLOUR)
    expect(marked('coder')).toBeDefined()
    expect(marked('memo')).toBeUndefined()
  })

  it('is not shown for a budget, and marks no budget among several shapes: no work passes through one', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.money = createNode({ id: 'money', concept: 'budget', layerId: draft.nodes.coder.layerId, x: 300, z: 400, label: 'Budget' })
    })
    show('money')
    expect(markRows()).toEqual([])
    unmountAll()
    show('coder', 'money')
    choose(markRows()[0].querySelector('.k-select')!, ONE_COLOUR)
    expect(marked('coder')).toBeDefined()
    expect(marked('money')).toBeUndefined()
  })

  it('is not shown for a shape that takes no part in a run: nothing leaves it', () => {
    show('memo')
    expect(host.textContent).toContain('Takes no part in a run.')
    expect(markRows()).toEqual([])
  })
})
