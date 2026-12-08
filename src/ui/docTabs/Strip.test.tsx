// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { MAX_TABS } from '../../docTabs/tabs'
import { KEPT, STRIP_NAME, TITLE, WHY_NOT } from '../../docTabs/words'
import { shutdownPersistence } from '../../persistence'
import { removeRecent } from '../../persistence/recent'
import { diagram, edit } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { docTabCommands, TABS } from './commands'
import { DocTabs } from './Strip'
import { freshPage, open, openChanged, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const ids = docTabCommands().map((command) => command.id)

const strip = () => host.querySelector('.doc-tabs')
const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const crosses = () => [...host.querySelectorAll<HTMLButtonElement>('.doc-tabs__close')]
const plus = () => host.querySelector<HTMLButtonElement>('.doc-tabs__new')
const names = () => tabs().map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`)
const marks = () => tabs().map((tab) => tab.querySelector('.doc-tabs__dot')?.getAttribute('data-mark') ?? 'none')
/** A press of the pointer as the browser sends it: down, then the click, unless the press was refused. */
function pressOn(target: Element): { tookFocus: boolean } {
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
  target.dispatchEvent(down)
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return { tookFocus: !down.defaultPrevented }
}
const key = (target: Element, name: string, repeat = false) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, repeat, bubbles: true, cancelable: true }))
/** Where each tab's diagram is kept, as a screen reader is given it: the second line of the tab's tooltip. */
const keptWhere = () => tabs().map((tab) => tab.getAttribute('aria-description'))
/** A person's act and the switch it asks for, drawn. */
const doing = async (what: () => void) => {
  await act(async () => {
    what()
    await settled()
    await settled()
  })
}

beforeEach(() => {
  freshPage()
  registerCommands(splitDefs(docTabCommands()))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<DocTabs />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands(ids)
  shutdownPersistence()
})

describe('the strip of open diagrams', () => {
  it('stands with one diagram open too: its one tab, in front, and “+”', async () => {
    await doing(() => void open(diagram('Plan')))
    expect(names()).toEqual(['Plan*'])
    expect(plus()?.getAttribute('aria-label')).toBe(TITLE.new)
  })

  it('gives the only tab no cross: the last tab never closes', async () => {
    await doing(() => void open(diagram('Plan')))
    expect(crosses()).toEqual([])
  })

  it('is a list of tabs named “Open diagrams”, one for each open diagram, the tab in front marked', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    expect(strip()?.getAttribute('aria-label')).toBe(STRIP_NAME)
    expect(strip()?.getAttribute('role')).toBe('tablist')
    expect(names()).toEqual(['Mine', 'Example*'])
  })

  it('keeps the tab that is left when the other closes, without its cross', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    await doing(() => void pressOn(crosses()[1]))
    expect(names()).toEqual(['Mine*'])
    expect(crosses()).toEqual([])
  })

  it('marks a diagram with changes that are not saved by a dot, and one kept in the page’s memory alone by the warning dot', async () => {
    let mine = ''
    await doing(() => {
      mine = openChanged('Mine').id
      open(diagram('Example'))
    })
    expect(marks()).toEqual(['changes', 'none'])
    await doing(() => removeRecent(mine))
    expect(marks()).toEqual(['pageOnly', 'none'])
    await doing(() => void edit())
    expect(marks()).toEqual(['pageOnly', 'changes'])
  })

  it('gives a diagram with nothing drawn no dot and no word of keeping, in front as behind: a name and a layer are not kept', async () => {
    await doing(() => {
      openChanged('Mine')
      runCommand(TABS.new)
    })
    await doing(() => {
      useDoc.getState().renameDocument('Layers only')
      useDoc.getState().addLayer()
    })
    expect(useDoc.getState().dirty).toBe(true)
    expect(names()).toEqual(['Mine', 'Layers only*'])
    expect(marks()).toEqual(['changes', 'none'])
    expect(keptWhere()).toEqual([KEPT.onList, KEPT.noChanges])
    await doing(() => void pressOn(tabs()[0]))
    expect(marks()).toEqual(['changes', 'none'])
    expect(keptWhere()).toEqual([KEPT.inFront, KEPT.noChanges])
  })

  it('gives such a diagram the dot with its first shape', async () => {
    await doing(() => {
      openChanged('Mine')
      runCommand(TABS.new)
    })
    expect(marks()).toEqual(['changes', 'none'])
    await doing(() => void edit())
    expect(marks()).toEqual(['changes', 'changes'])
    expect(keptWhere()).toEqual([KEPT.onList, KEPT.inFront])
  })

  it('numbers tabs of one name, on the strip alone', async () => {
    await doing(() => {
      open(diagram('Plan'))
      edit()
      open(diagram('Plan'))
    })
    expect(names()).toEqual(['Plan', 'Plan 2*'])
    expect(useDoc.getState().doc.name).toBe('Plan')
  })

  it('goes to a tab at a press that never takes the keyboard from the stage', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    let pressed = { tookFocus: true }
    await doing(() => {
      pressed = pressOn(tabs()[0])
    })
    expect(names()).toEqual(['Mine*', 'Example'])
    expect(pressed.tookFocus).toBe(false)
    expect(pressOn(crosses()[1]).tookFocus).toBe(false)
    expect(plus() && pressOn(plus() as Element).tookFocus).toBe(false)
  })

  it('is one Tab stop: the tab in front; the crosses and “+” are reached by the arrows and the pointer', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    const stops = [...host.querySelectorAll<HTMLElement>('button')].filter((button) => button.tabIndex === 0)
    expect(stops).toEqual([tabs()[1]])
  })

  it('moves by Left and Right, showing the tab it moves to, and reaches “+” after the last', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    tabs()[1].focus()
    await doing(() => void key(tabs()[1], 'ArrowLeft'))
    expect(names()).toEqual(['Mine*', 'Example'])
    expect(document.activeElement).toBe(tabs()[0])
    await doing(() => void key(tabs()[0], 'ArrowRight'))
    await doing(() => void key(tabs()[1], 'ArrowRight'))
    expect(document.activeElement).toBe(plus())
    expect(names()).toEqual(['Mine', 'Example*'])
  })

  it('closes the tab the keyboard is on with Delete, and the keyboard goes to the tab in front', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
      edit()
      open(diagram('Third'))
    })
    tabs()[2].focus()
    await doing(() => void key(tabs()[2], 'Delete'))
    expect(names()).toEqual(['Mine', 'Example*'])
    expect(document.activeElement).toBe(tabs()[1])
  })

  it('closes one tab at one press of Delete: what the keyboard repeats of a key that is held closes no second', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
      edit()
      open(diagram('Third'))
    })
    tabs()[2].focus()
    await doing(() => void key(tabs()[2], 'Delete'))
    await doing(() => void key(tabs()[1], 'Delete', true))
    expect(names()).toEqual(['Mine', 'Example*'])
  })

  it('keeps the same hand’s next Delete from the stage once Delete has closed the last tab but one', async () => {
    const stageHeard: string[] = []
    const hear = (event: KeyboardEvent) => stageHeard.push(`${event.key}${event.repeat ? ' held' : ''}`)
    window.addEventListener('keydown', hear)
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    tabs()[1].focus()
    await doing(() => void key(tabs()[1], 'Delete'))
    expect(names()).toEqual(['Mine*'])
    stageHeard.length = 0
    key(document.body, 'Delete', true)
    key(document.body, 'Delete')
    expect(stageHeard).toEqual([])
    // Any other key is a person's own, and so is the Delete after it.
    key(document.body, 'ArrowLeft')
    key(document.body, 'Delete')
    expect(stageHeard).toEqual(['ArrowLeft', 'Delete'])
    window.removeEventListener('keydown', hear)
  })

  it('closes a tab at a middle click', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    await doing(() => void tabs()[0].dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 })))
    expect(tabNames()).toEqual(['Example*'])
  })

  it('has “+” after the last tab, which makes a tab, and is greyed and says why at a press when no more can be made', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    expect(plus()?.getAttribute('aria-label')).toBe(TITLE.new)
    await doing(() => void pressOn(plus() as Element))
    expect(names()).toEqual(['Mine', 'Example', 'Untitled diagram*'])
    for (let made = 3; made < MAX_TABS; made++) await doing(() => void pressOn(plus() as Element))
    expect(tabs()).toHaveLength(MAX_TABS)
    expect(plus()?.getAttribute('aria-disabled')).toBe('true')
    await doing(() => void pressOn(plus() as Element))
    expect(tabs()).toHaveLength(MAX_TABS)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([`${WHY_NOT.full}.`])
  })

  it('names each cross by the diagram it closes', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    expect(crosses().map((cross) => cross.getAttribute('aria-label'))).toEqual(['Close “Mine”', 'Close “Example”'])
  })
})
