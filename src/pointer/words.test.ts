import { describe, expect, it } from 'vitest'
import { ACTIONS, DEFAULT_GESTURES, give, offered } from './gestures'
import type { Action, Gesture, Gestures } from './gestures'
import { ACTION_NAMES, alwaysTheSame, boxAtRest, boxOnSheet, choiceInSettings, DRAG_A_DOT, dragOnLine, gestureName, movedInSettings, orbitOnSheet, PAN_BY_DRAG, panOnSheet, panWhileOrbiting, turnByTouch, turnForAReader, viewAtRest, whilePanning, ZOOM_FOR_DOTS } from './words'

const BOX_ON_DRAG: Gestures = { pan: 'modDrag', orbit: 'rightDrag', box: 'drag' }
const PAN_ON_RIGHT: Gestures = { pan: 'rightDrag', orbit: 'drag', box: 'modDrag' }
const ORBIT_ON_MOD: Gestures = { pan: 'rightDrag', orbit: 'modDrag', box: 'drag' }
/** Each gesture as Settings says it where the key is Ctrl. */
const WITH_ITS_BUTTON: Record<Gesture, string> = { drag: 'Left-drag on empty space', modDrag: 'Ctrl + left-drag on empty space', rightDrag: 'Right-drag' }

describe('a gesture’s name', () => {
  it('is one for each gesture, with the key’s word as it is handed in', () => {
    expect(gestureName('drag', 'Ctrl')).toBe('Drag on empty space')
    expect(gestureName('modDrag', 'Ctrl')).toBe('Ctrl-drag on empty space')
    expect(gestureName('modDrag', 'Cmd')).toBe('Cmd-drag on empty space')
    expect(gestureName('rightDrag', 'Cmd')).toBe('Right-drag')
  })
})

describe('the sentence of the connection dots a shape holds back', () => {
  it('says that zooming in brings them: the other sides, or the shape where it offers none, and names no key', () => {
    expect(ZOOM_FOR_DOTS).toEqual({ some: 'Zoom in to connect from the other sides.', all: 'Zoom in to connect from this shape.' })
  })
})

describe('the sentence of the connection dots a shape offers', () => {
  it('names the dots and the act, and no key and no press on the shape', () => {
    expect(DRAG_A_DOT).toBe('Drag a dot to another shape to connect them.')
  })
})

describe('the sentences, in each of the four arrangements', () => {
  it.each([
    [DEFAULT_GESTURES, 'Drag on empty space to pan, right-drag to orbit, scroll to zoom.'],
    [BOX_ON_DRAG, 'Ctrl-drag on empty space to pan, right-drag to orbit, scroll to zoom.'],
    [PAN_ON_RIGHT, 'Right-drag to pan, drag on empty space to orbit, scroll to zoom.'],
    [ORBIT_ON_MOD, 'Right-drag to pan, Ctrl-drag on empty space to orbit, scroll to zoom.'],
  ])('say at rest what moves the 3D view: %j', (gestures, sentence) => {
    expect(viewAtRest(gestures, 'Ctrl')).toBe(sentence)
  })

  it('end the sentence at rest by how the view zooms under the choice of scrolling: a plain scroll only where it zooms', () => {
    expect(viewAtRest(DEFAULT_GESTURES, 'Cmd', 'zoom')).toBe('Drag on empty space to pan, right-drag to orbit, scroll to zoom.')
    expect(viewAtRest(DEFAULT_GESTURES, 'Cmd', 'pan')).toBe('Drag on empty space to pan, right-drag to orbit, pinch or Cmd-scroll to zoom.')
    expect(viewAtRest(DEFAULT_GESTURES, 'Ctrl', 'pan')).toBe('Drag on empty space to pan, right-drag to orbit, pinch or Ctrl-scroll to zoom.')
    expect(viewAtRest(DEFAULT_GESTURES, 'Cmd', 'byDevice')).toBe('Drag on empty space to pan, right-drag to orbit, mouse wheel or pinch to zoom.')
  })

  it.each([
    [DEFAULT_GESTURES, 'Ctrl-drag on empty space to select several.', 'Drag to pan the view. Ctrl-drag on empty space selects with a box.'],
    [BOX_ON_DRAG, 'Drag on empty space to select several.', 'Panning the view. Drag on empty space selects with a box.'],
    [PAN_ON_RIGHT, 'Ctrl-drag on empty space to select several.', 'Drag to pan the view. Ctrl-drag on empty space selects with a box.'],
    [ORBIT_ON_MOD, 'Drag on empty space to select several.', 'Panning the view. Drag on empty space selects with a box.'],
  ])('name the box’s gesture at rest and while the view pans: %j', (gestures, atRest, panning) => {
    expect(boxAtRest(gestures, 'Ctrl')).toBe(atRest)
    expect(whilePanning(gestures, 'Ctrl')).toBe(panning)
  })

  it.each([DEFAULT_GESTURES, BOX_ON_DRAG, PAN_ON_RIGHT, ORBIT_ON_MOD])('never give the plain drag both the pan and the box in one sentence: %j', (gestures) => {
    const said = whilePanning(gestures, 'Ctrl')
    expect(said.startsWith(PAN_BY_DRAG) && said.includes('Drag on empty space selects')).toBe(false)
  })

  it.each([
    [DEFAULT_GESTURES, 'Drag on empty space pans.'],
    [BOX_ON_DRAG, 'Ctrl-drag on empty space pans.'],
    [PAN_ON_RIGHT, 'Right-drag pans.'],
    [ORBIT_ON_MOD, 'Right-drag pans.'],
  ])('name the pan’s gesture while the view turns: %j', (gestures, sentence) => {
    expect(panWhileOrbiting(gestures, 'Ctrl')).toBe(sentence)
  })

  it.each([
    [DEFAULT_GESTURES, 'Ctrl-drag on empty space', 'Drag on empty space', 'Right-drag, Alt-drag, middle-drag, or Shift and right-drag'],
    [BOX_ON_DRAG, 'Drag on empty space', 'Ctrl-drag on empty space', 'Right-drag, Alt-drag, middle-drag, or Shift and right-drag'],
    [PAN_ON_RIGHT, 'Ctrl-drag on empty space', 'Right-drag', 'Drag on empty space, Alt-drag, middle-drag, or Shift and right-drag'],
    [ORBIT_ON_MOD, 'Drag on empty space', 'Right-drag', 'Ctrl-drag on empty space, Alt-drag, middle-drag, or Shift and right-drag'],
  ])('name the three rows of the shortcuts sheet, no two alike: %j', (gestures, box, pan, orbit) => {
    expect(boxOnSheet(gestures, 'Ctrl')).toBe(box)
    expect(panOnSheet(gestures, 'Ctrl')).toBe(pan)
    expect(orbitOnSheet(gestures, 'Ctrl', 'Alt')).toBe(orbit)
    expect(new Set([box, pan, orbit]).size).toBe(3)
  })

  it('say Cmd on a Mac', () => {
    expect(boxAtRest(DEFAULT_GESTURES, 'Cmd')).toBe('Cmd-drag on empty space to select several.')
  })
})

describe('the words in Settings', () => {
  it('name the three actions, the orbit by the owner’s word', () => {
    expect(ACTION_NAMES).toEqual({ pan: 'Pan the view', orbit: 'Rotate the 3D view', box: 'Select with a box' })
  })

  it('a row’s own choice says the gesture with its button, and the key’s word as it is handed in', () => {
    expect(choiceInSettings(DEFAULT_GESTURES, 'pan', 'drag', 'Ctrl')).toBe('Left-drag on empty space')
    expect(choiceInSettings(DEFAULT_GESTURES, 'box', 'modDrag', 'Ctrl')).toBe('Ctrl + left-drag on empty space')
    expect(choiceInSettings(DEFAULT_GESTURES, 'box', 'modDrag', 'Cmd')).toBe('Cmd + left-drag on empty space')
    expect(choiceInSettings(DEFAULT_GESTURES, 'orbit', 'rightDrag', 'Cmd')).toBe('Right-drag')
  })

  it.each([DEFAULT_GESTURES, BOX_ON_DRAG, PAN_ON_RIGHT, ORBIT_ON_MOD])('a choice another row holds names that row, and a row’s own names none: %j', (gestures) => {
    for (const action of ACTIONS) {
      for (const gesture of offered(action)) {
        const said = choiceInSettings(gestures, action, gesture, 'Ctrl')
        const holds = ACTIONS.find((other) => gestures[other] === gesture)!
        expect(said).toBe(holds === action ? WITH_ITS_BUTTON[gesture] : `${WITH_ITS_BUTTON[gesture]} (now: ${ACTION_NAMES[holds]})`)
      }
    }
  })

  it('the line after a choice names every other action that moved, with the gesture it has now', () => {
    const swap = give(DEFAULT_GESTURES, 'box', 'drag')
    expect(movedInSettings(swap.gestures, swap.moved, 'Ctrl')).toBe('“Pan the view” now has Ctrl + left-drag on empty space.')
    const two = give(PAN_ON_RIGHT, 'pan', 'modDrag')
    expect(movedInSettings(two.gestures, two.moved, 'Cmd')).toBe('“Rotate the 3D view” now has Right-drag, and “Select with a box” has Left-drag on empty space.')
    expect(movedInSettings(DEFAULT_GESTURES, [], 'Ctrl')).toBe('')
  })

  it.each([DEFAULT_GESTURES, BOX_ON_DRAG, PAN_ON_RIGHT, ORBIT_ON_MOD])('whatever is given from %j, the line names exactly the actions that moved', (gestures) => {
    for (const action of ACTIONS) {
      for (const gesture of offered(action)) {
        const given = give(gestures, action, gesture)
        const said = movedInSettings(given.gestures, given.moved, 'Ctrl')
        for (const other of ACTIONS) expect(said.includes(`“${ACTION_NAMES[other]}”`), `${action} ${gesture}: ${said}`).toBe(given.moved.includes(other))
      }
    }
  })

  it('what never changes names the pinch, the two keys held over a scroll, the right click, the old ways and the flat view, with the keys’ words', () => {
    const lines = alwaysTheSame('Option', 'Cmd')
    expect(lines).toHaveLength(8)
    expect(lines.slice(0, 3)).toEqual(['A pinch zooms.', 'Cmd + scroll zooms.', 'Shift + scroll pans; a mouse wheel pans sideways.'])
    // what a scroll with no key held does is a choice now: the row above says it
    expect(lines).not.toContain('A mouse wheel or a pinch zooms.')
    expect(lines).not.toContain('Two fingers sliding on a track pad pan.')
    expect(lines).toContain('Option + drag, the middle button and Shift + right-drag rotate the 3D view.')
    expect(lines[6]).toBe('The Hand tool pans.')
    expect(lines).toContain('The flat view never turns: a gesture that rotates pans there.')
  })
})

describe('the closed line "Mouse and track pad" of Settings', () => {
  it('says what a plain drag on an empty place does under every arrangement, by the action that holds it, and names no key', () => {
    const words: Record<Action, string> = { pan: 'Drag pans', orbit: 'Drag rotates', box: 'Drag selects' }
    expect(ACTIONS.map((action) => dragOnLine(give(DEFAULT_GESTURES, action, 'drag').gestures))).toEqual(ACTIONS.map((action) => words[action]))
  })
})

describe('how the reader of an embedded diagram turns the 3D view', () => {
  it('names the key as the keyboard at hand does, then the gesture of the table, then the cube', () => {
    expect(turnForAReader(DEFAULT_GESTURES, 'Option')).toBe('To turn the diagram, hold Option and drag, or right-drag. Or drag the cube.')
    expect(turnForAReader(DEFAULT_GESTURES, 'Alt')).toBe('To turn the diagram, hold Alt and drag, or right-drag. Or drag the cube.')
  })

  it('names no button and no key to a finger', () => {
    expect(turnByTouch()).toBe('To turn the diagram, drag one finger sideways. Or tap the cube.')
  })
})
