import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { describeChanges } from '../../api/diff'
import { applyOps } from '../../api/ops'
import { describeDocument } from '../../api/outline'
import { registerAllCommands } from '../../commands/defs'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { parseDocument, serializeDocument } from '../../model/validate'
import { sheetColors } from '../../scene/stage/sheets/palette'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { MenuActionItem } from '../kit'
import { layerMenuItems } from './layerMenu'
import {
  anySheetSolid,
  beginSheets,
  COMMAND_OUTLINE,
  endSheets,
  keptAt,
  makeSheetsLabel,
  OUTLINE_ONLY,
  OUTLINE_POSITION,
  positionOf,
  positionText,
  readSheets,
  rowSliderTooltip,
  setSheets,
  sheetsText,
  sheetsTooltip,
  slideSheets,
  SOLID_STEP,
  solidSummary,
  solidTag,
} from './sheetSolid'
import { sample } from './testing/sample'
import { setTick, tickNone } from './ticks'

/**
 * The far left of a sheet's slider: "outline only" (the sheet is invisible but for its outer edges, which
 * become striped lines, and the labels stay in sight).
 */

const layers = () => useDoc.getState().doc.layers
const positions = () => layers().map(positionOf)
const past = () => useDoc.getState().past.length

beforeEach(() => {
  useDoc.getState().setDocument(sample())
  useUI.setState({ activeLayerId: 'mid', viewMode: '3d' })
  tickNone()
})

describe('the notch at the far left of a sheet’s slider', () => {
  it('is one step left of 0%, where a layer that was never set stands', () => {
    expect(OUTLINE_POSITION).toBe(-SOLID_STEP)
    expect(positionOf(undefined)).toBe(0)
    expect(positions()).toEqual([0, 0, 0])
  })

  // The table of the pair: what a layer keeps, where the slider stands for it, and what is said beside it.
  it.each([
    [{ outlineOnly: true }, OUTLINE_POSITION, 'outline only'],
    [{}, 0, '0%'],
    [{ solid: 0.05 }, 5, '5%'],
    [{ solid: 0.6 }, 60, '60%'],
    [{ solid: 1 }, 100, '100%'],
  ] as const)('a layer that keeps %j stands at %i and reads "%s", and the slider there keeps the same', (layer, position, text) => {
    expect(positionOf(layer)).toBe(position)
    expect(positionText(position)).toBe(text)
    expect(keptAt(position)).toEqual(layer)
  })

  it('every number keeps the place it had: the positions from 0 up are the hundredths', () => {
    for (let percent = 0; percent <= 100; percent += SOLID_STEP) expect(positionOf(keptAt(percent))).toBe(percent)
    // A number only a file can write is read as it was.
    expect(positionOf({ solid: 0.996 })).toBe(100)
    expect(positionOf({ solid: 0.003 })).toBe(0)
  })

  it('anything left of 0 is the far left, and a position past solid is solid', () => {
    expect(keptAt(-1)).toEqual({ outlineOnly: true })
    expect(keptAt(-50)).toEqual({ outlineOnly: true })
    expect(keptAt(140)).toEqual({ solid: 1 })
  })
})

describe('the slider at its far left', () => {
  it('leaves the layer outline only, with no number; one notch right it is a layer that was never set', () => {
    slideSheets(['mid'], OUTLINE_POSITION)
    expect(layers()[1].outlineOnly).toBe(true)
    expect('solid' in layers()[1]).toBe(false)
    slideSheets(['mid'], 0)
    expect(layers()).toEqual(sample().layers)
  })

  it('takes the place of a number, and a number takes its place: a layer never keeps both', () => {
    setSheets(['mid'], 0.6)
    slideSheets(['mid'], OUTLINE_POSITION)
    expect('solid' in layers()[1]).toBe(false)
    expect(layers()[1].outlineOnly).toBe(true)
    setSheets(['mid'], 0.4)
    expect(layers()[1].solid).toBe(0.4)
    expect('outlineOnly' in layers()[1]).toBe(false)
  })

  it('is one undo step for a whole drag through it, and none where the sheet is outline only already', () => {
    const before = past()
    beginSheets()
    for (const position of [20, 0, OUTLINE_POSITION]) slideSheets(['mid'], position)
    endSheets()
    expect(past()).toBe(before + 1)
    slideSheets(['mid'], OUTLINE_POSITION)
    expect(past()).toBe(before + 1)
    useDoc.getState().undo()
    expect(layers()).toEqual(sample().layers)
  })

  it('makes several layers outline only in one undo step, and the one slider for them says so', () => {
    setSheets(['top'], 0.5)
    const before = past()
    slideSheets(['base', 'mid', 'top'], OUTLINE_POSITION)
    expect(past()).toBe(before + 1)
    expect(positions()).toEqual([OUTLINE_POSITION, OUTLINE_POSITION, OUTLINE_POSITION])
    expect(readSheets(layers())).toEqual({ position: OUTLINE_POSITION, mixed: false, count: 3 })
    expect(sheetsText(readSheets(layers()))).toBe('outline only')
    useDoc.getState().undo()
    expect(positions()).toEqual([0, 0, 50])
  })

  it('stands between the notches and says "mixed" where one layer is outline only and another is not', () => {
    slideSheets(['base'], OUTLINE_POSITION)
    const reading = readSheets(layers())
    expect(reading.mixed).toBe(true)
    expect(reading.position).toBeGreaterThan(OUTLINE_POSITION)
    expect(reading.position).toBeLessThan(0)
    expect(sheetsText(reading)).toBe('mixed')
    // The middle of the lowest (the far left) and the highest (solid).
    setSheets(['top'], 1)
    expect(readSheets(layers()).position).toBe(Math.round((OUTLINE_POSITION + 100) / 2))
  })
})

describe('what is said of a sheet that is outline only', () => {
  it('the row’s tag and what is read out say it; a see-through sheet still says nothing', () => {
    expect(solidTag({ outlineOnly: true })).toBe('outline only')
    expect(solidSummary({ outlineOnly: true })).toBe('sheet outline only')
    expect(solidTag({})).toBeNull()
    expect(solidSummary({})).toBeNull()
  })

  it('the read-out, the tag and the outline a script reads say it in the pane’s one word', () => {
    slideSheets(['mid'], OUTLINE_POSITION)
    expect(positionText(OUTLINE_POSITION)).toBe(OUTLINE_ONLY)
    expect(solidTag(layers()[1])).toBe(OUTLINE_ONLY)
    expect(describeDocument(useDoc.getState().doc)).toContain(`Layer "Mid" (mid) ${OUTLINE_ONLY}, empty`)
    expect(describeDocument(sample())).not.toContain(OUTLINE_ONLY)
  })

  it('the diff a script and the chat’s agent read says a sheet’s change in the pane’s words, and nothing where no sheet changed', () => {
    const before = sample()
    const after = (patch: object) => applyOps(before, [{ op: 'updateLayer', layer: 'Mid', ...patch }]).doc
    expect(describeChanges(before, after({ outlineOnly: true }))).toEqual([`made the sheet of layer mid "Mid" ${OUTLINE_ONLY}`])
    expect(describeChanges(before, after({ solid: 0.6 }))).toEqual(['made the sheet of layer mid "Mid" 60% solid'])
    expect(describeChanges(before, after({ solid: 1 }))).toEqual(['made the sheet of layer mid "Mid" solid'])
    expect(describeChanges(after({ outlineOnly: true }), before)).toEqual(['made the sheet of layer mid "Mid" see-through again'])
    expect(describeChanges(before, after({ locked: true }))).toEqual(['locked layer mid "Mid"'])
  })

  it('the sliders’ tooltips say what the far left does before a person has tried', () => {
    for (const sentence of [rowSliderTooltip(1), sheetsTooltip(0), sheetsTooltip(3)]) expect(sentence).toContain('All the way left leaves only the outline')
  })
})

describe('the command for the outline', () => {
  beforeAll(() => {
    registerAllCommands()
  })

  it('is in the list of commands under Layers, by its name and by the words a person would type', () => {
    const command = getCommand('layer.sheetOutline')
    expect(command?.title).toBe(COMMAND_OUTLINE)
    expect(command?.group).toBe('Layers')
    expect(command?.hidden).toBeFalsy()
    expect(command && isEnabled(command)).toBe(true)
    for (const typed of ['outline', 'invisible', 'striped', 'dashed', 'edge']) {
      const found = paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
      expect(found, typed).toContain('layer.sheetOutline')
    }
  })

  it('leaves only the outline of the layer in hand, and brings its see-through sheet back at the second press: each one undo step', () => {
    const before = past()
    expect(getCommand('layer.sheetOutline')?.checked?.()).toBe(false)
    runCommand('layer.sheetOutline')
    expect(positions()).toEqual([0, OUTLINE_POSITION, 0])
    expect(getCommand('layer.sheetOutline')?.checked?.()).toBe(true)
    expect(past()).toBe(before + 1)
    runCommand('layer.sheetOutline')
    expect(layers()).toEqual(sample().layers)
    expect(past()).toBe(before + 2)
  })

  it('works on the ticked layers, as Alt+O does', () => {
    setTick('base', true)
    setTick('top', true)
    setSheets(['top'], 0.5)
    const before = past()
    runCommand('layer.sheetOutline')
    expect(positions()).toEqual([OUTLINE_POSITION, 0, OUTLINE_POSITION])
    expect(past()).toBe(before + 1)
    runCommand('layer.sheetOutline')
    expect(positions()).toEqual([0, 0, 0])
  })

  it('Alt+O on a sheet that is outline only makes it solid', () => {
    slideSheets(['mid'], OUTLINE_POSITION)
    runCommand('layer.sheetSolid')
    expect(layers()[1].solid).toBe(1)
    expect('outlineOnly' in layers()[1]).toBe(false)
  })

  it('“Make every sheet see-through” counts an outline-only sheet as not see-through, and puts it back', () => {
    const back = getCommand('layer.sheetsSeeThrough')
    expect(back && isEnabled(back)).toBe(false)
    slideSheets(['top'], OUTLINE_POSITION)
    expect(anySheetSolid()).toBe(true)
    expect(back && isEnabled(back)).toBe(true)
    runCommand('layer.sheetsSeeThrough')
    expect(layers()).toEqual(sample().layers)
    expect(back && isEnabled(back)).toBe(false)
  })
})

describe('the row’s menu', () => {
  const sheetItems = (id: string) => layerMenuItems(id).filter((entry): entry is MenuActionItem => 'id' in entry && Boolean(entry.id?.startsWith('sheet-')))

  it('has “Show only the outline of the sheet” in the list the solid item comes from, wherever the sheet has a surface', () => {
    expect(sheetItems('mid').map((entry) => entry.id)).toEqual(['sheet-solid', 'sheet-outline'])
    sheetItems('mid')[1].onSelect?.()
    expect(positions()).toEqual([0, OUTLINE_POSITION, 0])
    // Outline only already: the way back to the see-through sheet is offered, the outline no longer.
    expect(sheetItems('mid').map((entry) => entry.label)).toEqual([makeSheetsLabel(1, 'solid'), makeSheetsLabel(1, 'see-through')])
    sheetItems('mid')[1].onSelect?.()
    expect(layers()).toEqual(sample().layers)
  })

  it('on a row ticked among others it sets every ticked sheet, in one undo step', () => {
    setTick('mid', true)
    setTick('top', true)
    const before = past()
    const outline = sheetItems('top').find((entry) => entry.id === 'sheet-outline')
    expect(outline?.label).toBe('Show only the outlines of the 2 ticked sheets')
    outline?.onSelect?.()
    expect(positions()).toEqual([0, OUTLINE_POSITION, OUTLINE_POSITION])
    expect(past()).toBe(before + 1)
  })
})

describe('a file', () => {
  it('keeps “outline only” through a save and a load, as the one field beside the number', () => {
    slideSheets(['mid'], OUTLINE_POSITION)
    setSheets(['top'], 0.6)
    const text = serializeDocument(useDoc.getState().doc)
    const saved = JSON.parse(text) as { layers: Array<Record<string, unknown>> }
    expect(Object.keys(saved.layers[0])).toEqual(['id', 'name', 'visible', 'locked', 'color'])
    expect(Object.keys(saved.layers[1])).toEqual(['id', 'name', 'visible', 'locked', 'color', 'outlineOnly'])
    expect(saved.layers[1].outlineOnly).toBe(true)
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(back.doc.layers.map(positionOf)).toEqual([0, OUTLINE_POSITION, 60])
  })

  it('written by hand with the field and a number together is read as its number, and “false” is not kept', () => {
    const file = JSON.parse(serializeDocument(sample())) as { layers: Array<Record<string, unknown>> }
    file.layers[0].outlineOnly = true
    file.layers[0].solid = 0.6
    file.layers[1].outlineOnly = false
    file.layers[2].outlineOnly = true
    file.layers[2].solid = 0
    const read = parseDocument(JSON.stringify(file)).doc.layers
    expect(read[0].solid).toBe(0.6)
    expect('outlineOnly' in read[0]).toBe(false)
    expect('outlineOnly' in read[1]).toBe(false)
    // A 0 is no number: that layer is outline only.
    expect(read[2].outlineOnly).toBe(true)
    expect('solid' in read[2]).toBe(false)
  })
})

describe('for an agent and a script', () => {
  it('Wrap carries “outline only” into the diagram inside and Unwrap carries it out again, as they carry a number', () => {
    const doc = sample()
    doc.layers[1].outlineOnly = true
    doc.layers[2].solid = 0.6
    const sheets = (layers: ReadonlyArray<{ name: string; solid?: number; outlineOnly?: true }>) => layers.map(({ name, solid, outlineOnly }) => ({ name, solid, outlineOnly }))
    const carried = [
      { name: 'Mid', solid: undefined, outlineOnly: true },
      { name: 'Top', solid: 0.6, outlineOnly: undefined },
    ]
    const wrapped = applyOps(doc, [
      { op: 'addShape', kind: 'box', label: 'A', layer: 'Mid' },
      { op: 'addShape', kind: 'box', label: 'B', layer: 'Top' },
      // A shape stays on each: a layer that loses its last shape goes by itself (model/layersLeft.ts).
      { op: 'addShape', kind: 'box', label: 'Stays on mid', layer: 'Mid' },
      { op: 'addShape', kind: 'box', label: 'Stays on top', layer: 'Top' },
      { op: 'wrapShapes', shapes: ['A', 'B'], label: 'Wrapped', id: 'w' },
    ]).doc
    expect(sheets(Object.values(wrapped.diagrams ?? {})[0].layers)).toEqual(carried)
    // The drawing outside loses its layers of those names, so that Unwrap makes them anew from the ones inside.
    const unwrapped = applyOps(wrapped, [
      { op: 'updateLayer', layer: 'Mid', name: 'Was mid', outlineOnly: false },
      { op: 'updateLayer', layer: 'Top', name: 'Was top', solid: 0 },
      { op: 'unwrapShape', shape: 'w' },
    ]).doc
    expect(sheets(unwrapped.layers).slice(-2)).toEqual(carried)
  })

  it('a number set by an operation takes the place of “outline only”, and a 0 brings the see-through sheet back', () => {
    const doc = sample()
    doc.layers[1].outlineOnly = true
    doc.layers[2].outlineOnly = true
    const made = applyOps(doc, [{ op: 'updateLayer', layer: 'Mid', solid: 0.6 }, { op: 'updateLayer', layer: 'Top', solid: 0 }])
    expect(made.doc.layers.map(positionOf)).toEqual([0, 60, 0])
    expect(made.doc.layers.some((layer) => 'outlineOnly' in layer)).toBe(false)
    // An operation that says nothing of the sheet leaves it outline only.
    const renamed = applyOps(doc, [{ op: 'updateLayer', layer: 'Mid', name: 'Middle' }])
    expect(renamed.doc.layers[1].outlineOnly).toBe(true)
  })

  it('the operation that changes a layer takes “outlineOnly” in the form it takes “solid”: true in place of a number, false to bring the sheet back', () => {
    const doc = sample()
    doc.layers[2].solid = 0.6
    const made = applyOps(doc, [{ op: 'updateLayer', layer: 'Mid', outlineOnly: true }, { op: 'updateLayer', layer: 'top', outlineOnly: true }])
    expect(made.warnings).toEqual([])
    expect(made.doc.layers.map(positionOf)).toEqual([0, OUTLINE_POSITION, OUTLINE_POSITION])
    expect('solid' in made.doc.layers[2]).toBe(false)
    expect(describeDocument(made.doc)).toContain(`Layer "Top" (top) top ${OUTLINE_ONLY}, empty`)
    const back = applyOps(made.doc, [{ op: 'updateLayer', layer: 'Mid', outlineOnly: false }])
    expect(back.doc.layers[1]).toEqual(sample().layers[1])
    // "false" on a layer that has a number leaves the number alone.
    expect(applyOps(doc, [{ op: 'updateLayer', layer: 'top', outlineOnly: false }]).doc.layers[2].solid).toBe(0.6)
    // What a file from this document says is what the document holds.
    expect(parseDocument(serializeDocument(made.doc)).doc.layers.map(positionOf)).toEqual([0, OUTLINE_POSITION, OUTLINE_POSITION])
  })

  it('refuses both at once, and anything that is not true or false', () => {
    expect(() => applyOps(sample(), [{ op: 'updateLayer', layer: 'Mid', outlineOnly: true, solid: 0.6 }])).toThrow(/cannot both be set/)
    expect(() => applyOps(sample(), [{ op: 'updateLayer', layer: 'Mid', outlineOnly: 'yes' }])).toThrow(/outlineOnly/)
    // With a 0 it is said twice over that there is no number: the layer is outline only.
    expect(applyOps(sample(), [{ op: 'updateLayer', layer: 'Mid', outlineOnly: true, solid: 0 }]).doc.layers[1].outlineOnly).toBe(true)
  })
})

describe('on the stage', () => {
  const drawn = () => {
    const mid = layers()[1]
    return sheetColors('#0f2440', mid.color, true, false, mid.solid ?? 0, mid.outlineOnly === true)
  }

  it('a sheet the slider left outline only has no surface and hides nothing; one notch right it is the glass sheet as it was', () => {
    const glass = drawn()
    slideSheets(['mid'], OUTLINE_POSITION)
    expect(drawn()).toMatchObject({ fillOpacity: 0, cover: 0, shadowOpacity: 0, glow: null })
    expect(drawn().stripes).not.toBeNull()
    slideSheets(['mid'], 0)
    expect(drawn()).toEqual(glass)
  })
})
