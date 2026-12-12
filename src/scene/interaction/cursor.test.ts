import { describe, expect, it } from 'vitest'
import { cursorFor } from './cursor'
import type { CursorState } from './cursor'

const idle: CursorState = {
  exporting: false,
  tool: 'select',
  panHeld: false,
  gesture: null,
  pressed: false,
  hovering: false,
  overDot: false,
}

const cursor = (over: Partial<CursorState>) => cursorFor({ ...idle, ...over })

describe('cursorFor', () => {
  it('says nothing over empty space with the Select tool, so the default arrow shows', () => {
    expect(cursor({})).toBe('')
  })

  it('points at shapes and connectors', () => {
    expect(cursor({ hovering: true })).toBe('pointer')
  })

  it('points at a piece of work of a run, which takes a click as they do', () => {
    expect(cursor({ onWork: true })).toBe('pointer')
    expect(cursor({ onWork: true, hovering: true })).toBe('pointer')
    // What a press there would do comes first: the Hand tool pans, an armed shape is dropped, Connect connects.
    expect(cursor({ onWork: true, tool: 'hand' })).toBe('grab')
    expect(cursor({ onWork: true, panHeld: true })).toBe('grab')
    expect(cursor({ onWork: true, tool: 'place' })).toBe('crosshair')
    expect(cursor({ onWork: true, tool: 'connect' })).toBe('crosshair')
    expect(cursor({ onWork: true, gesture: 'marquee' })).toBe('default')
    expect(cursor({ onWork: true, exporting: true })).toBe('')
  })

  it('is a closed hand while shapes are being moved', () => {
    expect(cursor({ gesture: 'move', hovering: true })).toBe('grabbing')
  })

  it('is an open hand on the end of a connector that a press would take hold of', () => {
    expect(cursor({ hovering: true, overEnd: true })).toBe('grab')
    expect(cursor({ hovering: true, overEnd: true, tool: 'connect' })).toBe('crosshair')
  })

  it('is a crosshair while a loop is drawn out of a connection dot', () => {
    expect(cursor({ gesture: 'homeLoop' })).toBe('crosshair')
    expect(cursor({ gesture: 'homeLoop', hovering: true })).toBe('crosshair')
  })

  it('is a crosshair while placing or connecting, and on a connection dot', () => {
    expect(cursor({ tool: 'place' })).toBe('crosshair')
    expect(cursor({ tool: 'connect' })).toBe('crosshair')
    expect(cursor({ gesture: 'connect' })).toBe('crosshair')
    expect(cursor({ overDot: true, hovering: true })).toBe('crosshair')
  })

  it('is an open hand for the Hand tool and Space, closed while the button is down', () => {
    expect(cursor({ tool: 'hand' })).toBe('grab')
    expect(cursor({ panHeld: true, hovering: true })).toBe('grab')
    expect(cursor({ tool: 'hand', pressed: true })).toBe('grabbing')
    expect(cursor({ panHeld: true, gesture: 'pan' })).toBe('grabbing')
    expect(cursor({ gesture: 'pan' })).toBe('grabbing')
  })

  it('shows the closed hand while the view turns, as while it pans', () => {
    expect(cursor({ gesture: 'orbit' })).toBe('grabbing')
    expect(cursor({ gesture: 'orbit', hovering: true, tool: 'connect' })).toBe('grabbing')
  })

  it('stays an arrow during a marquee, even with the pointer over a shape', () => {
    expect(cursor({ gesture: 'marquee', hovering: true })).toBe('default')
  })

  it('leaves the cursor to the handles while they are dragged', () => {
    for (const gesture of ['resize', 'rotate', 'lift'] as const) {
      expect(cursor({ gesture, hovering: true })).toBe('')
    }
  })

  it('says nothing while a picture of the stage is being taken', () => {
    expect(cursor({ exporting: true, tool: 'place', hovering: true })).toBe('')
  })

  it("says beforehand what a pull on a connector's line would do", () => {
    // The two-way arrow square to a leg that would slide; `move` where a bend point would be made.
    expect(cursor({ hovering: true, pull: 'ns-resize' })).toBe('ns-resize')
    expect(cursor({ hovering: true, pull: 'ew-resize' })).toBe('ew-resize')
    expect(cursor({ hovering: true, pull: 'move' })).toBe('move')
    // Where nothing can be pulled, a connector has the cursor it always had.
    expect(cursor({ hovering: true, pull: null })).toBe('pointer')
    // An end, a dot, a piece of work and the tools come first.
    expect(cursor({ hovering: true, pull: 'ns-resize', overEnd: true })).toBe('grab')
    expect(cursor({ hovering: true, pull: 'ns-resize', onWork: true })).toBe('pointer')
    expect(cursor({ hovering: true, pull: 'ns-resize', tool: 'hand' })).toBe('grab')
    expect(cursor({ hovering: false, pull: 'ns-resize' })).toBe('')
  })
})
