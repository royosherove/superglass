import { describe, expect, it } from 'vitest'
import { checkReport } from '../src/api/check'
import { checkSteps, NOT_REACHED, TOO_LARGE } from '../src/api/checkBound'
import { createFromOps } from '../src/api/ops'
import { pictureLines } from './server'

/** What the picture tool says of the check under a picture, where the check of the whole drawing stopped at its bound. */
describe('the words under a picture after a check that stopped at its bound', () => {
  const { doc: document } = createFromOps('Two', [
    { op: 'addShape', kind: 'roundedBox', label: 'Front', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'Back', position: { x: 400, z: 0 } },
    { op: 'createSubDiagram', shape: 'Front', name: 'Inside Front' },
    { op: 'addShape', diagram: 'g1', kind: 'roundedBox', label: 'F one', position: { x: 0, z: 0 } },
  ])
  const NOTHING_WRONG = 'The check finds nothing wrong with how it is drawn.'
  const linesOf = (diagram: string | undefined, bound?: number): string[] =>
    pictureLines('Two', { view: '2d', ...(diagram === undefined ? {} : { diagram }) }, { width: 1600, height: 1000 }, false, { labelMode: 'billboard' }, checkReport(document, {}, checkSteps(bound)), { document })

  it('says of a diagram that the check did not reach, asked by its id or its name, that it was not reached and how to check it alone', () => {
    const lines = linesOf('g1', 0)
    expect(lines).toContain(`${NOT_REACHED} check_diagram with "diagram": "g1" checks it alone.`)
    expect(lines).not.toContain(NOTHING_WRONG)
    expect(linesOf('Inside Front', 0)).toEqual(lines)
  })

  it('says the finding of the bound first under a picture of the diagram where the check stopped', () => {
    expect(linesOf(undefined, 0)).toContainEqual(expect.stringContaining(`The check finds:\n- ${TOO_LARGE} `))
  })

  it('says that the check finds nothing wrong of a diagram that it reached and found in order', () => {
    expect(linesOf('g1')).toContain(NOTHING_WRONG)
    expect(linesOf('g1').join('\n')).not.toContain(NOT_REACHED)
  })
})
