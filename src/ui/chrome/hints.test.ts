import { describe, expect, it } from 'vitest'
import { acrossJoinedSays, acrossKeptSays, acrossLockedSays } from '../../commands/layerSend'
import type { Gestures } from '../../pointer/gestures'
import type { GestureKind, Tool } from '../../store/uiStore'
import { contextHint, homeLoopRefusalSays, layerChangeInOneSentence, LOOP_END_WENT_BACK, loopEndRefusalSays, loopPassesNoLongerSays, statusHint } from './hints'
import type { HintContext } from './hints'
import { keyNames } from './keyNames'
import { connectorHandle } from './useStatus'

function ctx(patch: Partial<HintContext> = {}): HintContext {
  return {
    tool: 'select',
    gesture: null,
    viewMode: '2d',
    editing: false,
    placing: null,
    selection: { nodes: 0, edges: 0 },
    empty: false,
    keys: keyNames(true),
    ...patch,
  }
}

describe('keyNames', () => {
  it('names the modifiers the way the keyboard does', () => {
    expect(keyNames(true)).toEqual({ mod: 'Cmd', alt: 'Option', shift: 'Shift' })
    expect(keyNames(false)).toEqual({ mod: 'Ctrl', alt: 'Alt', shift: 'Shift' })
  })
})

describe('a picked loop in the status line', () => {
  const loop = { home: 'Home', end: 'East' }
  const keys = { delete: '⌫', showAll: '⇧A' }

  it('the status line says a picked loop by its two shapes, also inside a diagram of a shape', () => {
    const said = 'Loop from "Home" to "East". Press ⌫ to remove it.'
    expect(contextHint(ctx({ homeLoop: loop, commandKeys: keys }))).toBe(said)
    // What speaks with nothing selected is silent: the open diagram inside a shape, "show only", the view at rest.
    expect(contextHint(ctx({ homeLoop: loop, commandKeys: keys, inside: 'Inside' }))).toBe(said)
    expect(contextHint(ctx({ homeLoop: loop, commandKeys: keys, showing: { shown: 2, total: 5 } }))).toBe(said)
    const voices = { wait: 'Waits for a reviewer.', inside: 'Goes into "Inside".', view: 'Press Space to play.', dots: 'Zoom in.', watch: 'Open the values.', phases: 'Scale.', viewRests: true }
    expect(statusHint(ctx({ homeLoop: loop, commandKeys: keys, inside: 'Inside' }), voices)).toBe(said)
    // What the hands are doing and where the keyboard is still come first.
    expect(statusHint(ctx({ homeLoop: loop, commandKeys: keys }), { focus: 'Enter opens the row.' })).toBe('Enter opens the row.')
    expect(contextHint(ctx({ homeLoop: loop, commandKeys: keys, editing: true }))).not.toBe(said)
    // Without a pick the line says what it said.
    expect(contextHint(ctx({ commandKeys: keys, inside: 'Inside' }))).not.toContain('Loop')
  })

  it('says of a picked loop that a hand can bend how to bend it, between its two sentences, in 120 letters at the most with two long names and the key written out', () => {
    expect(contextHint(ctx({ homeLoop: loop, loopBends: true, commandKeys: keys }))).toBe('Loop from "Home" to "East". Drag its line to bend it. Press ⌫ to remove it.')
    const long = { home: 'A shape with a name of forty letters or so', end: 'Another shape with a name about as long' }
    const said = contextHint(ctx({ homeLoop: long, loopBends: true, commandKeys: { delete: 'Backspace' } }))
    expect(said).toBe('Loop from "A shape with a name o…" to "Another shape with a…". Drag its line to bend it. Press Backspace to remove it.')
    // Two names of one long word each fill what the line leaves them.
    expect(contextHint(ctx({ homeLoop: { home: 'A'.repeat(40), end: 'B'.repeat(40) }, loopBends: true, commandKeys: { delete: 'Backspace' } }))).toHaveLength(119)
    // A loop that takes no point, and every loop in the 3D view, is said as before, its names as long as they were.
    expect(contextHint(ctx({ homeLoop: long, commandKeys: { delete: 'Backspace' } }))).toBe('Loop from "A shape with a name of…" to "Another shape with a na…". Press Backspace to remove it.')
  })

  it('says with a point of the picked loop in hand what the keys do to the point, and names no shape: the arrow keys, the key that removes it written out, Tab where the loop wears another point, and Esc', () => {
    const alone = { inHand: 1, of: 1 }
    const among = { inHand: 2, of: 3 }
    expect(contextHint(ctx({ homeLoop: loop, loopBends: true, loopPoints: alone, commandKeys: keys }))).toBe('The point is in hand. Arrow keys move it, ⌫ removes it, Esc lets it go.')
    expect(contextHint(ctx({ homeLoop: loop, loopBends: true, loopPoints: among, commandKeys: keys }))).toBe('The point is in hand. Arrow keys move it, ⌫ removes it, Tab goes to the next point, Esc lets it go.')
    const long = { home: 'A'.repeat(40), end: 'B'.repeat(40) }
    const said = [alone, among].map((loopPoints) => contextHint(ctx({ homeLoop: long, loopBends: true, loopPoints, commandKeys: { delete: 'Backspace' } })))
    expect(said.map((sentence) => [sentence, sentence.length])).toEqual([
      ['The point is in hand. Arrow keys move it, Backspace removes it, Esc lets it go.', 79],
      ['The point is in hand. Arrow keys move it, Backspace removes it, Tab goes to the next point, Esc lets it go.', 107],
    ])
    expect(said.every((sentence) => sentence.length <= 120)).toBe(true)
    // Where Delete has no key the line names none; with no point in hand the loop is said; while the point is dragged the drag speaks.
    expect(contextHint(ctx({ homeLoop: loop, loopBends: true, loopPoints: alone }))).toBe('The point is in hand. Arrow keys move it, Esc lets it go.')
    expect(contextHint(ctx({ homeLoop: loop, loopBends: true, loopPoints: among }))).toBe('The point is in hand. Arrow keys move it, Tab goes to the next point, Esc lets it go.')
    expect(contextHint(ctx({ homeLoop: loop, loopBends: true, loopPoints: { inHand: null, of: 3 } }))).toMatch(/^Loop from /)
    expect(contextHint(ctx({ gesture: 'move', loopPoint: true, loopPoints: among, homeLoop: loop, selection: { nodes: 0, edges: 0 } }))).toContain('Drag the point')
  })

  it('names the key of Delete as the registry prints it, and says no key where the command has none', () => {
    expect(contextHint(ctx({ homeLoop: loop, commandKeys: { delete: 'Backspace' } }))).toBe('Loop from "Home" to "East". Press Backspace to remove it.')
    expect(contextHint(ctx({ homeLoop: loop }))).toBe('Loop from "Home" to "East".')
  })

  it('cuts a long name on one line and says a shape without a name as a shape', () => {
    const long = { home: 'A  shape whose\nname goes on and on', end: '' }
    expect(contextHint(ctx({ homeLoop: long }))).toBe('Loop from "A shape whose name goes…" to a shape.')
  })
})

describe('why no loop is made by hand', () => {
  it('says each reason in one sentence, with the names as the picked loop is named', () => {
    expect(homeLoopRefusalSays('taken', 'Client', 'Route')).toBe('There is already a loop from "Client" to "Route".')
    expect(homeLoopRefusalSays('full', 'Client', 'Route')).toBe('No more loops fit: a diagram keeps 2,000 and a document 20,000.')
    expect(homeLoopRefusalSays('onEachOther', 'Client', 'Route')).toBe('No room for a loop here: the two shapes lie on each other.')
    expect(homeLoopRefusalSays('noRoom', 'Client', 'Route')).toBe('No room for a loop to "Route": it would overlap another loop.')
    expect(homeLoopRefusalSays('noRoom', 'Client', '')).toBe('No room for a loop to a shape: it would overlap another loop.')
    expect(homeLoopRefusalSays('inside', 'Team', 'Review')).toBe('No loop between "Team" and "Review": one is inside the other.')
  })
})

describe('a loop that is drawn out of a shape, in the status line', () => {
  const drawn = (over: NonNullable<HintContext['homeLoopDraft']>['over'], overEmpty = false) =>
    contextHint(ctx({ gesture: 'homeLoop', homeLoopDraft: { home: 'Client', over, overEmpty } }))

  it('says that it wants a shape before the first move and back on its own shape, and over empty space that a release adds a shape there', () => {
    expect(drawn(null)).toBe('Release on a shape to make the loop. Esc cancels.')
    expect(contextHint(ctx({ gesture: 'homeLoop' }))).toBe('Release on a shape to make the loop. Esc cancels.')
    expect(drawn(null, true)).toBe('Release on a shape to make the loop, or on empty space to add a shape with the loop to it. Esc cancels.')
  })

  it('over empty space is 120 letters at the most, and names no key', () => {
    expect(drawn(null, true).length).toBeLessThanOrEqual(120)
    expect(drawn(null, true)).not.toMatch(/Cmd|Ctrl|⌘/)
  })

  it('names the shape that a release would make the loop to', () => {
    expect(drawn({ end: 'Route', why: null })).toBe('Release to make the loop to "Route". Esc cancels.')
    expect(drawn({ end: '', why: null })).toBe('Release to make the loop to a shape. Esc cancels.')
  })

  it('says why a release makes none: a pair that has its loop, no room, two shapes on each other, a full diagram', () => {
    expect(drawn({ end: 'Route', why: 'taken' })).toBe('There is already a loop from "Client" to "Route". Esc cancels.')
    expect(drawn({ end: 'Route', why: 'noRoom' })).toBe('No room for a loop to "Route": it would overlap another loop. Esc cancels.')
    expect(drawn({ end: 'Route', why: 'onEachOther' })).toBe('No room for a loop here: the two shapes lie on each other. Esc cancels.')
    expect(drawn({ end: 'Route', why: 'full' })).toBe('No more loops fit: a diagram keeps 2,000 and a document 20,000. Esc cancels.')
  })

  it('says that no loop runs between a zone and a shape that stands in it', () => {
    expect(contextHint(ctx({ gesture: 'homeLoop', homeLoopDraft: { home: 'Team', over: { end: 'Review', why: 'inside' } } }))).toBe('No loop between "Team" and "Review": one is inside the other. Esc cancels.')
  })

  it('says what a release moves once shapes under the new line have stepped aside, with the key that moves none as this keyboard names it; and with that key held, that none moves', () => {
    const rested = (room: { moves: number; held: boolean }, mac: boolean) => contextHint(ctx({ gesture: 'homeLoop', keys: keyNames(mac), homeLoopDraft: { home: 'Client', over: { end: 'Orders', why: null }, room } }))
    expect(rested({ moves: 2, held: false }, true)).toBe('Release to make the loop to "Orders" and move 2 shapes aside. Hold Option to move none. Esc cancels.')
    expect(rested({ moves: 1, held: false }, false)).toBe('Release to make the loop to "Orders" and move 1 shape aside. Hold Alt to move none. Esc cancels.')
    expect(rested({ moves: 2, held: true }, true)).toBe('Release to make the loop to "Orders". No shape moves. Esc cancels.')
    // Before the rest, and where no shape is under the line, the line says what it said.
    expect(drawn({ end: 'Orders', why: null })).toBe('Release to make the loop to "Orders". Esc cancels.')
    // A reason why no loop is made is said before anything of room.
    expect(contextHint(ctx({ gesture: 'homeLoop', homeLoopDraft: { home: 'Client', over: { end: 'Orders', why: 'taken' }, room: { moves: 2, held: false } } }))).toBe('There is already a loop from "Client" to "Orders". Esc cancels.')
  })

  it('fits the line with the longest name, the most shapes and the longer word of the key', () => {
    const long = 'A shape whose name goes on and on and on'
    for (const held of [false, true]) {
      const sentence = contextHint(ctx({ gesture: 'homeLoop', keys: keyNames(true), homeLoopDraft: { home: long, over: { end: long, why: null }, room: { moves: 8, held } } }))
      expect(sentence.length).toBeLessThanOrEqual(120)
    }
  })

  it('fits the line with two long names, and names no key', () => {
    const long = 'A shape whose name goes on and on and on'
    const said = (['taken', 'noRoom', 'onEachOther', 'full', 'inside', null] as const).map((why) => contextHint(ctx({ gesture: 'homeLoop', homeLoopDraft: { home: long, over: { end: long, why } } })))
    for (const sentence of said) {
      expect(sentence.length).toBeLessThanOrEqual(120)
      expect(sentence).not.toMatch(/Cmd|Ctrl|⌘/)
    }
  })
})

describe('contextHint', () => {
  it('invites selecting and adding when the Select tool has nothing selected', () => {
    expect(contextHint(ctx())).toBe(
      'Cmd-drag on empty space to select several. Double-click to add a box.',
    )
    expect(contextHint(ctx({ keys: keyNames(false) }))).toBe('Ctrl-drag on empty space to select several. Double-click to add a box.')
  })

  it('explains the camera when idle in the 3D view, by the gestures that move it', () => {
    expect(contextHint(ctx({ viewMode: '3d' }))).toBe('Drag on empty space to pan, right-drag to orbit, scroll to zoom.')
  })

  describe('reads the person’s table of gestures, in each of the four arrangements', () => {
    const ARRANGEMENTS: Array<{ gestures: Gestures; rest3d: string; restFlat: string; panning: string; orbiting: string }> = [
      {
        gestures: { pan: 'drag', orbit: 'rightDrag', box: 'modDrag' },
        rest3d: 'Drag on empty space to pan, right-drag to orbit, scroll to zoom.',
        restFlat: 'Ctrl-drag on empty space to select several. Double-click to add a box.',
        panning: 'Drag to pan the view. Ctrl-drag on empty space selects with a box.',
        orbiting: 'Drag to orbit around the diagram. Drag on empty space pans.',
      },
      {
        gestures: { pan: 'modDrag', orbit: 'rightDrag', box: 'drag' },
        rest3d: 'Ctrl-drag on empty space to pan, right-drag to orbit, scroll to zoom.',
        restFlat: 'Drag on empty space to select several. Double-click to add a box.',
        panning: 'Panning the view. Drag on empty space selects with a box.',
        orbiting: 'Drag to orbit around the diagram. Ctrl-drag on empty space pans.',
      },
      {
        gestures: { pan: 'rightDrag', orbit: 'drag', box: 'modDrag' },
        rest3d: 'Right-drag to pan, drag on empty space to orbit, scroll to zoom.',
        restFlat: 'Ctrl-drag on empty space to select several. Double-click to add a box.',
        panning: 'Drag to pan the view. Ctrl-drag on empty space selects with a box.',
        orbiting: 'Drag to orbit around the diagram. Right-drag pans.',
      },
      {
        gestures: { pan: 'rightDrag', orbit: 'modDrag', box: 'drag' },
        rest3d: 'Right-drag to pan, Ctrl-drag on empty space to orbit, scroll to zoom.',
        restFlat: 'Drag on empty space to select several. Double-click to add a box.',
        panning: 'Panning the view. Drag on empty space selects with a box.',
        orbiting: 'Drag to orbit around the diagram. Right-drag pans.',
      },
    ]

    it.each(ARRANGEMENTS)('$gestures', ({ gestures, rest3d, restFlat, panning, orbiting }) => {
      const with_ = (patch: Partial<HintContext>) => contextHint(ctx({ gestures, keys: keyNames(false), ...patch }))
      expect(with_({ viewMode: '3d' })).toBe(rest3d)
      expect(with_({})).toBe(restFlat)
      expect(with_({ gesture: 'pan' })).toBe(panning)
      expect(with_({ gesture: 'orbit', viewMode: '3d' })).toBe(orbiting)
    })

    it('says no more than that the view pans where the Hand tool pans it: no box is drawn there', () => {
      expect(contextHint(ctx({ gesture: 'pan', tool: 'hand' }))).toBe('Drag to pan the view.')
    })
  })

  it('invites the first shape on an empty diagram, in either view', () => {
    const expected = 'Double-click anywhere to add a box. Pick other shapes from the rail on the left.'
    expect(contextHint(ctx({ empty: true }))).toBe(expected)
    expect(contextHint(ctx({ empty: true, viewMode: '3d' }))).toBe(expected)
  })

  it('names the move modifiers for the platform', () => {
    expect(contextHint(ctx({ gesture: 'move', selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toBe(
      'Hold Shift to stay on one axis, Option to duplicate, Cmd to move freely.',
    )
    expect(contextHint(ctx({ gesture: 'move', keys: keyNames(false), selection: { nodes: 2, edges: 0 } }))).toBe(
      'Hold Shift to stay on one axis, Alt to duplicate, Ctrl to move freely.',
    )
  })

  it('says what Alt does for a zone, where it does not duplicate', () => {
    const moving = contextHint(ctx({ gesture: 'move', keys: keyNames(false), selection: { nodes: 1, edges: 0, onlyKind: 'zone' } }))
    expect(moving).toContain('Hold Alt to move the zone alone')
    expect(moving).not.toContain('duplicate')
    const idle = contextHint(ctx({ keys: keyNames(false), selection: { nodes: 1, edges: 0, onlyKind: 'zone' } }))
    expect(idle).toContain('Hold Alt while dragging to move the zone alone')
  })

  it('says while the dot of a picked band of a Sankey is dragged what the drag does and the way back, and where the band has stopped the words of its plate, in both views and both keyboards alike', () => {
    const said = contextHint(ctx({ gesture: 'resize', bandBow: { held: null }, selection: { nodes: 0, edges: 1 } }))
    expect(said).toBe('Drag to bend the band. Esc puts it back.')
    expect(contextHint(ctx({ gesture: 'resize', viewMode: '3d', bandBow: { held: null }, keys: keyNames(false), selection: { nodes: 0, edges: 1 } }))).toBe(said)
    const held = contextHint(ctx({ gesture: 'resize', bandBow: { held: 'Bend -40,000, as far as it goes: more room between the bars gives more' }, selection: { nodes: 0, edges: 1 } }))
    expect(held).toBe('Bend -40,000, as far as it goes: more room between the bars gives more. Esc puts it back.')
    expect(held.length).toBeLessThanOrEqual(120)
    // A resize with no such dot in hand says what it said.
    expect(contextHint(ctx({ gesture: 'resize', bandBow: null, selection: { nodes: 1, edges: 0 } }))).toBe(contextHint(ctx({ gesture: 'resize', selection: { nodes: 1, edges: 0 } })))
  })

  it('says while a square of a picked loop is dragged which way is thinner and which rounder, in both keyboards alike and in 120 letters at the most', () => {
    const said = contextHint(ctx({ gesture: 'resize', loopWidth: true, selection: { nodes: 0, edges: 0 } }))
    expect(said).toBe('Drag towards the middle for a thinner loop, away from it for a rounder one. Esc cancels.')
    expect(said.length).toBeLessThanOrEqual(120)
    expect(contextHint(ctx({ gesture: 'resize', loopWidth: true, keys: keyNames(false), selection: { nodes: 0, edges: 0 } }))).toBe(said)
  })

  it('says while a point of a picked loop is dragged what the drag does, in both keyboards alike and in 120 letters at the most', () => {
    const said = contextHint(ctx({ gesture: 'move', loopPoint: true, homeLoop: { home: 'Home', end: 'East' }, selection: { nodes: 0, edges: 0 } }))
    expect(said).toBe('Drag the point to bend this side. Back on the line, it is removed. Esc cancels.')
    expect(said.length).toBeLessThanOrEqual(120)
    expect(contextHint(ctx({ gesture: 'move', loopPoint: true, keys: keyNames(false), selection: { nodes: 0, edges: 0 } }))).toBe(said)
  })

  it('names the modifiers of the handles, which differ between the views, for pictures and for artwork', () => {
    expect(contextHint(ctx({ gesture: 'resize', selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toBe(
      'Hold Shift to keep its proportions, Option to resize from the centre, Cmd to ignore the grid.',
    )
    expect(contextHint(ctx({ gesture: 'resize', keys: keyNames(false), selection: { nodes: 1, edges: 0, onlyKind: 'image' } }))).toBe(
      'Hold Shift to change its proportions, Alt to resize from the centre, Ctrl to ignore the grid.',
    )
    // Artwork keeps its proportions by itself, like a picture, and Shift frees them (the handles module, wave 4).
    expect(contextHint(ctx({ gesture: 'resize', selection: { nodes: 1, edges: 0, onlyKind: 'art' } }))).toBe(
      'Hold Shift to change its proportions, Option to resize from the centre, Cmd to ignore the grid.',
    )
    // In 3D the same gesture kind covers the height handle, so only what holds for both is promised.
    expect(contextHint(ctx({ gesture: 'resize', viewMode: '3d', selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toBe(
      'Drag to resize. Hold Cmd to ignore the grid. Esc cancels.',
    )
    expect(contextHint(ctx({ gesture: 'rotate' }))).toBe('It turns in 15° steps. Hold Shift to turn it freely. Esc cancels.')
    expect(contextHint(ctx({ gesture: 'lift', keys: keyNames(false) }))).toBe(
      'Drag up or down to lift it off its layer. Hold Ctrl to ignore the grid. Esc cancels.',
    )
  })

  it('talks about the end, not about duplicating, while a connector end is dragged', () => {
    const hint = contextHint(ctx({ gesture: 'move', handle: 'end', selection: { nodes: 0, edges: 1 } }))
    expect(hint).toBe(
      "Drag along a shape's edge to choose where the end attaches, or to its middle to attach automatically. Hold Cmd to place it freely. Esc cancels.",
    )
    // What matters most comes first: a narrow status bar cuts the sentence from the end.
    expect(hint.indexOf('attach automatically')).toBeLessThan(110)
    expect(contextHint(ctx({ gesture: 'move', handle: 'end', selection: { nodes: 0, edges: 1 }, keys: keyNames(false) }))).toContain(
      'Hold Ctrl to place it freely',
    )
  })

  it('says nothing about where an end attaches while a bend of the route is dragged', () => {
    const hint = contextHint(ctx({ gesture: 'move', handle: 'bend', selection: { nodes: 0, edges: 1 } }))
    expect(hint).toBe("Drag the bend to shape the connector's route. Hold Cmd to ignore the grid. Esc cancels.")
    expect(hint).not.toMatch(/attach|\bend\b/)
    expect(contextHint(ctx({ gesture: 'move', handle: 'bend', selection: { nodes: 0, edges: 1 }, keys: keyNames(false) }))).toContain(
      'Hold Ctrl to ignore the grid',
    )
  })

  it('says what each of a connector\'s handles does when it is not known which one is dragged', () => {
    const hint = contextHint(ctx({ gesture: 'move', selection: { nodes: 0, edges: 2 } }))
    expect(hint).toBe('Drop an end on a shape to attach it there. Drag a bend to shape the route. Esc cancels.')
    expect(hint).not.toContain('duplicate')
  })

  it('says what it said before the press for as long as a press on the line of a connector bends nothing', () => {
    const selection = { nodes: 0, edges: 1 }
    const pressed = ctx({ gesture: 'move', handle: 'still', selection })
    expect(contextHint(pressed)).toBe(contextHint(ctx({ selection })))
    expect(statusHint(pressed, { bendsAside: 'Why it shows no bend point.', view: 'A view' })).toBe('Why it shows no bend point.')
    expect(connectorHandle('line')).toBe('still')
  })

  it('tells which of a connector\'s handles is pressed from the name the handles module gives it', () => {
    expect(connectorHandle('end:source')).toBe('end')
    expect(connectorHandle('end:target')).toBe('end')
    expect(connectorHandle('waypoint:2')).toBe('bend')
    expect(connectorHandle('mid:0')).toBe('bend')
    // A shape's handles are not a connector's, and nothing pressed is nothing known.
    expect(connectorHandle('resize:ne')).toBeNull()
    expect(connectorHandle('axis:x')).toBeNull()
    expect(connectorHandle(null)).toBeNull()
  })

  it('keeps the move hint for a shape whatever handle was last pressed', () => {
    expect(contextHint(ctx({ gesture: 'move', handle: 'bend', selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toBe(
      'Hold Shift to stay on one axis, Option to duplicate, Cmd to move freely.',
    )
  })

  it('says what a carry to another layer would do, in place of what Shift means in a move', () => {
    const says = 'Moves to “Experience”. Let go to do it. Esc puts it back.'
    for (const onlyKind of ['box', 'zone'] as const) {
      const carried = ctx({ gesture: 'move', viewMode: '3d', layerCarry: says, selection: { nodes: 1, edges: 0, onlyKind } })
      expect(contextHint(carried)).toBe(says)
      expect(statusHint(carried, { view: 'The view speaks.' })).toBe(says)
    }
  })

  it('says what letting go would do while a dragged shape rests over another, in place of the move\'s own sentence', () => {
    const says = 'Let go to put Evals inside CI pipeline. Move away to keep moving it, hold Ctrl to lay it on top. Esc cancels.'
    const held = ctx({ gesture: 'move', dropInto: says, selection: { nodes: 1, edges: 0, onlyKind: 'box' } })
    expect(contextHint(held)).toBe(says)
    expect(statusHint(held, { view: 'The view speaks.' })).toBe(says)
    expect(contextHint(ctx({ gesture: 'move', dropInto: null, selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toBe('Hold Shift to stay on one axis, Option to duplicate, Cmd to move freely.')
  })

  it('says which layer a dragged thing is on once it has joined the layer beside, in place of the move\'s own sentence; going inside another shape speaks first', () => {
    const says = acrossJoinedSays({ name: 'Data' }, { name: 'Web' }, 'Ctrl')
    for (const onlyKind of ['box', 'zone'] as const) {
      const held = ctx({ gesture: 'move', viewMode: '3d', layerAcross: says, selection: { nodes: 1, edges: 0, onlyKind } })
      expect(contextHint(held)).toBe(says)
      expect(statusHint(held, { view: 'The view speaks.' })).toBe(says)
      const inside = 'Let go to put Evals inside CI pipeline. Esc cancels.'
      expect(contextHint({ ...held, dropInto: inside })).toBe(inside)
    }
  })

  it('says of the layers of a drag no more letters than a dragged zone is told, whatever the names and the keyboard', () => {
    const long = { name: 'A layer whose name runs on and on. '.repeat(9) }
    for (const keys of [keyNames(true), keyNames(false)]) {
      const zoneTold = contextHint(ctx({ gesture: 'move', keys, selection: { nodes: 1, edges: 0, onlyKind: 'zone' } }))
      for (const sentence of [acrossJoinedSays(long, long, keys.mod), acrossKeptSays(long, keys.mod), acrossLockedSays(long, long)]) expect(sentence.length).toBeLessThanOrEqual(zoneTold.length)
    }
  })

  it('says how a connector end is moved (section 4.14) while one connector is selected', () => {
    const hint = contextHint(ctx({ selection: { nodes: 0, edges: 1 } }))
    expect(hint).toBe(
      "Drag an end along a shape's edge to choose where it attaches, or to its middle to attach automatically. Double-click or press Enter for its options.",
    )
    // A connector follows a shape's rule: its options as a shape's, its label in place on the rename's chord.
    expect(contextHint(ctx({ selection: { nodes: 0, edges: 1 }, commandKeys: { rename: '⇧⏎' } }))).toBe(`${hint} ⇧⏎ labels it.`)
  })

  it('describes placing and connecting as in the pointer map', () => {
    expect(contextHint(ctx({ tool: 'place', placing: { kind: 'cylinder' } }))).toBe(
      'Click, or press Enter, to drop the shape. Hold Shift to drop several. Esc cancels.',
    )
    expect(contextHint(ctx({ tool: 'place', placing: { kind: 'image', imageSrc: 'data:,' } }))).toBe(
      'Click to drop the image. Esc cancels.',
    )
    expect(contextHint(ctx({ gesture: 'connect' }))).toBe(
      'Release on a shape to connect. Release on empty space to choose a shape to connect to. Cmd + drag a dot makes a loop.',
    )
    expect(contextHint(ctx({ tool: 'connect' }))).toBe(
      'Drag from one shape to another, or click one and then the other. Cmd + drag makes a loop. Esc goes back to selecting.',
    )
  })

  it('with the Connect tool at rest names the key that makes a loop as the keyboard has it, in 120 letters at the most', () => {
    const atRest = (isMac: boolean) => contextHint(ctx({ tool: 'connect', keys: keyNames(isMac) }))
    expect(atRest(false)).toBe('Drag from one shape to another, or click one and then the other. Ctrl + drag makes a loop. Esc goes back to selecting.')
    expect(atRest(true)).toBe('Drag from one shape to another, or click one and then the other. Cmd + drag makes a loop. Esc goes back to selecting.')
    for (const isMac of [false, true]) expect(atRest(isMac).length).toBeLessThanOrEqual(120)
  })

  it('promises a new shape on empty space only for a drag from a connection dot, never for the Connect tool', () => {
    // The Connect tool joins shapes that exist; its gesture also covers the wait for the second click.
    const withTool = contextHint(ctx({ tool: 'connect', gesture: 'connect' }))
    expect(withTool).toBe('Release on, or click, the shape to connect to. Click the same shape again to connect it to itself. Esc cancels.')
    expect(withTool).not.toContain('empty space')
    expect(contextHint(ctx({ tool: 'select', gesture: 'connect' }))).toContain('Release on empty space to choose a shape to connect to')
  })

  describe('a connector that is dragged from a dot says how a loop is made, in both views', () => {
    const PLAIN = 'Release on a shape to connect. Release on empty space to choose a shape to connect to.'
    const dragged = (patch: Partial<HintContext> = {}, isMac = false) => contextHint(ctx({ gesture: 'connect', firstTakesLoop: true, keys: keyNames(isMac), ...patch }))

    it('names the key as the keyboard in front of the person has it, after its two sentences', () => {
      expect(dragged()).toBe(`${PLAIN} Ctrl + drag a dot makes a loop.`)
      expect(dragged({}, true)).toBe(`${PLAIN} Cmd + drag a dot makes a loop.`)
    })

    it('is 120 letters at the most with the key written out as a word, on both keyboards', () => {
      for (const isMac of [false, true]) expect(dragged({}, isMac).length).toBeLessThanOrEqual(120)
      expect(dragged().length).toBe(118)
    })

    it('says the same in the 3D view', () => {
      expect(dragged({ viewMode: '3d' })).toBe(dragged({ viewMode: '2d' }))
      expect(dragged({ viewMode: '3d' }, true)).toBe(`${PLAIN} Cmd + drag a dot makes a loop.`)
    })

    it('says it from a dot of a zone as from any shape, and is silent about the loop with the Connect tool', () => {
      expect(dragged({ firstTakesLoop: false })).toBe(dragged())
      expect(dragged({ tool: 'connect' })).not.toContain('loop')
    })
  })

  describe('a connector that is dragged from a dot over a zone that takes it', () => {
    const over = (pulledOntoZone: string, patch: Partial<HintContext> = {}) => contextHint(ctx({ gesture: 'connect', firstTakesLoop: true, pulledOntoZone, ...patch }))

    it('names the zone that a release connects to, in one sentence, in both views', () => {
      expect(over('Team')).toBe('Release to connect to "Team". Esc cancels.')
      expect(over('Team', { viewMode: '3d' })).toBe(over('Team', { viewMode: '2d' }))
    })

    it('is 120 letters at the most with the longest name, which is cut', () => {
      const long = over('The whole platform team of the second floor and their guests')
      expect(long).toBe('Release to connect to "The whole platform team…". Esc cancels.')
      expect(long.length).toBeLessThanOrEqual(120)
    })

    it('says "this zone" of a zone with no name', () => {
      expect(over('')).toBe('Release to connect to this zone. Esc cancels.')
      expect(over('  ')).toBe('Release to connect to this zone. Esc cancels.')
    })

    it('leaves the sentence of the Connect tool as it is, over a zone too', () => {
      expect(over('Team', { tool: 'connect' })).toBe(contextHint(ctx({ tool: 'connect', gesture: 'connect', firstTakesLoop: true })))
    })
  })

  describe('the Connect tool after its first click', () => {
    const waits = (firstTakesLoop?: boolean) => contextHint(ctx({ tool: 'connect', gesture: 'connect', firstTakesLoop }))
    const WITH_THE_LOOP = 'Release on, or click, the shape to connect to. Click the same shape again to connect it to itself. Esc cancels.'

    it('on a zone, which takes no loop, promises none', () => {
      expect(waits(false)).toBe('Release on, or click, the shape to connect to. Esc cancels.')
    })

    it('on a shape that takes a loop says how one is made, as it always did', () => {
      expect(waits(true)).toBe(WITH_THE_LOOP)
    })

    it('where the first shape is not known says the loop too', () => {
      expect(waits()).toBe(WITH_THE_LOOP)
    })
  })

  describe('while only some shapes are shown', () => {
    const showing = { shown: 12, total: 41 }

    it('the hint of show only names the key of Show everything as the registry prints it, and leaves it out where the command has none', () => {
      const said = (showAll?: string) => contextHint(ctx({ showing, commandKeys: { showAll } }))
      expect(said('Alt+Shift+Q')).toBe('Showing only 12 of 41 shapes. Press Esc or Alt+Shift+Q to show everything.')
      expect(said('⌥⇧Q')).toBe('Showing only 12 of 41 shapes. Press Esc or ⌥⇧Q to show everything.')
      expect(said()).toBe('Showing only 12 of 41 shapes. Press Esc to show everything.')
      expect(contextHint(ctx({ showing, keys: keyNames(false) }))).toBe(said())
    })

    it('says how many are on the stage and how to get the rest back, in the keys of the platform', () => {
      expect(contextHint(ctx({ showing, commandKeys: { showAll: '⌥⇧Q' } }))).toBe('Showing only 12 of 41 shapes. Press Esc or ⌥⇧Q to show everything.')
      expect(contextHint(ctx({ showing: { shown: 1, total: 1 } }))).toContain('1 of 1 shape.')
    })

    it('a layer an agent set aside is said after it and before the cut, with the way back that works', () => {
      const aside = ['People and surfaces']
      expect(contextHint(ctx({ aside }))).toBe('People and surfaces is hidden here by an agent. Show everything brings it back.')
      expect(contextHint(ctx({ aside, showing }))).toContain('Showing only 12 of 41 shapes')
      expect(contextHint(ctx({ aside: [] }))).toBe(contextHint(ctx({})))
    })

    it('a layer that the person hid themselves is said without naming who hid it, and so are layers of both kinds in one sentence', () => {
      expect(contextHint(ctx({ aside: ['People and surfaces'], asideByPerson: true }))).toBe('People and surfaces is hidden here. Show everything brings it back.')
      expect(contextHint(ctx({ aside: ['Data', 'Archive'], asideByPerson: true }))).toBe('Data, Archive are hidden here. Show everything brings them back.')
    })

    it('comes before "where you are" inside a shape, because Esc brings the shapes back first', () => {
      expect(contextHint(ctx({ showing, inside: 'Checkout' }))).toContain('Showing only 12 of 41 shapes')
    })

    it('gives way to a selection, a tool, a drag and typing, and says nothing while everything is shown', () => {
      expect(contextHint(ctx({ showing, selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toContain('Drag to move it')
      expect(contextHint(ctx({ showing, tool: 'hand' }))).toBe('Drag to pan. Scroll to zoom.')
      expect(contextHint(ctx({ showing, gesture: 'marquee' }))).toContain('Drag across the shapes')
      expect(contextHint(ctx({ showing, editing: true }))).toContain('Type the text')
      expect(contextHint(ctx({ showing: null }))).toBe('Cmd-drag on empty space to select several. Double-click to add a box.')
    })
  })

  it('lets a drag in progress win over the tool, the selection and text editing', () => {
    const busy = ctx({ tool: 'place', placing: { kind: 'box' }, editing: true, gesture: 'orbit' })
    expect(contextHint(busy)).toBe('Drag to orbit around the diagram. Drag on empty space pans.')
  })

  it('puts text editing ahead of the tool', () => {
    expect(contextHint(ctx({ editing: true, tool: 'connect', selection: { nodes: 1, edges: 0 } }))).toBe(
      'Type the text. Enter finishes, Shift+Enter starts a new line.',
    )
  })

  it('adapts the Hand tool to the view', () => {
    expect(contextHint(ctx({ tool: 'hand' }))).toBe('Drag to pan. Scroll to zoom.')
    expect(contextHint(ctx({ tool: 'hand', viewMode: '3d' }))).toBe('Drag to pan, Option-drag to orbit, scroll to zoom.')
    expect(contextHint(ctx({ tool: 'hand', viewMode: '3d', keys: keyNames(false) }))).toBe(
      'Drag to pan, Alt-drag to orbit, scroll to zoom.',
    )
  })

  it('says how the view zooms by the choice of scrolling, at rest in 3D and with the Hand tool: a plain scroll only where it zooms', () => {
    expect(contextHint(ctx({ viewMode: '3d', scroll: 'zoom' }))).toBe('Drag on empty space to pan, right-drag to orbit, scroll to zoom.')
    expect(contextHint(ctx({ viewMode: '3d', scroll: 'pan' }))).toBe('Drag on empty space to pan, right-drag to orbit, pinch or Cmd-scroll to zoom.')
    expect(contextHint(ctx({ viewMode: '3d', scroll: 'byDevice' }))).toBe('Drag on empty space to pan, right-drag to orbit, mouse wheel or pinch to zoom.')
    expect(contextHint(ctx({ tool: 'hand', scroll: 'pan' }))).toBe('Drag to pan. Pinch or Cmd-scroll to zoom.')
    expect(contextHint(ctx({ tool: 'hand', scroll: 'pan', keys: keyNames(false) }))).toBe('Drag to pan. Pinch or Ctrl-scroll to zoom.')
    expect(contextHint(ctx({ tool: 'hand', scroll: 'byDevice' }))).toBe('Drag to pan. Mouse wheel or pinch to zoom.')
    expect(contextHint(ctx({ tool: 'hand', viewMode: '3d', scroll: 'pan' }))).toBe('Drag to pan, Option-drag to orbit, pinch or Cmd-scroll to zoom.')
    expect(contextHint(ctx({ tool: 'hand', viewMode: '3d', scroll: 'byDevice' }))).toBe('Drag to pan, Option-drag to orbit, mouse wheel or pinch to zoom.')
  })

  it('talks about what is selected', () => {
    expect(contextHint(ctx({ selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toContain('Drag a side dot')
    expect(contextHint(ctx({ viewMode: '3d', selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toContain(
      'Drag the upright arrow to lift it',
    )
    expect(contextHint(ctx({ selection: { nodes: 0, edges: 1 } }))).toContain('press Enter for its options')
    expect(contextHint(ctx({ selection: { nodes: 0, edges: 3 } }))).toContain('Restyle them together')
    expect(contextHint(ctx({ selection: { nodes: 3, edges: 2 } }))).toContain('Arrange menu')
  })

  it('says in the 3D view how the pointer takes the one selected shape to another layer', () => {
    expect(contextHint(ctx({ viewMode: '3d', selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toBe(
      'Drag to move it on its layer. Hold Shift and drag up or down to move it to another layer. Drag the upright arrow to lift it. Press Enter for its options.',
    )
  })

  describe('the way to another layer in the 3D view, for a zone and for several shapes at rest', () => {
    const ZONE = 'Drag to move the zone and the shapes inside it. Hold Shift and drag up or down to move them to another layer.'
    const SEVERAL = 'Drag to move them together. Hold Shift and drag up or down to move them to another layer.'
    const zone = { nodes: 1, edges: 0, onlyKind: 'zone' } as const
    const several = [
      { nodes: 2, edges: 0 },
      { nodes: 3, edges: 2 },
      { nodes: 1, edges: 1 },
    ]
    const in3d = (selection: HintContext['selection'], patch: Partial<HintContext> = {}): string => contextHint(ctx({ viewMode: '3d', selection, ...patch }))

    it('tells a selected zone that Shift and a drag up or down takes it, with its shapes, to another layer', () => {
      for (const isMac of [false, true]) expect(in3d(zone, { keys: keyNames(isMac) })).toBe(ZONE)
    })

    it('tells several selected shapes the same way, with connectors selected beside them too', () => {
      for (const isMac of [false, true]) expect(several.map((selection) => in3d(selection, { keys: keyNames(isMac) }))).toEqual(several.map(() => SEVERAL))
    })

    it('names the key as the keyboard’s table does, in the sentence of one plain shape too', () => {
      const keys = { ...keyNames(true), shift: 'Maj' }
      const told = [zone, several[0], { nodes: 1, edges: 0, onlyKind: 'box' } as const].map((selection) => in3d(selection, { keys }))
      expect(told.map((sentence) => /\. Hold Maj and drag up or down to move (it|them) to another layer\./.test(sentence))).toEqual([true, true, true])
    })

    it('is 120 letters at the most', () => {
      expect([ZONE.length, SEVERAL.length]).toEqual([109, 89])
    })

    it('leaves the flat view what it says of a zone and of several shapes', () => {
      expect(contextHint(ctx({ selection: zone }))).toBe('Drag to move the zone and the shapes inside it. Hold Option while dragging to move the zone alone.')
      expect(several.map((selection) => contextHint(ctx({ selection })))).toEqual(several.map(() => 'Drag to move them together. Use the Arrange menu to line them up or space them evenly.'))
    })

    it('lets a lock speak first, and a whole group keep its own sentence', () => {
      expect(in3d({ ...zone, locked: true })).toBe('This shape is locked: it stays where it is. Unlock it from the Edit menu to move or resize it.')
      expect(in3d({ nodes: 3, edges: 0, locked: true })).toBe('These shapes are locked. Unlock them from the Edit menu to change them.')
      expect(in3d({ nodes: 3, edges: 0, group: { kind: 'whole', shapes: 3, notSelected: 0 } })).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it.')
    })
  })

  describe('a drag onto the sheet of the layer beside, told at rest in the 3D view to a selection that it would take there', () => {
    const SHAPE = 'Drag it onto the sheet beside to move it to that layer. Hold Shift and drag up or down to move it to another layer.'
    const ZONE = 'Drag it onto the sheet beside and its shapes go with it. Hold Shift and drag up or down to move them to another layer.'
    const SEVERAL = 'Drag them to the sheet beside to move them to that layer. Hold Shift and drag up or down to move them to another layer.'
    const shape = { nodes: 1, edges: 0, onlyKind: 'box', besideTakes: true } as const
    const zone = { nodes: 1, edges: 0, onlyKind: 'zone', besideTakes: true } as const
    const several = [
      { nodes: 2, edges: 0, besideTakes: true },
      { nodes: 3, edges: 2, besideTakes: true },
      { nodes: 1, edges: 1, besideTakes: true },
    ]
    const in3d = (selection: HintContext['selection'], patch: Partial<HintContext> = {}): string => contextHint(ctx({ viewMode: '3d', selection, ...patch }))

    it('is the first sentence for one plain shape, for a zone and for several shapes, on both keyboards, and the way to another floor follows it', () => {
      for (const isMac of [false, true]) {
        const keys = keyNames(isMac)
        expect([in3d(shape, { keys }), in3d(zone, { keys }), ...several.map((selection) => in3d(selection, { keys }))]).toEqual([SHAPE, ZONE, SEVERAL, SEVERAL, SEVERAL])
      }
    })

    it('is 60 letters at the most and names no key of the keyboard’s table; each line is 120 letters at the most', () => {
      const first = (line: string): string => line.slice(0, line.indexOf('.') + 1)
      expect([SHAPE, ZONE, SEVERAL].map((line) => first(line).length)).toEqual([55, 56, 57])
      expect([SHAPE.length, ZONE.length, SEVERAL.length]).toEqual([115, 118, 119])
      const keys = { ...keyNames(true), shift: 'Maj' }
      expect([shape, zone, several[0]].map((selection) => in3d(selection, { keys }))).toEqual([SHAPE, ZONE, SEVERAL].map((line) => `${first(line)} ${line.slice(first(line).length + 1).replace('Shift', 'Maj')}`))
    })

    it('is not said in the flat view: the lines there are what they are without it', () => {
      for (const selection of [shape, zone, ...several]) {
        const { besideTakes: _told, ...plain } = selection
        expect(contextHint(ctx({ selection }))).toBe(contextHint(ctx({ selection: plain })))
      }
    })

    it('lets a locked shape, locked shapes, a whole group, one shape of a group and a shape with a diagram inside say their own lines', () => {
      const speakFirst: Array<HintContext['selection']> = [
        { nodes: 1, edges: 0, onlyKind: 'box', locked: true },
        { nodes: 3, edges: 0, locked: true },
        { nodes: 3, edges: 0, group: { kind: 'whole', shapes: 3, notSelected: 0 } },
        { nodes: 1, edges: 0, onlyKind: 'box', group: { kind: 'one', shapes: 3 } },
        { nodes: 1, edges: 0, onlyKind: 'box', hasDiagram: true },
      ]
      for (const selection of speakFirst) expect(in3d({ ...selection, besideTakes: true })).toBe(in3d(selection))
    })
  })

  describe('the one sentence of a selection that can change its layer, where a line has room for one', () => {
    /** The letters that the foot line of the simple interface holds whole in a window 1,280 px wide, in the 3D view, where the layer in hand has a name of 16 letters. */
    const ROOM = 79
    const zone = { nodes: 1, edges: 0, onlyKind: 'zone' } as const
    const shape = { nodes: 1, edges: 0, onlyKind: 'box' } as const
    const several = { nodes: 3, edges: 1 }
    const beside = { besideTakes: true }
    /** The five selections whose line comes down to one sentence, each with that sentence as it reads with the key "Shift". */
    const SHORT: ReadonlyArray<readonly [HintContext['selection'], string]> = [
      [{ ...shape, ...beside }, 'Drag it onto the sheet beside to move it to that layer.'],
      [{ ...zone, ...beside }, 'Drag it onto the sheet beside and its shapes go with it.'],
      [{ ...several, ...beside }, 'Drag them to the sheet beside to move them to that layer.'],
      [zone, 'Hold Shift and drag up or down to move it and its shapes to another layer.'],
      [several, 'Hold Shift and drag up or down to move them to another layer.'],
    ]
    const in3d = (selection: HintContext['selection'], keys: HintContext['keys']): string => contextHint(ctx({ viewMode: '3d', selection, keys }))

    it('is the drag onto the sheet beside where a layer stands beside, else the way by Shift, on both keyboards', () => {
      for (const isMac of [false, true]) {
        const keys = keyNames(isMac)
        expect(SHORT.map(([selection]) => layerChangeInOneSentence(in3d(selection, keys), keys))).toEqual(SHORT.map(([, short]) => short))
      }
    })

    it('names the key as the keyboard’s table does', () => {
      const keys = { ...keyNames(true), shift: 'Maj' }
      expect(SHORT.map(([selection]) => layerChangeInOneSentence(in3d(selection, keys), keys))).toEqual(SHORT.map(([, short]) => short.replace('Shift', 'Maj')))
      // A line that was written with another word for the key is not one of the five.
      expect(SHORT.map(([selection]) => layerChangeInOneSentence(in3d(selection, keyNames(true)), keys))).toEqual([null, null, null, null, null])
    })

    it('is 55, 56, 57, 74 and 61 letters: each stands whole in the foot line’s room', () => {
      expect(SHORT.map(([, short]) => short.length)).toEqual([55, 56, 57, 74, 61])
      expect(SHORT.every(([, short]) => short.length <= ROOM)).toBe(true)
    })

    it('answers nothing for every other line of a selection, in the flat view and in the 3D view', () => {
      const keys = keyNames(true)
      const selections: Array<HintContext['selection']> = [
        { nodes: 0, edges: 0 },
        shape,
        zone,
        several,
        { nodes: 2, edges: 0 },
        { ...shape, locked: true },
        { ...zone, locked: true },
        { nodes: 3, edges: 0, locked: true },
        { ...shape, hasDiagram: true },
        { ...shape, group: { kind: 'one', shapes: 3 } },
        { nodes: 3, edges: 0, group: { kind: 'whole', shapes: 3, notSelected: 0 } },
        { nodes: 1, edges: 0, onlyKind: 'note', stickyNote: true },
        { nodes: 1, edges: 0, onlyKind: 'text' },
        { nodes: 1, edges: 0, onlyKind: 'image', givesFile: true },
        { nodes: 0, edges: 1 },
        { nodes: 0, edges: 3 },
      ]
      const written = (['2d', '3d'] as const).flatMap((viewMode) => [false, true].flatMap((besideTakes) => selections.map((selection) => contextHint(ctx({ viewMode, selection: { ...selection, besideTakes }, keys })))))
      const five = new Set(SHORT.map(([selection]) => in3d(selection, keys)))
      const others = [...new Set(written)].filter((line) => !five.has(line))
      expect([five.size, others.length]).toEqual([5, 16])
      expect(others.map((line) => layerChangeInOneSentence(line, keys))).toEqual(others.map(() => null))
      // One plain shape with no layer beside says four things and keeps them.
      expect(layerChangeInOneSentence(in3d(shape, keys), keys)).toBeNull()
    })
  })

  it('explains why a locked selection will not move', () => {
    expect(contextHint(ctx({ selection: { nodes: 1, edges: 0, onlyKind: 'box', locked: true } }))).toBe(
      // Its text can still be edited (section 4.2), so "to change it" would promise too little.
      'This shape is locked: it stays where it is. Unlock it from the Edit menu to move or resize it.',
    )
    expect(contextHint(ctx({ selection: { nodes: 4, edges: 1, locked: true } }))).toBe(
      'These shapes are locked. Unlock them from the Edit menu to change them.',
    )
  })

  describe('inside the diagram of a shape', () => {
    it('says where you are and how to get back when nothing else is going on, in either view', () => {
      expect(contextHint(ctx({ inside: 'Checkout' }))).toBe('Inside Checkout. Press Esc to go back.')
      expect(contextHint(ctx({ inside: 'Checkout', viewMode: '3d' }))).toBe('Inside Checkout. Press Esc to go back.')
    })

    it('does not say "Inside" twice for a diagram that is still named after its shape', () => {
      expect(contextHint(ctx({ inside: 'Inside Payment service' }))).toBe('Inside Payment service. Press Esc to go back.')
      expect(contextHint(ctx({ inside: 'Inside this shape' }))).toBe('Inside this shape. Press Esc to go back.')
      // Only as a word of its own: "Insider trading" is a name like any other.
      expect(contextHint(ctx({ inside: 'Insider trading' }))).toBe('Inside Insider trading. Press Esc to go back.')
    })

    it('invites the first shape of an empty diagram and still shows the way back', () => {
      expect(contextHint(ctx({ inside: 'Checkout', empty: true }))).toBe(
        'Inside Checkout. Double-click anywhere to add a box, or press Esc to go back.',
      )
    })

    it('gives way to anything more specific: a selection, a tool, a drag, typing', () => {
      const inside = { inside: 'Checkout' }
      expect(contextHint(ctx({ ...inside, selection: { nodes: 1, edges: 0, onlyKind: 'box' } }))).toContain('Drag to move it')
      expect(contextHint(ctx({ ...inside, tool: 'connect' }))).toContain('Drag from one shape to another')
      expect(contextHint(ctx({ ...inside, tool: 'hand' }))).toBe('Drag to pan. Scroll to zoom.')
      expect(contextHint(ctx({ ...inside, gesture: 'marquee' }))).toContain('Drag across the shapes')
      expect(contextHint(ctx({ ...inside, editing: true }))).toContain('Type the text')
    })

    it('says nothing of the kind while the root diagram is open', () => {
      expect(contextHint(ctx({ inside: null }))).toBe('Cmd-drag on empty space to select several. Double-click to add a box.')
      expect(contextHint(ctx({ inside: undefined, empty: true }))).toContain('Double-click anywhere to add a box. Pick')
    })

    it('cuts a long name short, so the way back still fits on the line', () => {
      const long = 'What happens to an order between the moment it is placed and the moment it ships'
      const hint = contextHint(ctx({ inside: long, empty: true }))
      expect(hint).toBe('Inside What happens to an order between the mo… Double-click anywhere to add a box, or press Esc to go back.')
      expect(hint.length).toBeLessThanOrEqual(120)
    })

    it('copes with a name that ends its own sentence, spans lines or is missing', () => {
      expect(contextHint(ctx({ inside: 'What happens next?' }))).toBe('Inside What happens next? Press Esc to go back.')
      expect(contextHint(ctx({ inside: 'Order\n  service' }))).toBe('Inside Order service. Press Esc to go back.')
      expect(contextHint(ctx({ inside: '' }))).toBe('Inside this shape. Press Esc to go back.')
    })
  })

  it('says of a layer that is moved by its name first that Shift raises it, in a clause without its name, then which layer the drag moves, in 120 letters at the most with a long name', () => {
    const said = (layerInHand: string) => contextHint(ctx({ viewMode: '3d', gesture: 'layerMove', layerInHand }))
    expect(said('Compute')).toBe('Hold Shift and drag to raise; this drag moves “Compute”. Esc puts it back.')
    expect(said('  ')).toBe('Hold Shift and drag to raise; this drag moves “Unnamed layer”. Esc puts it back.')
    const long = said('The storage of every region of the old and of the new estate')
    expect(long.length).toBeLessThanOrEqual(120)
    expect(long).toMatch(/^Hold Shift and drag to raise; this drag moves “The storage of every .+”\. Esc puts it back\.$/)
  })

  describe('while layers are ticked', () => {
    const MERGE = 'Alt+Shift+M'
    const said = (ticked: number, patch: Partial<HintContext> = {}) => contextHint(ctx({ viewMode: '3d', ticked, keys: keyNames(false), commandKeys: { merge: MERGE }, ...patch }))

    it('says in the 3D view first that a right click on a tick merges them, then how many are ticked, in 120 letters at the most', () => {
      expect(said(3)).toBe('Right-click a tick to merge them; 3 layers are ticked. Alt+Shift+M merges them too. Ctrl-click unticks a name.')
      expect(said(2, { keys: keyNames(true) })).toBe('Right-click a tick to merge them; 2 layers are ticked. Alt+Shift+M merges them too. Cmd-click unticks a name.')
      expect(said(3, { commandKeys: {} })).toBe('Right-click a tick to merge them; 3 layers are ticked. Ctrl-click unticks a name.')
      expect(said(128, { commandKeys: { merge: 'Option+Shift+M' } }).length).toBeLessThanOrEqual(120)
    })

    it('says with one layer ticked first how a second is ticked', () => {
      expect(said(1)).toBe('Ctrl-click a name to tick it too; 1 layer is ticked. Right-click a tick to merge the ticked layers.')
      expect(said(1, { keys: keyNames(true) })).toBe('Cmd-click a name to tick it too; 1 layer is ticked. Right-click a tick to merge the ticked layers.')
    })

    it('speaks with nothing selected only: a selected shape or connector says its own, and so do a drag and an armed tool', () => {
      const selected = { selection: { nodes: 1, edges: 0 } }
      const line = { selection: { nodes: 0, edges: 1 } }
      expect(said(2, selected)).toBe(contextHint(ctx({ viewMode: '3d', keys: keyNames(false), commandKeys: { merge: MERGE }, ...selected })))
      expect(said(2, line)).toBe(contextHint(ctx({ viewMode: '3d', keys: keyNames(false), commandKeys: { merge: MERGE }, ...line })))
      expect(said(2, selected)).not.toBe(said(2))
      expect(said(2, { gesture: 'move', ...selected })).toBe(contextHint(ctx({ viewMode: '3d', gesture: 'move', keys: keyNames(false), ...selected })))
      expect(said(2, { tool: 'connect' })).toBe(contextHint(ctx({ viewMode: '3d', tool: 'connect', keys: keyNames(false) })))
    })

    it('says nothing of them in the flat view, where no name stands on the stage, nor while none is ticked', () => {
      expect(said(2, { viewMode: '2d' })).toBe(contextHint(ctx({ viewMode: '2d', keys: keyNames(false) })))
      expect(said(0)).toBe(contextHint(ctx({ viewMode: '3d', keys: keyNames(false) })))
    })

    it('speaks in the AI factory interface after what the keys do where the keyboard is, and before the place', () => {
      const context = ctx({ viewMode: '3d', ticked: 2, keys: keyNames(false), commandKeys: { merge: MERGE }, inside: 'Orders' })
      expect(statusHint(context, { focus: 'Space ticks the row.' })).toBe('Space ticks the row.')
      expect(statusHint(context, { view: 'Add a step.' })).toBe(said(2))
    })
  })

  it('has a sentence for every gesture and every tool, with no symbols or shouting', () => {
    const gestures: GestureKind[] = ['move', 'marquee', 'connect', 'homeLoop', 'resize', 'rotate', 'lift', 'layerRaise', 'layerMove', 'pan', 'orbit']
    const tools: Tool[] = ['select', 'hand', 'connect', 'place']
    const sentences = [
      ...gestures.map((gesture) => contextHint(ctx({ gesture }))),
      contextHint(ctx({ tool: 'connect', gesture: 'connect' })),
      contextHint(ctx({ showing: { shown: 120, total: 1410 } })),
      ...tools.flatMap((tool) => [contextHint(ctx({ tool })), contextHint(ctx({ tool, viewMode: '3d' }))]),
    ]
    for (const sentence of sentences) {
      expect(sentence).toMatch(/^[A-Z].*\.$/)
      // Interface language rules: no middle dots, no arrows, no all-caps words (Esc and 3D-style tokens are fine).
      expect(sentence).not.toMatch(/[·→]/)
      expect(sentence).not.toMatch(/\b[A-Z]{4,}\b/)
      expect(sentence.length).toBeLessThanOrEqual(120)
    }
  })
})

describe('the rule of the keys on the status line: Enter or a double click for the options, the rename’s chord to rename', () => {
  const one = { nodes: 1, edges: 0, onlyKind: 'box' as const }

  it('names the chord it is handed for the rename, and is whole without it where the command has no key', () => {
    expect(contextHint(ctx({ selection: one, commandKeys: { rename: '⇧⏎' } }))).toBe(
      'Drag to move it. Double-click or press Enter for its options, ⇧⏎ to rename it. Drag a side dot to connect it.',
    )
    expect(contextHint(ctx({ selection: one }))).toBe('Drag to move it. Double-click or press Enter for its options. Drag a side dot to connect it.')
  })

  // Longer, and at the largest text a window of 1280 px has no room for the text size pair and the corner beside it.
  it('stays within 120 letters with the chord of the rename as Windows and Linux write it', () => {
    expect(contextHint(ctx({ selection: one, commandKeys: { rename: 'Shift+Enter' } })).length).toBeLessThanOrEqual(120)
  })

  it.each(['text', 'note'] as const)('says of a %s that a double click types in it: its words are all it is', (onlyKind) => {
    const selection = { nodes: 1, edges: 0, onlyKind }
    expect(contextHint(ctx({ selection, commandKeys: { rename: '⇧⏎' } }))).toBe(
      'Drag to move it. Double-click or press ⇧⏎ to type in it, Enter for its options. Drag a side dot to connect it.',
    )
    expect(contextHint(ctx({ selection }))).toBe('Drag to move it. Double-click to type in it, Enter for its options. Drag a side dot to connect it.')
  })

  it('says of a sticky note that a double click edits it as Markdown and that the chord of the rename types in it, within 120 letters', () => {
    const selection = { nodes: 1, edges: 0, onlyKind: 'note' as const, stickyNote: true }
    expect(contextHint(ctx({ selection, commandKeys: { rename: '⇧⏎' } }))).toBe('Drag to move it. Double-click to edit it as Markdown, ⇧⏎ to type in it, Enter for its options.')
    expect(contextHint(ctx({ selection }))).toBe('Drag to move it. Double-click to edit it as Markdown, Enter for its options.')
    expect(contextHint(ctx({ selection, commandKeys: { rename: 'Shift+Enter' } })).length).toBeLessThanOrEqual(120)
  })

  it('says of a file shape that a double click gives its file back: its options are on Enter', () => {
    const selection = { nodes: 1, edges: 0, onlyKind: 'image' as const, givesFile: true }
    expect(contextHint(ctx({ selection, commandKeys: { rename: '⇧⏎' } }))).toBe(
      'Drag to move it. Double-click to get its file back, press Enter for its options, ⇧⏎ to rename it. Drag a side dot to connect it.',
    )
    expect(contextHint(ctx({ selection }))).toBe('Drag to move it. Double-click to get its file back, press Enter for its options. Drag a side dot to connect it.')
  })

  it('says in no sentence that Enter or a double click edits a text, and types no function key', () => {
    const said = [
      contextHint(ctx({ selection: one, commandKeys: { rename: '⇧⏎' } })),
      contextHint(ctx({ viewMode: '3d', selection: one, commandKeys: { rename: '⇧⏎' } })),
      contextHint(ctx({ selection: { ...one, hasDiagram: true }, commandKeys: { rename: '⇧⏎' } })),
      contextHint(ctx({ selection: { nodes: 0, edges: 1 }, commandKeys: { rename: '⇧⏎' } })),
    ].join(' ')
    expect(said).not.toMatch(/edit its text|Enter labels|F2/)
  })
})

describe('a shape with a diagram inside (exploding-13)', () => {
  const selection = { nodes: 1, edges: 0, onlyKind: 'roundedBox' as const, hasDiagram: true }

  it('says how to open the diagram, with the key the registry gives, in both views', () => {
    for (const viewMode of ['2d', '3d'] as const) {
      const hint = contextHint(ctx({ viewMode, selection, commandKeys: { open: '⌘⏎' } }))
      expect(hint).toBe('Press ⌘⏎ to open the diagram inside it. Drag to move it, press Enter for its options.')
    }
  })

  it('points at the menu when the command has no key', () => {
    expect(contextHint(ctx({ selection }))).toBe('Open the diagram inside it from the View menu. Drag to move it, press Enter for its options.')
  })

  it('fits the bar: no longer than the sentence for a plain shape, which names the chord of the rename', () => {
    const plain = contextHint(ctx({ selection: { nodes: 1, edges: 0, onlyKind: 'roundedBox' }, commandKeys: { rename: 'Shift+Enter' } }))
    expect(contextHint(ctx({ selection, commandKeys: { open: 'Ctrl+Enter' } })).length).toBeLessThanOrEqual(plain.length)
  })

  it('still says a locked shape is locked', () => {
    expect(contextHint(ctx({ selection: { ...selection, locked: true } }))).toContain('locked')
  })
})

describe('adding to the selection from the keyboard (keyboard-6)', () => {
  it('says what the walking keys do now and how to stop', () => {
    const hint = contextHint(ctx({ adding: true, selection: { nodes: 2, edges: 0 }, commandKeys: { add: 'K' } }))
    expect(hint).toBe('Adding to the selection. Tab or Option+arrows walk to another shape, K keeps it, Esc stops.')
    expect(contextHint(ctx({ adding: true, keys: keyNames(false), commandKeys: { add: 'K' } }))).toContain('Tab or Alt+arrows')
  })

  it('names the command when its key is switched off', () => {
    expect(contextHint(ctx({ adding: true }))).toContain('Add to the selection keeps it')
  })

  it('gives way to a drag, to typing, and to another tool', () => {
    expect(contextHint(ctx({ adding: true, gesture: 'move', selection: { nodes: 1, edges: 0 } }))).not.toContain('Adding')
    expect(contextHint(ctx({ adding: true, editing: true }))).not.toContain('Adding')
    expect(contextHint(ctx({ adding: true, tool: 'hand' }))).not.toContain('Adding')
  })
})

describe('a shape that stays armed (section 4.18)', () => {
  const placing = { kind: 'roundedBox' } as HintContext['placing']

  it('says the next click drops another and that Esc ends it, not that Shift is needed', () => {
    const hint = contextHint(ctx({ tool: 'place', placing, staysArmed: true }))
    expect(hint).toBe('Click to drop another. Esc when you are done.')
    expect(hint).not.toContain('Shift')
  })

  it('keeps the usual sentence for a shape armed once', () => {
    expect(contextHint(ctx({ tool: 'place', placing }))).toBe('Click, or press Enter, to drop the shape. Hold Shift to drop several. Esc cancels.')
  })
})

describe('an armed shape that Enter joins to the one in hand', () => {
  const armed = { tool: 'place', placing: { concept: 'queue' } } as const

  it('says where Enter puts it, how to drop it on its own, and that a click is free', () => {
    expect(contextHint(ctx({ ...armed, joinsAfter: 'Customer' }))).toBe(
      'Enter puts it after Customer, joined to it. Esc, then Enter, drops it on its own. A click drops it anywhere.',
    )
  })

  it('speaks first in AI factory too, before a view or a wait', () => {
    expect(statusHint(ctx({ ...armed, joinsAfter: 'Customer', selection: { nodes: 1, edges: 0 } }), { view: 'A view', wait: 'A wait' })).toMatch(/^Enter puts it after Customer, joined to it\./)
  })

  it('cuts a long name to 24 characters and writes it on one line', () => {
    const hint = contextHint(ctx({ ...armed, joinsAfter: 'Reviewer of every pull\nrequest that touches billing' }))
    expect(hint).toMatch(/^Enter puts it after Reviewer of every pull…, joined to it\./)
    expect(contextHint(ctx({ ...armed, joinsAfter: 'A name of 24 characters!' }))).toContain('after A name of 24 characters!, joined')
  })

  it('is the sentence of today where Enter drops the shape on its own, and gives way to a picture and to a shape armed to stay', () => {
    for (const joinsAfter of [null, undefined, '']) {
      expect(contextHint(ctx({ ...armed, joinsAfter }))).toBe('Click, or press Enter, to drop the shape. Hold Shift to drop several. Esc cancels.')
    }
    expect(contextHint(ctx({ tool: 'place', placing: { imageSrc: 'data:,' }, joinsAfter: 'Customer' }))).toBe('Click to drop the image. Esc cancels.')
    expect(contextHint(ctx({ ...armed, staysArmed: true, joinsAfter: 'Customer' }))).toBe('Click to drop another. Esc when you are done.')
  })
})

describe('why the selected connector shows no bend point, in the status line', () => {
  const WHY = 'From “Pilot” on an end of this connector stands elsewhere. Show an earlier phase to bend it.'
  const one = ctx({ selection: { nodes: 0, edges: 1 } })

  it('is said in the place of the sentence that teaches the handles of a connector, in Basic and in AI factory', () => {
    expect(statusHint(one, { bendsAside: WHY })).toBe(WHY)
    expect(statusHint(one, { bendsAside: WHY, inside: 'Where it goes in.', view: 'A view', phases: 'A run' })).toBe(WHY)
    expect(statusHint(one, { bendsAside: null })).toBe(contextHint(one))
  })

  it('speaks after the hands, a notice, what work waits for and the keys of a dock', () => {
    expect(statusHint(ctx({ gesture: 'move', handle: 'end', selection: one.selection }), { bendsAside: WHY })).toBe(contextHint(ctx({ gesture: 'move', handle: 'end', selection: one.selection })))
    for (const voice of ['drag', 'notice', 'wait', 'focus'] as const) expect(statusHint(one, { bendsAside: WHY, [voice]: 'Said first.' }), voice).toBe('Said first.')
  })
})

describe('statusHint: who speaks in the status bar of the AI factory interface', () => {
  const NOTICE = 'Live events light the drawing here. Basic (⇧0) plays them as packets.'
  const FOCUS = 'Enter shows it on the diagram. Right arrow opens it.'
  const VIEW = 'Click a piece of work to follow it, a shape to see what happened there.'
  const all = { notice: NOTICE, focus: FOCUS, view: VIEW }
  const selected = { nodes: 1, edges: 0, onlyKind: 'box' as const }

  it('is the sentence the bar always had when nobody else has one', () => {
    for (const patch of [{}, { viewMode: '3d' as const }, { empty: true }, { selection: selected }, { inside: 'Checkout' }, { gesture: 'move' as const, selection: selected }]) {
      expect(statusHint(ctx(patch))).toBe(contextHint(ctx(patch)))
      expect(statusHint(ctx(patch), { notice: null, focus: null, view: null })).toBe(contextHint(ctx(patch)))
      expect(statusHint(ctx(patch), { notice: '', focus: '   ', view: undefined })).toBe(contextHint(ctx(patch)))
    }
  })

  it('rung 1: what the hands are doing wins over every voice', () => {
    const busy: Array<Partial<HintContext>> = [
      { gesture: 'move', selection: selected },
      { gesture: 'marquee' },
      { gesture: 'pan' },
      { editing: true },
      { adding: true, selection: selected },
      { tool: 'place', placing: { kind: 'box' } },
      { tool: 'connect' },
      { tool: 'hand' },
    ]
    for (const patch of busy) expect(statusHint(ctx(patch), all), JSON.stringify(patch)).toBe(contextHint(ctx(patch)))
    // Typing a label is a busy hand too: "A drag or typing still wins over it."
    expect(statusHint(ctx({ editing: true }), all)).toBe('Type the text. Enter finishes, Shift+Enter starts a new line.')
    expect(statusHint(ctx({ editing: true, typingAmount: true }), all)).toBe('Type the amount. Enter changes it, Escape leaves it as it was.')
  })

  it('rung 2: the notice that stands for a few seconds comes next, selection or not', () => {
    expect(statusHint(ctx(), all)).toBe(NOTICE)
    expect(statusHint(ctx({ selection: selected }), all)).toBe(NOTICE)
    expect(statusHint(ctx({ showing: { shown: 2, total: 9 } }), all)).toBe(NOTICE)
  })

  it('rung 3: then what the keys do where the keyboard is', () => {
    const voices = { focus: FOCUS, view: VIEW }
    expect(statusHint(ctx(), voices)).toBe(FOCUS)
    expect(statusHint(ctx({ selection: selected }), voices)).toBe(FOCUS)
    expect(statusHint(ctx({ inside: 'Checkout' }), voices)).toBe(FOCUS)
    expect(statusHint(ctx({ showing: { shown: 2, total: 9 } }), voices)).toBe(FOCUS)
  })

  it('the sentence of a selected shape that carries a sign is said also while the keyboard is in a dock', () => {
    const WAIT = 'Reviewers holds up 403: closed until Mon 09:00.'
    const TIE = 'Lead agent waits for Reviewer: by way of Ask a person and Inbox. Until Mon 09:00, then Reviewer.'
    const inDock = { focus: FOCUS, wait: WAIT, view: VIEW }
    // Observe opens with the keyboard in its dock: Alt+G from there selects the shape, and the bar says its wait.
    expect(statusHint(ctx({ selection: selected }), inDock)).toBe(WAIT)
    expect(statusHint(ctx({ selection: selected, viewMode: '3d' }), inDock)).toBe(WAIT)
    // A selected connector that carries a tie: the same.
    expect(statusHint(ctx({ selection: { nodes: 0, edges: 1 } }), { ...inDock, wait: TIE })).toBe(TIE)
    // What the selection does not wait for: the dock says what its keys do, as it did.
    expect(statusHint(ctx({ selection: selected }), { ...inDock, wait: null })).toBe(FOCUS)
    expect(statusHint(ctx({ selection: selected }), { ...inDock, wait: '  ' })).toBe(FOCUS)
    // With nothing selected the wait is the resting step's, and the dock that has the keyboard still speaks first.
    expect(statusHint(ctx(), inDock)).toBe(FOCUS)
    expect(statusHint(ctx({ inside: 'Checkout' }), inDock)).toBe(FOCUS)
    // What the hands are doing and a notice still come before it.
    expect(statusHint(ctx({ gesture: 'move', selection: selected }), inDock)).toBe(contextHint(ctx({ gesture: 'move', selection: selected })))
    expect(statusHint(ctx({ selection: selected }), { ...inDock, drag: 'Let go to say where this goes in.' })).toBe('Let go to say where this goes in.')
    expect(statusHint(ctx({ selection: selected }), { ...inDock, notice: NOTICE })).toBe(NOTICE)
  })

  it('rung 4: with nothing selected, "show only" held by a person, then the diagram inside a shape', () => {
    const voices = { view: VIEW }
    expect(statusHint(ctx({ showing: { shown: 9, total: 51 }, commandKeys: { showAll: '⌥⇧Q' } }), voices)).toBe('Showing only 9 of 51 shapes. Press Esc or ⌥⇧Q to show everything.')
    expect(statusHint(ctx({ inside: 'Checkout' }), voices)).toBe('Inside Checkout. Press Esc to go back.')
    // "Show only" first: there Esc brings the hidden shapes back before it goes back up.
    expect(statusHint(ctx({ inside: 'Checkout', showing: { shown: 1, total: 4 } }), voices)).toMatch(/^Showing only 1 of 4 shapes/)
    // With something selected neither is said: Esc clears the selection first, and the view speaks.
    expect(statusHint(ctx({ inside: 'Checkout', showing: { shown: 1, total: 4 }, selection: selected }), voices)).toBe(VIEW)
  })

  it('then what work waits for where the person is: before the open view, after what changes Esc', () => {
    const WAIT = 'Reviewers holds up 403: closed until Mon 09:00.'
    const voices = { wait: WAIT, view: VIEW }
    // A selected shape that carries a sign: its sentence, in place of the view's and of the bar's own.
    expect(statusHint(ctx({ selection: selected }), voices)).toBe(WAIT)
    expect(statusHint(ctx({ selection: selected, viewMode: '3d' }), { wait: WAIT })).toBe(WAIT)
    // The step that rests in Build, with nothing selected.
    expect(statusHint(ctx(), voices)).toBe(WAIT)
    // What the hands are doing and a notice still come first; so do the keys where the keyboard is, for the step that rests.
    expect(statusHint(ctx({ gesture: 'move', selection: selected }), voices)).toBe(contextHint(ctx({ gesture: 'move', selection: selected })))
    expect(statusHint(ctx({ selection: selected }), { ...all, wait: WAIT })).toBe(NOTICE)
    expect(statusHint(ctx(), { focus: FOCUS, wait: WAIT, view: VIEW })).toBe(FOCUS)
    // With nothing selected, what changes Esc is still said first: "show only", the diagram inside a shape.
    expect(statusHint(ctx({ inside: 'Checkout' }), voices)).toBe('Inside Checkout. Press Esc to go back.')
    expect(statusHint(ctx({ showing: { shown: 9, total: 51 } }), voices)).toMatch(/^Showing only 9 of 51 shapes/)
    expect(statusHint(ctx({ inside: 'Checkout', selection: selected }), voices)).toBe(WAIT)
    // Nothing waits there: the view speaks, as it did.
    expect(statusHint(ctx({ selection: selected }), { wait: null, view: VIEW })).toBe(VIEW)
    expect(statusHint(ctx({ selection: selected }), { wait: '  ', view: VIEW })).toBe(VIEW)
  })

  it('last but one, with nothing selected, that zooming in brings the dots the shape under the pointer holds back: in place of the bar’s own sentence of rest, and of nothing else', () => {
    const DOTS = 'Zoom in to connect from the other sides.'
    const WAIT = 'Reviewers holds up 403: closed until Mon 09:00.'
    const INSIDE = 'It goes into the diagram inside Checkout.'
    expect(statusHint(ctx(), { dots: DOTS })).toBe(DOTS)
    expect(statusHint(ctx({ viewMode: '3d' }), { dots: DOTS })).toBe(DOTS)
    // The open view's hint stands, and so does what the bar says of a selection: a shape, a connector, several.
    expect(statusHint(ctx(), { dots: DOTS, view: VIEW })).toBe(VIEW)
    expect(statusHint(ctx({ selection: selected }), { dots: DOTS, view: VIEW })).toBe(VIEW)
    // A view's sentence of rest gives way as the bar's own does: with nothing selected, and to the dots alone.
    expect(statusHint(ctx(), { dots: DOTS, view: VIEW, viewRests: true })).toBe(DOTS)
    expect(statusHint(ctx(), { dots: null, view: VIEW, viewRests: true })).toBe(VIEW)
    expect(statusHint(ctx({ selection: selected }), { dots: DOTS, view: VIEW, viewRests: true })).toBe(VIEW)
    for (const selection of [selected, { nodes: 0, edges: 1 }, { nodes: 3, edges: 0 }]) {
      expect(statusHint(ctx({ selection }), { dots: DOTS }), JSON.stringify(selection)).toBe(contextHint(ctx({ selection })))
    }
    // What the hands are doing, a notice, what work waits for, the keys where the keyboard is, what changes Esc
    // and where a connector goes in all matter more.
    expect(statusHint(ctx({ gesture: 'move', selection: selected }), { dots: DOTS })).toBe(contextHint(ctx({ gesture: 'move', selection: selected })))
    expect(statusHint(ctx({ tool: 'connect' }), { dots: DOTS })).toBe(contextHint(ctx({ tool: 'connect' })))
    expect(statusHint(ctx(), { ...all, dots: DOTS })).toBe(NOTICE)
    expect(statusHint(ctx({ selection: selected }), { wait: WAIT, dots: DOTS })).toBe(WAIT)
    expect(statusHint(ctx(), { wait: WAIT, dots: DOTS })).toBe(WAIT)
    expect(statusHint(ctx(), { focus: FOCUS, dots: DOTS })).toBe(FOCUS)
    expect(statusHint(ctx({ inside: 'Checkout' }), { dots: DOTS })).toBe('Inside Checkout. Press Esc to go back.')
    expect(statusHint(ctx({ selection: { nodes: 0, edges: 1 } }), { inside: INSIDE, dots: DOTS })).toBe(INSIDE)
    // Where the pointer rests on no such shape the view and the bar speak as they did.
    expect(statusHint(ctx(), { dots: null, view: VIEW })).toBe(VIEW)
    expect(statusHint(ctx({ selection: selected }), { dots: null })).toBe(contextHint(ctx({ selection: selected })))
  })

  it('while a run stands at a stop, how the values of the stop are found: in the place of a sentence of rest alone, after the dots, and never of a selection’s sentence, a notice, the keys’ or a view’s own hint', () => {
    const WATCH = 'Rest the pointer on the red stop sign or on the shape to see what the run has here.'
    const DOTS = 'Zoom in to connect from the other sides.'
    // In the place of the bar's own sentence of rest, and of a view's (Build's), flat and in 3D.
    expect(statusHint(ctx(), { watch: WATCH })).toBe(WATCH)
    expect(statusHint(ctx({ viewMode: '3d' }), { watch: WATCH })).toBe(WATCH)
    expect(statusHint(ctx(), { watch: WATCH, view: VIEW, viewRests: true })).toBe(WATCH)
    // The dots' voice answers what the pointer rests on now: it speaks first.
    expect(statusHint(ctx(), { watch: WATCH, dots: DOTS })).toBe(DOTS)
    expect(statusHint(ctx(), { watch: WATCH, dots: DOTS, view: VIEW, viewRests: true })).toBe(DOTS)
    // NEVER of a selection's sentence.
    for (const selection of [selected, { nodes: 0, edges: 1 }, { nodes: 3, edges: 0 }]) {
      expect(statusHint(ctx({ selection }), { watch: WATCH }), JSON.stringify(selection)).toBe(contextHint(ctx({ selection })))
      expect(statusHint(ctx({ selection }), { watch: WATCH, view: VIEW, viewRests: true }), JSON.stringify(selection)).toBe(VIEW)
    }
    // NEVER of a notice, of the keys where the keyboard is, of a view's own hint, of what the hands do or of what changes Esc.
    expect(statusHint(ctx(), { ...all, watch: WATCH })).toBe(NOTICE)
    expect(statusHint(ctx(), { focus: FOCUS, watch: WATCH })).toBe(FOCUS)
    expect(statusHint(ctx(), { view: VIEW, watch: WATCH })).toBe(VIEW)
    expect(statusHint(ctx({ tool: 'connect' }), { watch: WATCH })).toBe(contextHint(ctx({ tool: 'connect' })))
    expect(statusHint(ctx({ inside: 'Checkout' }), { watch: WATCH })).toBe('Inside Checkout. Press Esc to go back.')
    // With no run at a stop, or the values seen once, the bar is what it was.
    expect(statusHint(ctx(), { watch: null })).toBe(contextHint(ctx()))
    expect(statusHint(ctx(), { watch: null, view: VIEW })).toBe(VIEW)
  })

  it('Basic hears the dots’ voice alone: its bar is to the letter what it was wherever every dot of the shape under the pointer is offered', () => {
    const DOTS = 'Zoom in to connect from this shape.'
    const rests = [{}, { viewMode: '3d' as const }]
    const chosen = [{ selection: selected }, { selection: { nodes: 0, edges: 1 } }, { selection: { nodes: 3, edges: 0 } }]
    const esc = [{ inside: 'Checkout' }, { showing: { shown: 2, total: 9 } }]
    const busy = [{ gesture: 'move' as const, selection: selected }, { editing: true }, { tool: 'connect' as const }, { tool: 'hand' as const }]
    for (const patch of [...rests, ...chosen, ...esc, ...busy, { empty: true }]) expect(statusHint(ctx(patch), { dots: null }), JSON.stringify(patch)).toBe(contextHint(ctx(patch)))
    // Where a dot is held back the sentence takes the place of the bar's sentence of rest, and of nothing that is selected, that a hand is doing or that changes Esc.
    for (const patch of rests) expect(statusHint(ctx(patch), { dots: DOTS }), JSON.stringify(patch)).toBe(DOTS)
    for (const patch of [...chosen, ...esc, ...busy]) expect(statusHint(ctx(patch), { dots: DOTS }), JSON.stringify(patch)).toBe(contextHint(ctx(patch)))
  })

  it('rung 5: then the open view, in place of the sentence about the selection', () => {
    expect(statusHint(ctx(), { view: VIEW })).toBe(VIEW)
    expect(statusHint(ctx({ viewMode: '3d' }), { view: VIEW })).toBe(VIEW)
    expect(statusHint(ctx({ empty: true }), { view: VIEW })).toBe(VIEW)
    expect(statusHint(ctx({ selection: selected }), { view: 'Shift+Q edits what it does in a run.' })).toBe('Shift+Q edits what it does in a run.')
    expect(statusHint(ctx({ selection: { nodes: 0, edges: 2 } }), { view: VIEW })).toBe(VIEW)
  })

  it('rung 6: a view that has nothing to say leaves the bar its own sentence', () => {
    expect(statusHint(ctx({ selection: selected }), { view: null })).toBe(
      'Drag to move it. Double-click or press Enter for its options. Drag a side dot to connect it.',
    )
    expect(statusHint(ctx({ empty: true }), { view: '' })).toBe('Double-click anywhere to add a box. Pick other shapes from the rail on the left.')
  })

  it('a set a story holds is not "show only": the caller passes none, and the view speaks', () => {
    expect(statusHint(ctx({ showing: null }), { view: VIEW })).toBe(VIEW)
  })

  it('puts a voice on one line', () => {
    expect(statusHint(ctx(), { view: '  Click a shape\n  to try a change on it.  ' })).toBe('Click a shape to try a change on it.')
  })
})


describe('an end of a picked loop that is carried by its handle, in the status line', () => {
  type Over = NonNullable<HintContext['homeLoopDraft']>['over']
  /** The loop from "Approve" to "Answer": the handle of its end is carried and "Approve" stays, or the handle of its start and "Answer" stays. */
  const ending = (over: Over) => contextHint(ctx({ gesture: 'move', homeLoop: { home: 'Approve', end: 'Answer' }, homeLoopDraft: { home: 'Approve', over, carried: 'end' } }))
  const starting = (over: Over) => contextHint(ctx({ gesture: 'move', homeLoop: { home: 'Approve', end: 'Answer' }, homeLoopDraft: { home: 'Answer', over, carried: 'home' } }))
  const LONG = 'A name of a shape that is long'

  it('over no shape says what a release on a shape would do, for each end', () => {
    expect(ending(null)).toBe('Release on another shape to end the loop there. Esc cancels.')
    expect(starting(null)).toBe('Release on another shape to start the loop there. Esc cancels.')
  })

  it('over a shape that takes the end names it, a shape without a name as "a shape"', () => {
    expect(ending({ end: 'Ask', why: null })).toBe('Release to end the loop at "Ask". Esc cancels.')
    expect(starting({ end: 'Ask', why: null })).toBe('Release to start the loop at "Ask". Esc cancels.')
    expect(ending({ end: '', why: null })).toBe('Release to end the loop at a shape. Esc cancels.')
  })

  it('over a shape that does not take it says why, by the names of the two shapes as they would be', () => {
    expect(ending({ end: 'Approve', why: 'otherEnd' })).toBe('The other end of the loop is on "Approve". Esc cancels.')
    expect(starting({ end: 'Answer', why: 'otherEnd' })).toBe('The other end of the loop is on "Answer". Esc cancels.')
    expect(ending({ end: 'Ask', why: 'taken' })).toBe('There is already a loop from "Approve" to "Ask". Esc cancels.')
    expect(starting({ end: 'Ask', why: 'taken' })).toBe('There is already a loop from "Ask" to "Answer". Esc cancels.')
    expect(ending({ end: 'Ask', why: 'noRoom' })).toBe('No room for a loop to "Ask": it would overlap another loop. Esc cancels.')
    expect(starting({ end: 'Ask', why: 'noRoom' })).toBe('No room for a loop to "Answer": it would overlap another loop. Esc cancels.')
    expect(ending({ end: 'Ask', why: 'onEachOther' })).toBe('No room for a loop here: the two shapes lie on each other. Esc cancels.')
    expect(starting({ end: 'Team', why: 'inside' })).toBe('No loop between "Team" and "Answer": one is inside the other. Esc cancels.')
  })

  it('every sentence is 120 letters at the most with two names of 24 letters or more, and names no key but Esc', () => {
    const said = [
      ending(null),
      starting(null),
      starting({ end: LONG, why: null }),
      ...(['otherEnd', 'taken', 'inside', 'onEachOther', 'noRoom'] as const).map((why) => contextHint(ctx({ gesture: 'move', homeLoopDraft: { home: LONG, over: { end: LONG, why }, carried: 'home' } }))),
      `${loopEndRefusalSays('otherEnd', 'end', LONG, LONG)}`,
      LOOP_END_WENT_BACK,
      loopPassesNoLongerSays([LONG]),
      loopPassesNoLongerSays([LONG, LONG, LONG]),
    ]
    for (const sentence of said) {
      expect(sentence.length).toBeLessThanOrEqual(120)
      expect(sentence).not.toMatch(/Cmd|Ctrl|Option|Alt|Enter|Return|\bhome\b|\btip\b|grip|handle/)
    }
  })

  it('the handle of a connector and a shape that is moved say what they said', () => {
    expect(contextHint(ctx({ gesture: 'move', selection: { nodes: 0, edges: 1 }, handle: 'end' }))).toMatch(/^Drag along a shape's edge/)
    expect(contextHint(ctx({ gesture: 'move', selection: { nodes: 1, edges: 0 } }))).toMatch(/^Hold Shift to stay on one axis/)
  })
})

describe('what is said after an end of a loop was let go', () => {
  it('on a shape that cannot take it: the reason, then that the end went back', () => {
    expect(loopEndRefusalSays('otherEnd', 'end', 'Approve', 'Approve')).toBe('The other end of the loop is on "Approve".')
    expect(loopEndRefusalSays('taken', 'home', 'Answer', 'Ask')).toBe('There is already a loop from "Ask" to "Answer".')
    expect(LOOP_END_WENT_BACK).toBe('This end went back to where it was.')
  })

  it('names the one shape that the loop passes no longer, and counts several', () => {
    expect(loopPassesNoLongerSays(['Check'])).toBe('The loop no longer passes "Check".')
    expect(loopPassesNoLongerSays([''])).toBe('The loop no longer passes a shape.')
    expect(loopPassesNoLongerSays(['Check', 'Scan', 'Search'])).toBe('The loop no longer passes 3 shapes that it passed.')
  })
})

describe('a group in the status line', () => {
  const whole = (shapes: number, notSelected = 0) => ({ kind: 'whole', shapes, notSelected }) as const
  const one = { kind: 'one', shapes: 3 } as const
  const SEVERAL = 'Drag to move them together. Use the Arrange menu to line them up or space them evenly.'
  const VIEWS = ['2d', '3d'] as const

  it('says a group that is selected whole, in both views, with connectors selected beside it too', () => {
    for (const viewMode of VIEWS) {
      expect(contextHint(ctx({ viewMode, selection: { nodes: 3, edges: 0, group: whole(3) } }))).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it.')
      expect(contextHint(ctx({ viewMode, selection: { nodes: 3, edges: 2, group: whole(3) } }))).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it.')
    }
  })

  it('says after it how many shapes of the group are hidden, where some are kept off the stage', () => {
    for (const viewMode of VIEWS) {
      expect(contextHint(ctx({ viewMode, selection: { nodes: 2, edges: 0, group: whole(3, 1) } }))).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it. 1 shape of this group is hidden.')
      expect(contextHint(ctx({ viewMode, selection: { nodes: 2, edges: 0, group: whole(4, 2) } }))).toBe('Group of 4 shapes. Drag to move it. Drag a corner to resize it. 2 shapes of this group are hidden.')
    }
  })

  it('says while a corner of its frame is held that Alt resizes it from the centre, in both views, with the word of the key of this keyboard', () => {
    for (const viewMode of VIEWS) {
      const held = (keys: HintContext['keys']) => contextHint(ctx({ viewMode, keys, gesture: 'resize', frameCorner: 'held', selection: { nodes: 3, edges: 0, group: whole(3) } }))
      expect(held(keyNames(false))).toBe('Group of 3 shapes. Hold Alt to resize it from the centre. Esc cancels.')
      expect(held(keyNames(true))).toBe('Group of 3 shapes. Hold Option to resize it from the centre. Esc cancels.')
    }
  })

  it('says at the least size that the group cannot get smaller, and the sentence of the held corner again when the pointer comes back', () => {
    for (const viewMode of VIEWS) {
      const at = (frameCorner: HintContext['frameCorner']) => contextHint(ctx({ viewMode, keys: keyNames(false), gesture: 'resize', frameCorner, selection: { nodes: 3, edges: 0, group: whole(3) } }))
      expect(at('least')).toBe('This group cannot get smaller.')
      expect(at('held')).toBe('Group of 3 shapes. Hold Alt to resize it from the centre. Esc cancels.')
    }
  })

  it('counts the selected shapes where a shape of the group went while the corner was held', () => {
    expect(contextHint(ctx({ keys: keyNames(false), gesture: 'resize', frameCorner: 'held', selection: { nodes: 2, edges: 0, group: null } }))).toBe('Group of 2 shapes. Hold Alt to resize it from the centre. Esc cancels.')
  })

  it('keeps the sentence of the handle of the heights of several shapes over a group', () => {
    const heights = contextHint(ctx({ viewMode: '3d', keys: keyNames(false), gesture: 'resize', selection: { nodes: 3, edges: 0, group: whole(3) } }))
    expect(heights).toBe('Drag to resize. Hold Ctrl to ignore the grid. Esc cancels.')
    expect(contextHint(ctx({ viewMode: '3d', keys: keyNames(false), gesture: 'resize', frameCorner: null, selection: { nodes: 3, edges: 0, group: whole(3) } }))).toBe(heights)
  })

  it('keeps the sentence of locked shapes for a group whose shapes are all locked', () => {
    expect(contextHint(ctx({ selection: { nodes: 3, edges: 0, locked: true, group: whole(3) } }))).toBe('These shapes are locked. Unlock them from the Edit menu to change them.')
  })

  it('says one shape of a group where the line taught a plain shape, a text, a file shape and the 3D view', () => {
    expect(contextHint(ctx({ selection: { nodes: 1, edges: 0, onlyKind: 'box', group: one } }))).toBe('One shape of a group of 3. To select the whole group, click an empty place, then one of its shapes.')
    expect(contextHint(ctx({ selection: { nodes: 1, edges: 0, onlyKind: 'text', group: one }, commandKeys: { rename: 'F2' } }))).toBe('One shape of a group of 3. To select the whole group, click an empty place, then one of its shapes.')
    expect(contextHint(ctx({ selection: { nodes: 1, edges: 0, onlyKind: 'image', givesFile: true, group: one } }))).toBe('One shape of a group of 3. To select the whole group, click an empty place, then one of its shapes.')
    expect(contextHint(ctx({ viewMode: '3d', selection: { nodes: 1, edges: 0, onlyKind: 'box', group: one } }))).toBe('One shape of a group of 3. To select the whole group, click an empty place, then one of its shapes.')
  })

  it('keeps the sentence of a locked shape, of a zone and of a shape with a diagram inside for one shape of a group', () => {
    for (const selection of [
      { nodes: 1, edges: 0, onlyKind: 'box', locked: true },
      { nodes: 1, edges: 0, onlyKind: 'zone' },
      { nodes: 1, edges: 0, onlyKind: 'roundedBox', hasDiagram: true },
    ] as const) {
      expect(contextHint(ctx({ selection: { ...selection, group: one } }))).toBe(contextHint(ctx({ selection })))
    }
  })

  it('says what it always said of several shapes that are no whole group', () => {
    expect(contextHint(ctx({ selection: { nodes: 3, edges: 0 } }))).toBe(SEVERAL)
    expect(contextHint(ctx({ selection: { nodes: 4, edges: 1, group: null } }))).toBe(SEVERAL)
  })

  it('gives way to a drag, as every sentence of a selection does', () => {
    const resting = contextHint(ctx({ selection: { nodes: 3, edges: 0, group: whole(3) } }))
    expect(contextHint(ctx({ gesture: 'move', selection: { nodes: 3, edges: 0, group: whole(3) } }))).not.toBe(resting)
  })
})

describe('what a picked band, bar or Sankey carries, in the status line', () => {
  const SAID = '“Salary” to “Budget”: $80, 80% of what “Budget” takes in.'
  const band = ctx({ selection: { nodes: 0, edges: 1 } })
  const bar = ctx({ selection: { nodes: 1, edges: 0, onlyKind: 'box' } })

  it('stands in the place of the sentence that teaches the hands of a shape or of a connector, before the open view', () => {
    expect(statusHint(band, { sankey: SAID })).toBe(SAID)
    expect(statusHint(bar, { sankey: SAID })).toBe(SAID)
    expect(statusHint(band, { sankey: SAID, view: 'A view', phases: 'A run', dots: 'Zoom in.', watch: 'Open the values.', viewRests: true })).toBe(SAID)
  })

  it('leaves a plain shape and a plain connector what they say today', () => {
    for (const plain of [band, bar]) {
      expect(statusHint(plain, { sankey: null })).toBe(contextHint(plain))
      expect(statusHint(plain, {})).toBe(contextHint(plain))
    }
    expect(contextHint(band)).toBe("Drag an end along a shape's edge to choose where it attaches, or to its middle to attach automatically. Double-click or press Enter for its options.")
    expect(contextHint(bar)).toBe('Drag to move it. Double-click or press Enter for its options. Drag a side dot to connect it.')
  })

  it('gives way to what the hands are doing, a notice, a wait, the keyboard elsewhere, and what is said of the bends and the ends of the connector', () => {
    expect(statusHint(ctx({ gesture: 'move', selection: bar.selection }), { sankey: SAID })).toBe(contextHint(ctx({ gesture: 'move', selection: bar.selection })))
    for (const voice of ['drag', 'notice', 'wait', 'focus', 'bendsAside', 'inside'] as const) expect(statusHint(band, { sankey: SAID, [voice]: 'Said first.' }), voice).toBe('Said first.')
  })
})

describe('the line while a side of the sheet of a layer is in hand', () => {
  it('says what the drag does, and why the side waits where its pull would give a sheet that a drawing cannot keep', () => {
    const held = contextHint(ctx({ viewMode: '3d', gesture: 'layerSize' }))
    const beyond = contextHint(ctx({ viewMode: '3d', gesture: 'layerSize', sideBeyond: true }))
    expect(held.startsWith('Drag to size this sheet')).toBe(true)
    expect(beyond).toBe('The side waits here: a drawing keeps no sheet that large or that far out. Esc puts it back.')
    expect(beyond.length).toBeLessThanOrEqual(120)
  })
})
