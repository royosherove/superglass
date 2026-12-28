// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands } from '../../commands/registry'
import { createDocument } from '../../model/defaults'
import { trailOf } from '../../model/diagrams'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { DiagramBreadcrumb } from './DiagramBreadcrumb'
import { DocumentTitle } from './DocumentTitle'

/**
 * The breadcrumb wired to the real document store, in a DOM without layout. Where it sits on the stage and how
 * it looks are checked against the running app; this covers what it shows and what pressing its parts does.
 */

let host: HTMLDivElement
let root: Root
const originalMatchMedia = window.matchMedia

const doc = () => useDoc.getState().doc
const bar = () => document.querySelector<HTMLElement>('[data-testid="diagram-breadcrumb"]')
const names = () => [...document.querySelectorAll('.chrome-crumbs__crumb')].map((el) => el.textContent)
const crumb = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('.chrome-crumbs__crumb')].find((el) => el.textContent === name)!
const backButton = () => document.querySelector<HTMLButtonElement>('.chrome-crumbs__back')!
const field = (label = 'Name of this diagram') => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)

/** Adds a shape to the open diagram, gives it a diagram of that name and opens it. */
function explode(name: string): void {
  act(() => {
    const store = useDoc.getState()
    const nodeId = store.addNode({ kind: 'box', layerId: store.doc.layers[0].id, label: name })
    useDoc.getState().createSubDiagram(nodeId, name)
    useDoc.getState().enterDiagram(nodeId)
  })
}

function click(el: HTMLElement): void {
  act(() => el.click())
}

/** Types into a controlled input the way React expects to hear about it. */
function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function press(el: HTMLElement, key: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

/** Lets a collapse (which waits for React between its steps) run to the end. */
async function settle(depth: number): Promise<void> {
  await act(async () => {
    await vi.waitFor(() => {
      expect(trailOf(doc())).toHaveLength(depth)
      expect(useUI.getState().diagramTransition).toBeNull()
    })
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // Without motion the transitions swap the diagrams at once, which is all these tests care about.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as typeof window.matchMedia
  useDoc.getState().setDocument(createDocument('Shop'))
  useUI.setState({ showUI: true, exporting: false, diagramTransition: null, toasts: [], renamingDiagram: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<DiagramBreadcrumb />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  window.matchMedia = originalMatchMedia
})

describe('DiagramBreadcrumb', () => {
  it('is not there while the root diagram is open', () => {
    expect(bar()).toBeNull()
  })

  it('shows the way from the root diagram to the open one, the open one marked as where you are', () => {
    explode('Checkout')
    explode('Payment')
    expect(bar()?.getAttribute('role')).toBe('toolbar')
    expect(names()).toEqual(['Shop', 'Checkout', 'Payment'])
    expect(crumb('Payment').getAttribute('aria-current')).toBe('location')
    expect(crumb('Checkout').getAttribute('aria-current')).toBeNull()
    expect(backButton().getAttribute('aria-label')).toBe('Back to the diagram above')
  })

  it('goes away during a capture and with the rest of the interface', () => {
    explode('Checkout')
    act(() => useUI.getState().setExporting(true))
    expect(bar()).toBeNull()
    act(() => useUI.getState().setExporting(false))
    expect(bar()).not.toBeNull()
    act(() => useUI.getState().setShowUI(false))
    expect(bar()).toBeNull()
  })

  it('goes back one level with the back button, on its own while the command is missing', async () => {
    explode('Checkout')
    explode('Payment')
    click(backButton())
    await settle(1)
    expect(names()).toEqual(['Shop', 'Checkout'])
  })

  it('collapses back to whichever diagram on the way is pressed', async () => {
    explode('Checkout')
    explode('Payment')
    explode('Card')
    click(crumb('Checkout'))
    await settle(1)
    expect(names()).toEqual(['Shop', 'Checkout'])
    click(crumb('Shop'))
    await settle(0)
    expect(bar()).toBeNull()
    expect(doc().openDiagramId ?? null).toBeNull()
  })

  it('folds the middle of a deep trail behind one button', () => {
    for (const name of ['A', 'B', 'C', 'D', 'E']) explode(name)
    expect(names()).toEqual(['Shop', 'D', 'E'])
    expect(document.querySelector('button[aria-label="Diagrams in between"]')).not.toBeNull()
  })

  it('renames the open diagram in place: Enter keeps the new name, as one undo step', () => {
    explode('Checkout')
    click(crumb('Checkout'))
    const input = field()!
    expect(input.value).toBe('Checkout')
    expect(document.activeElement).toBe(input)
    type(input, '  Paying  ')
    press(input, 'Enter')
    expect(field()).toBeNull()
    expect(names()).toEqual(['Shop', 'Paying'])
    expect(doc().diagrams?.[doc().openDiagramId as string].name).toBe('Paying')
    act(() => useDoc.getState().undo())
    expect(names()).toEqual(['Shop', 'Checkout'])
  })

  it('puts the old name back on Esc, without the key reaching the stage (where it would close the diagram)', () => {
    explode('Checkout')
    const undoSteps = useDoc.getState().past.length
    const heard = vi.fn()
    window.addEventListener('keydown', heard)
    click(crumb('Checkout'))
    type(field()!, 'Scratch')
    press(field()!, 'Escape')
    window.removeEventListener('keydown', heard)
    expect(heard).not.toHaveBeenCalled()
    expect(field()).toBeNull()
    expect(names()).toEqual(['Shop', 'Checkout'])
    expect(useDoc.getState().past).toHaveLength(undoSteps)
  })

  it('treats an emptied field as "never mind"', () => {
    explode('Checkout')
    click(crumb('Checkout'))
    type(field()!, '   ')
    press(field()!, 'Enter')
    expect(names()).toEqual(['Shop', 'Checkout'])
  })

  describe('when the open diagram is given another name while its field is open', () => {
    const store = () => useDoc.getState()
    const givenAnother = () => act(() => store().renameSubDiagram(doc().openDiagramId as string, 'Till'))

    beforeEach(() => {
      explode('Checkout')
      click(crumb('Checkout'))
    })

    it.each([
      ['Enter', () => press(field()!, 'Enter')],
      ['a press elsewhere', () => act(() => field()!.blur())],
    ])('shows that name, whole selected, and keeps it on %s with nothing typed: no step of Undo is made', (_, leave) => {
      givenAnother()
      expect([field()!.value, field()!.selectionStart, field()!.selectionEnd]).toEqual(['Till', 0, 4])
      const steps = store().past.length
      leave()
      expect(field()).toBeNull()
      expect(names()).toEqual(['Shop', 'Till'])
      expect(store().past).toHaveLength(steps)
    })

    it('keeps that name on Esc, whatever was typed', () => {
      type(field()!, 'Half a na')
      givenAnother()
      expect(field()!.value).toBe('Half a na')
      press(field()!, 'Escape')
      expect(names()).toEqual(['Shop', 'Till'])
    })

    it('takes the first name again where a person typed it', () => {
      givenAnother()
      type(field()!, 'Checkout')
      press(field()!, 'Enter')
      expect(names()).toEqual(['Shop', 'Checkout'])
    })
  })

  it('follows a rename of the document and a rename made elsewhere', () => {
    explode('Checkout')
    act(() => useDoc.getState().renameDocument('Web shop'))
    act(() => useDoc.getState().renameSubDiagram(doc().openDiagramId as string, 'Till'))
    expect(names()).toEqual(['Web shop', 'Till'])
  })
})

describe('the name of the document in the title, given another while its field is open', () => {
  it.each([
    ['Enter', () => press(field('Diagram name')!, 'Enter')],
    ['a press elsewhere', () => act(() => field('Diagram name')!.blur())],
  ])('is shown there and kept on %s with nothing typed: no step of Undo is made', (_, leave) => {
    act(() => root.render(<DocumentTitle />))
    act(() => useUI.getState().setRenamingDocument(true))
    act(() => useDoc.getState().renameDocument('Web shop'))
    expect(field('Diagram name')!.value).toBe('Web shop')
    const steps = useDoc.getState().past.length
    leave()
    expect(field('Diagram name')).toBeNull()
    expect(doc().name).toBe('Web shop')
    expect(useDoc.getState().past).toHaveLength(steps)
  })
})

// Kept last in the file: the registry has no way to take a command out again, and the tests above rely on
// `diagram.close` not being registered (the breadcrumb then closes the diagram itself).
describe('DiagramBreadcrumb with diagram.close registered', () => {
  it('runs the command from the back button instead of closing the diagram itself', () => {
    const run = vi.fn()
    registerCommands([{ id: 'diagram.close', title: 'Back', group: 'View', keys: ['Shift+Mod+Enter'], run }])
    explode('Checkout')
    click(backButton())
    expect(run).toHaveBeenCalledTimes(1)
    expect(trailOf(doc())).toHaveLength(1)
  })

  it('greys the back button out while the command is unavailable, but not for the moment a transition takes', () => {
    registerCommands([{ id: 'diagram.close', title: 'Back', group: 'View', run: () => {}, enabled: () => false }])
    explode('Checkout')
    expect(backButton().disabled).toBe(true)
    act(() => useUI.getState().setDiagramTransition('entering'))
    expect(backButton().disabled).toBe(false)
    act(() => useUI.getState().setDiagramTransition(null))
    expect(backButton().disabled).toBe(true)
  })
})
