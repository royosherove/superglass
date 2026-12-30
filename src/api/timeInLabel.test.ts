import { describe, expect, it } from 'vitest'
import { runScenario } from './factory'
import { applyOps, createFromOps } from './ops'
import { timeInLabel } from './timeInLabel'

const shop = (label: string, factory?: { takes: number }) =>
  createFromOps('Bicycle shop', [
    { op: 'addShape', id: 'rider', label: 'Rider', concept: 'user', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'bench', label: 'Work bench', concept: 'service', position: { x: 320, z: 0 }, ...(factory && { factory }) },
    { op: 'connect', id: 'card', from: 'rider', to: 'bench', label },
    { op: 'setScenario', scenario: 'A bike comes in', steps: [{ hop: 'card', say: 'A bike comes in.' }] },
  ]).doc

const linesOf = (text: string): string[] => text.split('\n').filter((line) => line.startsWith('A time in a label'))

describe('a time in a label', () => {
  it.each([
    ['job card, 5 min', 300],
    ['30s', 30],
    ['every 1.5 hours', 5400],
    ['2 days to dry', 172_800],
    ['24h', 86_400],
  ])('is found in %s', (label, seconds) => {
    expect(timeInLabel(label)).toBe(seconds)
  })

  it.each(['job card', '5 m of chain', '3 d printers', '1990s', '5 min/km', '$5 hours', 'v2.5 min', 'section 4', '0 min', `${'x'.repeat(200)} 5 min`])('is not found in %s', (label) => {
    expect(timeInLabel(label)).toBeNull()
  })
})

describe('the text of a run', () => {
  it('says once that a time in a label is not read, with the operation of the field that is', () => {
    const doc = shop('job card, 5 min')
    expect(linesOf(runScenario(doc).text)).toEqual(['A time in a label is not read: "job card, 5 min". A run reads "takes" of a shape, in seconds: { "op": "updateShape", "shape": "bench", "factory": { "takes": 300 } }'])
    const cured = applyOps(doc, [{ op: 'updateShape', shape: 'bench', factory: { takes: 300 } }]).doc
    expect(linesOf(runScenario(cured).text)).toEqual([])
  })

  it('says nothing where no label holds a time', () => {
    expect(linesOf(runScenario(shop('job card')).text)).toEqual([])
  })
})
