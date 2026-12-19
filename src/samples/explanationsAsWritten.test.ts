import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks, picturesOfBlocks } from '../model/explanationMarks'
import { readExplanation } from '../model/explanationRead'
import type { Explanation } from '../model/types'
import { loadSample, SAMPLES } from './index'

/** Every explanation of every example, with the example that carries it. */
const SHIPPED: Array<[string, Explanation]> = SAMPLES.flatMap(({ id }) => Object.values(loadSample(id)?.explanations ?? {}).map((one): [string, Explanation] => [id, one]))

describe('the explanations of the examples', () => {
  it('are there: the rows below hold something', () => {
    expect(SHIPPED.length).toBeGreaterThan(100)
  })

  it('are read as they are written, to the byte, and none says the level of a heading', () => {
    for (const [sample, { id, blocks }] of SHIPPED) {
      const read = readExplanation(blocks)
      expect(JSON.stringify(read.blocks), `${sample} ${id}`).toBe(JSON.stringify(blocks))
      expect([read.notes, read.unknown], `${sample} ${id}`).toEqual([[], []])
      expect(JSON.stringify(blocks), `${sample} ${id}`).not.toContain('"level"')
    }
  })

  it('are laid into the field with one hash a heading, and read from it with no level', () => {
    for (const [sample, { id, blocks }] of SHIPPED) {
      const marks = marksOfBlocks(blocks)
      expect(marks, `${sample} ${id}`).not.toMatch(/^##/m)
      expect(JSON.stringify(blocksOfMarks(marks, picturesOfBlocks(blocks)).blocks), `${sample} ${id}`).not.toContain('"level"')
    }
  })
})
