// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handsSpaceOn, isWidget } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { HOLD_MS, HOLD_SLOP } from '../../scene/stage/sheets/hold'
import type { ArchDocument } from '../../model/types'
import { putHomeLoop } from '../../model/homeLoop'
import { colourShown, loopsShown, showAll } from '../../sim/shownAlone'
import { useSim } from '../../sim/simStore'
import { twoAbove } from '../../sim/insideKit'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { AUTO_ON_DARK } from '../../workMark/auto'
import { FLOW_MARKS, LOOPS_LINE, OUTSIDE_THIS_DIAGRAM, SHOW_ALL, SHOW_FEWER, showOnlyLoopsTip, showOnlyTip } from '../../workMark/words'
import { FlowBar } from '../FlowBar'
import { setMark } from './edits'
import { FlowMarks } from './FlowMarks'
import { pressMeans } from './linePress'
import { keepListWhole } from './wholeList'

/** How often the list made its lines, the loops were reckoned and a graph of the flow was built. */
const counted = vi.hoisted(() => ({ lines: 0, loops: 0, graphs: 0 }))
vi.mock('../../sim/flowLines', async (original) => {
  const real = await original<typeof import('../../sim/flowLines')>()
  return { ...real, flowLines: (...of: Parameters<typeof real.flowLines>) => (counted.lines++, real.flowLines(...of)) }
})
vi.mock('../../sim/loopsPlay', async (original) => {
  const real = await original<typeof import('../../sim/loopsPlay')>()
  return { ...real, whyNoLoopTravels: () => (counted.loops++, real.whyNoLoopTravels()) }
})
vi.mock('../../sim/topology', async (original) => {
  const real = await original<typeof import('../../sim/topology')>()
  return { ...real, buildTopology: (...of: Parameters<typeof real.buildTopology>) => (counted.graphs++, real.buildTopology(...of)) }
})

/** Basic's block of marks, in the data flow's bar as the stage mounts it, wired to the real stores. */

let host: HTMLDivElement
let root: Root

const bar = () => host.querySelector<HTMLElement>('.flowbar')!
const block = () => host.querySelector<HTMLElement>('[data-testid="flow-marks"]')

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = createDocument('Flow marks')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', label: 'Orders\nin' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', label: '' })
  useDoc.getState().setDocument(doc)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<FlowBar />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('Basic’s block of marks', () => {
  it('is not on the stage where no shape is marked: the bar holds what it always held', () => {
    expect(block()).toBeNull()
    expect(bar().children).toHaveLength(1)
    expect(bar().firstElementChild?.getAttribute('data-testid')).toBe('flow-bar')
  })

  it('says which colour is from which shape, a line for each marked shape, above the bar; and goes with the last mark', () => {
    act(() => setMark(['a'], { color: '#cc79a7' }))
    act(() => setMark(['b'], { color: '#009e73' }))
    expect(block()?.getAttribute('aria-label')).toBe(FLOW_MARKS)
    expect([...block()!.querySelectorAll('[role="listitem"]')].map((line) => line.textContent)).toEqual(['from Orders in', 'from a shape with no name'])
    expect([...block()!.querySelectorAll('svg > g:first-child')].map((tile) => tile.getAttribute('fill'))).toEqual(['#cc79a7', '#009e73'])
    expect(bar().firstElementChild).toBe(block())
    act(() => setMark(['a', 'b'], null))
    expect(block()).toBeNull()
  })
})

describe('Basic’s block of marks at rest, when shapes only move', () => {
  const said = () => [...block()!.querySelectorAll('[role="listitem"]')].map((line) => line.textContent)
  const move = (by: number) =>
    act(() =>
      useDoc.getState().apply((draft) => {
        for (const node of Object.values(draft.nodes)) node.position = { x: node.position.x + by, z: node.position.z }
      }),
    )

  it('is not made again, reckons no loop and builds no graph of the flow; a name that is typed is said at once', () => {
    act(() => setMark(['a'], { color: '#cc79a7' }))
    Object.assign(counted, { lines: 0, loops: 0, graphs: 0 })
    move(40)
    move(-15)
    expect(counted).toEqual({ lines: 0, loops: 0, graphs: 0 })
    expect(said()).toEqual(['from Orders in'])

    act(() => useDoc.getState().apply((draft) => void (draft.nodes.a.label = 'Returns')))
    expect(counted.lines).toBe(1)
    expect(said()).toEqual(['from Returns'])
    act(() => setMark(['b'], { color: '#009e73' }))
    expect(said()).toEqual(['from Returns', 'from a shape with no name'])
  })
})

describe('Basic’s block of marks, where data starts at two or more shapes', () => {
  // A new diagram has a dark canvas: the starting points get the colours of Auto's list for it, in its order.
  const AUTO = AUTO_ON_DARK.map(({ color }) => color)
  const lines = () => [...(block()?.querySelectorAll('[role="listitem"]') ?? [])].map((line) => line.textContent)
  const dots = () => [...(block()?.querySelectorAll('svg > g:first-child') ?? [])].map((tile) => tile.getAttribute('fill'))

  /** Each shape of `ids` sends to the one shape "Store". */
  function starts(ids: string[]): ArchDocument {
    return docOf(
      [...ids.map((id, row) => ({ id, kind: 'box' as const, label: `Shape ${id}`, x: 0, z: row * 200 })), { id: 's', kind: 'box', label: 'Store', x: 400, z: 0 }],
      ids.map((id) => ({ id: `${id}s`, source: id, target: 's' })),
    )
  }

  // The data flow is Basic's: in AI factory it stands down and its bar is not on the stage.
  beforeEach(() => useUI.setState({ appMode: 'basic' }))
  afterEach(() => useUI.setState({ appMode: 'factory' }))

  function showBlock(doc: ArchDocument, flowing: boolean): void {
    act(() => useDoc.getState().setDocument(doc))
    act(() => root.render(<FlowMarks flowing={flowing} />))
  }

  it('names no starting point at rest: a drawing that was opened has nothing new on its stage', () => {
    showBlock(starts(['a', 'b', 'c']), false)
    expect(block()).toBeNull()
  })

  it('says while data flows which colour is from which starting point, in the order of the document', () => {
    showBlock(starts(['a', 'b', 'c']), true)
    expect(lines()).toEqual(['from Shape a', 'from Shape b', 'from Shape c'])
    expect(dots()).toEqual(AUTO.slice(0, 3))
  })

  it('names the shapes marked by hand first, at rest too, and the starting points after them while data flows', () => {
    const doc = starts(['a', 'b', 'c'])
    doc.nodes.s.mark = { color: '#123456' }
    showBlock(doc, false)
    expect(lines()).toEqual(['from Store'])
    showBlock(doc, true)
    expect(lines()).toEqual(['from Store', 'from Shape a', 'from Shape b', 'from Shape c'])
    expect(dots()).toEqual(['#123456', ...AUTO.slice(0, 3)])
  })

  it('names six starting points and says how many more there are', () => {
    showBlock(starts(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']), true)
    expect(lines()).toEqual(['from Shape a', 'from Shape b', 'from Shape c', 'from Shape d', 'from Shape e', 'from Shape f', 'and 2 more'])
    expect(dots()).toEqual(AUTO)
  })

  it('names seven starting points on seven lines: the count would take the room of the one line it hides', () => {
    showBlock(starts(['a', 'b', 'c', 'd', 'e', 'f', 'g']), true)
    expect(lines()).toEqual(['from Shape a', 'from Shape b', 'from Shape c', 'from Shape d', 'from Shape e', 'from Shape f', 'from Shape g'])
  })

  it('is not there while data flows from one starting point alone', () => {
    showBlock(starts(['a']), true)
    expect(block()).toBeNull()
  })

  it('stands in the bar from Play until Stop', () => {
    act(() => useDoc.getState().setDocument(starts(['a', 'b'])))
    expect(block()).toBeNull()
    act(() => useSim.getState().play())
    expect(lines()).toEqual(['from Shape a', 'from Shape b'])
    act(() => useSim.getState().stop())
    expect(block()).toBeNull()
  })

  describe('while data flows, a line is a button that shows the dots of its colour alone', () => {
    const buttons = () => [...(block()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    const line = (name: string) => buttons().find((button) => button.textContent === `from ${name}`)!
    const pressed = () => buttons().filter((button) => button.getAttribute('aria-pressed') === 'true').map((button) => button.textContent)
    const grey = () => buttons().filter((button) => button.classList.contains('is-grey')).map((button) => button.textContent)
    const click = (button: HTMLElement, held: MouseEventInit = {}) => act(() => void button.dispatchEvent(new MouseEvent('click', { bubbles: true, ...held })))
    const THREE = ['from Shape a', 'from Shape b', 'from Shape c']

    afterEach(() => showAll())

    it('is a list with no button at rest; while data flows each line is a button inside its item, named as it reads, none pressed and none grey', () => {
      const doc = starts(['a', 'b'])
      doc.nodes.s.mark = { color: '#123456' }
      showBlock(doc, false)
      expect(buttons()).toEqual([])
      showBlock(doc, true)
      expect(buttons().map((button) => [button.textContent, button.parentElement?.getAttribute('role'), button.getAttribute('aria-pressed')])).toEqual([
        ['from Store', 'listitem', 'false'],
        ['from Shape a', 'listitem', 'false'],
        ['from Shape b', 'listitem', 'false'],
      ])
      expect(grey()).toEqual([])
      expect(lines()).toEqual(['from Store', 'from Shape a', 'from Shape b'])
    })

    it('a click shows that colour alone: its line is pressed, the others are grey and not pressed, and a last line "Show all" stands', () => {
      showBlock(starts(['a', 'b', 'c']), true)
      click(line('Shape b'))
      expect(pressed()).toEqual(['from Shape b'])
      expect(grey()).toEqual(['from Shape a', 'from Shape c'])
      expect(lines()).toEqual([...THREE, SHOW_ALL])
    })

    it('a click on another line moves the choice there, and a click on the only line shown shows all: "Show all" is gone', () => {
      showBlock(starts(['a', 'b', 'c']), true)
      click(line('Shape b'))
      click(line('Shape c'))
      expect(pressed()).toEqual(['from Shape c'])
      click(line('Shape c'))
      expect(pressed()).toEqual([])
      expect(grey()).toEqual([])
      expect(lines()).toEqual(THREE)
    })

    it('"Show all" shows every colour again, and where the keyboard pressed it the keyboard goes on from the first line', () => {
      showBlock(starts(['a', 'b', 'c']), true)
      click(line('Shape b'))
      const all = buttons().find((button) => button.textContent === SHOW_ALL)!
      all.focus()
      const matches = all.matches.bind(all)
      Object.defineProperty(all, 'matches', { value: (selector: string) => selector === ':focus-visible' || matches(selector) })
      click(all)
      expect(pressed()).toEqual([])
      expect(lines()).toEqual(THREE)
      expect(document.activeElement).toBe(line('Shape a'))
    })

    it('keeps the focus on the line that was pressed while "Show all" comes and goes', () => {
      showBlock(starts(['a', 'b', 'c']), true)
      line('Shape b').focus()
      click(line('Shape b'))
      expect(document.activeElement).toBe(line('Shape b'))
      click(line('Shape b'))
      expect(document.activeElement).toBe(line('Shape b'))
    })

    it('presses and greys the lines of one colour together', () => {
      const doc = starts(['a', 'b', 'c'])
      doc.nodes.a.mark = { color: '#123456' }
      doc.nodes.b.mark = { color: '#123456' }
      showBlock(doc, true)
      const marked = buttons().filter((button) => button.querySelector('svg > g:first-child')?.getAttribute('fill') === '#123456')
      expect(marked).toHaveLength(2)
      click(marked[0])
      expect(pressed()).toEqual(marked.map((button) => button.textContent))
      expect(grey()).toEqual(buttons().filter((button) => !marked.includes(button) && button.textContent !== SHOW_ALL).map((button) => button.textContent))
      expect(grey().length).toBeGreaterThan(0)
    })

    describe('the line that counts the starting points past the sixth', () => {
      const EIGHT = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
      const names = (ids: string[]) => ids.map((id) => `from Shape ${id}`)
      const fold = () => buttons().find((button) => button.hasAttribute('aria-expanded'))
      /** What the tip of the button says once the keyboard is on it: a tip comes a moment after the focus. */
      const tipOf = async (button: HTMLElement) => {
        act(() => button.blur())
        act(() => button.focus())
        await act(() => new Promise((done) => setTimeout(done, 0)))
        return document.querySelector('[role="tooltip"]')?.textContent ?? null
      }
      const fill = (button: HTMLElement) => button.querySelector('svg > g:first-child')?.getAttribute('fill')
      const isWhole = () => block()!.classList.contains('is-whole')

      afterEach(() => {
        act(() => keepListWhole(false))
        vi.restoreAllMocks()
      })

      it('is a button inside its item while data flows: it reads as the count does, is not expanded, and its name and its tip say what a press does', async () => {
        showBlock(starts(EIGHT), true)
        expect(buttons()).toHaveLength(7)
        const button = fold()!
        expect([button.textContent, button.getAttribute('aria-expanded'), button.getAttribute('aria-label'), button.parentElement?.getAttribute('role')]).toEqual(['and 2 more', 'false', 'and 2 more: show them all', 'listitem'])
        expect([button.tagName, button.type, isWidget(button), handsSpaceOn(button)]).toEqual(['BUTTON', 'button', true, false])
        expect(isWhole()).toBe(false)
        expect(await tipOf(button)).toBe('Show them all')
        click(line('Shape a'))
        expect(lines().slice(-2)).toEqual(['and 2 more', SHOW_ALL])
      })

      it('lists every starting point at a press, each a line like the six, and says "Show fewer" where the count stood: expanded, named by its words, with no tip', async () => {
        showBlock(starts(EIGHT), true)
        click(fold()!)
        expect(lines()).toEqual([...names(EIGHT), SHOW_FEWER])
        expect(SHOW_FEWER).toBe('Show fewer')
        expect(buttons().slice(0, -1).map((button) => [button.parentElement?.getAttribute('role'), button.getAttribute('aria-pressed')])).toEqual(EIGHT.map(() => ['listitem', 'false']))
        expect([fold()!.textContent, fold()!.getAttribute('aria-expanded'), fold()!.getAttribute('aria-label')]).toEqual([SHOW_FEWER, 'true', null])
        expect(isWhole()).toBe(true)
        expect(await tipOf(fold()!)).toBeNull()
      })

      it('keeps the focus on the button through a press both ways, and "Show fewer" folds the list to six lines and the count', () => {
        showBlock(starts(EIGHT), true)
        const button = fold()!
        act(() => button.focus())
        click(button)
        expect(document.activeElement).toBe(button)
        expect(button.textContent).toBe(SHOW_FEWER)
        click(button)
        expect(document.activeElement).toBe(button)
        expect(lines()).toEqual([...names(EIGHT.slice(0, 6)), 'and 2 more'])
        expect(isWhole()).toBe(false)
      })

      it('takes a press with Shift or with the adding key held as a press', () => {
        showBlock(starts(EIGHT), true)
        click(fold()!, { shiftKey: true })
        expect(lines().at(-1)).toBe(SHOW_FEWER)
        click(fold()!, { metaKey: true })
        expect(lines().at(-1)).toBe('and 2 more')
        click(fold()!, { ctrlKey: true })
        expect(lines().at(-1)).toBe(SHOW_FEWER)
      })

      it('presses and greys a line past the sixth together with the line whose colour it wears, and changes nothing of what is shown alone when it folds', () => {
        showBlock(starts(EIGHT), true)
        click(fold()!)
        const twins = buttons().filter((button) => fill(button) === fill(line('Shape g')))
        expect(twins.map((button) => button.textContent)).toEqual(['from Shape a', 'from Shape g'])
        click(line('Shape g'))
        expect(pressed()).toEqual(['from Shape a', 'from Shape g'])
        expect(grey()).toEqual(names(['b', 'c', 'd', 'e', 'f', 'h']))
        expect(lines().slice(-2)).toEqual([SHOW_FEWER, SHOW_ALL])
        click(fold()!)
        expect(pressed()).toEqual(['from Shape a'])
        expect(lines().slice(-2)).toEqual(['and 2 more', SHOW_ALL])
      })

      it('stays whole through "Show all", through Stop and the next Play, and in another drawing', () => {
        act(() => useDoc.getState().setDocument(starts(EIGHT)))
        act(() => root.render(<FlowBar />))
        act(() => useSim.getState().play())
        click(fold()!)
        click(line('Shape a'))
        click(buttons().find((button) => button.textContent === SHOW_ALL)!)
        expect(lines()).toEqual([...names(EIGHT), SHOW_FEWER])
        act(() => useSim.getState().stop())
        expect(block()).toBeNull()
        act(() => useSim.getState().play())
        expect(lines()).toEqual([...names(EIGHT), SHOW_FEWER])
        act(() => useSim.getState().stop())
        act(() => useDoc.getState().setDocument(starts([...EIGHT, 'i'])))
        act(() => useSim.getState().play())
        expect(lines()).toEqual([...names([...EIGHT, 'i']), SHOW_FEWER])
        act(() => useSim.getState().stop())
      })

      it('has neither the count nor "Show fewer" where a fold would hide no line, and lists a drawing that has more whole again', () => {
        showBlock(starts(EIGHT), true)
        click(fold()!)
        for (const ids of [EIGHT.slice(0, 6), EIGHT.slice(0, 7)]) {
          showBlock(starts(ids), true)
          expect(lines()).toEqual(names(ids))
          expect(fold()).toBeUndefined()
          expect(isWhole()).toBe(false)
        }
        showBlock(starts(EIGHT), true)
        expect(lines()).toEqual([...names(EIGHT), SHOW_FEWER])
      })

      it('takes the pointer over its box and its gaps only where the whole list is higher than its room and its lines scroll', () => {
        const high = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120)
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(120)
        const scrolls = () => block()!.classList.contains('is-scrolling')
        showBlock(starts(EIGHT), true)
        click(fold()!)
        expect([isWhole(), scrolls()]).toEqual([true, false])
        high.mockReturnValue(400)
        showBlock(starts([...EIGHT, 'i']), true)
        expect([isWhole(), scrolls()]).toEqual([true, true])
        click(fold()!)
        expect([isWhole(), scrolls()]).toEqual([false, false])
      })
    })

    it('is a button like those of the bar to the keyboard: Space is its press where the keyboard reached it, and no line hands Space on', () => {
      showBlock(starts(['a', 'b']), true)
      expect(buttons().map((button) => [button.tagName, button.type, isWidget(button), handsSpaceOn(button)])).toEqual([
        ['BUTTON', 'button', true, false],
        ['BUTTON', 'button', true, false],
      ])
    })

    it('lets the keyboard go after a press of the pointer, as a button of the bar does, and keeps it where the keyboard pressed', async () => {
      showBlock(starts(['a', 'b']), true)
      const [a, b] = buttons()
      // This DOM draws a focus ring on whatever has the focus: the line that the pointer presses is made to answer as a browser's does.
      const matches = a.matches.bind(a)
      Object.defineProperty(a, 'matches', { value: (selector: string) => selector !== ':focus-visible' && matches(selector) })
      a.focus()
      click(a, { detail: 1 })
      await act(() => new Promise((done) => setTimeout(done, 0)))
      expect(document.activeElement).toBe(document.body)
      b.focus()
      click(b, { detail: 0 })
      await act(() => new Promise((done) => setTimeout(done, 0)))
      expect(document.activeElement).toBe(b)
      expect(pressed()).toEqual(['from Shape b'])
    })

    it('is a list again once the flow is at rest, with what was shown alone forgotten by Stop', () => {
      act(() => useDoc.getState().setDocument(starts(['a', 'b'])))
      act(() => root.render(<FlowBar />))
      act(() => useSim.getState().play())
      click(line('Shape a'))
      expect(pressed()).toEqual(['from Shape a'])
      act(() => useSim.getState().stop())
      act(() => useSim.getState().play())
      expect(pressed()).toEqual([])
      expect(lines()).toEqual(['from Shape a', 'from Shape b'])
    })

    describe('on a drawing with a loop', () => {
      /** Two starting points and a loop from the first of them to "Store", long enough for arrowheads. */
      const withLoop = (ids = ['a', 'b']): ArchDocument => {
        const doc = starts(ids)
        putHomeLoop(doc, { id: 'h_store', home: 'a', end: 's', color: '#ffb000' })
        return doc
      }
      const loops = () => buttons().find((button) => button.textContent === LOOPS_LINE)!

      it('has one line more, after the colours and what counts more of them: a button named Loops, not pressed, with a ring before its word and no "from"; at rest and without a loop it is not there', () => {
        showBlock(starts(['a', 'b']), true)
        expect(lines()).toEqual(['from Shape a', 'from Shape b'])
        showBlock(withLoop(), false)
        expect(block()).toBeNull()
        showBlock(withLoop(), true)
        expect(lines()).toEqual(['from Shape a', 'from Shape b', 'Loops'])
        expect([loops().getAttribute('aria-pressed'), loops().classList.contains('is-grey')]).toEqual(['false', false])
        expect(loops().querySelector('svg circle')?.getAttribute('fill')).toBe('none')
        expect(loops().querySelector('svg circle')?.getAttribute('stroke')).toBe('currentColor')
        // A dot of a colour stands before the two sources alone.
        expect(dots()).toEqual([AUTO[0], AUTO[1]])
        showBlock(withLoop(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']), true)
        expect(lines().slice(-2)).toEqual(['and 2 more', 'Loops'])
      })

      it('keeps the button that lists every starting point before the line Loops, folded and whole', () => {
        showBlock(withLoop(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']), true)
        const fold = () => buttons().find((button) => button.hasAttribute('aria-expanded'))!
        click(fold())
        expect(lines().slice(-3)).toEqual(['from Shape h', SHOW_FEWER, 'Loops'])
        click(fold())
        expect(lines().slice(-3)).toEqual(['from Shape f', 'and 2 more', 'Loops'])
      })

      it('is grey while a colour is shown alone and the loops stand still; Shift+click adds the loops and takes them away, and "Show all" stays the last line', () => {
        showBlock(withLoop(), true)
        click(line('Shape a'))
        expect([pressed(), grey(), loopsShown()]).toEqual([['from Shape a'], ['from Shape b', 'Loops'], false])
        click(loops(), { shiftKey: true })
        expect([pressed(), grey(), loopsShown()]).toEqual([['from Shape a', 'Loops'], ['from Shape b'], true])
        expect(lines()).toEqual(['from Shape a', 'from Shape b', 'Loops', SHOW_ALL])
        click(loops(), { shiftKey: true })
        expect([pressed(), loopsShown()]).toEqual([['from Shape a'], false])
      })

      it('a plain click on Loops shows the loops alone: no colour is shown, so no dot is drawn and no shape flashes; a second click shows all', () => {
        showBlock(withLoop(), true)
        click(loops())
        expect([pressed(), grey(), loopsShown()]).toEqual([['Loops'], ['from Shape a', 'from Shape b'], true])
        expect([AUTO[0], AUTO[1], null].map((colour) => colourShown(colour))).toEqual([false, false, false])
        click(loops())
        expect([pressed(), grey(), loopsShown()]).toEqual([[], [], true])
      })

      it('says its tip in one sentence with the keys of this computer', () => {
        expect(showOnlyLoopsTip('Shift', 'Cmd')).toBe('Show only the loops. Hold to look. Shift+click or Cmd+click for several.')
        expect(showOnlyLoopsTip('Shift', 'Ctrl')).toBe('Show only the loops. Hold to look. Shift+click or Ctrl+click for several.')
      })
    })

    it('says its tip in one sentence with the keys of this computer', () => {
      expect(showOnlyTip('Shift', 'Cmd')).toBe('Show only this colour. Hold to look. Shift+click or Cmd+click for several.')
      expect(showOnlyTip('Shift', 'Ctrl')).toBe('Show only this colour. Hold to look. Shift+click or Ctrl+click for several.')
    })

    describe('held, and with a key that picks several', () => {
      /** An event of the pointer as the browser sends it for the main button of a mouse, unless `more` says otherwise. */
      const pointer = (type: string, target: EventTarget, init: MouseEventInit = {}, more: { pointerType?: string } = {}) =>
        act(() => void target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: 10, clientY: 10, ...init }), { pointerId: 1, pointerType: 'mouse', ...more })))
      const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

      beforeEach(() => {
        vi.useFakeTimers()
        showBlock(starts(['a', 'b', 'c']), true)
      })
      afterEach(() => {
        // Whatever press a row left down is let go, and what a hold left waiting runs out.
        pointer('pointercancel', window)
        act(() => void vi.runOnlyPendingTimers())
        vi.useRealTimers()
      })

      it('a press of the mouse held still looks at that colour alone while it is held, adds no "Show all", and letting go shows all again: the click that ends it is no click', () => {
        const b = line('Shape b')
        pointer('pointerdown', b)
        wait(HOLD_MS - 1)
        expect(pressed()).toEqual([])
        wait(1)
        expect(pressed()).toEqual(['from Shape b'])
        expect(grey()).toEqual(['from Shape a', 'from Shape c'])
        expect(lines()).toEqual(THREE)
        pointer('pointerup', window)
        click(b)
        expect(pressed()).toEqual([])
        expect(lines()).toEqual(THREE)
        // The next press is a press again.
        wait(0)
        click(b)
        expect(pressed()).toEqual(['from Shape b'])
      })

      it('a hold while two lines are shown looks at a third, leaves "Show all" where it stood, and gives the two back; with Shift held it is the same look', () => {
        click(line('Shape a'), { shiftKey: true })
        click(line('Shape c'), { shiftKey: true })
        pointer('pointerdown', line('Shape b'), { shiftKey: true })
        wait(HOLD_MS)
        expect(pressed()).toEqual(['from Shape b'])
        expect(lines()).toEqual([...THREE, SHOW_ALL])
        pointer('pointerup', window, { shiftKey: true })
        click(line('Shape b'), { shiftKey: true })
        expect(pressed()).toEqual(['from Shape a', 'from Shape c'])
      })

      it('looks at nothing where the press moved before the hold began, was of another button or of a finger, and stops looking where the press is lost', () => {
        const b = line('Shape b')
        pointer('pointerdown', b)
        pointer('pointermove', window, { clientX: 10 + HOLD_SLOP })
        wait(HOLD_MS)
        expect(pressed()).toEqual([])
        pointer('pointerdown', b, { button: 2 })
        wait(HOLD_MS)
        expect(pressed()).toEqual([])
        pointer('pointerdown', b, {}, { pointerType: 'touch' })
        wait(HOLD_MS)
        expect(pressed()).toEqual([])
        pointer('pointerdown', b)
        wait(HOLD_MS)
        expect(pressed()).toEqual(['from Shape b'])
        pointer('pointercancel', window)
        expect(pressed()).toEqual([])
        pointer('pointerdown', b)
        wait(HOLD_MS)
        act(() => void window.dispatchEvent(new Event('blur')))
        expect(pressed()).toEqual([])
      })

      it('Shift+click, and Ctrl+click on this computer, add a line to the ones shown or take it away; with nothing chosen they show that line alone, and with the last one gone all', () => {
        click(line('Shape a'), { shiftKey: true })
        expect(pressed()).toEqual(['from Shape a'])
        click(line('Shape c'), { ctrlKey: true })
        expect(pressed()).toEqual(['from Shape a', 'from Shape c'])
        expect(grey()).toEqual(['from Shape b'])
        click(line('Shape a'), { shiftKey: true })
        expect(pressed()).toEqual(['from Shape c'])
        click(line('Shape c'), { ctrlKey: true })
        expect(pressed()).toEqual([])
        expect(lines()).toEqual(THREE)
      })

      it('a plain click while several are shown shows that one alone', () => {
        click(line('Shape a'), { shiftKey: true })
        click(line('Shape c'), { shiftKey: true })
        click(line('Shape a'))
        expect(pressed()).toEqual(['from Shape a'])
      })

      it('takes Cmd on a Mac and Ctrl elsewhere as the key that adds, Shift on both; on a Mac a press with Ctrl is the other button and chooses nothing', () => {
        const held = (keys: Partial<Record<'shiftKey' | 'ctrlKey' | 'metaKey', boolean>>) => ({ shiftKey: false, ctrlKey: false, metaKey: false, ...keys })
        expect([pressMeans(held({}), true), pressMeans(held({}), false)]).toEqual(['alone', 'alone'])
        expect([pressMeans(held({ shiftKey: true }), true), pressMeans(held({ shiftKey: true }), false)]).toEqual(['several', 'several'])
        expect([pressMeans(held({ metaKey: true }), true), pressMeans(held({ metaKey: true }), false)]).toEqual(['several', 'alone'])
        expect([pressMeans(held({ ctrlKey: true }), true), pressMeans(held({ ctrlKey: true }), false)]).toEqual(['nothing', 'several'])
        expect(pressMeans(held({ ctrlKey: true, shiftKey: true }), true)).toBe('nothing')
      })
    })
  })
})

describe('Basic’s block of marks, in a diagram inside a shape that coloured data reaches', () => {
  const AUTO = AUTO_ON_DARK.map(({ color }) => color)
  const lines = () => [...(block()?.querySelectorAll('[role="listitem"]') ?? [])].map((line) => line.textContent)
  const dots = () => [...(block()?.querySelectorAll('svg > g:first-child') ?? [])].map((tile) => tile.getAttribute('fill'))

  beforeEach(() => useUI.setState({ appMode: 'basic' }))
  afterEach(() => useUI.setState({ appMode: 'factory' }))

  /** A and B send to V from above; the inside of V is on the stage: S, where both come in, and U start data there. */
  function inside(flowing: boolean, above: ArchDocument = twoAbove(['u'])): void {
    act(() => useDoc.getState().setDocument(above))
    act(() => void useDoc.getState().enterDiagram('v'))
    act(() => root.render(<FlowMarks flowing={flowing} />))
  }

  it('names each colour that comes in by the shape outside where its data starts, in the colours of the diagram above, and after them the starting points of the diagram itself', () => {
    inside(true)
    expect(lines()).toEqual([`from A, ${OUTSIDE_THIS_DIAGRAM}`, `from B, ${OUTSIDE_THIS_DIAGRAM}`, 'from U'])
    expect(dots()).toEqual(AUTO.slice(0, 3))
  })

  it('has no line for the shape at which the colours come in: its dots are named by where they come from', () => {
    inside(true)
    expect(lines()).not.toContain('from S')
  })

  it('is not there at rest, and the block of the diagram above is what it was once a person is back there', () => {
    inside(false)
    expect(block()).toBeNull()
    act(() => void useDoc.getState().exitDiagram())
    act(() => root.render(<FlowMarks flowing />))
    expect(lines()).toEqual(['from A', 'from B'])
    expect(dots()).toEqual(AUTO.slice(0, 2))
  })

  it('names a mark by hand of the diagram above by its shape, before what Auto gives there', () => {
    const above = twoAbove(['u'])
    above.nodes.b.mark = { color: '#123456' }
    inside(true, above)
    expect(lines()).toEqual([`from B, ${OUTSIDE_THIS_DIAGRAM}`, `from A, ${OUTSIDE_THIS_DIAGRAM}`, 'from U'])
    expect(dots()).toEqual(['#123456', AUTO[0], AUTO[1]])
  })

  it('names six of what flows, what comes in first, and says how many more there are', () => {
    const above = twoAbove(['u'])
    for (const id of ['c', 'd', 'e', 'f', 'g', 'h']) {
      above.nodes[id] = { ...above.nodes.a, id, label: id.toUpperCase() }
      above.edges[`${id}v`] = { ...above.edges.av, id: `${id}v`, source: { ...above.edges.av.source, nodeId: id } }
    }
    inside(true, above)
    expect(lines()).toEqual([...['A', 'B', 'C', 'D', 'E', 'F'].map((name) => `from ${name}, ${OUTSIDE_THIS_DIAGRAM}`), 'and 3 more'])
    // Eight starting points wear six colours: the first two come again, each with its own name.
    expect(dots()).toEqual(AUTO)
  })
})
