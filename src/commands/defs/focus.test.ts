// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../meta'
import { registerCommands, runCommand } from '../registry'
import { SHOWN } from '../../scene/overlay/keepKeyboard'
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
