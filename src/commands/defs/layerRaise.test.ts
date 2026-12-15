// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { layerElevation } from '../../model/layers'
import { ROOM_FULL_FROM, roomThatShows } from '../../model/layerRoom'
import { GAP_MAX } from '../../model/stageGaps'
import { bringLayerBack, setLayersAside } from '../../remote/viewReach'
import { loadSample, SAMPLES } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { commandUnavailable } from '../meta'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { raisedLabel, raisedOf } from '../../ui/chrome/statusText'
import { dragCardSays, LET_LAYER_DOWN, letGoHidesSays, PUT_ALL_LAYERS_BACK, RAISE_LAYER, raiseStep, staysDown } from './layerRaise'
import { ONE_LAYER, SWITCH_TO_3D } from './reasons'
import { doc, LONG_NAME, LONG_NAME_CUT, press, resetApp, sampleDocument, toasts, ui } from './testkit'

/*
 * "Raise layer" and "Let layer down" on the real stores and the real registry: three layers, bottom to top
 * Base, Mid and Top, in the 3D view with Mid active unless a case says otherwise.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
  ui().setViewMode('3d')
  ui().setActiveLayer('mid')
})

const RAISE_KEY = 'Alt+Shift+]'
const LET_DOWN_KEY = 'Alt+Shift+['
const store = () => useDoc.getState()
const room = () => ({ ...store().layerGaps() })
const heights = () => doc().layers.map((layer) => layerElevation(doc(), layer.id))
/** One step at the Spread of the drawing on the stage. */
const step = () => raiseStep(doc().settings.layerSpacing)
/** What the greyed row of a command says; null where the command can run. */
const reason = (id: string) => (isEnabled(getCommand(id)!) ? null : commandUnavailable(id))
const setSpread = (spread: number) => store().apply((draft) => void (draft.settings.layerSpacing = spread), { history: false })

describe('one step of a raise', () => {
  it('is the room that shows as one Spread: the Spread itself where room counts in full, and under that the room that shows as one Spread there', () => {
    expect([0, 40, 80, 120, 600].map(raiseStep)).toEqual([ROOM_FULL_FROM, ROOM_FULL_FROM, 80, 120, 600])
    for (const spread of [40, 80, 120, 600]) {
      setSpread(spread)
      const [, mid] = heights()
      runCommand(RAISE_LAYER)
      expect(heights()[1] - mid, `at a Spread of ${spread}`).toBeCloseTo(spread, 9)
      store().lowerAllLayers()
    }
  })
})

describe('Raise layer and Let layer down', () => {
  it('raises the active layer by one step with every layer above it, by the same distance; nothing beneath it moves', () => {
    const [base, mid, top] = heights()
    runCommand(RAISE_LAYER)
    expect(room()).toEqual({ mid: step() })
    expect(heights()).toEqual([base, mid + step(), top + step()])
    runCommand(RAISE_LAYER)
    expect(heights()).toEqual([base, mid + 2 * step(), top + 2 * step()])
  })

  it('lets it down by one step, and a last step that is shorter is what is left: never lower than where the drawing puts it', () => {
    const before = heights()
    store().setLayerGap('mid', 1.5 * step())
    runCommand(LET_LAYER_DOWN)
    expect(room()).toEqual({ mid: 0.5 * step() })
    runCommand(LET_LAYER_DOWN)
    expect(room()).toEqual({})
    expect(heights()).toEqual(before)
    expect(runCommand(LET_LAYER_DOWN)).toBe(false)
    expect(heights()).toEqual(before)
  })

  it('stops at the most room a layer takes: the last step is what is left', () => {
    store().setLayerGap('mid', GAP_MAX - 10)
    runCommand(RAISE_LAYER)
    expect(room()).toEqual({ mid: GAP_MAX })
    expect(runCommand(RAISE_LAYER)).toBe(false)
    expect(room()).toEqual({ mid: GAP_MAX })
  })

  it('has both keys, pressed by the keyboard, and a held key repeats', () => {
    press(RAISE_KEY)
    expect(room()).toEqual({ mid: step() })
    press(RAISE_KEY, document.body, { repeat: true })
    expect(room()).toEqual({ mid: 2 * step() })
    press(LET_DOWN_KEY, document.body, { repeat: true })
    press(LET_DOWN_KEY)
    expect(room()).toEqual({})
  })

  it('runs by the place of the key: on a Mac, Option and Shift with a bracket type a quotation mark, and the layer still goes up and comes down', () => {
    press(RAISE_KEY, document.body, { key: '\u2019' })
    expect(room()).toEqual({ mid: step() })
    press(LET_DOWN_KEY, document.body, { key: '\u201d' })
    expect(room()).toEqual({})
  })

  it.each([
    ['a locked layer', () => store().updateLayer('mid', { locked: true })],
    ['a layer whose eye is closed', () => store().updateLayer('mid', { visible: false })],
  ])('raises %s like any other', (_which, make) => {
    make()
    const [base, mid, top] = heights()
    runCommand(RAISE_LAYER)
    expect(heights()).toEqual([base, mid + step(), top + step()])
    runCommand(LET_LAYER_DOWN)
    expect(heights()).toEqual([base, mid, top])
  })
})

describe('a raise is a way of looking', () => {
  it.each([false, true])('is no step of Undo or Redo, leaves the drawing as it is and the unsaved mark as it was (unsaved: %s)', (unsaved) => {
    store().updateNode('a', { label: 'Renamed' })
    store().updateNode('a', { label: 'Renamed twice' })
    store().undo()
    useDoc.setState({ dirty: unsaved })
    const { past, future } = store()
    const drawing = JSON.stringify(doc())
    runCommand(RAISE_LAYER)
    runCommand(RAISE_LAYER)
    runCommand(LET_LAYER_DOWN)
    expect(store().past).toBe(past)
    expect(store().future).toBe(future)
    expect(store().dirty).toBe(unsaved)
    expect(JSON.stringify(doc())).toBe(drawing)
    expect(room()).toEqual({ mid: step() })
  })

  it('is left alone by Undo and Redo, which act on the drawing as ever, and is kept through an edit', () => {
    store().updateNode('a', { label: 'Renamed' })
    runCommand(RAISE_LAYER)
    store().undo()
    expect([doc().nodes.a.label, room()]).toEqual(['Client', { mid: step() }])
    store().redo()
    expect([doc().nodes.a.label, room()]).toEqual(['Renamed', { mid: step() }])
    store().updateNode('b', { label: 'Edited' })
    expect(room()).toEqual({ mid: step() })
  })

  it('is gone with another document, and inside a diagram of a shape that is opened or left', () => {
    runCommand(RAISE_LAYER)
    store().setDocument(sampleDocument())
    expect(room()).toEqual({})
    ui().setActiveLayer('mid')
    runCommand(RAISE_LAYER)
    store().createSubDiagram('a')
    expect(store().enterDiagram('a')).toBe(true)
    expect(room()).toEqual({})
    store().exitDiagram()
    expect(room()).toEqual({})
  })

  it('is not touched by the Spread: "Spread layers apart" and "Bring layers closer" leave the room as it was', () => {
    runCommand(RAISE_LAYER)
    const laid = room()
    runCommand('layer.spreadMore')
    expect(room()).toEqual(laid)
    runCommand('layer.spreadLess')
    runCommand('layer.spreadLess')
    expect(room()).toEqual(laid)
  })

  it('is not lowered by "Show everything"', () => {
    runCommand(RAISE_LAYER)
    ui().showOnly(['a'])
    expect(runCommand('view.showAll')).toBe(true)
    expect(room()).toEqual({ mid: step() })
  })

  it('keeps its room while a layer is hidden in this window and when that layer is brought back', () => {
    runCommand(RAISE_LAYER)
    const raised = heights()
    setLayersAside(['mid'])
    expect([room(), heights()]).toEqual([{ mid: step() }, raised])
    bringLayerBack('mid')
    expect([room(), heights()]).toEqual([{ mid: step() }, raised])
    setLayersAside(['base'])
    bringLayerBack('base')
    expect([room(), heights()]).toEqual([{ mid: step() }, raised])
  })

  it('lays nothing on a drawing that no command raised: every example stands on the stage as the very drawing, with no room', () => {
    for (const { id } of SAMPLES) {
      const example = loadSample(id)!
      store().setDocument(example)
      expect(room(), id).toEqual({})
      expect(Object.getOwnPropertySymbols(doc()), id).toEqual([])
    }
  })
})

describe('where a press can do nothing the command is grey, says why, and its key moves nothing', () => {
  const unmoved = (key: string) => {
    const before = room()
    press(key)
    expect(room()).toEqual(before)
  }

  it('in the flat view, both: a raise that was laid stays laid and unseen', () => {
    runCommand(RAISE_LAYER)
    ui().setViewMode('2d')
    expect([reason(RAISE_LAYER), reason(LET_LAYER_DOWN)]).toEqual([SWITCH_TO_3D, SWITCH_TO_3D])
    unmoved(RAISE_KEY)
    unmoved(LET_DOWN_KEY)
    expect(room()).toEqual({ mid: step() })
  })

  it('Raise layer in a drawing of one layer', () => {
    const one = sampleDocument()
    one.layers = [one.layers[0]]
    for (const id of Object.keys(one.nodes)) one.nodes[id].layerId = 'base'
    resetApp(one)
    ui().setViewMode('3d')
    expect(reason(RAISE_LAYER)).toBe(ONE_LAYER)
    unmoved(RAISE_KEY)
  })

  it('Raise layer on the bottom layer, which is the lowest of the stack whichever layer is the ground', () => {
    ui().setActiveLayer('base')
    expect(reason(RAISE_LAYER)).toBe('The bottom layer stays where it is. Raise a layer above it')
    unmoved(RAISE_KEY)
    store().apply((draft) => void (draft.groundLayerId = 'mid'), { history: false })
    expect(reason(RAISE_LAYER)).toBe('The bottom layer stays where it is. Raise a layer above it')
    ui().setActiveLayer('mid')
    expect(reason(RAISE_LAYER)).toBeNull()
  })

  it('a layer that never rises is told by its id, whichever layer is active and whatever the Spread: a drawing of one layer, and the lowest layer', () => {
    ui().setActiveLayer('top')
    setSpread(0)
    expect(['base', 'mid', 'top'].map(staysDown)).toEqual(['The bottom layer stays where it is. Raise a layer above it', null, null])
    const one = sampleDocument()
    one.layers = [one.layers[0]]
    for (const id of Object.keys(one.nodes)) one.nodes[id].layerId = 'base'
    resetApp(one)
    expect(staysDown('base')).toBe(ONE_LAYER)
  })

  it('Let layer down with the Spread at 0, on every layer: no raise shows there, so nothing can come down in sight, and the room is kept', () => {
    runCommand(RAISE_LAYER)
    const laid = room()
    setSpread(0)
    for (const layer of ['base', 'mid', 'top']) {
      ui().setActiveLayer(layer)
      expect(reason(LET_LAYER_DOWN)).toBe('This layer is not raised')
      unmoved(LET_DOWN_KEY)
    }
    setSpread(40)
    ui().setActiveLayer('mid')
    expect([room(), reason(LET_LAYER_DOWN)]).toEqual([laid, null])
  })

  it('Raise layer on a layer that is as high as it goes', () => {
    store().setLayerGap('mid', GAP_MAX)
    expect(reason(RAISE_LAYER)).toBe('This layer is as high as it goes')
    unmoved(RAISE_KEY)
    expect(reason(LET_LAYER_DOWN)).toBeNull()
  })

  it('Let layer down on a layer that is not raised', () => {
    expect(reason(LET_LAYER_DOWN)).toBe('This layer is not raised')
    unmoved(LET_DOWN_KEY)
    ui().setActiveLayer('base')
    expect(reason(LET_LAYER_DOWN)).toBe('This layer is not raised')
  })

  it('Let layer down on a layer that stands higher only because a layer beneath it is raised: it names that layer', () => {
    runCommand(RAISE_LAYER)
    ui().setActiveLayer('top')
    expect(reason(LET_LAYER_DOWN)).toBe('“Top” rests on “Mid”. Let that layer down')
    unmoved(LET_DOWN_KEY)
    // The layer beneath a raised one rests on nothing.
    ui().setActiveLayer('base')
    expect(reason(LET_LAYER_DOWN)).toBe('This layer is not raised')
  })

  it('both while a person presents: the keys are silent in front of a room', () => {
    ui().setPresenting(true)
    expect(ui().presenting).toBe(true)
    unmoved(RAISE_KEY)
    ui().setPresenting(false)
    press(RAISE_KEY)
    ui().setPresenting(true)
    unmoved(LET_DOWN_KEY)
    ui().setPresenting(false)
    expect(room()).toEqual({ mid: step() })
  })
})

describe('what each press says where nothing in sight would', () => {
  it('says nothing while the Layers panel is open, as a move of shapes to another layer says nothing there', () => {
    runCommand(RAISE_LAYER)
    expect(toasts()).toEqual([])
  })

  it('says the layer and its room once at each press while the panel is closed: one message stands, and the last letting down says that the layer is down again', () => {
    ui().togglePanel('layers')
    expect(ui().panels.layers).toBe(false)
    runCommand(RAISE_LAYER)
    expect(toasts()).toEqual([`Mid raised ${step()}`])
    runCommand(RAISE_LAYER)
    expect(toasts()).toEqual([`Mid raised ${2 * step()}`])
    runCommand(LET_LAYER_DOWN)
    runCommand(LET_LAYER_DOWN)
    expect(toasts()).toEqual(['Mid is down again'])
  })
})

describe('Put all layers back', () => {
  const NOTHING_AWAY = 'No layer is raised or hidden here'
  const raiseTwo = () => {
    store().setLayerGap('mid', 2 * step())
    store().setLayerGap('top', step())
  }

  it('is a command of the group Layers with no key, which a held key cannot repeat', () => {
    const command = getCommand(PUT_ALL_LAYERS_BACK)!
    expect([command.title, command.group, command.keys ?? [], command.repeat ?? false]).toEqual(['Put all layers back', 'Layers', [], false])
  })

  it('lets every raised layer down at once: each stands where the drawing has it', () => {
    const before = heights()
    raiseTwo()
    expect(runCommand(PUT_ALL_LAYERS_BACK)).toBe(true)
    expect([room(), heights()]).toEqual([{}, before])
  })

  it('brings back every layer that is hidden here as well, in the 3D view and in the flat one', () => {
    for (const view of ['3d', '2d'] as const) {
      ui().setViewMode(view)
      raiseTwo()
      setLayersAside(['base', 'top'])
      expect(runCommand(PUT_ALL_LAYERS_BACK), view).toBe(true)
      expect([room(), ui().asideLayerIds], view).toEqual([{}, []])
    }
  })

  it('runs with layers hidden here and none raised, and with layers raised and none hidden', () => {
    setLayersAside(['top'])
    expect(runCommand(PUT_ALL_LAYERS_BACK)).toBe(true)
    expect(ui().asideLayerIds).toEqual([])
    raiseTwo()
    expect(runCommand(PUT_ALL_LAYERS_BACK)).toBe(true)
    expect(room()).toEqual({})
  })

  it('lets the raise down before a hidden layer comes back, so that the layer glides to where the drawing has it', () => {
    raiseTwo()
    setLayersAside(['top'])
    const roomWhenBack: object[] = []
    const stop = useUI.subscribe((now, before) => {
      if (now.asideLayerIds !== before.asideLayerIds) roomWhenBack.push(room())
    })
    runCommand(PUT_ALL_LAYERS_BACK)
    stop()
    expect(roomWhenBack).toEqual([{}])
  })

  it('counts no raised layer while the layers lie together, where no raise shows: grey with why unless a layer is hidden here, and a press for a hidden layer lets the kept room down too', () => {
    runCommand(RAISE_LAYER)
    setSpread(0)
    expect(reason(PUT_ALL_LAYERS_BACK)).toBe('No layer is raised or hidden here')
    setSpread(40)
    expect(reason(PUT_ALL_LAYERS_BACK)).toBeNull()
    setSpread(0)
    setLayersAside(['top'])
    expect(reason(PUT_ALL_LAYERS_BACK)).toBeNull()
    runCommand(PUT_ALL_LAYERS_BACK)
    expect([room(), ui().asideLayerIds]).toEqual([{}, []])
  })

  it('is grey and says why while no layer of the drawing is raised or hidden here, in both views; a hidden layer that the drawing does not hold is none', () => {
    expect(reason(PUT_ALL_LAYERS_BACK)).toBe(NOTHING_AWAY)
    expect(runCommand(PUT_ALL_LAYERS_BACK)).toBe(false)
    ui().setLayersAside(['gone'])
    expect(reason(PUT_ALL_LAYERS_BACK)).toBe(NOTHING_AWAY)
    ui().setViewMode('2d')
    expect(reason(PUT_ALL_LAYERS_BACK)).toBe(NOTHING_AWAY)
    store().setLayerGap('mid', step())
    expect(reason(PUT_ALL_LAYERS_BACK)).toBeNull()
    store().lowerAllLayers()
    setLayersAside(['mid'])
    expect(reason(PUT_ALL_LAYERS_BACK)).toBeNull()
  })

  it.each([false, true])('is a way of looking: no step of Undo or Redo, the drawing as it was to the letter and the unsaved mark as it was (unsaved: %s)', (unsaved) => {
    store().updateNode('a', { label: 'Renamed' })
    store().undo()
    useDoc.setState({ dirty: unsaved })
    const { past, future } = store()
    const drawing = JSON.stringify(doc())
    raiseTwo()
    setLayersAside(['base'])
    runCommand(PUT_ALL_LAYERS_BACK)
    expect(store().past).toBe(past)
    expect(store().future).toBe(future)
    expect(store().dirty).toBe(unsaved)
    expect(JSON.stringify(doc())).toBe(drawing)
  })

  it('says no message of its own, and takes back the message of a raise that still stands', () => {
    ui().togglePanel('layers')
    runCommand(RAISE_LAYER)
    expect(toasts()).toEqual([`Mid raised ${step()}`])
    runCommand(PUT_ALL_LAYERS_BACK)
    expect(toasts()).toEqual([])
  })
})

describe('Raise layer where the layers lie together', () => {
  const OPENED = `Spread is now ${ROOM_FULL_FROM} so that the layer has room to rise. Undo puts it back.`
  const spread = () => doc().settings.layerSpacing
  const kept = (): [number, boolean] => [store().past.length, store().dirty]
  const rename = () => store().updateNode('a', { label: 'Renamed' })

  beforeEach(() => {
    setSpread(0)
    store().markSaved()
  })

  it('spreads the layers apart as the Spread slider would and raises the layer by one step: one step of Undo that sets the unsaved mark, and one sentence says so', () => {
    const before = kept()
    expect(reason(RAISE_LAYER)).toBeNull()
    press(RAISE_KEY)
    expect([spread(), room(), kept(), toasts()]).toEqual([ROOM_FULL_FROM, { mid: ROOM_FULL_FROM }, [before[0] + 1, true], [OPENED]])
    const raised = heights()
    store().lowerAllLayers()
    expect(raised).toEqual(heights().map((height, layer) => (layer === 0 ? height : height + ROOM_FULL_FROM)))
  })

  it('says that sentence alone at the press that opens, with the Layers panel closed too, and runs so from the list of commands', () => {
    ui().togglePanel('layers')
    runCommand(RAISE_LAYER)
    expect([spread(), room(), toasts()]).toEqual([ROOM_FULL_FROM, { mid: ROOM_FULL_FROM }, [OPENED]])
  })

  it('opens once for a key that is held: the presses after the first raise and open nothing, one step of Undo in all', () => {
    const before = kept()
    press(RAISE_KEY)
    press(RAISE_KEY, document.body, { repeat: true })
    press(RAISE_KEY, document.body, { repeat: true })
    expect([spread(), room(), kept()]).toEqual([ROOM_FULL_FROM, { mid: 3 * ROOM_FULL_FROM }, [before[0] + 1, true]])
  })

  it('raises from the room that the layer has kept', () => {
    store().setLayerGap('mid', 40)
    press(RAISE_KEY)
    expect([spread(), room()]).toEqual([ROOM_FULL_FROM, { mid: 40 + ROOM_FULL_FROM }])
  })

  it('opens the Spread for a layer whose kept room is at its most, and lays no room more', () => {
    store().setLayerGap('mid', GAP_MAX)
    expect(reason(RAISE_LAYER)).toBeNull()
    press(RAISE_KEY)
    expect([spread(), room(), toasts()]).toEqual([ROOM_FULL_FROM, { mid: GAP_MAX }, [OPENED]])
  })

  it('opens nothing on the lowest layer, in a drawing of one layer and in the flat view', () => {
    const before = kept()
    ui().setActiveLayer('base')
    press(RAISE_KEY)
    ui().setActiveLayer('mid')
    ui().setViewMode('2d')
    press(RAISE_KEY)
    expect([spread(), room(), kept(), toasts()]).toEqual([0, {}, before, []])
    resetApp({ ...sampleDocument(), layers: sampleDocument().layers.slice(0, 1) })
    ui().setViewMode('3d')
    setSpread(0)
    press(RAISE_KEY)
    expect([spread(), room(), store().past.length, toasts()]).toEqual([0, {}, 0, []])
  })

  it('leaves a Spread over 0 as it is: 40 stays 40, with no step of Undo', () => {
    setSpread(40)
    const before = kept()
    press(RAISE_KEY)
    expect([spread(), room(), kept(), toasts()]).toEqual([40, { mid: step() }, before, []])
  })

  describe('and Undo of the step by which the press spread them apart', () => {
    it('puts the whole press back: the layers lie together, no layer has room, and the sentence is taken down', () => {
      press(RAISE_KEY)
      expect([spread(), room(), toasts()]).toEqual([ROOM_FULL_FROM, { mid: ROOM_FULL_FROM }, [OPENED]])
      store().undo()
      expect([spread(), room(), toasts()]).toEqual([0, {}, []])
      expect(heights()).toEqual([0, 0, 0])
    })

    it('leaves under every layer the room that it had before that press, whatever the presses after it laid', () => {
      store().setLayerGap('mid', 40)
      store().setLayerGap('top', 30)
      for (const _press of [1, 2, 3]) press(RAISE_KEY)
      expect(room()).toEqual({ mid: 40 + 3 * ROOM_FULL_FROM, top: 30 })
      store().undo()
      expect([spread(), room()]).toEqual([0, { mid: 40, top: 30 }])
    })

    it('takes down what a later press said as well', () => {
      ui().togglePanel('layers')
      press(RAISE_KEY)
      press(RAISE_KEY)
      expect(toasts()).toEqual([OPENED, `Mid raised ${2 * ROOM_FULL_FROM}`])
      store().undo()
      expect(toasts()).toEqual([])
    })

    it('leaves a layer as a press at a Spread over 0 raised it, where Undo takes back an earlier step of the drawing', () => {
      setSpread(ROOM_FULL_FROM)
      rename()
      press(RAISE_KEY)
      store().undo()
      expect(doc().nodes.a.label).toBe('Client')
      expect([spread(), room()]).toEqual([ROOM_FULL_FROM, { mid: ROOM_FULL_FROM }])
    })

    it('waits behind a later step: Undo of that one leaves the raise and the sentence, the Undo after it puts the press back', () => {
      press(RAISE_KEY)
      rename()
      store().undo()
      expect([spread(), room(), toasts()]).toEqual([ROOM_FULL_FROM, { mid: ROOM_FULL_FROM }, [OPENED]])
      store().undo()
      expect([spread(), room(), toasts()]).toEqual([0, {}, []])
    })

    it('is taken back by Redo as far as the Spread: the layers stand apart again, no layer is raised and the sentence is not said again', () => {
      press(RAISE_KEY)
      store().undo()
      store().redo()
      expect([spread(), room(), toasts()]).toEqual([ROOM_FULL_FROM, {}, []])
      store().undo()
      expect([spread(), room()]).toEqual([0, {}])
    })
  })
})

describe('what the card says while a layer is dragged by its name', () => {
  const says = (layerId: string) => dragCardSays(doc(), layerId)
  /** What the status bar says of the raise in the same moment. */
  const bar = () => raisedLabel(raisedOf(doc().layers, roomThatShows(doc())))

  it('a layer at its place in the drawing: its name alone', () => {
    expect(says('mid')).toBe('“Mid”')
  })

  it('a raised layer: its name, then the word and the whole number that the status bar says', () => {
    store().setLayerGap('mid', 119.6)
    expect(bar()).toBe('Mid raised 120')
    expect(says('mid')).toBe(`“Mid”${bar().slice('Mid'.length)}`)
  })

  it('a layer with no room of its own over a raised layer: which layer it rests on, in the clause that the reason of Let layer down begins with', () => {
    store().setLayerGap('mid', 80)
    expect(says('top')).toBe('“Top” rests on “Mid”')
    ui().setActiveLayer('top')
    expect(reason(LET_LAYER_DOWN)).toBe(`${says('top')}. Let that layer down`)
  })

  it('over two raised layers the nearest one is named', () => {
    const roof = store().addLayer({ relativeTo: 'top', where: 'above', name: 'Roof' })
    store().setLayerGap('mid', 80)
    store().setLayerGap('top', 40)
    expect(says(roof)).toBe('“Roof” rests on “Top”')
  })

  it('a layer over a raised layer that gains room of its own says its number again', () => {
    store().setLayerGap('mid', 80)
    store().setLayerGap('top', 40)
    expect(says('top')).toBe('“Top” raised 40')
  })

  it('the layer beneath a raised one rests on nothing: its name alone', () => {
    store().setLayerGap('mid', 80)
    expect(says('base')).toBe('“Base”')
  })

  it('where the layers lie together no room shows: the name alone', () => {
    store().setLayerGap('mid', 80)
    setSpread(0)
    expect([says('mid'), says('top')]).toEqual(['“Mid”', '“Top”'])
  })

  it('a long name is cut and a layer without a name is called so, as in every sentence about a layer', () => {
    store().updateLayer('mid', { name: 'M'.repeat(60) })
    store().updateLayer('top', { name: '  ' })
    store().setLayerGap('mid', 80)
    expect(says('top')).toBe(`“Unnamed layer” rests on “${'M'.repeat(39)}…”`)
  })
})

describe('what the card says while the name of a layer is held at the top of the stage', () => {
  it('the layer alone: what a letting go hides, by its name', () => {
    expect(letGoHidesSays(doc(), 'top', 0)).toBe('Let go to hide “Top”')
  })

  it('with one layer above it, and with more by their number', () => {
    expect([1, 2, 5].map((above) => letGoHidesSays(doc(), 'mid', above))).toEqual(['Let go to hide “Mid” and the layer above it', 'Let go to hide “Mid” and the 2 above it', 'Let go to hide “Mid” and the 5 above it'])
  })

  it('cuts a long name as every sentence of a layer does', () => {
    store().updateLayer('mid', { name: LONG_NAME })
    expect(letGoHidesSays(doc(), 'mid', 1)).toBe(`Let go to hide “${LONG_NAME_CUT}” and the layer above it`)
  })
})
