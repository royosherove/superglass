import { describe, expect, it } from 'vitest'
import { runScenario } from './factory'
import { describeFactory, factoryProblems } from './factoryText'
import { applyOps, createFromOps } from './ops'
import { describeDocument } from './outline'
import { describeChanges } from './diff'

/** A bicycle shop drawn to be explained: an agent, a queue and steps that nobody starts and that end nowhere. */
const SHOP = createFromOps('Bicycle shop', [
  { op: 'addShape', id: 'desk', label: 'Desk', concept: 'agent' },
  { op: 'addShape', id: 'bench', label: 'Bench', concept: 'agent' },
  { op: 'addShape', id: 'shelf', label: 'Shelf', concept: 'queue' },
  { op: 'addShape', id: 'till', label: 'Till', concept: 'step' },
  { op: 'addShape', id: 'rack', label: 'Rack', concept: 'queue' },
  { op: 'addShape', id: 'wash', label: 'Wash', concept: 'step' },
  { op: 'connect', id: 'mend', from: 'desk', to: 'bench' },
  { op: 'connect', id: 'pay', from: 'shelf', to: 'till' },
  { op: 'connect', id: 'dry', from: 'rack', to: 'wash' },
  { op: 'setScenario', scenario: 'One wheel', steps: [{ hop: 'mend', say: 'The wheel goes to the bench.' }] },
]).doc
const EXPLAINS = { op: 'setSettings', explains: true }
const OFFER = 'If it only explains and nobody runs it, say so once: { "op": "setSettings", "explains": true }. A story still plays.'

describe('a drawing that only explains, said once for the whole drawing', () => {
  it('lists findings about running it and offers the setting once', () => {
    expect(factoryProblems(SHOP).length).toBeGreaterThanOrEqual(3)
    expect(describeFactory(SHOP).split(OFFER)).toHaveLength(2)
  })

  it('lists none and asks for none once it is set, though it holds agents and a queue', () => {
    const { doc, results } = applyOps(SHOP, [EXPLAINS])
    expect(results[0].say).toBe('From now on this drawing explains and does not run: no finding about running it is listed. A story still plays, and a run that is asked for is answered.')
    expect(factoryProblems(doc)).toEqual([])
    const text = describeFactory(doc)
    expect(text).toContain('This drawing explains and does not run')
    expect(text).not.toContain(OFFER)
    expect(text).not.toContain('intended')
    expect(describeDocument(doc)).toContain('explains and does not run')
    expect(describeChanges(SHOP, doc)).toEqual(['the drawing now only explains and does not run'])
    expect(describeChanges(doc, SHOP)).toEqual(['the drawing no longer says that it only explains'])
    // A shape that is added later is no reason to list them again.
    expect(factoryProblems(applyOps(doc, [{ op: 'addShape', label: 'Paint box', concept: 'agent' }]).doc)).toEqual([])
  })

  it('still plays its story, and still says what a story cannot do', () => {
    const { doc } = applyOps(SHOP, [EXPLAINS])
    const told = (from: typeof doc) => runScenario(from, { scenario: 'One wheel', part: 'lead' })
    expect(JSON.stringify(told(doc))).toContain('Bench')
    const { warnings } = applyOps(doc, [{ op: 'setScenario', scenario: 'Jump', steps: [{ hop: 'mend' }, { hop: 'pay' }] }])
    expect(warnings[0]).toContain('Step 2 cannot happen')
  })

  it('is taken off by false, and the drawing is what it was', () => {
    const { doc } = applyOps(applyOps(SHOP, [EXPLAINS]).doc, [{ op: 'setSettings', explains: false }])
    expect(doc.settings).toEqual(SHOP.settings)
    const codes = (of: typeof doc) => factoryProblems(of).map(({ code, say }) => [code, say])
    expect(codes(doc)).toEqual(codes(SHOP))
  })
})
