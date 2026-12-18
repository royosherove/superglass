import { describe, expect, it } from 'vitest'
import { setOfficialResourcesLoader } from '../art/official/loader'
import { RESOURCES } from '../art/official/resources'
import { useDoc } from '../store/docStore'
import { exportDiagram } from './index'
import type { ExportFormat } from './index'
import { zoneDrawing } from './testing/accountSign'

/*
 * An AWS account zone wears its picture in the files of a diagram: the SVG, the PDF, the deck and the 3D model
 * wait for the pictures of parts, which that picture comes with. A picture of the stage draws no sign, and an
 * export that is one asks for nothing. Counted here by a chunk of those pictures that the row holds back.
 */

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

const ASKS: [ExportFormat, number][] = [
  ['svg', 1],
  ['pdf', 1],
  ['pptx', 1],
  ['png', 0],
  ['jpeg', 0],
  ['webp', 0],
  ['gif', 0],
  ['mp4', 0],
  ['webm', 0],
  ['glb', 1],
]

describe('what an export of a drawing with an AWS account zone asks for', () => {
  it.each(ASKS)('as %s it asks for the pictures of parts %i times', async (format, asks) => {
    const arrive: ((texts: Readonly<Record<string, string>>) => void)[] = []
    setOfficialResourcesLoader(() => new Promise((resolve) => arrive.push(resolve)))
    useDoc.getState().setDocument(zoneDrawing('aws-account'))
    const leave = new AbortController()
    // No stage stands here: a picture of it is not made. What is counted is what was asked for on the way.
    const ended = exportDiagram(format, { embedFont: false, signal: leave.signal }).then(
      () => 'made',
      () => 'not made',
    )
    await settle()
    expect(arrive).toHaveLength(asks)
    for (const give of arrive) give(RESOURCES)
    await settle()
    leave.abort()
    await ended
    expect(arrive).toHaveLength(asks)
  })

  it('as a 3D model with the text off it asks for no picture of a part', async () => {
    const arrive: unknown[] = []
    setOfficialResourcesLoader(() => new Promise((resolve) => arrive.push(resolve)))
    useDoc.getState().setDocument(zoneDrawing('aws-account'))
    const leave = new AbortController()
    const ended = exportDiagram('glb', { labels: false, signal: leave.signal }).then(
      () => 'made',
      () => 'not made',
    )
    await settle()
    leave.abort()
    await ended
    expect(arrive).toHaveLength(0)
  })

  it('as a 3D model it is not held up where the pictures of parts cannot be had', async () => {
    let asked = 0
    setOfficialResourcesLoader(() => {
      asked += 1
      return Promise.reject(new Error('gone'))
    })
    useDoc.getState().setDocument(zoneDrawing('aws-account'))
    const ended = exportDiagram('glb', {}).then(
      () => 'made',
      (error: unknown) => String(error instanceof Error ? error.message : error),
    )
    await settle()
    const said = await ended
    expect(asked).toBeGreaterThan(0)
    expect(said).not.toContain('pictures could not be loaded')
  })

  it('counts every format that draws', () => {
    expect(ASKS.map(([format]) => format).sort()).toEqual(['gif', 'glb', 'jpeg', 'mp4', 'pdf', 'png', 'pptx', 'svg', 'webm', 'webp'])
  })
})
