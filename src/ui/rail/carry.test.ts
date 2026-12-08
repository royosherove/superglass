import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { followPress, handNow, hasLeft, putBack } from './carry'
import type { PressStart } from './carry'

const ui = () => useUI.getState()
const box = { left: 10, right: 46, top: 100, bottom: 136 }

beforeEach(() => {
  useUI.setState({ tool: 'select', placing: null })
})

describe('leaving the button a press began on', () => {
  it('is any side for a mouse or a pen', () => {
    expect(hasLeft(box, 28, 118, 'mouse')).toBe(false)
    expect(hasLeft(box, 47, 118, 'mouse')).toBe(true)
    expect(hasLeft(box, 9, 118, 'pen')).toBe(true)
    expect(hasLeft(box, 28, 99, 'mouse')).toBe(true)
    expect(hasLeft(box, 28, 137, 'pen')).toBe(true)
  })

  it('is only sideways for a finger: up and down it may be scrolling the list', () => {
    expect(hasLeft(box, 28, 60, 'touch')).toBe(false)
    expect(hasLeft(box, 28, 400, 'touch')).toBe(false)
    expect(hasLeft(box, 47, 118, 'touch')).toBe(true)
    expect(hasLeft(box, 9, 400, 'touch')).toBe(true)
  })
})

describe('putting the tool back after a drag that came to nothing', () => {
  it('goes back to the tool that was in hand', () => {
    for (const tool of ['select', 'hand', 'connect'] as const) {
      ui().setTool(tool)
      const before = handNow()
      ui().startPlacing({ concept: 'developer' })
      putBack(before, ui().placing)
      expect(ui().tool).toBe(tool)
      expect(ui().placing).toBeNull()
    }
  })

  it('arms again what was armed before the drag', () => {
    ui().startPlacing({ kind: 'note' })
    const before = handNow()
    ui().startPlacing({ concept: 'developer' })
    putBack(before, ui().placing)
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ kind: 'note' })
  })

  it('leaves alone a shape that was dropped, a tool chosen since, and something else armed since', () => {
    const before = handNow()
    ui().startPlacing({ concept: 'developer' })
    const armed = ui().placing
    // Dropped: the stage put the tool back itself.
    ui().setTool('select')
    ui().setTool('hand')
    putBack(before, armed)
    expect(ui().tool).toBe('hand')
    // Something else was armed meanwhile (a hotkey).
    ui().startPlacing({ kind: 'diamond' })
    putBack(before, armed)
    expect(ui().placing).toEqual({ kind: 'diamond' })
  })

  it('leaves a shape armed that was armed before the drag began', () => {
    ui().startPlacing({ concept: 'developer' })
    const before = handNow()
    // The drag armed nothing new: the same thing is still in hand.
    putBack(before, ui().placing)
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ concept: 'developer' })
  })
})

describe('following a press', () => {
  const press = (pointerType: string, pointerId = 7): PressStart => ({
    pointerId,
    pointerType,
    currentTarget: { getBoundingClientRect: () => box },
  })
  const fire = (source: EventTarget, type: string, at: { x?: number; y?: number; pointerId?: number } = {}) => {
    source.dispatchEvent(Object.assign(new Event(type), { pointerId: at.pointerId ?? 7, clientX: at.x ?? 28, clientY: at.y ?? 118 }))
  }
  const armDeveloper = () => {
    ui().startPlacing({ concept: 'developer' })
    return true
  }

  it('carries once the pointer has left, and only once', () => {
    const source = new EventTarget()
    let carried = 0
    followPress(
      press('mouse'),
      () => {
        carried++
        return armDeveloper()
      },
      { source },
    )
    fire(source, 'pointermove', { x: 30, y: 120 })
    expect(carried).toBe(0)
    expect(ui().tool).toBe('select')
    fire(source, 'pointermove', { x: 60, y: 120 })
    fire(source, 'pointermove', { x: 300, y: 300 })
    expect(carried).toBe(1)
    expect(ui().placing).toEqual({ concept: 'developer' })
    // The press ends over the stage: the stage drops the shape; nothing here undoes the arming.
    fire(source, 'pointerup', { x: 300, y: 300 })
    expect(ui().placing).toEqual({ concept: 'developer' })
  })

  it('takes no notice of another pointer', () => {
    const source = new EventTarget()
    let carried = 0
    followPress(press('touch'), () => ++carried > 0 && armDeveloper(), { source })
    fire(source, 'pointermove', { x: 200, pointerId: 8 })
    fire(source, 'pointerup', { pointerId: 8 })
    expect(carried).toBe(0)
    fire(source, 'pointermove', { x: 200 })
    expect(carried).toBe(1)
  })

  it('a finger going up or down the list carries nothing', () => {
    const source = new EventTarget()
    let carried = 0
    followPress(press('touch'), () => ++carried > 0 && armDeveloper(), { source })
    fire(source, 'pointermove', { x: 28, y: 300 })
    fire(source, 'pointermove', { x: 30, y: 20 })
    expect(carried).toBe(0)
    expect(ui().tool).toBe('select')
  })

  it('leaves nothing armed when the browser takes the press away after it armed (a drag read as a scroll)', () => {
    const source = new EventTarget()
    ui().setTool('hand')
    followPress(press('touch'), armDeveloper, { source })
    fire(source, 'pointermove', { x: 47, y: 119 })
    expect(ui().tool).toBe('place')
    fire(source, 'pointercancel')
    expect(ui().tool).toBe('hand')
    expect(ui().placing).toBeNull()
  })

  it('does not disarm on a cancel that comes before anything was carried, or after the press has ended', () => {
    const source = new EventTarget()
    ui().startPlacing({ kind: 'note' })
    followPress(press('touch'), armDeveloper, { source })
    fire(source, 'pointercancel')
    expect(ui().placing).toEqual({ kind: 'note' })

    followPress(press('touch'), armDeveloper, { source })
    fire(source, 'pointermove', { x: 47 })
    fire(source, 'pointerup', { x: 300 })
    fire(source, 'pointercancel')
    expect(ui().placing).toEqual({ concept: 'developer' })
  })

  it('stops following a press that carries nothing', () => {
    const source = new EventTarget()
    let asked = 0
    followPress(
      press('mouse'),
      () => {
        asked++
        return false
      },
      { source },
    )
    fire(source, 'pointermove', { x: 60 })
    fire(source, 'pointermove', { x: 90 })
    expect(asked).toBe(1)
    ui().startPlacing({ concept: 'developer' })
    fire(source, 'pointercancel')
    expect(ui().placing).toEqual({ concept: 'developer' })
  })

  it('tells whoever is timing the press how it ended, wherever it ended', () => {
    const source = new EventTarget()
    const heard: string[] = []
    followPress(press('touch'), armDeveloper, { source, ended: (how) => heard.push(how) })
    // A finger going up the list: the browser takes the press for a scroll before anything is carried.
    fire(source, 'pointermove', { x: 28, y: 60 })
    fire(source, 'pointercancel', { x: 28, y: 40 })
    expect(heard).toEqual(['cancel'])
    expect(ui().tool).toBe('select')

    followPress(press('mouse'), armDeveloper, { source, ended: (how) => heard.push(how) })
    fire(source, 'pointerup', { x: 500, y: 500 })
    // Once: the press is no longer followed.
    fire(source, 'pointerup', { x: 500, y: 500 })
    expect(heard).toEqual(['cancel', 'up'])
  })

  it('follows one press at a time, and can be stopped', () => {
    const source = new EventTarget()
    let first = 0
    let second = 0
    followPress(press('mouse'), () => ++first > 0, { source })
    const stop = followPress(press('mouse'), () => ++second > 0, { source })
    fire(source, 'pointermove', { x: 60 })
    expect([first, second]).toEqual([0, 1])
    stop()
    const third = followPress(press('mouse'), () => ++second > 0, { source })
    third()
    fire(source, 'pointermove', { x: 60 })
    expect(second).toBe(1)
  })
})
