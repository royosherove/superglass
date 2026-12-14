import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { byApi, byMcp, closeThreeDoors, DIAGRAM, freshWorkspace } from './threeDoors'

/**
 * A shape that the warnings of a batch name, where the batch set a scenario that the drawing cannot tell, is
 * named alike at every door: on one line, 48 units of its name at the most.
 */

const FAR = 'F'.repeat(200)
const WRAPPED = 'W'.repeat(200)
const cut = (name: string): string => `${name.slice(0, 48)}…`

const SHAPES = [
  { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' },
  { op: 'addShape', id: 'owner', concept: 'person', label: 'Owner' },
  { op: 'addShape', id: 'far', concept: 'agent', label: FAR },
  { op: 'connect', id: 'deskAsks', from: 'desk', to: 'owner' },
  { op: 'connect', id: 'farAsks', from: 'far', to: 'owner' },
  { op: 'addShape', id: 'asker', kind: 'roundedBox', label: 'Asker', factory: { role: 'source' } },
  { op: 'addShape', id: 'wrapped', kind: 'roundedBox', label: WRAPPED },
  { op: 'addShape', id: 'helper', kind: 'roundedBox', label: 'Helper' },
  { op: 'connect', id: 'comesIn', from: 'asker', to: 'wrapped' },
  { op: 'connect', id: 'callsOut', from: 'wrapped', to: 'helper', factory: { role: 'call' } },
  { op: 'createSubDiagram', shape: 'wrapped', name: 'Inside' },
  { op: 'addShape', diagram: 'Inside', kind: 'roundedBox', label: 'In one' },
  { op: 'addShape', diagram: 'Inside', kind: 'roundedBox', label: 'In two' },
  { op: 'connect', diagram: 'Inside', from: 'In one', to: 'In two' },
]

/** Two scenarios that the drawing cannot tell: a step that starts where the work is not, and a step that is a call and nothing else. */
const BATCH = [
  { op: 'setScenario', scenario: 'Jump', steps: [{ hop: 'deskAsks' }, { hop: 'farAsks' }] },
  { op: 'setScenario', scenario: 'Alone', starts: ['asker'], steps: [{ hop: 'comesIn' }, { hop: 'callsOut' }] },
]

/** `superglass apply` of the batch as a terminal shows it: what it printed and, with it, what it wrote to standard error, where the warnings go. */
async function byApply(dir: string): Promise<string> {
  const said: string[] = []
  const io: Io = {
    out: (text) => said.push(text),
    err: (text) => said.push(text),
    outBytes: () => undefined,
    readStdin: async () => JSON.stringify(BATCH),
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: path.join(dir, '..'),
    home: path.join(dir, '..', 'home'),
  }
  expect(await run(['apply', DIAGRAM, '-', '--dir', dir], io), said.join('\n')).toBe(0)
  return said.join('\n')
}

afterAll(closeThreeDoors)

describe('a shape in the warnings of a batch that set a scenario, at the three doors', () => {
  it('is named in 48 units at the most by the API, by superglass apply and by the tool apply_ops', async () => {
    const api = await byApi(await freshWorkspace(SHAPES), { method: 'POST', route: '/ops', body: { ops: BATCH }, text: (body) => (body.warnings ?? []).join('\n') })
    const tool = await byMcp(await freshWorkspace(SHAPES), { tool: 'apply_ops', args: { ops: BATCH } })
    expect([api.ok, tool.ok], `${api.text}\n${tool.text}`).toEqual([true, true])
    for (const text of [api.text, await byApply(await freshWorkspace(SHAPES)), tool.text]) {
      expect(text).toContain(`Scenario "Jump": Step 2 cannot happen: it starts at ${cut(FAR)}, which the work has not reached at that point of the story.`)
      expect(text).toContain(`Scenario "Alone": Step 2 is a call from ${cut(WRAPPED)} and nothing else, and ${cut(WRAPPED)} makes no call of its own in a run: it has a diagram inside, and the shapes inside do its work.`)
      expect(text).not.toContain(FAR.slice(0, 49))
      expect(text).not.toContain(WRAPPED.slice(0, 49))
    }
  })
})
