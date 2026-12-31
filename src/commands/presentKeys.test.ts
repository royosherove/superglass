// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../factory'
import { useSim } from '../sim/simStore'
import { useUI } from '../store/uiStore'
import { doc, node, position, press, resetApp, select, stageSelects, ui } from './defs/testkit'
import type { FakeCamera } from './defs/testkit'
import { commandUnavailable } from './meta'
import { presentCommands, startPresenting } from './present'
import { heardWhilePresenting } from './presentKeys'
import { answered, enabled, FIRST, playhead, presentingStage } from './presentTestkit'
import { allCommands, commandsForChord, getCommand, onCommandRan, runCommand } from './registry'

/*
 * The commands that are heard before every other while presenting lasts (docs/design/ai-factory-spec.md, 2.8;
 * ./present.ts). The stores are the app's own and the keys are pressed as a keyboard presses them; only the
 * playhead's moves and the browser's whole screen are stand-ins (./presentTestkit.ts).
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())
// Whether what is selected is the shape a story's own swap of diagrams left selected: said by the test, since
// only a story that is being stepped through leaves one (./storySelection.ts has its own tests of that).
const story = vi.hoisted(() => ({ leftItSelected: false }))
vi.mock('./storySelection', async (original) => ({
  ...(await original<typeof import('./storySelection')>()),
  selectionIsTheStorys: () => story.leftItSelected,
}))

let camera: FakeCamera

presentingStage((fresh) => {
  camera = fresh
})

beforeEach(() => {
  story.leftItSelected = false
})

describe('the commands that are heard first while presenting', () => {
  it('are four hidden commands at the head of the registry, with titles of their own', () => {
    expect(presentCommands().map((def) => def.id)).toEqual(FIRST)
    expect(allCommands().slice(0, 5).map((command) => command.id)).toEqual([...FIRST, 'arrange.stop'])
    expect(FIRST.map((id) => getCommand(id)!.keys)).toEqual([
      ['Escape'],
      ['ArrowRight', 'ArrowDown', 'Enter', 'PageDown'],
      ['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp'],
      ['Home'],
    ])
    for (const id of FIRST) expect(getCommand(id), id).toMatchObject({ hidden: true, group: 'Factory' })
    // A hidden command is folded into the row whose title it shares: these share none, so no row of the cheat
    // sheet prints an arrow for "Next step" or Esc for "Present" (check 30).
    const others = allCommands().filter((command) => !FIRST.includes(command.id))
    for (const id of FIRST) expect(others.filter((command) => command.title === getCommand(id)!.title), id).toEqual([])
    expect(FIRST.map((id) => getCommand(id)!.title)).toEqual([
      'Stop presenting',
      'Next step while presenting',
      'Previous step while presenting',
      'Back to the start while presenting',
    ])
  })

  it('stand before every other command on their chords', () => {
    expect(commandsForChord('Escape').map((c) => c.id)).toEqual(['factory.present.end', 'arrange.stop', 'tool.cancel'])
    expect(commandsForChord('ArrowRight').map((c) => c.id)).toEqual(['run.stepForward.present', 'sankey.bend.nudge.right', 'edit.homeLoop.point.nudge.right', 'view.panPressed.right', 'edit.nudge.right', 'view.pan.right'])
    expect(commandsForChord('ArrowDown').map((c) => c.id)).toEqual(['run.stepForward.present', 'sankey.bend.nudge.down', 'edit.homeLoop.point.nudge.down', 'view.panPressed.down', 'edit.nudge.down', 'view.pan.down'])
    expect(commandsForChord('Enter').map((c) => c.id)).toEqual(['run.stepForward.present', 'edit.drop', 'edit.amount', 'edit.name', 'edit.options', 'edit.options.several'])
    expect(commandsForChord('ArrowLeft').map((c) => c.id)).toEqual(['run.stepBack.present', 'sankey.bend.nudge.left', 'edit.homeLoop.point.nudge.left', 'view.panPressed.left', 'edit.nudge.left', 'view.pan.left'])
    expect(commandsForChord('ArrowUp').map((c) => c.id)).toEqual(['run.stepBack.present', 'sankey.bend.nudge.up', 'edit.homeLoop.point.nudge.up', 'view.panPressed.up', 'edit.nudge.up', 'view.pan.up'])
    expect(commandsForChord('Backspace').map((c) => c.id)).toEqual(['run.stepBack.present', 'sankey.bend.remove', 'edge.bend.remove', 'edit.homeLoop.point.remove', 'edit.delete', 'layer.delete.inHand'])
    expect(commandsForChord('Home').map((c) => c.id)).toEqual(['run.restart.present'])
  })

  it('move the playhead through a swap of diagrams, the three of them, and Esc waits for the swap to end', async () => {
    expect(FIRST.map((id) => !!getCommand(id)!.duringSwap)).toEqual([false, true, true, true])
    startPresenting()
    useUI.setState({ diagramTransition: 'entering' })
    press('ArrowRight')
    press('Enter')
    press('Backspace')
    press('Home')
    expect(playhead.stepForward).toHaveBeenCalledTimes(2)
    expect(playhead.stepBack).toHaveBeenCalledTimes(1)
    expect(playhead.restart).toHaveBeenCalledTimes(1)
    // Esc is the one key a swap does not lose: it is kept, and ends presenting on the diagram that arrives.
    press('Escape')
    expect(ui().presenting).toBe(true)
    useUI.setState({ diagramTransition: null })
    await answered()
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
  })

  it('run only while presenting: before and after, each key does what it did', () => {
    for (const id of FIRST) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Only while presenting')
      expect(runCommand(id), id).toBe(false)
    }
    const keysDoWhatTheyDid = (when: string) => {
      // With nothing selected the arrows pan the view.
      camera.calls.length = 0
      for (const chord of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) press(chord)
      expect(camera.calls.map(([name]) => name), when).toEqual(['panBy', 'panBy', 'panBy', 'panBy'])
      // With a shape selected they nudge it, Enter opens its options, Backspace deletes it, Esc clears the selection.
      select(['a'])
      const before = position('a')!
      press('ArrowRight')
      expect(position('a')!.x, when).toBeGreaterThan(before.x)
      press('Enter')
      expect(ui().dialog, when).toBe('shapeOptions')
      ui().openDialog(null)
      press('Escape')
      expect(ui().selection.nodeIds, when).toEqual([])
      select(['m'])
      press('Backspace')
      expect(node('m'), when).toBeUndefined()
      // Home is nobody's.
      press('Home')
      expect(playhead.stepForward, when).not.toHaveBeenCalled()
      expect(playhead.stepBack, when).not.toHaveBeenCalled()
      expect(playhead.restart, when).not.toHaveBeenCalled()
    }
    keysDoWhatTheyDid('before presenting')
    camera = resetApp()
    useRun.setState(playhead)
    startPresenting()
    press('Escape')
    vi.clearAllMocks()
    keysDoWhatTheyDid('after presenting')
  })

  it('step with →, ↓, Enter and PageDown, go back with ←, ↑, Backspace and PageUp, and to the start with Home; Space is no key of the slides: it plays', () => {
    startPresenting()
    for (const chord of ['ArrowRight', 'ArrowDown', 'Enter', 'PageDown']) {
      expect(press(chord).defaultPrevented, chord).toBe(true)
    }
    expect(playhead.stepForward).toHaveBeenCalledTimes(4)
    for (const chord of ['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp']) press(chord)
    expect(playhead.stepBack).toHaveBeenCalledTimes(4)
    press('Home')
    expect(playhead.restart).toHaveBeenCalledTimes(1)
    // The view did not move, nothing was edited and nothing deleted.
    expect(camera.calls.filter(([name]) => name === 'panBy')).toEqual([])
    expect(ui().editing).toBeNull()
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    // The Page keys are the slides' own while presenting, heard before the playback's and before the lift.
    expect(commandsForChord('PageDown')[0].id).toBe('run.stepForward.present')
    expect(commandsForChord('PageUp')[0].id).toBe('run.stepBack.present')
    // The playback's own keys go on working: they are the shared commands.
    press("'")
    expect(playhead.stepForward).toHaveBeenCalledTimes(5)
    press(';')
    expect(playhead.stepBack).toHaveBeenCalledTimes(5)
    // Space, as a keyboard sends it, is the key of Play in front of a room too: it goes to no next step.
    expect(press('Space', document.body, { key: ' ' }).defaultPrevented).toBe(true)
    expect(playhead.stepForward).toHaveBeenCalledTimes(5)
    expect(commandsForChord('Space').map((c) => c.id)).not.toContain('run.stepForward.present')
  })

  it('are the slides’ whatever a person selects: a selection is taken back at once and hands them to no editor, and Esc ends presenting first', () => {
    startPresenting()
    select(['a'])
    // In front of a room nothing stays selected for a key of the editor to work on (./presentPointer.ts).
    expect(ui().selection.nodeIds).toEqual([])
    for (const id of FIRST) expect(enabled(id), id).toBe(true)
    const before = position('a')!
    for (const chord of ['ArrowRight', 'Enter', 'PageDown']) press(chord)
    for (const chord of ['Backspace', 'PageUp']) press(chord)
    press('Home')
    expect(playhead.stepForward).toHaveBeenCalledTimes(3)
    expect(playhead.stepBack).toHaveBeenCalledTimes(2)
    expect(playhead.restart).toHaveBeenCalledTimes(1)
    // The shape was not moved, lifted, opened or deleted.
    expect(position('a')).toEqual(before)
    expect(node('a')).toMatchObject({ layerId: 'base' })
    expect(ui().editing).toBeNull()
    // Esc ends presenting before it does anything else.
    expect(enabled('factory.present.end')).toBe(true)
    press('Escape')
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
    // And now Esc is what it was, and a selection stays until it is pressed.
    select(['a'])
    expect(ui().selection.nodeIds).toEqual(['a'])
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('go on stepping past a shape the story itself left selected, as the Page keys do', () => {
    startPresenting()
    // The stage came out of the diagram inside b and left b selected: the person selected nothing.
    stageSelects('b')
    story.leftItSelected = true
    for (const id of FIRST.slice(1)) expect(enabled(id), id).toBe(true)
    press('ArrowRight')
    press('Enter')
    press('Backspace')
    expect(playhead.stepForward).toHaveBeenCalledTimes(2)
    expect(playhead.stepBack).toHaveBeenCalledTimes(1)
    expect(position('b')).toMatchObject({ x: 240, z: 0 })
    expect(node('b')).toBeDefined()
    expect(ui().editing).toBeNull()
    // And once the person takes the shape in hand the keys are still the slides'.
    story.leftItSelected = false
    press('ArrowRight')
    expect(position('b')).toMatchObject({ x: 240, z: 0 })
    expect(playhead.stepForward).toHaveBeenCalledTimes(3)
  })

  it('step once for each press, as the Page keys do, and leave a held arrow to the nudging and the panning while nobody presents', () => {
    // Not presenting: a held arrow nudges the selection, press after press. The clicker's keys stand first on
    // the arrows and do not repeat; they cannot run now, and the keyboard passes over a command that cannot run
    // before it looks at a held key.
    select(['a'])
    const start = position('a')!.x
    press('ArrowRight')
    const once = position('a')!.x
    press('ArrowRight', document.body, { repeat: true })
    press('ArrowRight', document.body, { repeat: true })
    expect(position('a')!.x - once).toBeCloseTo(2 * (once - start))
    ui().clearSelection()
    camera.calls.length = 0
    press('ArrowLeft', document.body, { repeat: true })
    expect(camera.calls.map(([name]) => name)).toEqual(['panBy'])
    // Presenting: one step for one press. A key held a moment too long does not run through the telling, and
    // the held key is not handed on to the panning either.
    startPresenting()
    camera.calls.length = 0
    for (const key of ['ArrowRight', 'ArrowDown', 'Enter']) {
      press(key)
      press(key, document.body, { repeat: true })
      press(key, document.body, { repeat: true })
    }
    expect(playhead.stepForward).toHaveBeenCalledTimes(3)
    for (const key of ['ArrowLeft', 'ArrowUp', 'Backspace']) {
      press(key)
      const held = press(key, document.body, { repeat: true })
      expect(held.defaultPrevented, key).toBe(true)
    }
    expect(playhead.stepBack).toHaveBeenCalledTimes(3)
    press('Home')
    press('Home', document.body, { repeat: true })
    expect(playhead.restart).toHaveBeenCalledTimes(1)
    // Nothing was panned, nothing was opened to be typed in, and nothing was deleted.
    expect(camera.calls).toEqual([])
    expect(ui().editing).toBeNull()
    expect(Object.keys(doc().nodes)).toHaveLength(4)
    // A held apostrophe still walks through the steps, as it does when nobody presents.
    press("'")
    press("'", document.body, { repeat: true })
    expect(playhead.stepForward).toHaveBeenCalledTimes(5)
    // A held Esc ends presenting once and does nothing more: what is selected the moment after stays selected.
    press('Escape')
    select(['a'])
    press('Escape', document.body, { repeat: true })
    expect(ui()).toMatchObject({ presenting: false, selection: { nodeIds: ['a'] } })
  })

  it('keep their keys in Basic, where they run while someone presents and at rest leave every key what it was', () => {
    useUI.setState({ appMode: 'basic' })
    const keys = () => FIRST.map((id) => getCommand(id)!.keys?.length)
    expect(keys()).toEqual([1, 4, 4, 1])
    for (const id of FIRST) {
      expect(enabled(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Only while presenting')
    }
    // At rest a clicker's key whose command cannot run is passed over: the arrows still nudge, and Home, on
    // which only a hidden command stands, is left to the browser, as it always was.
    select(['a'])
    const before = position('a')!
    press('ArrowRight')
    expect(position('a')!.x).toBeGreaterThan(before.x)
    expect(press('Home').defaultPrevented).toBe(false)
    // Presenting: they are heard first there too.
    ui().clearSelection()
    startPresenting()
    for (const id of FIRST) expect(enabled(id), id).toBe(true)
    expect(press('Home').defaultPrevented).toBe(true)
    press('Escape')
    expect(ui()).toMatchObject({ presenting: false, showUI: true })
    // A change of interface registers the commands of AI factory again: these keep their keys through it.
    useUI.setState({ appMode: 'factory' })
    expect(keys()).toEqual([1, 4, 4, 1])
    useUI.setState({ appMode: 'basic' })
    expect(keys()).toEqual([1, 4, 4, 1])
  })

  it('leave a field and a focused control their own keys', () => {
    startPresenting()
    const field = document.createElement('input')
    const button = document.createElement('button')
    document.body.append(field, button)
    try {
      for (const chord of ['ArrowRight', 'Enter', 'Space', 'Backspace', 'Home']) {
        expect(press(chord, field).defaultPrevented, `${chord} in a field`).toBe(false)
        // The keyboard is on the button, as it is wherever a key goes down on one.
        button.focus()
        expect(press(chord, button).defaultPrevented, `${chord} on a button`).toBe(false)
      }
      expect(playhead.stepForward).not.toHaveBeenCalled()
      expect(playhead.stepBack).not.toHaveBeenCalled()
      expect(playhead.restart).not.toHaveBeenCalled()
    } finally {
      field.remove()
      button.remove()
    }
  })
})

describe('the keys while presenting: in front of a room a key runs only what stays (./presentKeys.ts)', () => {
  /** What a US keyboard types with Shift on two keys of the digit row: these chords are pressed as that keyboard sends them. */
  const SIGNS: Record<string, string> = { 'Shift+0': ')', 'Shift+2': '@' }

  /** Presses each chord once, as a keyboard does, and answers the ids of the commands the presses ran. */
  const ranBy = (chords: readonly string[], onPress: (chord: string, event: KeyboardEvent) => void = () => {}): string[] => {
    const ran: string[] = []
    const stop = onCommandRan((id) => ran.push(id))
    try {
      for (const chord of chords) onPress(chord, press(chord, document.body, SIGNS[chord] ? { key: SIGNS[chord] } : {}))
    } finally {
      stop()
    }
    return ran
  }

  /** Keys of the editor and of the window, each a command's: a layer, a tool, a switch, the speed, another interface, a dialog. */
  const STRAY = ['L', 'Shift+L', 'A', 'C', 'H', 'G', 'Shift+T', 'Shift+H', '.', ',', 'E', 'Mod+A', 'Mod+D', '9', 'Y', 'J', 'F1', 'F2', 'Shift+Enter', 'F6']
  const LEAVES = ['Shift+0', 'Shift+2', 'Mod+\\', 'Shift+J', 'Mod+S', 'Mod+E', 'Alt+Mod+N', 'Alt+Mod+O', 'Shift+/']
  /** Every command a key still runs while presenting, of both interfaces, in the order of the alphabet. */
  const HEARD_BY_KEY = [
    // A breakpoint's two (src/ui/breakpoints/commands.ts): a prepared one stops what is presented.
    ...['debug.breakpoints.clearAll', 'debug.toBreakpoint'],
    ...['diagram.close', 'edit.redo', 'edit.undo', 'factory.present', 'factory.present.end', 'factory.waits.next', 'flow.toggle'],
    ...['help.palette', 'help.palette.fromField', 'run.follow', 'run.restart.present', 'run.stepBack', 'run.stepBack.present'],
    ...['run.stepForward', 'run.stepForward.present', 'run.toggle', 'view.2d', 'view.3d', 'view.fit', 'view.front', 'view.iso'],
    ...['view.orbit.down', 'view.orbit.left', 'view.orbit.right', 'view.orbit.up', 'view.projection', 'view.saveView'],
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((place) => `view.saved.${place}`),
    ...['view.side', 'view.toggleMode', 'view.top', 'view.zoomIn', 'view.zoomOut', 'view.zoomReset'],
  ]

  it('does nothing for a stray key: no command runs, the chord is swallowed, and the drawing and the stage are what they were', () => {
    startPresenting()
    const before = JSON.stringify(doc())
    expect(ranBy([...STRAY, ...LEAVES], (chord, event) => expect(event.defaultPrevented, chord).toBe(true))).toEqual([])
    expect(JSON.stringify(doc())).toBe(before)
    expect(ui()).toMatchObject({ presenting: true, showUI: false, tool: 'select', editing: null, dialog: null, appMode: 'factory', factoryView: 'build' })
  })

  it('is about presenting alone: before it and after it the same keys run their commands', () => {
    expect(ranBy(['L', 'G'])).toEqual(['layer.addAbove', 'view.grid'])
    startPresenting()
    expect(ranBy(['L', 'G'])).toEqual([])
    press('Escape')
    expect(ranBy(['L', 'G'])).toEqual(['layer.addAbove', 'view.grid'])
  })

  it('leaves Basic’s data flow to the presenter’s own Space, which plays and pauses it; the full stop, the comma and its other keys change nothing of what plays', () => {
    useUI.setState({ appMode: 'basic' })
    startPresenting()
    const speed = doc().settings.sim.speed
    expect(ranBy(['Space', 'Shift+P', 'E', '.', ','])).toEqual(['flow.toggle'])
    expect(useSim.getState().playing).toBe(true)
    expect(ranBy(['Space'])).toEqual(['flow.toggle'])
    expect(useSim.getState().playing).toBe(false)
    expect(doc().settings.sim.speed).toBe(speed)
  })

  it('leaves Tab and Shift+Tab to the page: no shape is selected, the view does not move, and the keyboard goes where the browser sends it', () => {
    startPresenting()
    camera.calls.length = 0
    expect(ranBy(['Tab', 'Shift+Tab'], (chord, event) => expect(event.defaultPrevented, chord).toBe(false))).toEqual([])
    expect(ranBy(['Alt+ArrowRight'])).toEqual([])
    expect(ui().selection.nodeIds).toEqual([])
    expect(camera.calls).toEqual([])
  })

  it('does not leave a paste to the browser, whose own event would lay it on the drawing; in a field a paste and a letter are the field’s', () => {
    // At rest the chord is the browser's: its paste event is what runs the command.
    expect(press('Mod+V').defaultPrevented).toBe(false)
    startPresenting()
    expect(press('Mod+V').defaultPrevented).toBe(true)
    const field = document.createElement('input')
    document.body.append(field)
    try {
      expect(press('Mod+V', field).defaultPrevented).toBe(false)
      expect(press('L', field).defaultPrevented).toBe(false)
    } finally {
      field.remove()
    }
  })

  it('still runs what stays: a slide made and taken back, the keys that move the view, the playback’s steps, the list of commands', () => {
    startPresenting()
    expect(ranBy(['Alt+Shift+S'])).toEqual(['view.saveView'])
    expect(doc().views).toHaveLength(1)
    expect(ranBy(['Mod+Z'])).toEqual(['edit.undo'])
    expect(doc().views).toHaveLength(0)
    expect(ranBy(['Shift+Mod+Z', 'Alt+1'])).toEqual(['edit.redo', 'view.saved.1'])
    expect(ranBy(['=', '-', '1', '3', '2', "'", ';'])).toEqual(['view.zoomIn', 'view.zoomOut', 'view.fit', 'view.3d', 'view.2d', 'run.stepForward', 'run.stepBack'])
    expect(ranBy(['Mod+K'])).toEqual(['help.palette'])
    expect(ui()).toMatchObject({ presenting: true, dialog: 'palette' })
  })

  it('names commands that are there: every command a key still runs is one the list was written for, so that a renamed command does not lose its key before a room in silence', () => {
    const heard = new Set<string>()
    for (const appMode of ['factory', 'basic'] as const) {
      useUI.setState({ appMode })
      for (const { id } of allCommands()) if (heardWhilePresenting(id)) heard.add(id)
    }
    expect([...heard].sort()).toEqual(HEARD_BY_KEY)
  })

  it('holds for every chord of the app: only a command of the list runs, only Esc and Shift+5 end presenting, and only a saved view and Undo change the drawing', () => {
    const chords = [...new Set(allCommands().flatMap((command) => command.keys ?? []))]
    expect(chords.length).toBeGreaterThan(150)
    const ended: string[] = []
    const changed: string[] = []
    for (const chord of chords) {
      camera = resetApp()
      useRun.setState(playhead)
      // One change before presenting, so that Undo has something to take back.
      runCommand('layer.addAbove')
      startPresenting()
      const before = JSON.stringify(doc())
      for (const id of ranBy([chord])) expect(heardWhilePresenting(id), `${chord} ran ${id}`).toBe(true)
      if (!ui().presenting) ended.push(chord)
      if (JSON.stringify(doc()) !== before) changed.push(chord)
    }
    expect(ended).toEqual(['Escape', 'Shift+5'])
    expect(changed).toEqual(['Mod+Z', 'Alt+Shift+S'])
  })
})
