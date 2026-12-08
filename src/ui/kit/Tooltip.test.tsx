// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ColorField, Field, IconButton, NumberField, Slider, TextField, Tooltip } from './index'

/**
 * The tooltip on a touch screen: a finger that rests on a control gets its name, and lifting it presses nothing.
 * Where the name lands and what a real finger sends are checked in the running app (tablet emulation).
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const render = (node: ReactNode) => act(() => root.render(node))
const tips = () => [...document.querySelectorAll('[role="tooltip"]')].map((t) => t.textContent)
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

/** A pointer event as a finger sends it. jsdom's own PointerEvent does not carry every field, so they are set here. */
function finger(type: string, el: Element, at: { x: number; y: number } = { x: 10, y: 10 }): Event {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y })
  Object.defineProperties(event, {
    pointerType: { value: 'touch' },
    pointerId: { value: 7 },
    isPrimary: { value: true },
  })
  act(() => void el.dispatchEvent(event))
  return event
}

function send(type: string, el: Element): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1 })
  act(() => void el.dispatchEvent(event))
  return event
}

describe('Tooltip: a finger held on a control', () => {
  const setup = (
    extra: { onContextMenu?: (e: { preventDefault: () => void }) => void; expanded?: boolean; popup?: 'dialog' | 'menu' } = {},
  ) => {
    const onClick = vi.fn()
    render(
      <IconButton
        icon={<i />}
        label="Hand. Drag to move around"
        shortcut="H"
        onClick={onClick}
        onContextMenu={extra.onContextMenu}
        aria-expanded={extra.expanded}
        aria-haspopup={extra.popup}
      />,
    )
    return { button: host.querySelector('button')!, onClick }
  }

  it('shows the name after half a second, keeps it a moment after the release, and the release presses nothing', () => {
    const { button, onClick } = setup()
    finger('pointerdown', button)
    wait(400)
    expect(tips()).toEqual([])
    wait(150)
    expect(tips()).toHaveLength(1)
    expect(tips()[0]).toContain('Hand. Drag to move around')

    finger('pointerup', button)
    // Where the browser sends a click for the release, it does not reach the button.
    const click = send('click', button)
    expect(onClick).not.toHaveBeenCalled()
    expect(click.defaultPrevented).toBe(true)
    // The release also blurs the button (pointer focus is not kept): the name stays all the same.
    act(() => void button.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(tips()).toHaveLength(1)
    wait(1400)
    expect(tips()).toHaveLength(1)
    wait(200)
    expect(tips()).toEqual([])

    // The next tap is a press like any other.
    finger('pointerdown', button)
    wait(80)
    finger('pointerup', button)
    send('click', button)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(tips()).toEqual([])
  })

  it('a tap while the name is still up presses the control and puts the name away', () => {
    const { button, onClick } = setup()
    finger('pointerdown', button)
    wait(600)
    finger('pointerup', button)
    expect(tips()).toHaveLength(1)
    // No click came for the long press (Android and Windows send none): the tap that follows is not swallowed.
    finger('pointerdown', button)
    expect(tips()).toEqual([])
    finger('pointerup', button)
    send('click', button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('a click somewhere else is never swallowed, and a press anywhere puts the name away', () => {
    const { button } = setup()
    const other = document.createElement('button')
    const heard = vi.fn()
    other.addEventListener('click', heard)
    document.body.append(other)
    finger('pointerdown', button)
    wait(600)
    finger('pointerup', button)
    expect(send('click', other).defaultPrevented).toBe(false)
    expect(heard).toHaveBeenCalledTimes(1)
    expect(tips()).toHaveLength(1)
    finger('pointerdown', other)
    expect(tips()).toEqual([])
    other.remove()
  })

  it('a finger that wanders before then is scrolling or dragging: no name, and its click is its own', () => {
    const { button, onClick } = setup()
    finger('pointerdown', button, { x: 10, y: 10 })
    wait(200)
    finger('pointermove', button, { x: 14, y: 12 })
    finger('pointermove', button, { x: 30, y: 12 })
    wait(600)
    expect(tips()).toEqual([])
    finger('pointerup', button, { x: 30, y: 12 })
    send('click', button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('a hold the browser takes over (a scroll) shows nothing', () => {
    const { button } = setup()
    finger('pointerdown', button)
    wait(300)
    finger('pointercancel', button)
    wait(600)
    expect(tips()).toEqual([])
  })

  it('stays away when the control answered the hold with a popup of its own', () => {
    // A family on the tool rail: its flyout is open, and the button says so and what it is.
    const { button, onClick } = setup({ expanded: true, popup: 'dialog' })
    finger('pointerdown', button)
    wait(600)
    expect(tips()).toEqual([])
    finger('pointerup', button)
    send('click', button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('takes a context menu request during the hold for the long press, unless someone answers it with a menu', () => {
    // Android and Windows report a held finger this way. Nobody wants it: the name shows and the page menu does not.
    const plain = setup()
    finger('pointerdown', plain.button)
    wait(300)
    const request = send('contextmenu', plain.button)
    expect(request.defaultPrevented).toBe(true)
    expect(tips()).toHaveLength(1)
    finger('pointerup', plain.button)
    wait(2000)

    // A control with a menu of its own for the same hold (a family on the tool rail) keeps it to itself.
    const own = setup({ onContextMenu: (e) => e.preventDefault() })
    finger('pointerdown', own.button)
    wait(300)
    send('contextmenu', own.button)
    wait(600)
    expect(tips()).toEqual([])
    finger('pointerup', own.button)
    send('click', own.button)
    expect(own.onClick).toHaveBeenCalledTimes(1)

    // With a mouse the request is not the tooltip's business.
    const mouse = setup()
    expect(send('contextmenu', mouse.button).defaultPrevented).toBe(false)
  })

  it('a control that folds a part of the page is named like any other, unfolded or folded', () => {
    // It says `aria-expanded` and has no popup that a tooltip could lie over: an icon with no name while its
    // part is open would be a riddle.
    for (const expanded of [true, false]) {
      const { button, onClick } = setup({ expanded })
      finger('pointerdown', button)
      wait(600)
      expect(tips(), `aria-expanded="${expanded}"`).toEqual(['Hand. Drag to move aroundH'])
      finger('pointerup', button)
      send('click', button)
      expect(onClick).not.toHaveBeenCalled()
      wait(2000)
      expect(tips()).toEqual([])
    }
  })

  it('leaves a held text field to the browser: selecting and pasting are what a long press means there', () => {
    render(
      <Tooltip content="The name of the diagram">
        <TextField aria-label="Name" value="Checkout" onChange={() => {}} />
      </Tooltip>,
    )
    const input = host.querySelector('input')!
    finger('pointerdown', input)
    wait(300)
    expect(send('contextmenu', input).defaultPrevented).toBe(false)
    wait(600)
    expect(tips()).toEqual([])
  })
})

describe('Tooltip around a field', () => {
  it('a text field keeps the hint of its field, and adds what the caller or the tooltip describes it with', () => {
    render(
      <Field label="Name" hint="Shown on the tab.">
        <Tooltip content="The name of the diagram">
          <TextField value="Checkout" onChange={() => {}} />
        </Tooltip>
        <TextField value="" onChange={() => {}} aria-describedby="more" />
      </Field>,
    )
    const [wrapped, own] = [...host.querySelectorAll('input')]
    const hint = wrapped.getAttribute('aria-describedby')!
    expect(document.getElementById(hint)?.textContent).toBe('Shown on the tab.')
    expect(own.getAttribute('aria-describedby')).toBe(`${hint} more`)
  })

  it('describes the number input itself, after the hint of its field', () => {
    render(
      <Field label="Size" hint="In grid units.">
        <Tooltip content="Width: left to right">
          <NumberField label="W" value={160} onChange={() => {}} />
        </Tooltip>
      </Field>,
    )
    const input = host.querySelector('input')!
    const hint = input.getAttribute('aria-describedby')
    expect(hint).toBeTruthy()
    expect(document.getElementById(hint!)?.textContent).toBe('In grid units.')

    // Hovering anywhere on the field (its letter included) brings the tooltip up, and the input points at it.
    const letter = host.querySelector('.k-num__label')!
    const enter = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(enter, 'pointerType', { value: 'mouse' })
    act(() => void letter.dispatchEvent(enter))
    wait(500)
    expect(tips()).toEqual(['Width: left to right'])
    const ids = input.getAttribute('aria-describedby')!.split(' ')
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe(hint)
    expect(document.getElementById(ids[1])?.getAttribute('role')).toBe('tooltip')
  })

  describe('a finger on the letter or the unit of a number field', () => {
    const onChange = vi.fn()
    const parts = () => {
      // jsdom has no pointer capture; the letter takes it for scrubbing.
      Element.prototype.setPointerCapture ??= () => {}
      onChange.mockClear()
      render(
        <Tooltip content="Width: left to right">
          <NumberField label="W" aria-label="Width" value={160} suffix="px" onChange={onChange} />
        </Tooltip>,
      )
      return {
        input: host.querySelector('input')!,
        letter: host.querySelector('.k-num__label')!,
        unit: host.querySelector('.k-num__suffix')!,
      }
    }
    /** What a browser sends for the mouse once the finger has lifted. */
    const afterTouch = (el: Element) => [send('mousedown', el), send('mouseup', el), send('click', el)]

    it('held: the tooltip shows, and lifting the finger leaves the cursor where it was', () => {
      const { input, letter, unit } = parts()
      for (const part of [letter, unit]) {
        finger('pointerdown', part)
        wait(600)
        // The tooltip is the input's, the finger is beside it: the press still counts as one on the field.
        expect(tips()).toEqual(['Width: left to right'])
        finger('pointerup', part)
        const [down, , click] = afterTouch(part)
        expect(down.defaultPrevented).toBe(true)
        expect(click.defaultPrevented).toBe(true)
        expect(document.activeElement).not.toBe(input)
        wait(2000)
        expect(tips()).toEqual([])
      }
      expect(onChange).not.toHaveBeenCalled()
    })

    it('held on Android or Windows: the context menu request beside the input is taken for the long press', () => {
      const { letter } = parts()
      finger('pointerdown', letter)
      wait(300)
      expect(send('contextmenu', letter).defaultPrevented).toBe(true)
      expect(tips()).toEqual(['Width: left to right'])
    })

    it('tapped: the cursor goes into the field', () => {
      const { input, letter, unit } = parts()
      for (const part of [letter, unit]) {
        finger('pointerdown', part)
        wait(80)
        finger('pointerup', part)
        afterTouch(part)
        expect(document.activeElement).toBe(input)
        act(() => input.blur())
      }
    })

    it('a letter that is dragged scrubs the value, and the click after the drag does not take the cursor', () => {
      const { input, letter } = parts()
      finger('pointerdown', letter, { x: 10, y: 10 })
      finger('pointermove', letter, { x: 30, y: 10 })
      finger('pointerup', letter, { x: 30, y: 10 })
      send('click', letter)
      expect(onChange).toHaveBeenLastCalledWith(180)
      expect(document.activeElement).not.toBe(input)
      // A hold the browser takes over is no click on the letter either.
      finger('pointerdown', letter)
      finger('pointercancel', letter)
      send('click', letter)
      expect(document.activeElement).not.toBe(input)
    })
  })

  it('goes straight around a slider: hovering any part of it shows the tooltip, and the track is described by it', () => {
    const onBlur = vi.fn()
    render(
      <Field label="Spread" hint="Between the layers.">
        <Tooltip content="How far apart the layers stand">
          <Slider value={300} min={0} max={600} onChange={() => {}} onBlur={onBlur} />
        </Tooltip>
        <Slider aria-label="Other" aria-describedby="more" value={1} onChange={() => {}} />
      </Field>,
    )
    const [track, other] = [...host.querySelectorAll('[role="slider"]')]
    const hint = track.getAttribute('aria-describedby')!
    expect(document.getElementById(hint)?.textContent).toBe('Between the layers.')
    expect(other.getAttribute('aria-describedby')).toBe(`${hint} more`)

    // The value beside the track is part of the slider: the pointer over it counts.
    const enter = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(enter, 'pointerType', { value: 'mouse' })
    act(() => void host.querySelector('.k-slider__value')!.dispatchEvent(enter))
    wait(500)
    expect(tips()).toEqual(['How far apart the layers stand'])
    const ids = track.getAttribute('aria-describedby')!.split(' ')
    expect(ids[0]).toBe(hint)
    expect(document.getElementById(ids[1])?.getAttribute('role')).toBe('tooltip')

    // Leaving the track still reaches both the slider's own blur handling and the caller's.
    act(() => (track as HTMLElement).focus())
    act(() => (track as HTMLElement).blur())
    expect(onBlur).toHaveBeenCalledTimes(1)
    expect(tips()).toEqual([])
  })

  it('takes a description of its own and still commits on leaving', () => {
    const onChange = vi.fn()
    const onBlur = vi.fn()
    render(
      <>
        <p id="about-width">Left to right.</p>
        <NumberField aria-label="Width" aria-describedby="about-width" value={160} onChange={onChange} onBlur={onBlur} />
      </>,
    )
    const input = host.querySelector('input')!
    expect(input.getAttribute('aria-describedby')).toBe('about-width')
    act(() => input.focus())
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, '200')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => input.blur())
    expect(onChange).toHaveBeenCalledWith(200)
    expect(onBlur).toHaveBeenCalledTimes(1)
  })
})

describe('ColorField: what its button is called', () => {
  const swatches = [
    { name: 'Red', color: '#ff6b63' },
    { name: 'Layer amber', color: '#F6A23C' },
  ]
  const nameOf = (value: string, extra: { showValue?: boolean; allowAuto?: boolean } = {}) => {
    render(<ColorField label="Fill" value={value} onChange={() => {}} swatches={swatches} {...extra} />)
    return host.querySelector('button')!.getAttribute('aria-label')
  }

  it('a chip on its own is named by the swatch its colour is, and by the code when it is none of them', () => {
    expect(nameOf('#ff6b63')).toBe('Fill: Red')
    // However the colour is written.
    expect(nameOf('#f6a23c')).toBe('Fill: Layer amber')
    expect(nameOf('#123456')).toBe('Fill: #123456')
    expect(nameOf('auto', { allowAuto: true })).toBe('Fill: Auto')
  })

  it('a field that shows the code keeps it in the name, after the swatch name (what is on screen is in the name)', () => {
    expect(nameOf('#ff6b63', { showValue: true })).toBe('Fill: Red, #FF6B63')
    expect(host.querySelector('.k-colorfield__text')?.textContent).toBe('#FF6B63')
    expect(nameOf('#123456', { showValue: true })).toBe('Fill: #123456')
    expect(nameOf('auto', { showValue: true, allowAuto: true })).toBe('Fill: Auto')
  })
})
