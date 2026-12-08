import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { factoryReport } from './factory'
import { describeFactory, describeScenario } from './factoryText'
import { applyOps } from './ops'

/**
 * The ONE line for an agent under the fixes of a step that is a call and nothing else (the owner's sixty-ninth
 * message, item 1): the fixes as operations. A fix is named only where it clears the finding, so each
 * operation the line gives is sent here AS WRITTEN and the finding is gone.
 */
const steps = (last: 'call' | 'onward') => [{ hop: 'Asker -> Wrapped' }, { hop: 'Wrapped -> Helper' }, ...(last === 'onward' ? [{ hop: 'Wrapped -> After' }] : [])]
const drawn = (last: 'call' | 'onward') =>
  applyOps(createDocument('A call alone'), [
    { op: 'addShape', kind: 'roundedBox', label: 'Asker', position: { x: 0, z: 0 }, factory: { role: 'source' } },
    { op: 'addShape', kind: 'roundedBox', label: 'Wrapped', position: { x: 300, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'Helper', position: { x: 600, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'After', position: { x: 300, z: 300 } },
    { op: 'connect', from: 'Asker', to: 'Wrapped' },
    { op: 'connect', from: 'Wrapped', to: 'Helper', label: 'asks', factory: { role: 'call' } },
    { op: 'connect', from: 'Wrapped', to: 'After' },
    { op: 'createSubDiagram', shape: 'Wrapped', name: 'Inside Wrapped' },
    { op: 'addShape', diagram: 'Inside Wrapped', kind: 'roundedBox', label: 'In one', position: { x: 0, z: 0 } },
    { op: 'setScenario', scenario: 'A call alone', starts: ['Asker'], steps: steps(last) },
  ]).doc

describe('a call alone\'s fixes as operations', () => {
  for (const last of ['call', 'onward'] as const) {
    it(`each operation of the line, sent as written, clears the finding (the call ${last === 'call' ? 'is the last step' : 'has a step after it'})`, () => {
      const doc = drawn(last)
      const finding = factoryReport(doc).problems.find((problem) => problem.code === 'stepCannotHappen')!
      expect(finding.fixes).toEqual(['Make it a caption at Wrapped', last === 'call' ? 'Join it to the step before' : 'Join it to the next step', 'Remove the step'])
      const line = /^As operations, each in (\{ "op": "setScenario", "scenario": "[^"]+"), … \}: (.*)\. Joined, the story goes on; the call itself is not drawn\.$/.exec(finding.ops ?? '')
      expect(line, finding.ops).not.toBeNull()
      const fixes = line![2].split(' · ')
      expect(fixes).toHaveLength(finding.fixes.length)
      for (const fix of fixes) {
        const ops = fix.split(' then ').map((fields) => JSON.parse(`${line![1]}, ${fields} }`) as unknown)
        const after = applyOps(doc, ops).doc
        expect(factoryReport(after).problems.filter((problem) => problem.code === 'stepCannotHappen'), fix).toEqual([])
      }
    })
  }

  it('the line stands under the fixes in the factory\'s text and in the scenario\'s, and under no other finding', () => {
    const doc = drawn('call')
    const line = factoryReport(doc).problems.find((problem) => problem.ops !== undefined)!.ops!
    expect(describeFactory(doc)).toContain(`\n     Fixes: "Make it a caption at Wrapped" · "Join it to the step before" · "Remove the step"\n     ${line}\n`)
    expect(describeScenario(doc, doc.factory!.scenarios[0])).toContain(`\n      ${line}\n`)
    expect(factoryReport(doc).problems.filter((problem) => problem.ops !== undefined)).toHaveLength(1)
    expect(describeFactory(doc).match(/As operations/g)).toHaveLength(1)
  })
})
