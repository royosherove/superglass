// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../meta'
import { registerCommands, runCommand } from '../registry'
import { SHOWN } from '../../scene/overlay/keepKeyboard'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { AppMode, FactoryView } from '../../store/uiStore'
import { KEYBOARD_ENTRY } from '../../ui/kit/keyboardEntry'
import { focusCommands } from './focus'
import { resetApp, toasts, ui } from './testkit'

/*
 * F6 and Shift+F6 go round the parts of the window. What is under test here is the stop at the dock of the AI
 * factory interface (build-core-requests.md, 23; story-core-requests.md, R11): where it stands in the round,
 * where the keyboard lands in it, and that a dock that is not on the screen is passed over.
 */

/** jsdom lays nothing out, so nothing has a box: every element that is in the page counts as on the screen. */
const realRects = HTMLElement.prototype.getClientRects
beforeAll(() => {
  registerCommands(splitDefs(focusCommands()))
  HTMLElement.prototype.getClientRects = function rects(this: HTMLElement) {
    return (this.isConnected ? [{}] : []) as unknown as DOMRectList
  }
})
afterAll(() => {
  HTMLElement.prototype.getClientRects = realRects
})

const DOCK = `
  <div class="factory-dock">
    <div class="factory-dock__edge" role="separator" tabindex="0" id="edge"></div>
    <div class="factory-dock__body" role="region"><button id="row">The first thing to fix</button><button id="row2">The second</button></div>
  </div>`

/** The app shell as the keyboard meets it: one control in each part. `dock` is what the dock's place holds. */
function shell(dock: string): void {
  document.body.innerHTML = `
    <div class="app">
      <div class="app__top"><button id="menu">File</button></div>
      <div class="app__rail"><button id="tool">Select</button></div>
      <div class="app__overlay"><button id="bar">Play</button></div>
      <div class="app__dock">${dock}</div>
      <div class="app__side"><div class="layers"><button id="layer">Base</button></div></div>
      <div class="app__status"><button id="status">Zoom</button></div>
    </div>`
}

const at = () => (document.activeElement === document.body ? 'stage' : (document.activeElement?.id ?? ''))

/** One press of F6 (1) or Shift+F6 (-1), and where the keyboard is after it. */
function f6(step: 1 | -1 = 1): string {
  expect(runCommand(step > 0 ? 'focus.next' : 'focus.previous')).toBe(true)
  // Where the interface was hidden the keyboard moves a timer's turn later; otherwise it has moved by now.
  vi.advanceTimersByTime(1)
  return at()
}

beforeEach(() => {
  vi.useFakeTimers()
  resetApp()
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('F6 and the dock', () => {
  it('stops at the dock after the bars on the stage and before the side panel, on what the view put there', () => {
    shell(DOCK)
    expect([f6(), f6(), f6(), f6(), f6(), f6()]).toEqual(['menu', 'tool', 'bar', 'row', 'layer', 'status'])
    // After the last part the keyboard is the stage's again, and the round starts over.
    expect(f6()).toBe('stage')
    expect(toasts()).toEqual(['The keyboard is back on the stage.'])
    expect(f6()).toBe('menu')
  })

  it('goes the other way with Shift+F6: from the side panel back into the dock, and from the dock to the bars', () => {
    shell(DOCK)
    document.getElementById('layer')!.focus()
    expect(f6(-1)).toBe('row')
    expect(f6(-1)).toBe('bar')
  })

  it('counts the whole dock as one part: from its second row, or from the edge that sizes it, the next stop is the side panel', () => {
    shell(DOCK)
    document.getElementById('row2')!.focus()
    expect(f6()).toBe('layer')
    document.getElementById('edge')!.focus()
    expect(f6()).toBe('layer')
    document.getElementById('edge')!.focus()
    expect(f6(-1)).toBe('bar')
  })

  it('passes over a dock that is closed, or that the open view does not have', () => {
    shell('')
    expect([f6(), f6(), f6(), f6(), f6()]).toEqual(['menu', 'tool', 'bar', 'layer', 'status'])
    document.getElementById('layer')!.focus()
    expect(f6(-1)).toBe('bar')
  })

  it('lands on the edge of a dock that has nothing else to focus', () => {
    shell(`<div class="factory-dock"><div class="factory-dock__edge" tabindex="0" id="edge"></div><div class="factory-dock__body"><p>Nothing to fix</p></div></div>`)
    document.getElementById('bar')!.focus()
    expect(f6()).toBe('edge')
  })

  it('among the bars on the stage lands where a floating window says a person begins: in its body, not on its x; and on what stays of a window that is put away', () => {
    const mark = KEYBOARD_ENTRY.slice(1, -1)
    shell(DOCK)
    const overlay = document.querySelector('.app__overlay')!
    overlay.innerHTML = `<div class="k-window"><button id="x">Hide the window</button><div ${mark}><button id="first">Today</button></div></div><button id="bar">Play</button>`
    expect([f6(), f6(), f6(), f6()]).toEqual(['menu', 'tool', 'first', 'row'])
    // The whole of the bars is still one part: from the x the next stop is the dock.
    document.getElementById('x')!.focus()
    expect(f6()).toBe('row')
    overlay.innerHTML = `<button id="bar">Play</button><div ${mark}><button id="chip">Show phases</button></div>`
    document.getElementById('tool')!.focus()
    expect(f6()).toBe('chip')
  })

  it('asks that the keyboard be seen where it lands: after a pointer’s press the browser draws no ring by itself for a chord with Ctrl or Cmd', () => {
    shell(DOCK)
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    expect(f6()).toBe('menu')
    expect(focus).toHaveBeenLastCalledWith(SHOWN)
    expect(runCommand('focus.layers')).toBe(true)
    vi.advanceTimersByTime(1)
    expect(at()).toBe('layer')
    expect(focus).toHaveBeenLastCalledWith(SHOWN)
    focus.mockRestore()
  })

  it('does not open a dock that is closed: F6 goes round what is on the screen', () => {
    shell('')
    ui().setDock({ open: false })
    f6()
    f6()
    f6()
    f6()
    expect(ui().dock.build.open).toBe(false)
  })
})

/*
 * The round moves the keyboard within the press. A person's next key, however soon it comes, finds the keyboard
 * where F6 put it, and nothing moves it again afterwards: a browser hears keys before it gives timers their turn.
 */
describe('F6 moves the keyboard at the press', () => {
  const press = (kind: 'keydown' | 'pointerdown') => window.dispatchEvent(new Event(kind))

  it('lands in the next part before the command returns, and no later turn moves the keyboard from where the person walked on to', () => {
    shell(DOCK)
    expect(runCommand('focus.next')).toBe(true)
    expect(at()).toBe('menu')
    press('keydown')
    document.getElementById('layer')!.focus()
    vi.runAllTimers()
    expect(at()).toBe('layer')
    expect(runCommand('focus.previous')).toBe(true)
    expect(at()).toBe('row')
  })

  it('takes the keyboard back where the end of a click let it go: a row chosen with the pointer lands as one chosen with a key', () => {
    shell(DOCK)
    expect(runCommand('focus.next')).toBe(true)
    document.getElementById('menu')!.blur()
    vi.advanceTimersByTime(1)
    expect(at()).toBe('menu')
  })

  it('with the interface hidden brings it back and lands once it is drawn, a turn later', () => {
    shell(DOCK)
    ui().setShowUI(false)
    expect(runCommand('focus.next')).toBe(true)
    expect(ui().showUI).toBe(true)
    expect(at()).toBe('stage')
    vi.advanceTimersByTime(1)
    expect(at()).toBe('menu')
  })

  it.each(['keydown', 'pointerdown'] as const)('with the interface hidden, a %s before it is drawn keeps the keyboard where the person put it', (kind) => {
    shell(DOCK)
    ui().setShowUI(false)
    expect(runCommand('focus.next')).toBe(true)
    press(kind)
    document.getElementById('layer')!.focus()
    vi.runAllTimers()
    expect(at()).toBe('layer')
    // The next press of F6 goes on from there.
    expect(f6()).toBe('status')
  })
})

/*
 * The simple UI (UI-v2): its place line stands in the strip's cell, which the round did not visit; one row
 * stops there, after the top of the window and before the tools. In the classic UI no such line is in the page.
 */
describe('the round and the place line of the simple UI', () => {
  /** The window with a place line in the strip's cell: what the line holds is handed in. */
  function leanShell(line: string): void {
    document.body.innerHTML = `
      <div class="app">
        <div class="app__top"><button id="menu">Menu</button></div>
        <div class="app__strip"><div class="lean-place">${line}</div></div>
        <div class="app__rail"><button id="tool">Select</button></div>
        <div class="app__overlay"><button id="bar">Play</button></div>
        <div class="app__status"><button id="status">Fit</button></div>
      </div>`
  }

  it('stops at the place line after the top and before the tools, both ways: on the button of what was last said where one stands, else on the line’s first control; and the whole line is one part', () => {
    leanShell('<button id="out">Out</button><span class="lean-said"><button id="undo">Undo</button></span><button id="earlier">Said earlier</button>')
    expect([f6(), f6(), f6(), f6(), f6(), f6()]).toEqual(['menu', 'undo', 'tool', 'bar', 'status', 'stage'])
    expect([f6(-1), f6(-1), f6(-1), f6(-1)]).toEqual(['status', 'bar', 'tool', 'undo'])
    // From any control of the line the next stop is the tools.
    document.getElementById('earlier')?.focus()
    expect(f6()).toBe('tool')
    // No button stands beside what was last said: the line's first control.
    leanShell('<button id="out">Out</button><span class="lean-said"></span><button id="earlier">Said earlier</button>')
    expect([f6(), f6(), f6()]).toEqual(['menu', 'out', 'tool'])
    // A line with nothing to use is passed over.
    leanShell('')
    expect([f6(), f6()]).toEqual(['menu', 'tool'])
  })

  it('goes round as before where no such line is in the page, stop for stop (a guard)', () => {
    shell(DOCK)
    expect([f6(), f6(), f6(), f6(), f6(), f6(), f6()]).toEqual(['menu', 'tool', 'bar', 'row', 'layer', 'status', 'stage'])
    expect([f6(-1), f6(-1), f6(-1), f6(-1), f6(-1), f6(-1), f6(-1)]).toEqual(['status', 'layer', 'row', 'bar', 'tool', 'menu', 'stage'])
  })
})

/*
 * The simple UI holds the words of what is pressed at the right end of its tool line, in the status bar's cell
 * (src/ui/lean/PressedTools.tsx): there the round lands on the first of them. No classic page holds their holder.
 */
describe('the round and the words of what is pressed, in the simple UI', () => {
  const WORDS = '<button id="rename">Rename</button><button id="delete">Delete</button><button id="more">More</button>'

  /** The status bar's cell as the simple UI lays it: the tool line, which ends in what is handed in, over the foot line. */
  function pressedShell(atTheEnd: string): void {
    document.body.innerHTML = `
      <div class="app">
        <div class="app__top"><button id="menu">Menu</button></div>
        <div class="app__status">
          <div class="lean-tools"><button id="shape">Shape…</button><button id="play">Play</button>${atTheEnd}</div>
          <div class="lean-foot"><button id="fit">Fit</button></div>
        </div>
      </div>`
  }

  it('the round lands on the pressed thing’s first word where the words stand, and on the line’s first control where they do not (a guard)', () => {
    pressedShell(`<div class="lean-pressed" role="group">${WORDS}</div>`)
    expect([f6(), f6(), f6()]).toEqual(['menu', 'rename', 'stage'])
    // Backwards from the drawing the words are the first stop.
    expect(f6(-1)).toBe('rename')
    // The cell is one part still: from any control of its two lines the next stop is the drawing.
    document.getElementById('fit')!.focus()
    expect(f6()).toBe('stage')
    // Where a run is read one word stands, and it is the first.
    pressedShell('<div class="lean-pressed" role="group"><button id="more">More</button></div>')
    expect(f6(-1)).toBe('more')
    // Nothing is pressed: no holder stands in the line.
    pressedShell('')
    expect([f6(), f6()]).toEqual(['menu', 'shape'])
    // The words rest, under a dialog or while a diagram is on its way: a resting word takes no keyboard.
    pressedShell(`<div class="lean-pressed" role="group" inert>${WORDS}</div>`)
    expect([f6(), f6()]).toEqual(['menu', 'shape'])
  })
})

/*
 * The simple UI where a run is watched: among the bars the round lands on the control that plays the run, found by
 * the mark of its command, whatever stands before it in the page; a floating window keeps a stop of its own after
 * it. Where a drawing is made, in Phases and in the classic UI the bars are entered as before.
 */
describe('the round and the control that plays the run, in the simple UI where a run is watched', () => {
  const RUN_BAR = '<div id="runBar"><button id="back">Back to the start</button><button id="play" data-command="run.toggle">Play</button><button id="next">Next step</button></div>'
  const OVER_SHAPE = '<div><button id="rename">Rename</button></div>'
  const WINDOW = `<div class="k-window"><button id="x">Hide the window</button><div ${KEYBOARD_ENTRY.slice(1, -1)}><button id="first">Today</button></div></div>`
  /** The three states, as the page lays them: the bar over a selected shape and a window stand before the run bar. */
  const NOTHING_SELECTED = RUN_BAR
  const SHAPE_SELECTED = OVER_SHAPE + RUN_BAR
  const WINDOW_OPEN = WINDOW + OVER_SHAPE + RUN_BAR

  /** The window in an interface and a place, with `bars` on the drawing. */
  function open(shellInUse: 'lean' | 'full', appMode: AppMode, factoryView: FactoryView, bars: string): void {
    startShell(shellInUse)
    useUI.setState({ appMode, factoryView })
    shell(DOCK)
    document.querySelector('.app__overlay')!.innerHTML = bars
  }
  /** Where the round lands among the bars: one press from the tools. */
  function lands(): string {
    document.getElementById('tool')!.focus()
    return f6()
  }

  afterEach(() => startShell('full'))

  it.each(['story', 'simulate', 'observe', 'bottleneck', 'movie'] as const)('in %s it lands on Play with nothing selected, with the bar over a selected shape before the run bar, and with a window open', (view) => {
    const landings = [NOTHING_SELECTED, SHAPE_SELECTED, WINDOW_OPEN].map((bars) => {
      open('lean', 'factory', view, bars)
      return lands()
    })
    expect(landings).toEqual(['play', 'play', 'play'])
  })

  it.each([
    ['in Build of the simple UI', 'lean', 'factory', 'build'],
    ['in Phases of the simple UI', 'lean', 'factory', 'phases'],
    ['on a plain diagram in the simple UI', 'lean', 'basic', 'observe'],
    ['in Observe of the classic UI', 'full', 'factory', 'observe'],
    ['on a plain diagram in the classic UI', 'full', 'basic', 'build'],
  ] as const)('%s it lands as before: on the first control of the first bar, and in the body of a window that is open', (_where, shellInUse, appMode, view) => {
    const landings = [NOTHING_SELECTED, SHAPE_SELECTED, WINDOW_OPEN].map((bars) => {
      open(shellInUse, appMode, view, bars)
      return lands()
    })
    expect(landings).toEqual(['back', 'rename', 'first'])
  })

  it('with a window open the bars have two stops: from Play one more press goes to the body of the window and the next to the part after the bars; backwards the window comes first, then Play', () => {
    open('lean', 'factory', 'observe', WINDOW_OPEN)
    expect(lands()).toBe('play')
    expect([f6(), f6()]).toEqual(['first', 'row'])
    expect([f6(-1), f6(-1), f6(-1)]).toEqual(['first', 'play', 'tool'])
    // With no window Play is the one stop: the next press leaves the bars, both ways.
    open('lean', 'factory', 'observe', SHAPE_SELECTED)
    expect([lands(), f6()]).toEqual(['play', 'row'])
    expect([f6(-1), f6(-1)]).toEqual(['play', 'tool'])
  })

  it('counts the bars as one part still: from another control of the run bar, or from the x of the window, the next stop is the part after the bars', () => {
    open('lean', 'factory', 'observe', WINDOW_OPEN)
    for (const id of ['next', 'rename', 'x']) {
      document.getElementById(id)!.focus()
      expect(f6(), `from ${id}`).toBe('row')
    }
    document.getElementById('next')!.focus()
    expect(f6(-1)).toBe('tool')
  })

  it('where no control plays the run on the screen, or the one that does is switched off, it lands as before', () => {
    open('lean', 'factory', 'observe', OVER_SHAPE)
    expect(lands()).toBe('rename')
    open('lean', 'factory', 'observe', WINDOW + OVER_SHAPE)
    expect(lands()).toBe('first')
    open('lean', 'factory', 'observe', SHAPE_SELECTED)
    ;(document.getElementById('play') as HTMLButtonElement).disabled = true
    expect(lands()).toBe('rename')
  })

  it('keeps the keyboard on Play where its toolbar hands a keyboard that comes into it to the control it had last, and asks that it be seen', () => {
    open('lean', 'factory', 'observe', NOTHING_SELECTED)
    const bar = document.getElementById('runBar')!
    const comesIn = (e: FocusEvent): void => {
      if (!(e.relatedTarget instanceof Node && bar.contains(e.relatedTarget))) document.getElementById('next')!.focus()
    }
    bar.addEventListener('focusin', comesIn)
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    expect(lands()).toBe('play')
    expect(focus).toHaveBeenLastCalledWith(SHOWN)
    focus.mockRestore()
  })
})
