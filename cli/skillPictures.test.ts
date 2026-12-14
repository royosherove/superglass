import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFromOps } from '../src/api'
import { skillDir } from './paths'

type Op = Record<string, unknown>

const page = (): Promise<string> => readFile(path.join(skillDir(), 'SKILL.md'), 'utf8')

/** Every list of operations that the page shows between fences. */
function batches(text: string): Op[][] {
  return [...text.matchAll(/```json\n(\[\n[\s\S]*?\n\])\n```/g)].map((fence) => JSON.parse(fence[1]) as Op[])
}

/** Every single operation that the page writes inside a sentence. */
function operationsInSentences(text: string): Op[] {
  return [...text.matchAll(/`(\{ "op": [^`]*\})`/g)].map((written) => JSON.parse(written[1]) as Op)
}

describe('what the skill page shows of a layout and of a picture', () => {
  it('sets no side of a connector in a batch that arranges the diagram afterwards', async () => {
    const shown = batches(await page())
    expect(shown.length).toBeGreaterThan(0)
    for (const batch of shown) {
      const arranged = batch.findLastIndex((op) => op.op === 'layout')
      // `layout` starts the sides of the connectors of every shape it moves from automatic again.
      const lost = batch.slice(0, Math.max(arranged, 0)).filter((op) => 'fromSide' in op || 'toSide' in op)
      expect(lost).toEqual([])
    }
  })

  it('shows an operation for a view without perspective that applies as it is written', async () => {
    const views = operationsInSentences(await page()).filter((op) => op.op === 'saveView' && op.projection === 'orthographic')
    expect(views.length).toBeGreaterThan(0)
    for (const view of views) {
      const made = createFromOps('Example', [view])
      expect(made.warnings).toEqual([])
      expect(made.doc.views.map(({ name, pose }) => ({ name, projection: pose.projection }))).toEqual([{ name: view.name, projection: 'orthographic' }])
    }
  })
})
