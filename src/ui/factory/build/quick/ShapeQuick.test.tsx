// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gapsDoc } from '../../../../factory/advice/testkit'
import { createNode } from '../../../../model/defaults'
import type { ArchDocument, NodeFactory } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Toolbar, ToolbarGroup } from '../../../kit'
import { doerTitle } from '../commands'
import { resetFolds } from '../panel/fieldParts'
import { ShapeRunSections } from '../panel/ShapeRunSections'
import { choose, click, enter, entries, mount, prepare, undoSteps, unmountAll } from '../panel/testkit'
import { ShapeQuick } from './ShapeQuick'

/**
 * The floating toolbar's controls for shapes (docs/design/ai-factory-build.md, 3.5): which ones each kind of
 * shape gets, and that they are the fields of "In a run" a second time, on the same document.
 */

/** The factory with gaps, and a person, an inbox and a note beside it. */
function sample(): ArchDocument {
  const doc = gapsDoc()
  const { layerId } = doc.nodes.chat
  const theme = doc.settings.shapeTheme
  doc.nodes.reviewer = createNode({ id: 'reviewer', concept: 'reviewer', layerId, theme, x: 0, z: 600 })
  doc.nodes.inbox = createNode({ id: 'inbox', concept: 'inbox', layerId, theme, x: 300, z: 600 })
  doc.nodes.memo = createNode({ id: 'memo', kind: 'note', layerId, x: 600, z: 600, label: 'Remember' })
  return doc
}

let host: HTMLElement
const show = (...nodeIds: string[]) => {
  // As the selection toolbar mounts it: in a group of the bar's own, named "In a run".
  host = mount(
    <Toolbar aria-label="Selection">
      <ToolbarGroup aria-label="In a run">
        <ShapeQuick nodeIds={nodeIds} opens="above" />
      </ToolbarGroup>
    </Toolbar>,
  )
}
const group = () => host.querySelector<HTMLElement>('.bf-quick')
const stored = (id: string): Partial<NodeFactory> | undefined => useDoc.getState().doc.nodes[id].factory
/** What the group holds, left to right: the name of each control. */
const controls = () =>
  [...group()!.querySelectorAll<HTMLElement>('[role="radiogroup"], input, .k-select')].map((el) => el.getAttribute('aria-label'))
const words = () => [...group()!.querySelectorAll('.bf-quick__label')].map((el) => el.textContent)
const named = (label: string) => group()!.querySelector<HTMLElement>(`[aria-label="${label}"]`)!
const ink = (label: string) => named(label).closest('.bf-ink')!.classList.contains('is-own')
const doer = () => group()!.querySelector('[role="radio"][aria-checked="true"]')?.textContent ?? null

beforeEach(() => {
  prepare()
  resetFolds()
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] } })
  useDoc.getState().setDocument(sample())
})
afterEach(unmountAll)

describe('which controls a shape gets', () => {
  it('a shape worked by an agent, code or a person: who does it, how many at once, how long', () => {
    show('coder')
    // The bar draws the group and names it: what stands in it is controls, and no group of their own.
    expect(host.querySelectorAll('[role="group"]')).toHaveLength(1)
    expect(controls()).toEqual(['Done by', 'At once', 'Takes'])
    expect([...named('Done by').querySelectorAll('[role="radio"]')].map((el) => el.textContent)).toEqual(['Agent', 'Code', 'Person'])
    expect(doer()).toBe('Agent')
    expect(group()!.querySelector('.bf-prefix')?.textContent).toBe('×')
    expect((named('At once') as HTMLInputElement).value).toBe('1')
    expect(named('Takes').textContent).toContain('10 min')
    unmountAll()
    show('reviewer')
    expect(doer()).toBe('Person')
    expect(named('Takes').textContent).toContain('20 min')
    unmountAll()
    show('unit')
    expect(doer()).toBe('Code')
  })

  it('says under the pointer what each of the three pictures does, in the title of its command', () => {
    vi.useFakeTimers()
    try {
      show('coder')
      /** The pointer comes to rest on a picture, or leaves it: React hears that as `pointerover` and `pointerout`. */
      const rest = (el: Element, type: 'pointerover' | 'pointerout') => {
        act(() => void el.dispatchEvent(new MouseEvent(type, { bubbles: true })))
        act(() => void vi.advanceTimersByTime(600))
      }
      const said = [...named('Done by').querySelectorAll('[role="radio"]')].map((picture) => {
        rest(picture, 'pointerover')
        const tips = [...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent)
        rest(picture, 'pointerout')
        return tips
      })
      expect(said).toEqual([[doerTitle('agent')], [doerTitle('code')], [doerTitle('person')]])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a shape that starts work: how often, and what it sends', () => {
    show('chat')
    expect(controls()).toEqual(['Every', 'Sends'])
    expect(words()).toEqual(['Every', 'Sends'])
    expect(named('Every').textContent).toContain('30 min')
    expect(entries(named('Every'))[0]).toBe('Only when asked')
    expect(named('Sends').textContent).toContain('request')
    expect(named('Sends').querySelector('.bf-kind')).not.toBeNull()
  })

  it('a waiting place: how much it holds, and for how long', () => {
    show('inbox')
    expect(controls()).toEqual(['Holds at most', 'Waits at most'])
    expect(words()).toEqual(['Holds at most', 'Waits at most'])
    expect((named('Holds at most') as HTMLInputElement).value).toBe('no limit')
    expect(named('Waits at most').textContent).toContain('for ever')
  })

  it('a system that is called: how many at once, and how long', () => {
    show('rag')
    expect(controls()).toEqual(['At once', 'Takes'])
  })

  it('a shape that takes no part: nothing', () => {
    show('memo')
    expect(group()).toBeNull()
    unmountAll()
    show('memo', 'coder')
    expect(controls()).toEqual(['Done by', 'At once', 'Takes'])
  })

  it('several shapes: what they all have, "Mixed" where they differ', () => {
    show('coder', 'reviewer')
    expect(controls()).toEqual(['Done by', 'At once', 'Takes'])
    expect(doer()).toBeNull()
    expect(named('Takes').textContent).toContain('Mixed')
    unmountAll()
    show('coder', 'chat')
    expect(group()).toBeNull()
  })
})

describe('the same fields as the panel, a second time', () => {
  it('shows a number typed here in the panel, in ink in both, as one undo step', () => {
    show('reviewer')
    const panel = mount(<ShapeRunSections nodeIds={['reviewer']} />)
    const row = () => [...panel.querySelectorAll('.bf-row')].find((each) => each.querySelector('.k-field__label')?.textContent === 'At once')!
    expect(ink('At once')).toBe(false)
    const before = undoSteps()
    enter(named('At once') as HTMLInputElement, '2')
    expect(stored('reviewer')).toEqual({ workers: 2 })
    expect(undoSteps()).toBe(before + 1)
    expect(ink('At once')).toBe(true)
    expect(ink('Takes')).toBe(false)
    expect(row().classList.contains('is-own')).toBe(true)
    expect(row().querySelector<HTMLInputElement>('.bf-row__value input')!.value).toBe('2')
    expect(row().querySelector('.bf-unit')?.textContent).toBe('people')

    // And the other way: a time typed in the panel is the one the toolbar's list shows.
    const takes = [...panel.querySelectorAll('.bf-row')].find((each) => each.querySelector('.k-field__label')?.textContent === 'Takes')!
    enter(takes.querySelector<HTMLInputElement>('.bf-row__value input')!, '7m')
    expect(named('Takes').textContent).toContain('7 min')
    expect(ink('Takes')).toBe(true)
  })

  it('picks a time from the usual ones', () => {
    show('coder')
    choose(named('Takes'), '5 min')
    expect(stored('coder')).toEqual({ takes: 300 })
    expect(named('Takes').textContent).toContain('5 min')
  })

  it('gives the work to another doer, and the numbers that were usual follow', () => {
    show('coder')
    enter(named('At once') as HTMLInputElement, '3')
    const before = undoSteps()
    click([...named('Done by').querySelectorAll('[role="radio"]')].find((el) => el.textContent === 'Person')!)
    expect(undoSteps()).toBe(before + 1)
    expect(stored('coder')).toMatchObject({ by: 'person', workers: 3, takes: 1200, hours: 'office', tokens: 0 })
    expect(doer()).toBe('Person')
    expect(ink('Done by')).toBe(true)
    expect(ink('At once')).toBe(true)
    expect(ink('Takes')).toBe(false)
  })

  it('writes to every selected shape in one undo step', () => {
    show('unit', 'evals')
    const before = undoSteps()
    enter(named('At once') as HTMLInputElement, '8')
    expect(undoSteps()).toBe(before + 1)
    expect([stored('unit'), stored('evals')]).toEqual([{ workers: 8 }, { workers: 8 }])
  })

  it('changes what a shape that starts work sends', () => {
    show('chat')
    choose(named('Sends'), 'incident')
    expect(stored('chat')).toEqual({ makes: 'incident' })
    choose(named('Every'), 'Only when asked')
    expect(stored('chat')).toEqual({ makes: 'incident', every: 0 })
  })
})

describe('where its lists open', () => {
  /** Opens a list that stands in the middle of the window (jsdom lays nothing out), and says which side it opened on. */
  const sideOf = (label: string) => {
    const trigger = host.querySelector<HTMLElement>(`[role="combobox"][aria-label="${label}"]`)!
    trigger.getBoundingClientRect = () => new DOMRect(100, 400, 120, 28)
    click(trigger)
    const side = document.querySelector<HTMLElement>('[role="listbox"]')?.dataset.side
    click(trigger)
    return side
  }
  const showOn = (opens: 'above' | 'below', id: string) => {
    host = mount(
      <Toolbar aria-label="Selection">
        <ToolbarGroup aria-label="In a run">
          <ShapeQuick nodeIds={[id]} opens={opens} />
        </ToolbarGroup>
      </Toolbar>,
    )
  }

  it('on the side the bar stands on, away from the shape, as the bar’s own menus do', () => {
    showOn('above', 'coder')
    expect(sideOf('Takes')).toBe('top')
    unmountAll()
    showOn('above', 'chat')
    expect(sideOf('Every')).toBe('top')
    expect(sideOf('Sends')).toBe('top')
    unmountAll()
    showOn('below', 'coder')
    expect(sideOf('Takes')).toBe('bottom')
    unmountAll()
    showOn('below', 'chat')
    expect(sideOf('Sends')).toBe('bottom')
  })
})
