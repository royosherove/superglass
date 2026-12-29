// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer } from '../model/defaults'
import { resetDive, stepDive } from '../scene/layerDive'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { beginTake, record } from './recorder'
import type { Take } from './take'

/** What a recording of a person notes of how strong the stage draws each layer. */

const frames: Array<() => void> = []
/** The stage draws one picture at `ms` of the page and the recorder looks. */
function frameAt(ms: number, zoom: 'in' | null = null): void {
  vi.spyOn(performance, 'now').mockReturnValue(ms)
  const doc = useDoc.getState().doc
  stepDive(doc, { y: zoom ? 320 : 9000, forwardY: -1 }, true, 0.02, { zoom }, ms)
  frames.splice(0).forEach((frame) => frame())
}

beforeEach(() => {
  vi.restoreAllMocks()
  frames.length = 0
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  const doc = createDocument('Depot')
  doc.settings.layerSpacing = 300
  doc.layers.push(createLayer('Loft', 1, 'loft'))
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false })
  resetDive()
})

describe('the strength of the layers in a recording', () => {
  it('is noted at the press and where a zoom fades a layer, by the time since the press', () => {
    frameAt(5000)
    let take: Take | null = null
    const taking = record((ended) => void (take = ended))
    frameAt(5020)
    frameAt(5300, 'in')
    frameAt(5320)
    taking.stop()
    const { strengths } = take as unknown as Take
    expect(strengths?.map(({ ms, is }) => [ms, is.map(({ layer, fadeTo }) => [layer, fadeTo])])).toEqual([[0, []], [300, [['loft', 0]]]])
  })

  it('is not noted where the caller hands in a clock and does not ask for it, as a script does', () => {
    frameAt(5000)
    expect('strengths' in beginTake(() => 0).end()).toBe(false)
  })
})
