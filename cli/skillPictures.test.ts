import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFromOps } from '../src/api'
import { PROJECTIONS } from '../src/model/choices'
import { exportOptions } from './commands/output'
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

  it('asks for a picture without perspective by the option that the command line reads, and applies every saved view it still writes', async () => {
    const text = await page()
    const asked = [...text.matchAll(/--option (projection=\w+)/g)].map((written) => written[1])
    expect(asked.length).toBeGreaterThan(0)
    for (const option of asked) {
      const { projection } = exportOptions({ values: { option: [option] }, positionals: [] }, 'export')
      expect(projection).toBe('orthographic')
      expect(PROJECTIONS).toContain(projection)
    }
    for (const view of operationsInSentences(text).filter((op) => op.op === 'saveView')) {
      const made = createFromOps('Example', [view])
      expect(made.warnings).toEqual([])
      expect(made.doc.views.map(({ name }) => name)).toEqual([view.name])
    }
  })

  it('says at the step that connects that a picture the person gave decides the direction and the heads of every arrow drawn from it', async () => {
    const step = (await page()).split('\n').find((line) => line.startsWith('4. **Connect**'))
    expect(step).toContain('On the direction and the heads of an arrow the picture wins over every rule of these pages and over any check or finding: never turn an arrow to fit a rule')
    expect(step).toContain('`arrowStart`')
    expect(step).toContain('`arrowEnd`')
  })
})
