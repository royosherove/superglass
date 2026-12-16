// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useExportRun } from './dialog/run'
import { saveExports } from './index'

/*
 * The way of several files out of the page, with the real hand that saves a file: each is handed to the browser by
 * a press of a link of its own. Whether the browser then saves, asks or drops a file is not told to the page, so a
 * row counts the presses.
 */
const turns = vi.hoisted(() => ({ ended: 0 }))
vi.mock('./turn', async (original) => {
  const real = await original<typeof import('./turn')>()
  return {
    aTurnOfThePage: async () => {
      await real.aTurnOfThePage()
      turns.ended++
    },
  }
})

/** Every press of a link that saves a file: its name, its address and how many turns of the page had ended. */
function presses(): Array<{ name: string; address: string; turnsEnded: number }> {
  const pressed: Array<{ name: string; address: string; turnsEnded: number }> = []
  let next = 0
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:test/${++next}`, revokeObjectURL: () => {} }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    pressed.push({ name: this.download, address: this.href, turnsEnded: turns.ended })
  })
  return pressed
}

beforeEach(() => {
  const doc = createDocument('Order flow')
  const shape = createNode({ id: 'shape', layerId: doc.layers[0].id, kind: 'box', label: 'Step', x: 0, z: 0 })
  doc.nodes[shape.id] = shape
  useDoc.getState().setDocument(doc)
  useUI.setState({ toasts: [], dialog: null })
  useExportRun.getState().finish()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('three formats of one run, handed to the browser', () => {
  it('presses one link for each file, with its own name and its own address, in the order of the run, a turn of the page apart', async () => {
    const pressed = presses()
    expect(await saveExports([{ format: 'svg' }, { format: 'pdf', options: { includeView: false } }, { format: 'json' }])).toEqual(['saved', 'saved', 'saved'])
    expect(pressed.map((press) => press.name.split('.').pop())).toEqual(['svg', 'pdf', 'json'])
    expect(new Set(pressed.map((press) => press.name)).size).toBe(3)
    expect(new Set(pressed.map((press) => press.address)).size).toBe(3)
    // Two files never leave in the same task of the page.
    expect(pressed[1].turnsEnded).toBeGreaterThan(pressed[0].turnsEnded)
    expect(pressed[2].turnsEnded).toBeGreaterThan(pressed[1].turnsEnded)
    // No link stays in the page.
    expect(document.querySelectorAll('a[download]')).toHaveLength(0)
  })
})
