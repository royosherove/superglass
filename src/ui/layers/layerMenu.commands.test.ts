import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { createDocument, createLayer } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { layerMenuItems } from './layerMenu'
import { setSheets } from './sheetSolid'
import { setTick, tickNone } from './ticks'

/**
 * A row's menu with the commands in the registry: the key that stands beside its two sheet items. The command on
 * that key turns the sheets of the ticked layers, else the sheet of the layer being worked on (solid, and
 * see-through again once every one is solid). So the key is an item's own only where a press of it would act on
 * the very layers the item acts on, and do to them what the item says.
 */

/** Stack bottom → top: base, mid, top. Mid is the layer being worked on. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  return doc
}

/** The key beside one of a row's two sheet items: undefined where the item has none, or is not offered. */
function key(layerId: string, itemId: 'sheet-solid' | 'sheet-see-through'): string | undefined {
  return layerMenuItems(layerId).flatMap((entry) => ('id' in entry && entry.id === itemId ? [entry.shortcut] : []))[0]
}

beforeAll(() => {
  registerAllCommands()
})

beforeEach(() => {
  useDoc.getState().setDocument(sample())
  useUI.setState({ activeLayerId: 'mid', viewMode: '3d' })
  tickNone()
})

describe('the key beside a row’s two sheet items', () => {
  it('with nothing ticked it is the key of the row being worked on, and of no other row', () => {
    expect(key('mid', 'sheet-solid')).toBe('Alt+O')
    expect(key('top', 'sheet-solid')).toBeUndefined()
  })

  it('beside a sheet in between it is the key of “solid” alone: a press would make the sheet solid', () => {
    setSheets(['mid'], 0.5)
    expect(key('mid', 'sheet-solid')).toBe('Alt+O')
    expect(key('mid', 'sheet-see-through')).toBeUndefined()
  })

  it('beside a solid sheet it is the key of “see-through”', () => {
    setSheets(['mid'], 1)
    expect(key('mid', 'sheet-see-through')).toBe('Alt+O')
  })

  it('with one layer ticked it is the key of that row, whichever layer is being worked on', () => {
    setSheets(['mid'], 1)
    setTick('top', true)
    expect(key('top', 'sheet-solid')).toBe('Alt+O')
    expect(key('mid', 'sheet-see-through')).toBeUndefined()
  })

  it('with several ticked it is the key of a ticked row, whose item sets them all, and of no other row', () => {
    setSheets(['mid'], 1)
    setTick('top', true)
    setTick('base', true)
    expect(key('top', 'sheet-solid')).toBe('Alt+O')
    expect(key('mid', 'sheet-see-through')).toBeUndefined()
  })

  it('with several ticked and every one of them solid it is the key of “see-through”', () => {
    setTick('top', true)
    setTick('base', true)
    setSheets(['base', 'top'], 1)
    expect(key('base', 'sheet-see-through')).toBe('Alt+O')
  })
})
