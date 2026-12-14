// @vitest-environment jsdom
import { act, useRef } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { runCommand } from '../../commands/registry'
import { TabEye } from '../../scene/stage/sheets/TabEye'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { MenuActionItem } from '../kit'
import { LayerRow } from './LayerRow'
import { toggleSolo } from './layerOps'
import { EYE_ATTRIBUTE, tagMenuItems } from './tagMenu'
import { showOnlyTicked } from './tickedOps'
import { setTick, useTicks } from './ticks'

/**
 * ONE RULE OF "this layer is hidden": the eye at a layer's name tag on the stage, the first row of the tag's
 * menu, the eye of the layer's row in the pane and the command of the list (Shift+H) hide and show a layer by
 * the same function, so each of them ends in the same place, also where it matters most: while one layer is
 * shown alone (the focus on it, from the pane or from its tag) and while the ticked layers are ("Show
 * only the ticked layers"). Showing or hiding a layer by hand ends either, in one undo step, and the picture the
 * person made is the one undo and redo bring back.
 *
 * That is what is HIDDEN, and it is one outcome by every door. Which layer is IN HAND afterwards differs by door,
 * on purpose (the last tests of this file): hidden from its tag, the layer in hand hands
 * the work to the layer beneath it; hidden from the pane's eye or by Shift+H, it stays in hand.
 */

vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (three: { gl: { domElement: HTMLCanvasElement } }) => unknown) => pick({ gl: { domElement: document.createElement('canvas') } }),
}))
// The commands of the menu reach the camera rig (an arranged layer is kept in view): its controls extend this class.
vi.mock('@react-three/drei', () => ({
  Html: ({ children }: { children: ReactNode }) => children,
  CameraControlsImpl: class {
    static ACTION = {}
  },
}))

let base = ''
let middle = ''
let top = ''

const layers = () => useDoc.getState().doc.layers
const layer = (id: string) => layers().find((l) => l.id === id)!
const shown = () => layers().filter((l) => l.visible).map((l) => l.id)

/** Renders something of the window, presses the one button `selector` finds in it, and takes it off the page again. */
function press(selector: string, what: ReactNode): void {
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(what))
  act(() => document.querySelector<HTMLButtonElement>(selector)!.click())
  act(() => root.unmount())
}

/** The row of the pane, as the list makes it. */
function PaneRow({ id }: { id: string }) {
  const list = useRef<HTMLDivElement>(null)
  return (
    <div role="grid" ref={list}>
      <LayerRow
        layer={layer(id)}
        active={useUI.getState().activeLayerId === id}
        ticked={false}
        ground={false}
        alone={false}
        focus={null}
        focused={0}
        dive={null}
        cut={null}
        cutRule={false}
        count={0}
        selected={0}
        shown={null}
        renaming={false}
        dragging={false}
        shift={0}
        listRef={list}
        onPointerDown={() => {}}
        onContextMenu={() => {}}
      />
    </div>
  )
}

/** The first row of the menu of a layer's tag: it hides or shows the layer, and on the layer that is alone it is the way back. */
function firstRow(id: string): MenuActionItem {
  const [first] = tagMenuItems(id, { x: 0, y: 0 })
  if (first.type !== undefined && first.type !== 'item') throw new Error('The menu of a tag begins with a row')
  return first
}

/** A way of hiding or showing ONE layer by hand, with its name. */
type Way = [name: string, toggle: (id: string) => void]

/** The two doors of a layer's name tag on the stage. */
const FROM_TAG: readonly Way[] = [
  ['the eye at the layer’s name tag on the stage', (id) => press(`[${EYE_ATTRIBUTE}]`, <TabEye layerId={id} at={[0, 0, 0]} pointed />)],
  ['the first row of the tag’s menu', (id) => firstRow(id).onSelect?.()],
]

/** The two doors of the pane: the eye of the layer's row, and its key, which works on the layer in hand. */
const FROM_PANE: readonly Way[] = [
  ['the eye of the layer’s row in the pane', (id) => press('.layers__eye', <PaneRow id={id} />)],
  ['the command of the list (Shift+H)', () => void runCommand('layer.toggleVisible')],
]

/** The four ways of hiding or showing ONE layer by hand. The layer is in hand for each: the command works on that one. */
const WAYS: readonly Way[] = [...FROM_TAG, ...FROM_PANE]

beforeAll(() => {
  registerAllCommands()
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('One rule')
  base = layers()[0].id
  middle = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
  top = useDoc.getState().addLayer({ relativeTo: middle, where: 'above' })
  useUI.setState({ viewMode: '3d', exporting: false, presenting: false, selection: { nodeIds: [], edgeIds: [] }, soloRestore: null, focusLayerIds: [], layerCutId: null, layerCutHeldId: null })
  useTicks.setState({ ids: [], last: null, alone: null })
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe.each(WAYS)('hidden and shown by hand by %s', (_name, toggle) => {
  /** Takes the layer in hand, as the command needs it, and toggles it this way. */
  const byHand = (id: string) => {
    useUI.getState().setActiveLayer(id)
    toggle(id)
  }

  describe('while the focus on the middle layer has left it alone', () => {
    beforeEach(() => toggleSolo(middle))

    it('shows another layer beside it, in one undo step', () => {
      const steps = useDoc.getState().past.length
      byHand(top)
      expect(shown()).toEqual([middle, top])
      expect(useDoc.getState().past.length).toBe(steps + 1)
    })

    it('ends the showing alone: what was remembered no longer describes "before"', () => {
      byHand(top)
      expect(useUI.getState().soloRestore).toBeNull()
    })

    it('undo and redo bring back the picture the person made, not the one from before the layer was alone', () => {
      byHand(top)
      runCommand('edit.undo')
      runCommand('edit.redo')
      expect(shown()).toEqual([middle, top])
    })

    it('on the layer that is alone it is the way back: the other layers show again, with no undo step', () => {
      const steps = useDoc.getState().past.length
      byHand(middle)
      expect(shown()).toEqual([base, middle, top])
      expect(useDoc.getState().past.length).toBe(steps)
    })
  })

  describe('while "Show only the ticked layers" shows the two lower layers alone (the top one was hidden before)', () => {
    beforeEach(() => {
      useDoc.getState().updateLayer(top, { visible: false })
      setTick(base, true)
      setTick(middle, true)
      showOnlyTicked()
    })

    it('hides one of the two, in one undo step', () => {
      const steps = useDoc.getState().past.length
      byHand(middle)
      expect(shown()).toEqual([base])
      expect(useDoc.getState().past.length).toBe(steps + 1)
    })

    it('ends the showing alone, and the note of which layers were asked for goes with it', () => {
      byHand(middle)
      expect(useUI.getState().soloRestore).toBeNull()
      expect(useTicks.getState().alone).toBeNull()
    })

    it('asked again for the same two after a hide and a show by hand, "Show only the ticked layers" begins anew from the picture made by hand', () => {
      byHand(middle)
      byHand(middle)
      showOnlyTicked()
      expect(useUI.getState().soloRestore).toEqual({ [base]: true, [middle]: true, [top]: false })
    })

    it('and "Show all layers" then gives back that picture', () => {
      byHand(middle)
      byHand(middle)
      showOnlyTicked()
      runCommand('layer.showAll')
      expect(shown()).toEqual([base, middle])
    })

    it('undo and redo bring back the picture the person made, not the one from before the layers were alone', () => {
      byHand(middle)
      runCommand('edit.undo')
      runCommand('edit.redo')
      expect(shown()).toEqual([base])
    })
  })

  it('lets go of what was selected on the layer that is hidden', () => {
    const shape = useDoc.getState().addNode({ layerId: middle, x: 0, z: 0 })
    useUI.getState().select({ nodeIds: [shape] })
    byHand(middle)
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })
})

describe('the layer in hand, hidden by hand: where the work is afterwards differs by door, on purpose', () => {
  /** Takes the middle layer in hand and hides it this way. */
  const hideInHand = (toggle: Way[1]) => {
    useUI.getState().setActiveLayer(middle)
    toggle(middle)
  }

  describe.each(FROM_TAG)('by %s (so that the layer beneath it is easy to work on)', (_name, toggle) => {
    beforeEach(() => hideInHand(toggle))

    it('the layer is hidden and the work is on the shown layer beneath it', () => {
      expect(shown()).toEqual([base, top])
      expect(useUI.getState().activeLayerId).toBe(base)
    })

    it('undo shows the layer again in one step and takes no work back: the layer beneath stays in hand', () => {
      runCommand('edit.undo')
      expect(shown()).toEqual([base, middle, top])
      expect(useUI.getState().activeLayerId).toBe(base)
    })

    it('redo hides it again, and the work is still on the layer beneath', () => {
      runCommand('edit.undo')
      runCommand('edit.redo')
      expect(shown()).toEqual([base, top])
      expect(useUI.getState().activeLayerId).toBe(base)
    })
  })

  it.each(FROM_PANE)('by %s the hidden layer stays in hand, as on main: who works in the pane knows it so', (_name, toggle) => {
    hideInHand(toggle)
    expect(shown()).toEqual([base, top])
    expect(useUI.getState().activeLayerId).toBe(middle)
  })
})
