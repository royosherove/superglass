import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { describeDocument } from '../../api/outline'
import { registerAllCommands } from '../../commands/defs'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { solidity } from '../../scene/stage/sheets/palette'
import { hasFloor, HIDES_FROM } from '../../scene/stage/sheets/solid'
import { rowSummary } from './layerMath'
import {
  allSheetsSeeThrough,
  allSolid,
  anySheetSolid,
  beginSheets,
  endSheets,
  followSheetLines,
  holdSheetLines,
  isSolid,
  keepSheetLine,
  letSheetLinesGo,
  makeSheetsLabel,
  percentText,
  readSheets,
  rowSliderLabel,
  rowSliderTooltip,
  rowTargets,
  SECOND_TAP_MS,
  setSheets,
  sheetsScope,
  sheetsText,
  setSheetRows,
  SHEETS_OFF,
  sheetTargets,
  solidOf,
  solidSummary,
  solidTag,
  toPercent,
  turnSheets,
  turnTargets,
  useSheetRows,
} from './sheetSolid'
import { sample } from './testing/sample'
import { setTick, tickedIds, tickNone } from './ticks'

const layers = () => useDoc.getState().doc.layers
const solidNow = () => layers().map((l) => solidOf(l))
/** One layer's sheet. */
const setSheet = (id: string, solid: number) => setSheets([id], solid)
const past = () => useDoc.getState().past.length

beforeEach(() => {
  useDoc.getState().setDocument(sample())
  useUI.setState({ activeLayerId: 'mid', viewMode: '3d' })
  tickNone()
})

describe('a layer’s number', () => {
  it('reads none, zero and nonsense as see-through, and never more than solid', () => {
    expect(solidOf(undefined)).toBe(0)
    expect(solidOf({})).toBe(0)
    expect(solidOf({ solid: 0 })).toBe(0)
    expect(solidOf({ solid: -1 })).toBe(0)
    expect(solidOf({ solid: Number.NaN })).toBe(0)
    expect(solidOf({ solid: 0.4 })).toBe(0.4)
    expect(solidOf({ solid: 7 })).toBe(1)
  })

  it('says it as a percentage, and in the two words that fit beside a name', () => {
    expect(percentText(toPercent(0.6))).toBe('60%')
    expect(solidTag({})).toBeNull()
    expect(solidTag({ solid: 0.6 })).toBe('60% solid')
    expect(solidTag({ solid: 1 })).toBe('solid')
    expect(solidSummary({})).toBeNull()
    expect(solidSummary({ solid: 0.25 })).toBe('sheet 25% solid')
    expect(solidSummary({ solid: 1 })).toBe('solid sheet')
    expect(isSolid({ solid: 1 })).toBe(true)
    expect(isSolid({ solid: 0.95 })).toBe(false)
  })

  it('is read out with the row only where the sheet is not see-through', () => {
    expect(rowSummary('Agents', 2, { sheet: solidSummary({}) })).toBe('Agents, 2 shapes')
    expect(rowSummary('Agents', 2, { sheet: solidSummary({ solid: 1 }) })).toBe('Agents, 2 shapes, solid sheet')
  })
})

describe('each layer by itself', () => {
  it('keeps the number on the layer and no number for a see-through sheet', () => {
    setSheet('mid', 0.6)
    expect(layers()[1].solid).toBe(0.6)
    expect(solidNow()).toEqual([0, 0.6, 0])
    setSheet('mid', 0)
    expect('solid' in layers()[1]).toBe(false)
  })

  it('keeps the number inside 0 … 1, in hundredths', () => {
    setSheet('mid', 3)
    expect(layers()[1].solid).toBe(1)
    setSheet('mid', 0.333333)
    expect(layers()[1].solid).toBe(0.33)
    setSheet('mid', -2)
    expect('solid' in layers()[1]).toBe(false)
  })

  it('makes a whole drag one undo step, and the document follows while it moves', () => {
    const before = past()
    beginSheets()
    for (const value of [0.1, 0.35, 0.7, 0.85]) {
      setSheet('mid', value)
      expect(solidNow()[1]).toBe(value)
    }
    endSheets()
    expect(past()).toBe(before + 1)
    useDoc.getState().undo()
    expect(solidNow()).toEqual([0, 0, 0])
    useDoc.getState().redo()
    expect(solidNow()).toEqual([0, 0.85, 0])
  })

  it('makes no undo step of a number that is there already, by itself or in a drag', () => {
    setSheet('mid', 0.5)
    const before = past()
    setSheet('mid', 0.5)
    beginSheets()
    setSheet('mid', 0.5)
    endSheets()
    expect(past()).toBe(before)
  })
})

describe('all at once', () => {
  it('sets every layer of the open diagram in one undo step', () => {
    const before = past()
    setSheets(sheetTargets(), 1)
    expect(solidNow()).toEqual([1, 1, 1])
    expect(past()).toBe(before + 1)
    useDoc.getState().undo()
    expect(solidNow()).toEqual([0, 0, 0])
  })

  it('sets the ticked layers only when some are ticked', () => {
    setTick('base', true)
    setTick('top', true)
    expect(sheetTargets()).toEqual(['base', 'top'])
    setSheets(sheetTargets(), 0.75)
    expect(solidNow()).toEqual([0.75, 0, 0.75])
    expect(sheetsScope(2)).toBe('2 layers')
    expect(sheetsScope(1)).toBe('1 layer')
    expect(sheetsScope(0)).toBeNull()
  })

  it('stands at the layers’ number, or at their middle and says "mixed" where they differ', () => {
    expect(readSheets(layers())).toEqual({ position: 0, mixed: false, count: 3 })
    expect(sheetsText(readSheets(layers()))).toBe('0%')
    setSheet('mid', 0.2)
    setSheet('top', 1)
    const reading = readSheets(layers())
    expect(reading).toEqual({ position: 50, mixed: true, count: 3 })
    expect(sheetsText(reading)).toBe('mixed')
    // Moved: every layer has the number, and it is said again.
    setSheets(sheetTargets(), 0.4)
    expect(sheetsText(readSheets(layers()))).toBe('40%')
    expect(readSheets([])).toEqual({ position: 0, mixed: false, count: 0 })
  })

  it('has the way back in one step', () => {
    setSheet('base', 1)
    setSheet('top', 0.3)
    expect(anySheetSolid()).toBe(true)
    const before = past()
    allSheetsSeeThrough()
    expect(solidNow()).toEqual([0, 0, 0])
    expect(layers().some((l) => 'solid' in l)).toBe(false)
    expect(anySheetSolid()).toBe(false)
    expect(past()).toBe(before + 1)
  })
})

describe('which layers a row’s control acts on', () => {
  it('ticked among others: every ticked layer', () => {
    expect(rowTargets('mid', layers(), ['top', 'mid'])).toEqual(['top', 'mid'])
    expect(rowTargets('top', layers(), ['base', 'mid', 'top'])).toEqual(['base', 'mid', 'top'])
  })

  it('ticked alone: its own layer', () => {
    expect(rowTargets('mid', layers(), ['mid'])).toEqual(['mid'])
  })

  it('not ticked: its own layer alone, whatever else is ticked', () => {
    expect(rowTargets('mid', layers(), ['base', 'top'])).toEqual(['mid'])
    expect(rowTargets('mid', layers(), ['top'])).toEqual(['mid'])
  })

  it('nothing ticked: its own layer', () => {
    expect(rowTargets('mid', layers(), [])).toEqual(['mid'])
  })

  it('a tick that names no layer of the open diagram counts for nothing, whichever door hands it over', () => {
    expect(rowTargets('mid', layers(), ['mid', 'gone'])).toEqual(['mid'])
    expect(rowTargets('mid', layers(), ['mid', 'gone', 'top'])).toEqual(['mid', 'top'])
  })

  it('sets them all to the one number in one change, and a whole drag is one undo step that puts each back where it stood', () => {
    setSheet('base', 0.2)
    setSheet('top', 0.9)
    setTick('base', true)
    setTick('top', true)
    const before = past()
    beginSheets()
    for (const value of [0.4, 0.55, 0.7]) {
      setSheets(rowTargets('top', layers(), tickedIds()), value)
      expect(solidNow()).toEqual([value, 0, value])
    }
    endSheets()
    expect(past()).toBe(before + 1)
    useDoc.getState().undo()
    expect(solidNow()).toEqual([0.2, 0, 0.9])
  })

})

describe('what a row says of the layers it sets, before it sets them', () => {
  it('the slider’s tooltip says how many ticked layers it sets together, and the sentence of one layer for one', () => {
    expect(rowSliderTooltip(1)).toBe('How solid this layer’s sheet is in the 3D view. Solid hides what lies under it. All the way left leaves only the outline')
    expect(rowSliderTooltip(2)).toBe(
      'Sets the sheets of both ticked layers together: how solid they are in the 3D view. Untick this layer to set its sheet alone',
    )
    expect(rowSliderTooltip(3)).toBe(
      'Sets the sheets of all 3 ticked layers together: how solid they are in the 3D view. Untick this layer to set its sheet alone',
    )
  })

  it('the slider is read out by its layer, and with how many ticked layers it sets', () => {
    expect(rowSliderLabel('Agents', 1)).toBe('How solid the sheet of Agents is')
    expect(rowSliderLabel('Agents', 2)).toBe('How solid the sheet of Agents is. Sets both ticked layers together')
    expect(rowSliderLabel('Agents', 8)).toBe('How solid the sheet of Agents is. Sets all 8 ticked layers together')
  })

  it('the menu’s items say “the sheet” for one layer, and how many ticked sheets for several', () => {
    expect(makeSheetsLabel(1, 'solid')).toBe('Make the sheet solid')
    expect(makeSheetsLabel(1, 'see-through')).toBe('Make the sheet see-through')
    expect(makeSheetsLabel(1, 'outline')).toBe('Show only the outline of the sheet')
    expect(makeSheetsLabel(3, 'solid')).toBe('Make the 3 ticked sheets solid')
    expect(makeSheetsLabel(3, 'see-through')).toBe('Make the 3 ticked sheets see-through')
    expect(makeSheetsLabel(3, 'outline')).toBe('Show only the outlines of the 3 ticked sheets')
  })
})

describe('the command that turns', () => {
  it('works on the active layer, or on the ticked ones', () => {
    expect(turnTargets()).toEqual(['mid'])
    setTick('top', true)
    expect(turnTargets()).toEqual(['top'])
  })

  it('makes them solid, and see-through only when every one of them is solid', () => {
    setSheet('base', 1)
    expect(allSolid(['base', 'mid'])).toBe(false)
    turnSheets(['base', 'mid'])
    expect(solidNow()).toEqual([1, 1, 0])
    expect(allSolid(['base', 'mid'])).toBe(true)
    turnSheets(['base', 'mid'])
    expect(solidNow()).toEqual([0, 0, 0])
    expect(allSolid([])).toBe(false)
  })
})

describe('the two commands', () => {
  beforeAll(() => {
    registerAllCommands()
  })

  it('are in the palette under Layers, the first on Alt+O', () => {
    const turn = getCommand('layer.sheetSolid')
    const back = getCommand('layer.sheetsSeeThrough')
    expect(turn?.title).toBe('Make this layer’s sheet solid')
    expect(turn?.group).toBe('Layers')
    expect(turn?.keys).toEqual(['Alt+O'])
    expect(turn?.hidden).toBeFalsy()
    expect(back?.title).toBe('Make every sheet see-through')
    expect(back?.group).toBe('Layers')
    expect(back?.keys).toBeUndefined()
    expect(turn && isEnabled(turn)).toBe(true)
    // The way back is greyed while there is nothing to take back, and says why.
    expect(back && isEnabled(back)).toBe(false)
    expect(commandUnavailable('layer.sheetsSeeThrough')).toBe('Every sheet is see-through already')
    setSheet('top', 0.3)
    expect(back && isEnabled(back)).toBe(true)
  })

  it('turns the active layer’s sheet, ticked or not, each press one undo step', () => {
    const before = past()
    expect(getCommand('layer.sheetSolid')?.checked?.()).toBe(false)
    runCommand('layer.sheetSolid')
    expect(solidNow()).toEqual([0, 1, 0])
    expect(getCommand('layer.sheetSolid')?.checked?.()).toBe(true)
    expect(past()).toBe(before + 1)
    runCommand('layer.sheetSolid')
    expect(solidNow()).toEqual([0, 0, 0])
    expect(past()).toBe(before + 2)
  })

  it('turns the ticked layers’ sheets together', () => {
    setTick('base', true)
    setTick('top', true)
    setSheet('top', 0.5)
    const before = past()
    runCommand('layer.sheetSolid')
    expect(solidNow()).toEqual([1, 0, 1])
    expect(past()).toBe(before + 1)
    runCommand('layer.sheetSolid')
    expect(solidNow()).toEqual([0, 0, 0])
  })

  it('makes every sheet see-through in one step, and does nothing when there is nothing to do', () => {
    setSheets(['base', 'mid', 'top'], 1)
    const before = past()
    expect(runCommand('layer.sheetsSeeThrough')).toBe(true)
    expect(solidNow()).toEqual([0, 0, 0])
    expect(past()).toBe(before + 1)
    expect(runCommand('layer.sheetsSeeThrough')).toBe(false)
    expect(past()).toBe(before + 1)
  })
})

describe('the line that stays under a row until the pointer has left the list', () => {
  const kept = () => useSheetRows.getState().kept

  afterEach(() => {
    letSheetLinesGo()
    vi.useRealTimers()
  })

  it('a press that makes another layer the one worked on keeps the line of the layer before; no document changes', () => {
    const before = useDoc.getState().doc
    const steps = past()
    expect(kept()).toEqual([])
    const stop = followSheetLines(() => true)
    useUI.getState().setActiveLayer('top')
    expect(kept()).toEqual(['mid'])
    // On down the list: the line of each layer the press leaves stays, once.
    useUI.getState().setActiveLayer('base')
    useUI.getState().setActiveLayer('mid')
    useUI.getState().setActiveLayer('top')
    expect(kept()).toEqual(['mid', 'top', 'base'])
    // A press that leaves the same layer at work keeps nothing more.
    useUI.getState().setActiveLayer('top')
    expect(kept()).toEqual(['mid', 'top', 'base'])
    stop()
    expect(useDoc.getState().doc).toBe(before)
    expect(past()).toBe(steps)
  })

  it('with no press on the list (the keyboard, a command, a name tab on the stage) the line goes with the layer, as it did', () => {
    const stop = followSheetLines(() => false)
    useUI.getState().setActiveLayer('top')
    expect(kept()).toEqual([])
    stop()
    // And when the list is gone nobody keeps a line.
    const gone = followSheetLines(() => true)
    gone()
    useUI.getState().setActiveLayer('base')
    expect(kept()).toEqual([])
  })

  it('the lines that stayed go when the pointer has left: a mouse’s at once, a finger’s after the time of a second tap', () => {
    vi.useFakeTimers()
    keepSheetLine('mid')
    keepSheetLine('mid')
    expect(kept()).toEqual(['mid'])
    letSheetLinesGo()
    expect(kept()).toEqual([])

    keepSheetLine('mid')
    letSheetLinesGo(SECOND_TAP_MS)
    vi.advanceTimersByTime(SECOND_TAP_MS - 1)
    expect(kept()).toEqual(['mid'])
    // The second tap begins: the line stays for it, however long the finger is down.
    holdSheetLines()
    vi.advanceTimersByTime(SECOND_TAP_MS * 4)
    expect(kept()).toEqual(['mid'])
    // It lifts again, and nothing follows.
    letSheetLinesGo(SECOND_TAP_MS)
    vi.advanceTimersByTime(SECOND_TAP_MS)
    expect(kept()).toEqual([])
  })
})

describe('one meaning for "solid"', () => {
  it('the row’s tag, the command’s count, the outline and the floor on the stage agree at every number', () => {
    // 0.995 … 0.999 were "solid" in words and no floor on the stage (the second check); only a file or an agent writes them.
    for (const solid of [0, 0.004, 0.005, 0.37, 0.5, 0.99, 0.9949, 0.995, 0.996, 0.999, 0.9995, 1]) {
      const doc = sample()
      doc.layers[1].solid = solid
      const said = solidTag({ solid }) === 'solid'
      expect(isSolid({ solid }), String(solid)).toBe(said)
      expect(solidSummary({ solid }) === 'solid sheet', String(solid)).toBe(said)
      expect(/\(mid\) solid,/.test(describeDocument(doc)), String(solid)).toBe(said)
      // On the stage: a floor for the pointer and the marquee, its cover whole.
      expect(hasFloor(doc), String(solid)).toBe(said)
      expect(solidity(solid) >= HIDES_FROM, String(solid)).toBe(said)
      // And the number the stage draws is the number the pane says.
      expect(Math.round(solidity(solid) * 100), String(solid)).toBe(toPercent(solidOf({ solid })))
    }
    expect(isSolid({ solid: 0.995 })).toBe(true)
    expect(isSolid({ solid: 0.9949 })).toBe(false)
  })

  it('the command that turns counts a sheet at 0.996 as solid, as its row says', () => {
    useDoc.getState().apply((d) => {
      d.layers[1].solid = 0.996
    })
    expect(allSolid(['mid'])).toBe(true)
    turnSheets(['mid'])
    expect(solidNow()).toEqual([0, 0, 0])
  })
})

describe('a slider under every row', () => {
  it('is off by itself, is the pane’s own state and changes no document', () => {
    expect(useSheetRows.getState().every).toBe(false)
    const before = useDoc.getState().doc
    const steps = useDoc.getState().past.length
    setSheetRows(true)
    expect(useSheetRows.getState().every).toBe(true)
    expect(useDoc.getState().doc).toBe(before)
    expect(useDoc.getState().past.length).toBe(steps)
    setSheetRows(false)
    expect(useSheetRows.getState().every).toBe(false)
  })

  describe('in this browser', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      vi.resetModules()
    })

    it('is remembered, as the pane’s other switches are: written when it is set, read when the pane is made', async () => {
      const kept = new Map<string, string>()
      vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) })
      setSheetRows(true)
      expect(kept.get('superglass.sheetSliders')).toBe('on')
      vi.resetModules()
      expect((await import('./sheetSolid')).useSheetRows.getState().every).toBe(true)
      setSheetRows(false)
      expect(kept.get('superglass.sheetSliders')).toBe('off')
      vi.resetModules()
      expect((await import('./sheetSolid')).useSheetRows.getState().every).toBe(false)
    })

    it('with no storage, or one that refuses, it is off and still switches', async () => {
      vi.stubGlobal('localStorage', {
        getItem: () => {
          throw new Error('refused')
        },
        setItem: () => {
          throw new Error('refused')
        },
      })
      vi.resetModules()
      const fresh = await import('./sheetSolid')
      expect(fresh.useSheetRows.getState().every).toBe(false)
      fresh.setSheetRows(true)
      expect(fresh.useSheetRows.getState().every).toBe(true)
    })
  })

  it('a row’s slider sets that layer alone while it is not ticked among others, and leaves the layer being worked on where it was', () => {
    useUI.getState().setActiveLayer('top')
    setSheetRows(true)
    setSheets(rowTargets('base', layers(), tickedIds()), 0.6)
    setTick('mid', true)
    setSheets(rowTargets('mid', layers(), tickedIds()), 1)
    setSheetRows(false)
    expect(useDoc.getState().doc.layers.map((layer) => layer.solid)).toEqual([0.6, 1, undefined])
    expect(useUI.getState().activeLayerId).toBe('top')
  })
})

describe('while "Show sheets" is off', () => {
  beforeAll(() => {
    registerAllCommands()
  })

  it('the sliders’ tooltip is the sentence the command says in its toast', () => {
    expect(SHEETS_OFF).toBe('Sheets are switched off: “Show sheets” brings them back')
    useDoc.getState().updateSettings({ showLayerPlanes: false })
    useUI.setState({ toasts: [] })
    runCommand('layer.sheetSolid')
    const said = useUI.getState().toasts.map((toast) => toast.message)
    expect(said.some((message) => message.endsWith(`. ${SHEETS_OFF}`))).toBe(true)
  })
})

describe('the document keeps it', () => {
  it('through a save and a load, and a file from before opens as it was', () => {
    setSheet('mid', 0.6)
    setSheet('top', 1)
    const text = serializeDocument(useDoc.getState().doc)
    const saved = JSON.parse(text) as { layers: Array<Record<string, unknown>> }
    expect(saved.layers.map((l) => l.solid)).toEqual([undefined, 0.6, 1])
    expect(Object.keys(saved.layers[0])).toEqual(['id', 'name', 'visible', 'locked', 'color'])
    expect(Object.keys(saved.layers[1])).toEqual(['id', 'name', 'visible', 'locked', 'color', 'solid'])
    const back = parseDocument(text)
    expect(back.doc.layers.map((l) => l.solid)).toEqual([undefined, 0.6, 1])
    expect(back.warnings).toEqual([])
    // A file from before has no number anywhere: every sheet is the see-through one, and nothing is said.
    const old = parseDocument(serializeDocument(sample()))
    expect(old.doc.layers.some((l) => 'solid' in l)).toBe(false)
    expect(old.warnings).toEqual([])
  })

  it('reads a number outside 0 … 1 as the nearest end, and a 0 as none', () => {
    const file = JSON.parse(serializeDocument(sample())) as { layers: Array<Record<string, unknown>> }
    file.layers[0].solid = 4
    file.layers[1].solid = 0
    file.layers[2].solid = 'half'
    const read = parseDocument(JSON.stringify(file))
    expect(read.doc.layers.map((l) => l.solid)).toEqual([1, undefined, undefined])
    expect('solid' in read.doc.layers[1]).toBe(false)
  })
})

describe('for an agent and a script', () => {
  it('the operation that changes a layer takes the number, and a 0 leaves none', () => {
    const made = applyOps(sample(), [{ op: 'updateLayer', layer: 'Mid', solid: 0.6 }, { op: 'updateLayer', layer: 'top', solid: 1 }])
    expect(made.doc.layers.map((l) => l.solid)).toEqual([undefined, 0.6, 1])
    expect(made.warnings).toEqual([])
    const back = applyOps(made.doc, [{ op: 'updateLayer', layer: 'Mid', solid: 0 }])
    expect('solid' in back.doc.layers[1]).toBe(false)
    expect(back.doc.layers[2].solid).toBe(1)
  })

  it('refuses a number that is none, and one outside 0 … 1', () => {
    expect(() => applyOps(sample(), [{ op: 'updateLayer', layer: 'Mid', solid: 'yes' }])).toThrow(/solid/)
    expect(() => applyOps(sample(), [{ op: 'updateLayer', layer: 'Mid', solid: 2 }])).toThrow(/solid/)
  })

  it('the outline says a layer is solid where it is, and nothing of a see-through one', () => {
    const doc = sample()
    doc.layers[1].solid = 0.6
    doc.layers[2].solid = 1
    const text = describeDocument(doc)
    expect(text).toContain('Layer "Top" (top) top solid, empty')
    expect(text).toContain('Layer "Mid" (mid) 60% solid, empty')
    expect(text).toContain('Layer "Base" (base) ground, empty')
    expect(describeDocument(sample())).not.toMatch(/solid/)
  })

  it('the outline rounds as the pane does: "solid" from 99.5%, nothing under half a percent', () => {
    // Numbers the operation accepts (found by the checker): the outline said "100% solid" and "0% solid" of them.
    for (const solid of [0.996, 0.999, 0.995, 0.004, 0.37, 0.005, 1]) {
      const doc = sample()
      doc.layers[1].solid = solid
      const line = describeDocument(doc)
        .split('\n')
        .find((text) => text.includes('Layer "Mid"'))
      const tag = solidTag({ solid })
      expect(line?.trim(), String(solid)).toBe(`Layer "Mid" (mid) ${tag ? `${tag}, ` : ''}empty`)
    }
  })
})
