// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { registerAllCommands } from './defs'
import {
  HANDLE_HINT,
  heightChangeSays,
  heightKeptSays,
  saysAHeightChange,
  heightUnderPointer,
  heightWhileDragged,
  layerReached,
  liftUnderPointer,
  standsThrough,
  TEXT_HAS_NO_HEIGHT,
} from './heightSays'
import { shortcutLabel } from './registry'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

/**
 * Data, Services and Experience with one box of the given height on Services, at the given Spread: 240 where none
 * is given. A shape stands through the layer above only where the layers are closer than 80 apart (from 80 up
 * the layer above moves up for it: model/layerRoom), so the cases that ask for one ask at a Spread of 40.
 */
function stack(height: number, spread = 240): ArchDocument {
  const doc = createDocument('Layers')
  doc.layers = [createLayer('Data', 0, 'data'), createLayer('Services', 1, 'services'), createLayer('Experience', 2, 'experience')]
  doc.groundLayerId = 'data'
  doc.settings.layerSpacing = spread
  doc.nodes.api = createNode({ id: 'api', layerId: 'services', kind: 'box', x: 0, z: 0, size: { height } })
  return doc
}

describe('why the two commands are greyed beside a text that may be changed', () => {
  const locked = { locked: true }
  const free = {}

  it('says of the one shape that has a height that it is locked, and of several', () => {
    expect(heightKeptSays([locked])).toBe('The shape that has a height is locked. Unlock it first')
    expect(heightKeptSays([locked, locked])).toBe('The shapes that have a height are locked. Unlock them first')
  })

  it('says the layer where a layer keeps a shape and no lock of its own: unlocking the shape would not help', () => {
    expect(heightKeptSays([free])).toBe('The shape that has a height is on a hidden or locked layer')
    expect(heightKeptSays([locked, free])).toBe('The shapes that have a height are locked, or on a hidden or locked layer')
  })

  it('names no key: beside a text that is not locked the key of "Lock" would lock the text first', () => {
    for (const tall of [[locked], [locked, locked], [free], [locked, free]]) expect(heightKeptSays(tall)).not.toContain('(')
  })
})

describe('which layer a tall shape stands through', () => {
  it('none while its top is under the sheet above, or level with it', () => {
    expect(layerReached(stack(28), stack(28).nodes.api)).toBeNull()
    // Services at 40, Experience at 80, the top at 80.
    const level = stack(40, 40)
    expect(layerReached(level, level.nodes.api)).toBeNull()
  })

  it('the layer above once its top passes that sheet, lifted or not', () => {
    // Experience at 177 (it moves up half as fast as the shape grows), the top at 290.
    const tall = stack(250, 40)
    expect(layerReached(tall, tall.nodes.api)?.name).toBe('Experience')
    const lifted = stack(100, 40)
    lifted.nodes.api.lift = 150
    expect(layerReached(lifted, lifted.nodes.api)?.name).toBe('Experience')
  })

  it('the nearest shown one: a hidden layer above is not named', () => {
    // Experience at 102 and Sky at 142, the top at 140; then Sky at 342 and the top at 540.
    const doc = stack(100, 40)
    doc.layers.push(createLayer('Sky', 3, 'sky'))
    doc.layers[2].visible = false
    expect(layerReached(doc, doc.nodes.api)).toBeNull()
    doc.nodes.api.size.height = 500
    expect(layerReached(doc, doc.nodes.api)?.name).toBe('Sky')
  })

  it('none from a Spread of 80 up, however tall or lifted: the layer above moves up clear of the top', () => {
    for (const spread of [80, 240]) {
      const tall = stack(500, spread)
      expect(layerReached(tall, tall.nodes.api)).toBeNull()
      const lifted = stack(100, spread)
      lifted.nodes.api.lift = 400
      expect(layerReached(lifted, lifted.nodes.api)).toBeNull()
    }
  })

  it('never a layer beneath, and none where all layers lie in one plane (Spread 0)', () => {
    const doc = stack(250)
    doc.nodes.api.layerId = 'experience'
    expect(layerReached(doc, doc.nodes.api)).toBeNull()
    const flat = stack(250)
    flat.settings.layerSpacing = 0
    expect(layerReached(flat, flat.nodes.api)).toBeNull()
  })
})

describe('what the stage says of a height', () => {
  it("names the two commands' own keys under a resting pointer", () => {
    const taller = shortcutLabel('arrange.taller')
    const shorter = shortcutLabel('arrange.shorter')
    expect(taller).toBeTruthy()
    expect(shorter).toBeTruthy()
    expect(heightUnderPointer(28, null)).toBe(`Height 28. Drag it, or press ${taller} and ${shorter}. Double-click to type it.`)
  })

  it('names the layer a shape stands through in place of the keys, and while it is dragged', () => {
    const experience = { name: 'Experience' }
    expect(standsThrough(experience)).toBe('It stands through “Experience”.')
    expect(heightUnderPointer(250, experience)).toBe('Height 250. It stands through “Experience”. Double-click to type it.')
    expect(heightWhileDragged(250, experience, null)).toBe('Height 250. It stands through “Experience”.')
    expect(heightWhileDragged(40, null, null)).toBe('Height 40')
  })

  it('says while several shapes are dragged by how much each has changed, and how many they are', () => {
    expect(heightWhileDragged(110, null, { by: 20, shapes: 2 })).toBe('Height 110 · +20 for 2 shapes')
    expect(heightWhileDragged(70, null, { by: -20, shapes: 3 })).toBe('Height 70 · −20 for 3 shapes')
    expect(heightWhileDragged(250, { name: 'Experience' }, { by: 160, shapes: 2 })).toBe('Height 250 · +160 for 2 shapes. It stands through “Experience”.')
    // A drag that has not moved a height yet says the height alone.
    expect(heightWhileDragged(90, null, { by: 0, shapes: 2 })).toBe('Height 90')
  })

  it('says at the lift arrow where the height is changed, or that a text has none', () => {
    expect(liftUnderPointer(0, true)).toBe('Lift 0. To make it taller, drag the handle on the right.')
    expect(liftUnderPointer(0, false)).toBe(`Lift 0. ${TEXT_HAS_NO_HEIGHT}.`)
    expect(liftUnderPointer(0, false)).toBe('Lift 0. Text lies flat: it has no height to change.')
  })

  it('says "taller" and "shorter", never "lower", which is the lift\'s word', () => {
    const said = [HANDLE_HINT, TEXT_HAS_NO_HEIGHT, liftUnderPointer(0, true), heightChangeSays([28, 28], [20, 20], 'flat'), heightUnderPointer(28, null)]
    for (const sentence of said) expect(sentence).not.toMatch(/lower/i)
  })
})

describe('what a key or a row says where a height is not seen', () => {
  it('the new height of one shape', () => {
    expect(heightChangeSays([28], [36], 'flat')).toBe('Height 36. It shows in the 3D view.')
    expect(heightChangeSays([28], [20], 'flat')).toBe('Height 20. It shows in the 3D view.')
  })

  it('how many shapes, and by how much where it is one amount', () => {
    expect(heightChangeSays([28, 90], [36, 98], 'flat')).toBe('2 shapes are 8 taller. It shows in the 3D view.')
    expect(heightChangeSays([28, 90, 10.5], [20, 82, 2.5], 'flat')).toBe('3 shapes are 8 shorter. It shows in the 3D view.')
  })

  it('no amount where they changed by different amounts, one being at its end', () => {
    expect(heightChangeSays([28, 6], [20, 2], 'flat')).toBe('2 shapes are shorter. It shows in the 3D view.')
  })

  it('only the shapes that changed are counted, and nothing is said when none did', () => {
    expect(heightChangeSays([28, 2], [20, 2], 'flat')).toBe('Height 20. It shows in the 3D view.')
    expect(heightChangeSays([2, 2], [2, 2], 'flat')).toBeNull()
    expect(heightChangeSays([], [], 'flat')).toBeNull()
  })

  it('in the 3D view seen from above, that it shows when the view is turned', () => {
    expect(heightChangeSays([28], [36], 'above')).toBe('Height 36. It shows when the view is turned.')
    expect(heightChangeSays([28, 90], [36, 98], 'above')).toBe('2 shapes are 8 taller. It shows when the view is turned.')
  })

  it('knows its own messages again, and no other, so that the next one takes the place of the one before', () => {
    expect(saysAHeightChange(heightChangeSays([28], [36], 'flat')!)).toBe(true)
    expect(saysAHeightChange(heightChangeSays([28, 90], [20, 82], 'above')!)).toBe(true)
    expect(saysAHeightChange('Locked shapes stay where they are.')).toBe(false)
  })
})
