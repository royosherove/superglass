// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { pasteText } from '../../commands/clipboard'
import { doc, resetApp } from '../../commands/defs/testkit'
import { readSankeys } from '../../model/sankey'
import type { ArchDocument } from '../../model/types'
import { importer } from './index'
import { bytesOf } from './testing/text'

vi.mock('../../commands/images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../../scene/bridge', async (original) => ({
  ...(await original<typeof import('../../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/** The two doors of one text, held against each other: pasted on the drawing, and opened as a Mermaid file. */

const TEXT = ['sankey-beta', 'Orchard,Press,120 kg', 'Orchard,Market,45 kg', 'Press,Bottles,90 kg', 'Orchard,Press,5 kg', 'Press,Press,7 kg', 'Market,Stalls,40 kg', ''].join('\n')

/** What a diagram holds of its newest Sankey: the names of the bars in their order, each band as from, to and amount, and the unit. */
function held(content: Pick<ArchDocument, 'nodes' | 'edges' | 'sankeys'>): { bars: string[]; bands: Array<[string, string, number]>; unit: string | undefined } {
  const all = readSankeys(content)
  const { id, unit } = all.sankeys[all.sankeys.length - 1]
  const bands = all.bandsOf(id).map((band): [string, string, number] => [content.nodes[band.source.nodeId].label, content.nodes[band.target.nodeId].label, band.value])
  return { bars: all.barsOf(id).map((bar) => bar.label), bands, unit }
}

beforeEach(() => void resetApp())

it('a Mermaid file that is a Sankey opens as the Sankey that a paste of the same text makes: the bars in their order, the ends and the amount of each band, the unit', async () => {
  expect(pasteText(TEXT)).toBe(true)
  const pasted = held(doc())
  const file = await importer.read(bytesOf(TEXT), 'flows.mmd')
  if ('refused' in file) throw new Error(file.refused.kind)
  expect(held(file.doc)).toEqual(pasted)
  expect(pasted).toEqual({
    bars: ['Orchard', 'Press', 'Market', 'Bottles', 'Stalls'],
    bands: [
      ['Orchard', 'Press', 125],
      ['Orchard', 'Market', 45],
      ['Press', 'Bottles', 90],
      ['Market', 'Stalls', 40],
    ],
    unit: 'kg',
  })
})
