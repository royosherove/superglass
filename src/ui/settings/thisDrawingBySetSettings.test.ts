import { describe, expect, it } from 'vitest'
import { applyOps } from '../../api'
import type { SetSettingsOp } from '../../api/ops'
import { createDocument } from '../../model/defaults'
import type { ArchDocument, DocSettings } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { SETTINGS_TABS, THIS_DRAWING_HEADING } from './tabs'

/**
 * What stands behind the heading of what is saved with the drawing in Settings, against the operation
 * setSettings: an agent writes with one operation what a person writes there. Two of the three are held where
 * their step is: the size of the text on shapes (src/api/textSize.test.ts: the operation does what the field
 * in Settings does) and the look (src/store/drawingLook.test.ts: the step writes the letters that the operation
 * writes). The size of the text on lines is held here.
 */

/** Three shapes whose text has three sizes, and two connectors: one with a size of its own, one with none. */
const PANTRY: ArchDocument = applyOps(createDocument('Pantry'), [
  { op: 'addShape', id: 'kettle', kind: 'box', label: 'Kettle' },
  { op: 'addShape', id: 'ladle', kind: 'box', label: 'Ladle', style: { fontSize: 31 } },
  { op: 'addShape', id: 'sieve', kind: 'note', label: 'Sieve', style: { fontSize: 9 } },
  { op: 'connect', id: 'pours', from: 'kettle', to: 'ladle', label: 'pours', style: { fontSize: 27 } },
  { op: 'connect', id: 'strains', from: 'ladle', to: 'sieve', label: 'strains' },
]).doc

const asJson = (doc: ArchDocument): unknown => JSON.parse(JSON.stringify(doc))

/**
 * Which field of setSettings writes what each part behind the heading writes, with a value that the field takes
 * and the one that says nothing again. A setting of the drawing and its field of the operation bear one name.
 */
const FIELD_OF: Readonly<Record<string, readonly [field: keyof SetSettingsOp & keyof DocSettings, written: unknown, back: unknown]>> = {
  drawingLook: ['palette', 'neon', 'none'],
  shapeTextSize: ['shapeFontSize', 19, null],
  lineTextSize: ['connectorFontSize', 21, null],
  layerTextSize: ['layerFontSize', 28, null],
}

describe('the parts behind the heading of what is saved with the drawing', () => {
  const behind = SETTINGS_TABS.flatMap((tab) => tab.lines).flatMap((line) => (typeof line !== 'string' && line.id === THIS_DRAWING_HEADING ? line.parts : []))

  it('each have a field of setSettings: a part that is laid behind the heading comes with its row of the table here', () => {
    expect(behind.length).toBeGreaterThan(0)
    expect([...behind].sort()).toEqual(Object.keys(FIELD_OF).sort())
  })

  it.each(Object.entries(FIELD_OF))('%s: one operation writes its setting into the drawing, and one takes it out again', (_part, [field, written, back]) => {
    const set = applyOps(PANTRY, [{ op: 'setSettings', [field]: written }]).doc
    expect(set.settings[field]).toBe(written)
    expect(field in applyOps(set, [{ op: 'setSettings', [field]: back }]).doc.settings).toBe(false)
  })
})

/** The drawing after the field "Text size on lines" wrote each size in turn, by the action of the store that the part calls: no size is the usual one. */
function byTheField(...sizes: Array<number | undefined>): ArchDocument {
  useDoc.getState().setDocument(PANTRY)
  for (const size of sizes) useDoc.getState().updateSettings({ connectorFontSize: size })
  return useDoc.getState().doc
}

/** The drawing after one operation for each size in turn: null is the usual one. */
const byTheOperation = (...sizes: Array<number | null>): ArchDocument => sizes.reduce((doc, size) => applyOps(doc, [{ op: 'setSettings', connectorFontSize: size }]).doc, PANTRY)

describe('the size of the text on lines: the field of Settings and the operation setSettings', () => {
  it('leave drawings that are equal as JSON: set, set again, and back to the usual size, which is the drawing as it was', () => {
    expect(asJson(byTheField(21))).toEqual(asJson(byTheOperation(21)))
    expect(asJson(byTheField(21, 8))).toEqual(asJson(byTheOperation(21, 8)))
    expect(asJson(byTheField(21, undefined))).toEqual(asJson(byTheOperation(21, null)))
    expect(asJson(byTheOperation(21, null))).toEqual(asJson(PANTRY))
  })

  it('write the size into the drawing and on no connector: the one with a size of its own keeps it', () => {
    for (const written of [byTheField(21), byTheOperation(21)]) {
      expect([written.settings.connectorFontSize, written.edges.pours.style.fontSize, 'fontSize' in written.edges.strains.style]).toEqual([21, 27, false])
    }
  })
})
