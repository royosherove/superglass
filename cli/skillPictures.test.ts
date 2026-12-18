import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFromOps } from '../src/api'
import { variableWritten } from '../src/api/variables.mjs'
import { PROJECTIONS } from '../src/model/choices'
import { NAME } from '../src/name.mjs'
import { defaultServerUrl } from './client'
import { exportOptions } from './commands/output'
import { skillDir } from './paths'
import { COMMANDS } from './run'

type Op = Record<string, unknown>

/** The pages that an agent loads first. */
const FIRST_PAGES = ['SKILL.md', 'connect.md', 'extensions.md']

const page = (name = 'SKILL.md'): Promise<string> => readFile(path.join(skillDir(), name), 'utf8')

/** Every list of operations that the page shows between fences. */
function batches(text: string): Op[][] {
  return [...text.matchAll(/```json\n(\[\n[\s\S]*?\n\])\n```/g)].map((fence) => JSON.parse(fence[1]) as Op[])
}

/** Every list of operations that the page sends in a request it shows. */
function batchesInRequests(text: string): Op[][] {
  return [...text.matchAll(/-d '(\{ "ops": \[[^']*\] \})'/g)].map((body) => (JSON.parse(body[1]) as { ops: Op[] }).ops)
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

describe('what the first pages of the skill show to type', () => {
  it('every batch of operations that a page shows, between fences or in a request, applies to a new diagram as it is written', async () => {
    const shown = (await Promise.all(FIRST_PAGES.map((name) => page(name)))).flatMap((text) => [...batches(text), ...batchesInRequests(text)])
    expect(shown.length).toBeGreaterThan(1)
    for (const batch of shown) {
      const made = createFromOps('Example', batch)
      expect(made.results).toHaveLength(batch.length)
      expect(made.warnings.filter((warning) => !/\(layout\): /.test(warning))).toEqual([])
    }
  })

  // The order itself is held by the rows of cli/where.test.ts; this one holds the sentence to it.
  it('says where a command works in the order in which a command asks', async () => {
    const said = (await page()).split('\n').find((line) => line.startsWith('**Where a command works**')) ?? ''
    const order = ['`--server <address>`', '`--dir <folder>`', `\`${variableWritten('SERVER')}\``, `\`${defaultServerUrl({})}\``, '`start` put on another port', `\`${variableWritten('DIR')}\``, '`./diagrams`']
    const places = order.map((mark) => said.indexOf(mark))
    expect(places).not.toContain(-1)
    expect(places).toEqual([...places].sort((a, b) => a - b))
  })

  it('starts the app by a line that asks nobody, at a terminal too, and opens no browser', async () => {
    const line = (await page()).split('\n').find((candidate) => candidate.startsWith(`${NAME.command} start `)) ?? ''
    const usage = COMMANDS.find((command) => command.name === 'start')?.usage ?? ''
    for (const option of ['--no-open', '--no-connect']) {
      expect(line).toContain(option)
      expect(usage).toContain(option)
    }
  })
})
