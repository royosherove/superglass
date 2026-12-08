// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { useDoc } from '../../store/docStore'
import { useSelectedNodes } from '../../store/selectors'
import { toMenuItems } from '../chrome/menuItems'
import { registryLookup, resolveMenu } from '../chrome/menuModel'
import type { MenuContext } from '../chrome/menuModel'
import { menusFor } from '../chrome/menuSpec'
import { DiagramInside } from '../inspector/DiagramInside'
import { MoreMenu } from '../inspector/toolbar/parts'
import { Toolbar } from '../kit'
import { forgetWraps, wrapShapes } from './commands'
import { REASON, UNWRAP_REASON } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * Where "Unwrap this shape" is offered beside the selected shape, with the commands registered as the app has
 * them: the floating bar's "More actions" and the panel's section "Diagram inside". (The inspector's own tests
 * render both with no command registered and pin them as they were before the command.)
 */

function Offers() {
  const nodes = useSelectedNodes()
  if (nodes.length !== 1) return null
  return (
    <>
      <Toolbar aria-label="Selection">
        <MoreMenu node={nodes[0]} away="top" />
      </Toolbar>
      <section data-panel="">
        <DiagramInside node={nodes[0]} />
      </section>
    </>
  )
}

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {}
  registerAllCommands()
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  forgetWraps()
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Offers />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

/** Wraps Client and Route of the test drawing as a Step called "Checks": the new shape is the selection. */
function wrapped(): string {
  let id: string | null = null
  act(() => {
    id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' })
  })
  return id as unknown as string
}

const more = () => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label') === 'More actions')!
const rows = (): HTMLElement[] => {
  act(() => more().click())
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
}
const panelButton = () => [...host.querySelectorAll<HTMLButtonElement>('[data-panel] button')].find((b) => b.textContent?.trim().startsWith('Unwrap'))

describe('where Unwrap is offered beside the selected shape, with the commands registered', () => {
  it('lists it in the bar’s "More actions" above "Remove the diagram inside", with its chord, and unwraps on a press', () => {
    const id = wrapped()
    // "Put in…" (src/ui/putIn) leads the menu in AI factory; the Wrap's two rows follow it.
    const [putIn, ...items] = rows()
    expect(putIn.textContent).toContain('Put in…')
    expect(items.map((item) => item.querySelector('.k-menu__label')?.textContent ?? item.textContent?.trim())).toHaveLength(2)
    expect(items[0].textContent).toContain('Unwrap this shape')
    expect(items[0].getAttribute('aria-keyshortcuts') ?? '').toMatch(/Shift\+G|G/)
    expect(items[0].getAttribute('aria-disabled')).toBeNull()
    expect(items[1].textContent).toContain('Remove the diagram inside')
    const before = useDoc.getState().past.length
    act(() => items[0].click())
    expect(doc().nodes[id]).toBeUndefined()
    expect(Object.keys(doc().nodes)).toEqual(expect.arrayContaining(['a', 'b']))
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    expect(useDoc.getState().past.length).toBe(before + 1)
    expect(toasts().at(-1)).toMatch(/^Unwrapped “Checks”: 2 shapes are back on this diagram\./)
  })

  it('has a button "Unwrap" in the panel’s section, with its chord, and unwraps on a press', () => {
    const id = wrapped()
    const button = panelButton()
    expect(button).toBeDefined()
    expect(button!.disabled).toBe(false)
    expect(button!.textContent).toMatch(/G/)
    act(() => button!.click())
    expect(doc().nodes[id]).toBeUndefined()
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
  })

  it('greys both where the diagram inside has nothing in it, and offers neither for a shape with no diagram inside', () => {
    // A diagram inside with no shape: there is nothing to come out.
    select(['c'])
    act(() => void useDoc.getState().createSubDiagram('c'))
    select(['c'])
    expect(doc().nodes.c.explodesTo).toBeDefined()
    const items = rows()
    const unwrap = items.find((item) => item.textContent?.includes('Unwrap this shape'))
    expect(unwrap?.getAttribute('aria-disabled')).toBe('true')
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(panelButton()?.disabled).toBe(true)
    // No diagram inside: the menu and the section are what they were before the command.
    select(['m'])
    expect(rows().some((item) => item.textContent?.includes('Unwrap'))).toBe(false)
    expect(panelButton()).toBeUndefined()
  })
})

describe('View > Diagram inside, as the menu bar makes it', () => {
  interface Row {
    label?: string
    disabled?: boolean
    description?: string
    title?: string
    submenu?: Row[]
  }
  /** The rows of the submenu for the stores as they stand, in one of the two interfaces. */
  function inside(appMode: 'factory' | 'basic'): Row[] {
    const state = ui()
    const view = menusFor(appMode).find((spec) => spec.id === 'view')!
    const ctx: MenuContext = {
      lookup: registryLookup,
      doc: doc(),
      viewMode: state.viewMode,
      recent: [],
      factory: { appMode, view: state.factoryView, lens: state.lens[state.factoryView], dockOpen: state.dock[state.factoryView].open, presenting: state.presenting },
    }
    const items = toMenuItems(resolveMenu(view.entries, ctx), view.id, () => {}, { reasons: view.saysWhy }) as Row[]
    return items.find((item) => item.label === 'Diagram inside')?.submenu ?? []
  }
  const row = (rows: Row[], label: string): Row => rows.find((one) => one.label === label)!
  const reason = (one: Row): string | undefined => one.description ?? one.title

  it('says under a greyed row why its command cannot run, in AI factory and in Basic: the Unwrap’s and the wrap’s among them', () => {
    select([])
    for (const appMode of ['factory', 'basic'] as const) {
      const rows = inside(appMode)
      expect(row(rows, 'Unwrap this shape').disabled, appMode).toBe(true)
      expect(reason(row(rows, 'Unwrap this shape')), appMode).toBe(UNWRAP_REASON)
      expect(row(rows, 'Wrap the selection in a new shape').disabled, appMode).toBe(true)
      expect(reason(row(rows, 'Wrap the selection in a new shape')), appMode).toBe(REASON)
    }
    // Two shapes, and a shape with no diagram inside: greyed, with the same reason.
    select(['a', 'b'])
    expect(reason(row(inside('factory'), 'Unwrap this shape'))).toBe(UNWRAP_REASON)
    select(['m'])
    expect(reason(row(inside('basic'), 'Unwrap this shape'))).toBe(UNWRAP_REASON)
  })

  it('says nothing under the row where the command can run', () => {
    wrapped()
    for (const appMode of ['factory', 'basic'] as const) {
      const unwrap = row(inside(appMode), 'Unwrap this shape')
      expect([unwrap.disabled, reason(unwrap)], appMode).toEqual([false, undefined])
    }
  })
})
