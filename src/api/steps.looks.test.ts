import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ArchDocument, ScenarioStep, StepLook } from '../model/types'
import { applyOps, createFromOps } from './ops'

/*
 * The looks of a step of a story and `setScenario`: no operation gives them, a step that holds them keeps them
 * through `setStep` and is told so, and a step that holds none is answered as a step always was. On the ticket
 * line of the agent skill (six steps, st1 to st6).
 */

const example = (file: string): unknown[] & Record<string, unknown> => JSON.parse(readFileSync(new URL(`../../skills/superglass/examples/${file}`, import.meta.url), 'utf8'))
const NAME = 'Ticket to merged pull request'
const ticketLine = (): ArchDocument => structuredClone(applyOps(createFromOps('Ticket line', example('ticket-line.ops.json')).doc, [{ ...example('ticket-line.scenario.json'), op: 'setScenario', scenario: NAME }]).doc)
const steps = (doc: ArchDocument): ScenarioStep[] => (doc.factory?.scenarios.find((scenario) => scenario.name === NAME)?.steps ?? []) as ScenarioStep[]

/** The ticket line whose third step holds looks, as a file brings them. */
function withLooks(): { doc: ArchDocument; looks: StepLook[] } {
  const doc = ticketLine()
  const node = Object.keys(doc.nodes)[2]
  const looks: StepLook[] = [{ node, label: 'CI: red', style: { fill: '#8a8f98' } }, { node, asDrawn: true }]
  steps(doc)[2].looks = looks
  return { doc, looks }
}

const said = (doc: ArchDocument, fields: Record<string, unknown>): { doc: ArchDocument; say: string } => {
  const applied = applyOps(doc, [{ op: 'setScenario', scenario: NAME, ...fields }])
  return { doc: applied.doc, say: applied.results[0].say ?? '' }
}
const refusal = (doc: ArchDocument, fields: Record<string, unknown>): string => {
  try {
    applyOps(doc, [{ op: 'setScenario', scenario: NAME, ...fields }])
  } catch (error) {
    return (error as Error).message
  }
  return 'NOT REFUSED'
}

describe('setScenario and the looks of a step', () => {
  it('setStep keeps the looks of a step that it is not given, and names them among what is unchanged', () => {
    const { doc: before, looks } = withLooks()
    const { doc, say } = said(before, { setStep: { step: 'st3', say: 'CI fails on a flaky test.' } })
    expect(steps(doc)[2].looks).toEqual(looks)
    expect(say).toContain('Step 3 (st3) now says: “CI fails on a flaky test.”. Its connectors, title, shape pointed at, notes, camera, shown shapes and looks of shapes are unchanged.')
  })

  it('answers a step that holds no looks without a word of them', () => {
    const { doc, say } = said(ticketLine(), { setStep: { step: 'st3', say: 'CI fails on a flaky test.' } })
    expect(Object.hasOwn(steps(doc)[2], 'looks')).toBe(false)
    expect(say).toContain('Step 3 (st3) now says: “CI fails on a flaky test.”. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged.')
    expect(say).not.toContain('looks')
  })

  it('refuses "looks" in "steps", "addStep" and "setStep" as it refuses every field that is not known, with the same list of fields', () => {
    const { doc, looks } = withLooks()
    const fieldsHere = (message: string): string => message.slice(message.indexOf('Fields here:'))
    const ways: Array<[field: string, give: (key: string) => Record<string, unknown>]> = [
      ['steps[0].', (key) => ({ steps: [{ say: 'The ticket is picked up.', [key]: looks }] })],
      ['addStep.', (key) => ({ addStep: { say: 'The ticket is picked up.', [key]: looks } })],
      ['setStep.', (key) => ({ setStep: { step: 'st3', [key]: looks } })],
    ]
    for (const [field, give] of ways) {
      const message = refusal(doc, give('looks'))
      expect(message).toContain(`unknown field "${field}looks".`)
      expect(fieldsHere(message)).toBe(fieldsHere(refusal(doc, give('zzzzzzzzzz'))))
      expect(fieldsHere(message)).toContain('"shows"')
      expect(fieldsHere(message)).not.toContain('"looks"')
    }
  })
})
