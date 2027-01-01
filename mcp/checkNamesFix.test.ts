import { afterAll, describe, expect, it } from 'vitest'
import { byApi, byMcp, closeThreeDoors, DIAGRAM, freshWorkspace } from './threeDoors'

/** check_diagram on a drawing with something to cure: it changes nothing, and its last line is what cures it. */

afterAll(closeThreeDoors)

type Raw = Record<string, unknown>
const row = (of: string, more: Raw = {}): Raw[] => [
  ...['mill', 'oven', 'shop'].map((label, at) => ({ op: 'addShape', id: `${label}${of}`, kind: 'roundedBox', label: `${label}${of}`, position: { x: at * 220, z: 3000 }, size: { width: 120, depth: 80 }, ...more })),
  { op: 'connect', id: `flour${of}`, from: `mill${of}`, to: `shop${of}`, routing: 'straight', ...more },
]
const TWO_LEVELS = [...row('1'), { op: 'createSubDiagram', shape: 'mill1' }, ...row('2', { diagram: 'g1' })]

const check = (dir: string, args: Raw = {}) => byMcp(dir, { tool: 'check_diagram', args })

describe('check_diagram and the operation fix', () => {
  it('ends with the operation, which cures every level when it is sent as it stands', async () => {
    const dir = await freshWorkspace(TWO_LEVELS)
    const { text } = await check(dir)
    const last = text.split('\n').at(-1)!
    expect(last).toBe('All 2 things to look at can be fixed with no shape moved: apply_ops [{ "op": "fix", "everywhere": true }]')
    // It only said so: the drawing is as it was.
    expect((await check(dir)).text).toBe(text)
    const ops = JSON.parse(last.slice(last.indexOf('['))) as Raw[]
    expect((await byMcp(dir, { tool: 'apply_ops', args: { ops } })).ok).toBe(true)
    expect((await check(dir)).text).toMatch(/^Nothing to fix: [^]*nothing to fix$/)
  })

  it('names the one diagram that was asked for', async () => {
    const dir = await freshWorkspace(TWO_LEVELS)
    expect((await check(dir, { diagram: 'g1' })).text.split('\n').at(-1)).toBe('The one thing to look at can be fixed with no shape moved: apply_ops [{ "op": "fix", "diagram": "g1" }]')
  })

  it('the API gives each finding its cures, and leaves them out where they are not asked for', async () => {
    const dir = await freshWorkspace(TWO_LEVELS)
    const { body } = await byApi(dir, { method: 'GET', route: '/check' })
    expect(body).toMatchObject({ fixable: 2, findings: [{ cures: [{ sure: true }] }, { cures: [{ sure: true }] }] })
    const bare = (await byApi(dir, { method: 'GET', route: '/check?cures=false' })).body
    expect(bare).not.toHaveProperty('fixable')
    expect(bare.findings.map((finding: Raw) => Object.keys(finding).includes('cures'))).toEqual([false, false])
    expect(bare.text).toBe(body.text)
  })
})

/** A store packed with sacks, and among them a connector with so many words that no place is free for them. */
const PLACES = [-3, -2, -1, 0, 1, 2, 3]
const PACKED = [
  ...PLACES.flatMap((x) => PLACES.map((z) => ({ op: 'addShape', id: `s${x + 3}${z + 3}`, kind: 'roundedBox', label: 'rye', position: { x: x * 140, z: 3000 + z * 100 }, size: { width: 120, depth: 80 } }))),
  { op: 'connect', id: 'flour', from: 's23', to: 's33', label: 'carries the flour until the dough has risen twice '.repeat(9).trim() },
]

describe('an operation that is too long for its sentence', () => {
  it('is in the JSON answer, and the tool, which answers in words, says how to write it', async () => {
    const dir = await freshWorkspace(PACKED)
    const { body } = await byApi(dir, { method: 'GET', route: '/check' })
    expect(body.findings[0].message).toMatch(/ alone: the operation is in its "cures"\.$/)
    expect(body.findings[0].cures[0].operations).toMatchObject([{ op: 'updateConnector', connector: 'flour', label: '' }])
    const said = 'keep the words on its card alone: in updateConnector send "label": "" and add the words to its "explanation"'
    for (const args of [{}, { id: undefined, ids: [DIAGRAM] }]) {
      const { text } = await check(dir, args)
      expect(text).toContain(said)
      expect(text).not.toMatch(/"cures"|JSON/)
    }
  })
})
