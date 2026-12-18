import { describe, expect, it } from 'vitest'
import { setOfficialResourcesLoader } from '../art/official/loader'
import { RESOURCES } from '../art/official/resources'
import { useDoc } from '../store/docStore'
import { exportDiagram } from './index'
import type { ExportFormat } from './index'
import { zoneDrawing } from './testing/accountSign'

/*
 * An AWS account zone wears its picture in the flat drawing alone: the SVG, the PDF and the deck of a diagram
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
  ['glb', 0],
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

  it('counts every format that draws', () => {
    expect(ASKS.map(([format]) => format).sort()).toEqual(['gif', 'glb', 'jpeg', 'mp4', 'pdf', 'png', 'pptx', 'svg', 'webm', 'webp'])
  })
})
