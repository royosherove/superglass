import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from '../../model/defaults'
import type { ID, Layer, NodeItem } from '../../model/types'
import { layersNamed } from '../../model/testing/storeyStack'
import {
  aloneByAsking,
  beginEyeDrag,
  countText,
  countTooltip,
  crossEye,
  deletedLayerMessage,
  deletedLayersMessage,
  deleteTickedRefusal,
  dropStackIndex,
  FADE_SETTING,
  FADED_TOOLTIP,
  flipIndex,
  GROUND_TOOLTIP,
  focusMarkerTooltip,
  focusSwitchLabel,
  focusSwitchTooltip,
  headTick,
  landingTop,
  layerCountLabel,
  layerRowId,
  layerToCarryOn,
  listEdges,
  MERGE_NEEDS_TWO,
  mergeDownRefusal,
  mergedDownMessage,
  mergedMessage,
  mergeRefusal,
  modClickLabel,
  movableToLayer,
  movedSelectionMessage,
  nameTooltip,
  nearestSlot,
  neighbourLayer,
  HIDDEN_HERE_LABEL,
  panelOrder,
  planShowOnly,
  planSolo,
  rowDive,
  rowFocus,
  rowHiddenHere,
  rowRun,
  rowFloors,
  rowSummary,
  scrollToShow,
  selectedCounts,
  shapeCountLabel,
  shapeCounts,
  showingLabel,
  showingOnly,
  shownAloneIds,
  shownCounts,
  soloedLayerId,
  spreadLabel,
  stepAside,
  TICK_FIRST,
  tickAllLabel,
  tickAllSummary,
  tickedLayers,
  tickedSummary,
  validTicks,
  WAITING_LABEL,
  WAITING_TOOLTIP,
  VIEW_3D_SETTINGS,
  viewSettingsOpen,
} from './layerMath'

/** Bottom → top, like `doc.layers`. */
function stack(...ids: string[]): Layer[] {
  return ids.map((id, i) => createLayer(id.toUpperCase(), i, id))
}

function nodesOn(...layerIds: string[]): Record<ID, NodeItem> {
  const nodes: Record<ID, NodeItem> = {}
  layerIds.forEach((layerId, i) => {
    const node = createNode({ id: `n${i}`, layerId })
    nodes[node.id] = node
  })
  return nodes
}

/** Applies a drop the way the store's `moveLayer` does, and returns the resulting panel order. */
function afterDrop(ids: string[], draggedId: string, toSlot: number): string[] {
  const layers = [...ids]
  const panel = panelOrder(layers)
  const to = dropStackIndex(layers.length, panel.indexOf(draggedId), toSlot)
  if (to === null) return panel
  const from = layers.indexOf(draggedId)
  const [moved] = layers.splice(from, 1)
  layers.splice(to, 0, moved)
  return panelOrder(layers)
}

describe('panel order', () => {
  it('lists the top layer first', () => {
    expect(panelOrder(['bottom', 'middle', 'top'])).toEqual(['top', 'middle', 'bottom'])
  })

  it('does not touch the original array', () => {
    const layers = ['a', 'b']
    panelOrder(layers)
    expect(layers).toEqual(['a', 'b'])
  })

  it('flips indexes both ways', () => {
    expect(flipIndex(4, 0)).toBe(3)
    expect(flipIndex(4, 3)).toBe(0)
    expect(flipIndex(4, flipIndex(4, 1))).toBe(1)
  })
})

describe('nearestSlot', () => {
  // three rows, 30 apart
  const centres = [15, 45, 75]

  it('is the row whose centre is closest', () => {
    expect(nearestSlot(centres, 15)).toBe(0)
    expect(nearestSlot(centres, 29)).toBe(0)
    expect(nearestSlot(centres, 31)).toBe(1)
    expect(nearestSlot(centres, 59)).toBe(1)
    expect(nearestSlot(centres, 61)).toBe(2)
  })

  it('reaches both ends, also from beyond them', () => {
    expect(nearestSlot(centres, -100)).toBe(0)
    expect(nearestSlot(centres, 75)).toBe(2)
    expect(nearestSlot(centres, 9999)).toBe(2)
  })

  it('stays with the earlier row on an exact tie, so a row at rest never counts as moved', () => {
    expect(nearestSlot(centres, 30)).toBe(0)
  })

  it('has no slot in an empty list', () => {
    expect(nearestSlot([], 10)).toBe(-1)
  })
})

describe('stepAside', () => {
  it('moves nothing while the row hovers over its own place', () => {
    for (let i = 0; i < 5; i++) expect(stepAside(i, 2, 2)).toBe(0)
  })

  it('closes up behind a row dragged down and leaves the rest alone', () => {
    // row 1 dragged to slot 3: rows 2 and 3 step up
    expect([0, 2, 3, 4].map((i) => stepAside(i, 1, 3))).toEqual([0, -1, -1, 0])
  })

  it('makes room for a row dragged up', () => {
    // row 3 dragged to slot 1: rows 1 and 2 step down
    expect([0, 1, 2, 4].map((i) => stepAside(i, 3, 1))).toEqual([0, 1, 1, 0])
  })

  it('previews exactly the order the drop will produce', () => {
    const ids = ['a', 'b', 'c', 'd', 'e']
    for (let from = 0; from < ids.length; from++) {
      for (let to = 0; to < ids.length; to++) {
        // where every row is shown during the drag: its own place plus its step, the dragged row on its slot
        const shown: string[] = []
        ids.forEach((id, index) => {
          shown[index === from ? to : index + stepAside(index, from, to)] = id
        })
        const dropped = ids.filter((_, index) => index !== from)
        dropped.splice(to, 0, ids[from])
        expect(shown, `from ${from} to ${to}`).toEqual(dropped)
      }
    }
  })
})

describe('landingTop', () => {
  it('with rows alone a row lands on the top edge of the place it takes, carried down or up', () => {
    // Three rows of 28 px, a pixel apart: a row steps aside by 29.
    const tops = [2, 31, 60]
    const ends = [30, 59, 88]
    expect(landingTop(tops, ends, 0, 1, 29, 1)).toBe(31)
    expect(landingTop(tops, ends, 0, 2, 29, 1)).toBe(60)
    expect(landingTop(tops, ends, 2, 0, 29, 1)).toBe(2)
    expect(landingTop(tops, ends, 2, 1, 29, 1)).toBe(31)
    expect(landingTop(tops, ends, 1, 1, 29, 1)).toBe(31)
  })

  it('carried down past a row with a line under it, it lands under that line; carried up, on the row’s top edge', () => {
    // The second row has a line of 24 px under it (the slider of its sheet): its place ends at 83, the third row begins at 84.
    const tops = [2, 31, 84]
    const ends = [30, 83, 112]
    // The second row steps up by 29 to the first place and its line goes with it (2 … 54): the row in hand lands at 55.
    expect(landingTop(tops, ends, 0, 1, 29, 1)).toBe(55)
    // Past the third row as well: both have stepped up by 29, and the third ends at 83.
    expect(landingTop(tops, ends, 0, 2, 29, 1)).toBe(84)
    expect(landingTop(tops, ends, 2, 1, 29, 1)).toBe(31)
    expect(landingTop(tops, ends, 2, 0, 29, 1)).toBe(2)
  })

  it('is where the row is after the drop: the places of the rows it passed, moved by its pitch, in their new order', () => {
    // Every row from every place to every place, with a line under some rows: lay the list out anew and compare.
    const lines = [0, 24, 0, 24, 24]
    const height = 28
    const gap = 1
    for (let from = 0; from < lines.length; from++) {
      // While it is carried the row in hand has no line under it.
      const carried = lines.map((line, row) => (row === from ? 0 : line))
      const rows = carried.map((_, row) => row)
      let y = 2
      const tops: number[] = []
      const ends: number[] = []
      for (const row of rows) {
        tops.push(y)
        ends.push(y + height + carried[row])
        y += height + carried[row] + gap
      }
      for (let to = 0; to < lines.length; to++) {
        const order = rows.filter((row) => row !== from)
        order.splice(to, 0, from)
        // The same list after the drop, the row in hand still without its line: every other row where it stepped to.
        const after = (() => {
          const top = new Map<number, number>()
          let at = 2
          for (const row of order) {
            top.set(row, at)
            at += height + carried[row] + gap
          }
          return top
        })()
        expect(landingTop(tops, ends, from, to, height + gap, gap), `${from} to ${to}`).toBe(after.get(from))
        for (const row of rows) {
          if (row === from) continue
          expect(tops[row] + stepAside(row, from, to) * (height + gap), `row ${row} while ${from} goes to ${to}`).toBe(after.get(row))
        }
      }
    }
  })
})

describe('dropStackIndex', () => {
  // Stack bottom → top: a b c d. Panel: d c b a.
  const ids = ['a', 'b', 'c', 'd']

  it('treats a drop on its own place as "stay put"', () => {
    for (let i = 0; i < 4; i++) expect(dropStackIndex(4, i, i)).toBeNull()
  })

  it('moves a row up the panel', () => {
    // drag "a" (bottom of the panel) to the first place: it becomes the top layer
    expect(afterDrop(ids, 'a', 0)).toEqual(['a', 'd', 'c', 'b'])
    expect(afterDrop(ids, 'a', 2)).toEqual(['d', 'c', 'a', 'b'])
  })

  it('moves a row down the panel', () => {
    // drag "d" (top of the panel) to the last place: it becomes the bottom layer
    expect(afterDrop(ids, 'd', 3)).toEqual(['c', 'b', 'a', 'd'])
    expect(afterDrop(ids, 'd', 1)).toEqual(['c', 'd', 'b', 'a'])
  })

  it('lands the row exactly on the slot for every combination', () => {
    for (let from = 0; from < ids.length; from++) {
      for (let to = 0; to < ids.length; to++) {
        const panel = panelOrder(ids)
        const dragged = panel[from]
        const expected = panel.filter((id) => id !== dragged)
        expected.splice(to, 0, dragged)
        expect(afterDrop(ids, dragged, to), `from ${from} to ${to}`).toEqual(expected)
      }
    }
  })

  it('returns stack indexes (bottom → top)', () => {
    // the top of the panel is the last stack index
    expect(dropStackIndex(4, 3, 0)).toBe(3)
    expect(dropStackIndex(4, 0, 3)).toBe(0)
    expect(dropStackIndex(4, 0, 1)).toBe(2)
  })

  it('clamps slots outside the list and ignores impossible input', () => {
    expect(dropStackIndex(4, 3, -5)).toBe(3)
    expect(dropStackIndex(4, 0, 99)).toBe(0)
    expect(dropStackIndex(1, 0, 0)).toBeNull()
    expect(dropStackIndex(4, 7, 1)).toBeNull()
    expect(dropStackIndex(4, -1, 1)).toBeNull()
  })
})

describe('neighbourLayer', () => {
  const layers = stack('a', 'b', 'c')

  it('goes up toward the top of the stack and down toward the bottom', () => {
    expect(neighbourLayer(layers, 'b', 'up')?.id).toBe('c')
    expect(neighbourLayer(layers, 'b', 'down')?.id).toBe('a')
  })

  it('stops at both ends and for unknown ids', () => {
    expect(neighbourLayer(layers, 'c', 'up')).toBeNull()
    expect(neighbourLayer(layers, 'a', 'down')).toBeNull()
    expect(neighbourLayer(layers, 'nope', 'up')).toBeNull()
  })
})

describe('counts', () => {
  const nodes = nodesOn('a', 'a', 'b')

  it('counts shapes per layer', () => {
    expect(shapeCounts(nodes)).toEqual({ a: 2, b: 1 })
    expect(shapeCounts({})).toEqual({})
  })

  it('counts selected shapes per layer and ignores stale ids', () => {
    expect(selectedCounts(nodes, ['n0', 'n2', 'gone'])).toEqual({ a: 1, b: 1 })
    expect(selectedCounts(nodes, [])).toEqual({})
  })
})

describe('movableToLayer', () => {
  it('leaves out shapes already there, locked shapes and shapes on locked layers', () => {
    const layers = stack('a', 'b', 'c')
    layers[2].locked = true
    const nodes = nodesOn('a', 'b', 'b', 'c')
    nodes.n2.locked = true
    // n0 is already on a; n1 can move; n2 is locked; n3 sits on a locked layer
    expect(movableToLayer(nodes, layers, ['n0', 'n1', 'n2', 'n3', 'gone'], 'a')).toEqual(['n1'])
  })

  it('is empty when nothing is selected', () => {
    expect(movableToLayer(nodesOn('a'), stack('a', 'b'), [], 'b')).toEqual([])
  })
})

describe('solo', () => {
  it('reports nothing soloed without a remembered state', () => {
    const layers = stack('a', 'b')
    layers[0].visible = false
    expect(soloedLayerId(layers, null)).toBeNull()
  })

  it('reports the single visible layer while a state is remembered', () => {
    const layers = stack('a', 'b', 'c')
    layers[0].visible = false
    layers[2].visible = false
    expect(soloedLayerId(layers, { a: true, b: true, c: true })).toBe('b')
  })

  it('stops counting as solo once another layer is shown again', () => {
    const layers = stack('a', 'b', 'c')
    layers[0].visible = false
    expect(soloedLayerId(layers, { a: true, b: true, c: true })).toBeNull()
  })

  it('hides every other layer and remembers what was visible', () => {
    const layers = stack('a', 'b', 'c')
    layers[2].visible = false
    const plan = planSolo(layers, null, 'b')
    expect(plan.visible).toEqual({ a: false, b: true, c: false })
    expect(plan.restore).toEqual({ a: true, b: true, c: false })
  })

  it('shows a hidden layer when it is the one soloed', () => {
    const layers = stack('a', 'b')
    layers[0].visible = false
    const plan = planSolo(layers, null, 'a')
    expect(plan.visible).toEqual({ a: true, b: false })
    expect(plan.restore).toEqual({ a: false, b: true })
  })

  it('puts the remembered visibility back when the soloed layer is soloed again', () => {
    const layers = stack('a', 'b', 'c')
    const remembered = { a: true, b: true, c: false }
    layers[0].visible = false
    layers[2].visible = false
    const plan = planSolo(layers, remembered, 'b')
    expect(plan.visible).toEqual(remembered)
    expect(plan.restore).toBeNull()
  })

  it('keeps layers added during solo visible when restoring', () => {
    const layers = stack('a', 'b', 'c')
    layers[0].visible = false
    layers[2].visible = false
    const plan = planSolo(layers, { a: true, b: true }, 'b')
    expect(plan.visible).toEqual({ a: true, b: true, c: true })
  })

  it('switches to another layer without forgetting the original state', () => {
    const layers = stack('a', 'b', 'c')
    const remembered = { a: true, b: true, c: true }
    layers[0].visible = false
    layers[2].visible = false
    const plan = planSolo(layers, remembered, 'c')
    expect(plan.visible).toEqual({ a: false, b: false, c: true })
    expect(plan.restore).toBe(remembered)
  })

  it('starts afresh when the remembered state has gone stale', () => {
    const layers = stack('a', 'b', 'c')
    // Something was soloed, then another layer was shown by hand: two are visible now.
    layers[0].visible = false
    const plan = planSolo(layers, { a: true, b: true, c: true }, 'c')
    expect(plan.visible).toEqual({ a: false, b: false, c: true })
    expect(plan.restore).toEqual({ a: false, b: true, c: true })
  })

  it('round-trips: solo then solo again restores the original picture', () => {
    const layers = stack('a', 'b', 'c')
    layers[1].visible = false
    const before = Object.fromEntries(layers.map((l) => [l.id, l.visible]))
    const first = planSolo(layers, null, 'a')
    const soloedLayers = layers.map((l) => ({ ...l, visible: first.visible[l.id] }))
    const second = planSolo(soloedLayers, first.restore, 'a')
    expect(second.visible).toEqual(before)
    expect(second.restore).toBeNull()
  })
})

describe('ticks', () => {
  it('keeps the ticks that still name a layer, and hands the same list back when all of them do', () => {
    const layers = stack('a', 'b', 'c')
    const ticked = ['c', 'a']
    expect(validTicks(layers, ticked)).toBe(ticked)
    expect(validTicks(stack('a', 'b'), ticked)).toEqual(['a'])
    expect(validTicks(stack('x'), ticked)).toEqual([])
  })

  it('lists the ticked layers bottom to top, whatever order they were ticked in', () => {
    const layers = stack('a', 'b', 'c', 'd')
    expect(tickedLayers(layers, ['d', 'a', 'gone']).map((l) => l.id)).toEqual(['a', 'd'])
    expect(tickedLayers(layers, [])).toEqual([])
  })

  it('runs from one row to another, both included, whichever is higher in the list', () => {
    const order = ['d', 'c', 'b', 'a']
    expect(rowRun(order, 'c', 'a')).toEqual(['c', 'b', 'a'])
    expect(rowRun(order, 'a', 'c')).toEqual(['c', 'b', 'a'])
    expect(rowRun(order, 'b', 'b')).toEqual(['b'])
    // With nowhere to run from it is the one row; a row that is not there gives nothing.
    expect(rowRun(order, null, 'b')).toEqual(['b'])
    expect(rowRun(order, 'gone', 'b')).toEqual(['b'])
    expect(rowRun(order, 'a', 'gone')).toEqual([])
  })

  it('draws the box above the list empty, half-ticked or ticked', () => {
    expect(headTick(0, 8)).toBe('none')
    expect(headTick(3, 8)).toBe('some')
    expect(headTick(8, 8)).toBe('all')
    expect(headTick(0, 0)).toBe('none')
  })

  it('says how many are ticked beside that box, and to a listener', () => {
    expect(tickAllLabel(3, 8)).toBe('3 of 8')
    expect(tickAllLabel(8, 8)).toBe('8 of 8')
    expect(tickAllLabel(0, 8)).toBe('All 8 layers')
    expect(tickAllLabel(0, 1)).toBe('1 layer')
    expect(tickAllSummary(0, 8)).toBe('Tick all 8 layers')
    expect(tickAllSummary(0, 1)).toBe('Tick the layer')
    expect(tickAllSummary(3, 8)).toBe('3 of 8 layers ticked')
    expect(tickedSummary(3)).toBe('3 layers ticked')
    expect(tickedSummary(1)).toBe('1 layer ticked')
    expect(layerCountLabel(2)).toBe('2 layers')
    expect(TICK_FIRST).toBe('Tick one or more layers first')
  })
})

describe('showing several layers alone', () => {
  const visible = (layers: Layer[]) => Object.fromEntries(layers.map((l) => [l.id, l.visible]))
  /** The stack as a plan leaves it. */
  const after = (layers: Layer[], plan: { visible: Record<ID, boolean> }) => layers.map((l) => ({ ...l, visible: plan.visible[l.id] }))

  it('hides every layer but the ones asked for, shows those, and remembers what was visible', () => {
    const layers = stack('a', 'b', 'c', 'd')
    layers[1].visible = false
    const plan = planShowOnly(layers, null, ['b', 'd'])
    expect(plan.visible).toEqual({ a: false, b: true, c: false, d: true })
    expect(plan.restore).toEqual({ a: true, b: false, c: true, d: true })
  })

  it('counts as on only while the picture is the one that was asked for', () => {
    const layers = stack('a', 'b', 'c', 'd')
    const restore = visible(layers)
    const shown = after(layers, planShowOnly(layers, null, ['b', 'd']))
    expect(shownAloneIds(shown, restore, ['b', 'd'])).toEqual(['b', 'd'])
    // Without the memory of before, or without knowing which layers were asked for, it is just some hidden layers.
    expect(shownAloneIds(shown, null, ['b', 'd'])).toBeNull()
    expect(shownAloneIds(shown, restore)).toBeNull()
    expect(shownAloneIds(shown, restore, ['b', 'c'])).toBeNull()
    // Another layer was shown since: nothing is shown alone any more.
    shown[0].visible = true
    expect(shownAloneIds(shown, restore, ['b', 'd'])).toBeNull()
    // One layer on its own needs no note of which were asked for: that is solo.
    const solo = after(layers, planSolo(layers, null, 'c'))
    expect(shownAloneIds(solo, restore)).toEqual(['c'])
    expect(soloedLayerId(solo, restore)).toBe('c')
    expect(soloedLayerId(shown, restore)).toBeNull()
  })

  it('gives back what was visible before when the same layers are asked for again', () => {
    const layers = stack('a', 'b', 'c', 'd')
    layers[1].visible = false
    const before = visible(layers)
    const first = planShowOnly(layers, null, ['b', 'd'])
    const second = planShowOnly(after(layers, first), first.restore, ['d', 'b'], ['b', 'd'])
    expect(second.visible).toEqual(before)
    expect(second.restore).toBeNull()
  })

  it('switches to other layers, still remembering the visibility from before the first', () => {
    const layers = stack('a', 'b', 'c', 'd')
    const first = planShowOnly(layers, null, ['b', 'd'])
    const second = planShowOnly(after(layers, first), first.restore, ['a', 'b', 'c'], ['b', 'd'])
    expect(second.visible).toEqual({ a: true, b: true, c: true, d: false })
    expect(second.restore).toBe(first.restore)
    // …and from several to one, which is solo.
    const third = planShowOnly(after(layers, first), first.restore, ['a'], ['b', 'd'])
    expect(third.visible).toEqual({ a: true, b: false, c: false, d: false })
    expect(third.restore).toBe(first.restore)
  })

  it('leaves out ids that are not layers, and is solo for one', () => {
    const layers = stack('a', 'b', 'c')
    expect(planShowOnly(layers, null, ['c', 'gone']).visible).toEqual({ a: false, b: false, c: true })
    expect(planShowOnly(layers, null, ['b'])).toEqual(planSolo(layers, null, 'b'))
  })

  it('lets a layer made since show beside the layers shown alone: they are still alone, and asking again still gives back before', () => {
    const layers = stack('a', 'b', 'c', 'd')
    layers[2].visible = false
    const first = planShowOnly(layers, null, ['b', 'd'])
    // A layer is added while b and d are alone: the memory of before does not know it, and it shows.
    const grown = [...after(layers, first), createLayer('N', 4, 'n')]
    expect(shownAloneIds(grown, first.restore, ['b', 'd'])).toEqual(['b', 'd', 'n'])
    expect(showingOnly(grown, first.restore, ['d', 'b'], ['b', 'd'])).toBe(true)
    const second = planShowOnly(grown, first.restore, ['b', 'd'], ['b', 'd'])
    expect(second.visible).toEqual({ a: true, b: true, c: false, d: true, n: true })
    expect(second.restore).toBeNull()
    // Asked for other layers it switches to those, and still remembers the picture from before the first.
    const other = planShowOnly(grown, first.restore, ['a', 'n'], ['b', 'd'])
    expect(other.visible).toEqual({ a: true, b: false, c: false, d: false, n: true })
    expect(other.restore).toBe(first.restore)
    // A layer that was there before and is shown by hand ends it, as it did.
    grown[0].visible = true
    expect(shownAloneIds(grown, first.restore, ['b', 'd'])).toBeNull()
    expect(showingOnly(grown, first.restore, ['b', 'd'], ['b', 'd'])).toBe(false)
    // One layer on its own is joined by nothing: a second layer beside it ends solo, as it did.
    const solo = planSolo(layers, null, 'b')
    expect(shownAloneIds([...after(layers, solo), createLayer('N', 4, 'n')], solo.restore)).toBeNull()
  })

  it('tells the layers "Show only these" was asked for from a layer that solo left on its own', () => {
    const layers = stack('a', 'b', 'c', 'd')
    const several = planShowOnly(layers, null, ['b', 'd'])
    expect(aloneByAsking(after(layers, several), several.restore, ['b', 'd'])).toBe(true)
    // One layer asked for through the bar counts as well.
    const one = planShowOnly(layers, null, ['c'])
    expect(aloneByAsking(after(layers, one), one.restore, ['c'])).toBe(true)
    // Solo (the eye's Alt-click, Shift+S) notes nothing: there "Show all layers" shows every layer, as it did.
    expect(aloneByAsking(after(layers, one), one.restore, null)).toBe(false)
    // Another layer on its own than the one that was asked for, or no memory of before: not asked for.
    expect(aloneByAsking(after(layers, one), one.restore, ['b'])).toBe(false)
    expect(aloneByAsking(after(layers, one), null, ['c'])).toBe(false)
    expect(aloneByAsking(layers, several.restore, ['b', 'd'])).toBe(false)
  })

  it('says how many layers are showing', () => {
    expect(showingLabel(3, 8)).toBe('Showing 3 of 8 layers')
    expect(showingLabel(1, 2)).toBe('Showing 1 of 2 layers')
  })
})

describe('a drag down the eye column', () => {
  /** Top layer first, as the panel lists them. */
  const order = ['e', 'd', 'c', 'b', 'a']

  it('begins with the eye that was pressed turning the other way', () => {
    const layers = stack('a', 'b', 'c')
    layers[1].visible = false
    expect(beginEyeDrag(layers, 'c')).toEqual({ visible: false, rows: ['c'], last: 'c' })
    expect(beginEyeDrag(layers, 'b')).toEqual({ visible: true, rows: ['b'], last: 'b' })
    expect(beginEyeDrag(layers, 'gone')).toBeNull()
  })

  it('takes in every row the pointer crosses, and skips none when the pointer is fast', () => {
    const start = { visible: false, rows: ['d'], last: 'd' }
    const one = crossEye(order, start, 'c')
    expect(one).toEqual({ visible: false, rows: ['d', 'c'], last: 'c' })
    // From c straight to a: b was crossed on the way.
    expect(crossEye(order, one, 'a').rows).toEqual(['d', 'c', 'b', 'a'])
    // Upwards as well.
    expect(crossEye(order, start, 'e').rows).toEqual(['d', 'e'])
  })

  it('keeps a row that was crossed when the pointer goes back, and is the same drag when nothing joins', () => {
    const down = crossEye(order, crossEye(order, { visible: true, rows: ['d'], last: 'd' }, 'c'), 'b')
    const back = crossEye(order, down, 'c')
    expect(back.rows).toEqual(['d', 'c', 'b'])
    expect(back.last).toBe('c')
    expect(crossEye(order, back, 'c')).toBe(back)
    expect(crossEye(order, back, 'gone')).toBe(back)
    // Past the first row, the other way: the rows above it join.
    expect(crossEye(order, back, 'e').rows).toEqual(['d', 'c', 'b', 'e'])
  })
})

describe('merging', () => {
  it('needs two ticked layers or more, none of them locked', () => {
    const layers = stack('a', 'b', 'c')
    layers[0].name = 'Signals in'
    expect(mergeRefusal(layers, [])).toBe(MERGE_NEEDS_TWO)
    expect(mergeRefusal(layers, ['b'])).toBe('Tick two or more layers to merge them')
    expect(mergeRefusal(layers, ['b', 'gone'])).toBe(MERGE_NEEDS_TWO)
    expect(mergeRefusal(layers, ['a', 'b'])).toBeNull()
    layers[0].locked = true
    expect(mergeRefusal(layers, ['a', 'b'])).toBe('Signals in is locked: unlock it to merge it')
    expect(mergeRefusal(layers, ['b', 'c'])).toBeNull()
  })

  it('merges a layer down unless layers are ticked, it is the bottom one, or one of the two is locked', () => {
    const layers = stack('a', 'b', 'c')
    expect(mergeDownRefusal(layers, 'c', 0)).toBeNull()
    expect(mergeDownRefusal(layers, 'a', 0)).toBe('A is the bottom layer: there is no layer below to merge it into')
    expect(mergeDownRefusal(layers, 'c', 2)).toBe('Untick the layers to merge one layer down, or merge the ticked layers')
    expect(mergeDownRefusal(layers, 'gone', 0)).toBe('There is no layer to merge down')
    layers[2].locked = true
    expect(mergeDownRefusal(layers, 'c', 0)).toBe('C is locked: unlock it to merge it')
    layers[2].locked = false
    layers[1].locked = true
    expect(mergeDownRefusal(layers, 'c', 0)).toBe('B is locked: unlock it to merge into it')
  })

  it('says what was merged and that it can be undone', () => {
    expect(mergedMessage(3, 'Agents', '⌘Z')).toBe('Merged 3 layers into “Agents”. ⌘Z brings them back.')
    expect(mergedMessage(2, 'Agents', undefined)).toBe('Merged 2 layers into “Agents”. Undo brings them back.')
    expect(mergedDownMessage('Workflows', 'Agents', 'Ctrl+Z')).toBe('Merged “Workflows” into “Agents”. Ctrl+Z brings it back.')
  })

  it('never deletes every layer, and says once what went with the ticked ones', () => {
    const layers = stack('a', 'b', 'c')
    expect(deleteTickedRefusal(layers, [])).toBe(TICK_FIRST)
    expect(deleteTickedRefusal(layers, ['a', 'b'])).toBeNull()
    expect(deleteTickedRefusal(layers, ['a', 'b', 'c'])).toBe('A diagram always has at least one layer: untick one to delete the others')
    expect(deletedLayersMessage(3, 14, '⌘Z')).toBe('Deleted 3 layers with 14 shapes. Press ⌘Z to bring them back.')
    expect(deletedLayersMessage(2, 0, undefined)).toBe('Deleted 2 layers. Undo brings them back.')
    expect(deletedLayersMessage(1, 1, '⌘Z')).toBe('Deleted 1 layer with 1 shape. Press ⌘Z to bring it back.')
  })
})

describe('wording', () => {
  it('counts shapes in plain words', () => {
    expect(shapeCountLabel(0)).toBe('No shapes yet')
    expect(shapeCountLabel(1)).toBe('1 shape')
    expect(shapeCountLabel(12)).toBe('12 shapes')
  })

  it('says how much of a layer is selected', () => {
    expect(countTooltip(3, 0)).toBe('3 shapes')
    expect(countTooltip(3, 2)).toBe('2 of 3 shapes selected')
    expect(countTooltip(3, 3)).toBe('All 3 shapes on this layer are selected')
    expect(countTooltip(1, 1)).toBe('The shape on this layer is selected')
  })

  it('counts what is shown of a layer while "show only" is on (§4.17)', () => {
    const nodes = {
      a: createNode({ id: 'a', layerId: 'base' }),
      b: createNode({ id: 'b', layerId: 'base' }),
      c: createNode({ id: 'c', layerId: 'mid' }),
    }
    // Everything is shown: there is nothing to count.
    expect(shownCounts(nodes, null)).toBeNull()
    expect(shownCounts(nodes, ['a', 'c', 'gone'])).toEqual({ base: 1, mid: 1 })
    expect(shownCounts(nodes, ['c'])).toEqual({ mid: 1 })
  })

  it('reads "3 of 11" on a row while only some shapes are shown, and the plain count otherwise', () => {
    expect(countText(11)).toBe('11')
    expect(countText(11, null)).toBe('11')
    expect(countText(11, 3)).toBe('3 of 11')
    expect(countText(11, 0)).toBe('0 of 11')
    expect(countText(11, 11)).toBe('11 of 11')
    // An empty layer has nothing to show a part of.
    expect(countText(0, 0)).toBe('0')
  })

  it('says in the tooltip how many shapes are shown, and how many of them are selected', () => {
    expect(countTooltip(11, 0, 3)).toBe('Showing 3 of 11 shapes')
    expect(countTooltip(11, 2, 3)).toBe('Showing 3 of 11 shapes, 2 selected')
    expect(countTooltip(11, 0, 0)).toBe('None of the 11 shapes on this layer are shown')
    expect(countTooltip(1, 0, 0)).toBe('The shape on this layer is not shown')
    expect(countTooltip(4, 0, 4)).toBe('All 4 shapes on this layer are shown')
    expect(countTooltip(1, 1, 1)).toBe('The shape on this layer is shown, 1 selected')
    expect(countTooltip(0, 0, 0)).toBe('No shapes yet')
    // With everything shown the tooltip is what it always was.
    expect(countTooltip(3, 2, null)).toBe('2 of 3 shapes selected')
  })

  it('names a row for a listener: the layer, its shapes and the states that matter (a11y-21)', () => {
    expect(rowSummary('People', 5)).toBe('People, 5 shapes')
    expect(rowSummary('Workflow', 1, { ground: true })).toBe('Workflow, 1 shape, ground layer')
    expect(rowSummary('Agents', 0, { hidden: true, locked: true })).toBe('Agents, no shapes, hidden, locked')
    // A listener hears a row's tick before the rest of its states.
    expect(rowSummary('Agents', 7, { ticked: true, locked: true })).toBe('Agents, 7 shapes, ticked, locked')
    expect(layerRowId('abc')).toBe('layers-row-abc')
  })

  it('a listener hears that a layer is hidden in this window, in the words of the row, and nothing else of why it is not showing', () => {
    expect(HIDDEN_HERE_LABEL).toBe('hidden here')
    expect(rowSummary('Data', 2, { hiddenHere: true })).toBe('Data, 2 shapes, hidden here')
    expect(rowSummary('Data', 2, { hiddenHere: true, locked: true, cut: 'above' })).toBe('Data, 2 shapes, locked, hidden here')
  })

  it('has one name for the setting that fades layers (layers-17)', () => {
    expect(FADE_SETTING).toBe('Fade layers as you zoom through them')
  })

  it('tells what was deleted and how to undo it', () => {
    expect(deletedLayerMessage('Upper', 0, '⌘Z')).toBe('Deleted layer “Upper”. Press ⌘Z to bring it back.')
    expect(deletedLayerMessage('Upper', 1, 'Ctrl+Z')).toBe('Deleted layer “Upper” with 1 shape. Press Ctrl+Z to bring it back.')
    expect(deletedLayerMessage('Upper', 4, undefined)).toBe('Deleted layer “Upper” with 4 shapes. Undo brings it back.')
  })

  it('confirms a move between layers', () => {
    expect(movedSelectionMessage(1, 'Data')).toBe('Moved 1 shape to “Data”.')
    expect(movedSelectionMessage(3, 'Data')).toBe('Moved 3 shapes to “Data”.')
  })

  it('labels the spread', () => {
    expect(spreadLabel(0)).toBe('Flat')
    expect(spreadLabel(240)).toBe('240')
    expect(spreadLabel(239.6)).toBe('240')
  })
})

describe('layers in focus', () => {
  it('has nothing to show on any row while no layer is in focus', () => {
    expect(rowFocus([], 'a')).toBeNull()
  })

  it('tells the rows in focus from the dimmed rest', () => {
    expect(rowFocus(['a', 'c'], 'a')).toBe('in')
    expect(rowFocus(['a', 'c'], 'c')).toBe('in')
    expect(rowFocus(['a', 'c'], 'b')).toBe('out')
  })

  it('names the click that ticks a layer the way the platform does', () => {
    expect(modClickLabel('Cmd')).toBe('Cmd-click')
    expect(modClickLabel('Ctrl')).toBe('Ctrl-click')
  })

  // The click with Cmd or Ctrl ticks a layer now: the marker sends a person to the menu, which still adds one.
  it('explains the marker of the only layer in focus', () => {
    expect(focusMarkerTooltip(1)).toBe('Bright: the other layers are dimmed. The menu of another layer adds that layer to the bright ones.')
    expect(focusMarkerTooltip(1)).not.toMatch(/click/i)
  })

  it('explains the marker of one of several layers in focus', () => {
    expect(focusMarkerTooltip(2)).toBe('Bright with one other layer: the rest are dimmed. Its menu dims this one too.')
    expect(focusMarkerTooltip(4)).toBe('Bright with 3 other layers: the rest are dimmed. Its menu dims this one too.')
  })

  it('words the switch that dims the others for the ticked layers when any are ticked, and for the active layer otherwise', () => {
    expect(focusSwitchLabel(0, 0)).toBe('Dim the others')
    expect(focusSwitchLabel(3, 0)).toBe('Dim all but 3 layers')
    expect(focusSwitchLabel(1, 0)).toBe('Dim all but 1 layer')
    // While focus is on it says how many layers are in it, whatever is ticked.
    expect(focusSwitchLabel(3, 1)).toBe('Dim the others')
    expect(focusSwitchLabel(0, 2)).toBe('Dim all but 2 layers')
    expect(focusSwitchTooltip(0, 0)).toBe('Dim every layer but the active one. Dimmed layers ignore the pointer')
    expect(focusSwitchTooltip(3, 0)).toBe('Dim every layer but the 3 ticked. Dimmed layers ignore the pointer')
    expect(focusSwitchTooltip(1, 0)).toBe('Dim every layer but the ticked one. Dimmed layers ignore the pointer')
    expect(focusSwitchTooltip(3, 2)).toBe('Dim every layer but the active one. Dimmed layers ignore the pointer')
  })

  it('explains a faded row in the words of the brief', () => {
    expect(FADED_TOOLTIP).toBe('Faded while you zoom through it')
  })

  it('tells a layer that is still to appear from a faded one, in a marker short enough to sit beside a name', () => {
    expect(WAITING_LABEL).toBe('zoom in')
    expect(WAITING_TOOLTIP).toBe('Not on the stage yet. It appears as you zoom in')
    expect(WAITING_TOOLTIP).not.toBe(FADED_TOOLTIP)
  })
})

describe('rowHiddenHere', () => {
  const data = { id: 'data', visible: true }

  it('is true of a layer with an open eye that is hidden in this window', () => {
    expect(rowHiddenHere(data, null, ['data'])).toBe(true)
    expect(rowHiddenHere(data, null, ['other'])).toBe(false)
  })

  it('leaves a layer with a closed eye to the row of a closed eye, hidden in this window or not', () => {
    expect(rowHiddenHere({ id: 'data', visible: false }, null, ['data'])).toBe(false)
  })

  it('leaves the layer that is shown alone as it is: its eye is the way back to the others', () => {
    expect(rowHiddenHere(data, 'data', ['data'])).toBe(false)
    expect(rowHiddenHere(data, 'other', ['data'])).toBe(true)
  })
})

describe('rowDive', () => {
  it('says nothing about a layer that is simply there', () => {
    expect(rowDive([], [], 'a')).toBeNull()
    expect(rowDive(['b'], ['c'], 'a')).toBeNull()
  })

  it('calls a layer the camera zoomed through faded', () => {
    expect(rowDive(['a', 'b'], [], 'a')).toBe('faded')
    expect(rowDive(['a', 'b'], ['b'], 'a')).toBe('faded')
  })

  it('calls a layer that has not been revealed yet waiting, not faded', () => {
    // the stage lists it among the layers out of reach, like a faded one: the scene tells the two apart
    expect(rowDive(['a', 'b'], ['b'], 'b')).toBe('waiting')
  })

  it('goes by the scene when the published list has not caught up with it', () => {
    expect(rowDive([], ['a'], 'a')).toBe('waiting')
  })

  it('marks the stack as the reveal walks down it', () => {
    const ids = ['top', 'mid', 'low']
    const marks = (ghost: ID[], waiting: ID[]) => ids.map((id) => rowDive(ghost, waiting, id))
    // seen from far above: only the top layer is there
    expect(marks(['mid', 'low'], ['mid', 'low'])).toEqual([null, 'waiting', 'waiting'])
    // zoomed in: the top layer has faded, the middle one has turned up, the lowest is still to come
    expect(marks(['top', 'low'], ['low'])).toEqual(['faded', null, 'waiting'])
    // all the way down
    expect(marks(['top', 'mid'], [])).toEqual(['faded', 'faded', null])
  })
})

describe('the room the panel has', () => {
  it('says which edges of the list cut it off (visual-chrome-4)', () => {
    // Five rows need 150px and 113 show: the rest is below, then on both sides, then above.
    expect(listEdges({ content: 150, shown: 113, scrolled: 0 })).toEqual({ above: false, below: true })
    expect(listEdges({ content: 150, shown: 113, scrolled: 20 })).toEqual({ above: true, below: true })
    expect(listEdges({ content: 150, shown: 113, scrolled: 37 })).toEqual({ above: true, below: false })
  })

  it('leaves a list that fits alone, and one that only hides its own padding', () => {
    expect(listEdges({ content: 92, shown: 92, scrolled: 0 })).toEqual({ above: false, below: false })
    expect(listEdges({ content: 96, shown: 92, scrolled: 0 })).toEqual({ above: false, below: false })
    expect(listEdges({ content: 96, shown: 92, scrolled: 4 })).toEqual({ above: false, below: false })
    // Half a pixel of a zoomed window is not a row.
    expect(listEdges({ content: 150.5, shown: 150, scrolled: 0 })).toEqual({ above: false, below: false })
    // The slack is the caller's to set.
    expect(listEdges({ content: 96, shown: 92, scrolled: 0 }, 1)).toEqual({ above: false, below: true })
  })

  describe('bringing a row into view', () => {
    // Five rows of 28px a pixel apart under 2px of padding, as in the panel: 150px, of which 121 show.
    const room = (scrolled: number) => ({ content: 150, shown: 121, scrolled })
    const row = (index: number) => ({ top: 2 + index * 29, bottom: 30 + index * 29 })

    it('leaves the list where it is when the row shows whole', () => {
      expect(scrollToShow(row(0), room(0))).toBe(0)
      expect(scrollToShow(row(3), room(0))).toBe(0)
      expect(scrollToShow(row(2), room(29))).toBe(29)
    })

    it('scrolls no further than it takes to show a row that is cut or out of sight', () => {
      expect(scrollToShow(row(4), room(0))).toBe(25)
      expect(scrollToShow(row(0), room(29))).toBe(2)
      expect(scrollToShow(row(1), { content: 300, shown: 121, scrolled: 40 })).toBe(31)
    })

    it('keeps the row with the keyboard or the name field clear of the mark at a cut edge', () => {
      // The fourth row shows whole, but its lower 14px lie under the 18px mark: out from under it.
      expect(scrollToShow(row(3), room(0), 18)).toBe(14)
      expect(row(3).bottom + 18).toBe(14 + 121)
      // And the second row from under the upper mark once the list is at its end.
      expect(scrollToShow(row(1), room(29), 18)).toBe(13)
      // A row that is clear of both stays where it is.
      expect(scrollToShow(row(2), room(14), 18)).toBe(14)
    })

    it('goes to the end of the list where there is nothing to keep clear of', () => {
      expect(scrollToShow(row(0), room(29), 18)).toBe(0)
      expect(scrollToShow(row(0), room(3), 18)).toBe(0)
      expect(scrollToShow(row(4), room(0), 18)).toBe(29)
    })

    it('shares out what room there is when the list is too short to clear both marks', () => {
      // Two rows show (56px): 14px are left on either side of a row, not 18.
      expect(scrollToShow(row(2), { content: 150, shown: 56, scrolled: 0 }, 18)).toBe(60 + 28 + 14 - 56)
      expect(scrollToShow(row(2), { content: 150, shown: 56, scrolled: 90 }, 18)).toBe(60 - 14)
    })

    it('never scrolls a list that fits', () => {
      expect(scrollToShow(row(3), { content: 121, shown: 121, scrolled: 0 }, 18)).toBe(0)
      expect(scrollToShow(row(0), { content: 92, shown: 121, scrolled: 0 }, 18)).toBe(0)
    })
  })

  it('opens the 3D settings in the 3D view and folds them in the 2D view (visual-chrome-3)', () => {
    expect(viewSettingsOpen('3d', {})).toBe(true)
    expect(viewSettingsOpen('2d', {})).toBe(false)
    expect(VIEW_3D_SETTINGS).toBe('In the 3D view')
  })

  it('keeps what the user chose in each view, without carrying it to the other', () => {
    // Opened in the 2D view to set the 3D view up before going there.
    expect(viewSettingsOpen('2d', { '2d': true })).toBe(true)
    expect(viewSettingsOpen('3d', { '2d': true })).toBe(true)
    // Folded in the 3D view to give the layers the room.
    expect(viewSettingsOpen('3d', { '3d': false })).toBe(false)
    expect(viewSettingsOpen('2d', { '3d': false })).toBe(false)
    expect(viewSettingsOpen('2d', { '2d': true, '3d': false })).toBe(true)
  })
})

describe('the layer to carry on with when the active one goes with others', () => {
  it('is the nearest layer below that stays, else the nearest above: the neighbour, as after deleting one layer', () => {
    const layers = stack('a', 'b', 'c', 'd', 'e')
    expect(layerToCarryOn(layers, 'c', ['c'])?.id).toBe('b')
    expect(layerToCarryOn(layers, 'd', ['c', 'd'])?.id).toBe('b')
    expect(layerToCarryOn(layers, 'c', ['c', 'd'])?.id).toBe('b')
    // Nothing stays below: the nearest above.
    expect(layerToCarryOn(layers, 'b', ['a', 'b', 'c'])?.id).toBe('d')
    expect(layerToCarryOn(layers, 'a', ['a'])?.id).toBe('b')
    // No such layer, or none that stays.
    expect(layerToCarryOn(layers, 'x', ['a'])).toBeNull()
    expect(layerToCarryOn(stack('a', 'b'), 'a', ['a', 'b'])).toBeNull()
  })
})

describe('the tooltip of a row\'s name', () => {
  it('is the name when it is cut, what the ground tag would say when that gave its room to the name, and nothing when all shows', () => {
    expect(nameTooltip('Agents', false, false)).toBe('')
    expect(nameTooltip('A very long name of a layer', true, false)).toBe('A very long name of a layer')
    expect(nameTooltip('Systems of record', false, true)).toBe(GROUND_TOOLTIP)
    expect(nameTooltip('Systems of record and more', true, true)).toBe(`Systems of record and more. ${GROUND_TOOLTIP}`)
  })
})

describe('the rows of layers on one storey', () => {
  const floors = (...written: string[]) => {
    const found = rowFloors(layersNamed(...written))
    return written.map((word) => word.replace(/\+$/, '')).map((id) => [id, found.get(id)?.place ?? null, found.get(id)?.beside?.id ?? null])
  }

  it('stand first, in the middle and last as the panel lists them, the top of the stack first; all but the layer that the others stand beside know that layer', () => {
    expect(floors('yard', 'west', 'east+', 'deck', 'port', 'keel+', 'bow+')).toEqual([
      ['yard', null, null],
      ['west', 'last', null],
      ['east', 'first', 'west'],
      ['deck', null, null],
      ['port', 'last', null],
      ['keel', 'middle', 'port'],
      ['bow', 'first', 'port'],
    ])
  })

  it('are none where a storey holds one layer: a list with no layer beside another has no such row', () => {
    expect(rowFloors(layersNamed('yard', 'deck', 'mast')).size).toBe(0)
    expect(rowFloors([]).size).toBe(0)
  })

  it('are read out with the storey inside the sentence, after the count and before every state', () => {
    expect(rowSummary('East', 2, { beside: 'West', ticked: true, locked: true })).toBe('East, 2 shapes, on the same floor as West, ticked, locked')
    expect(rowSummary('West', 2, { beside: null, ground: true })).toBe('West, 2 shapes, ground layer')
  })
})

