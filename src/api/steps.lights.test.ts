import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ArchDocument, ScenarioStep, StepLight } from '../model/types'
import { FACTORY_LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { describeScenario, scenarioOutline } from './factoryText'
import { applyOps, createFromOps } from './ops'
import { LIGHTS_BESIDE } from './stepWords'

/*
 * The lights of a step of a story and `setScenario`: an operation names the shapes and connectors that take part
 * in a step beside the work, a step that holds them keeps them through `setStep` and is told so, a step that
 * holds none is answered as a step always was, and the text of a story says them back by their ids. On the
 * ticket line of the agent skill (six steps, st1 to st6; shapes n1 to n5, connectors e1 to e6).
 */

const example = (file: string): unknown[] & Record<string, unknown> => JSON.parse(readFileSync(new URL(`../../skills/superglass/examples/${file}`, import.meta.url), 'utf8'))
const NAME = 'Ticket to merged pull request'
const ticketLine = (): ArchDocument => structuredClone(applyOps(createFromOps('Ticket line', example('ticket-line.ops.json')).doc, [{ ...example('ticket-line.scenario.json'), op: 'setScenario', scenario: NAME }]).doc)
const steps = (doc: ArchDocument): ScenarioStep[] => (doc.factory?.scenarios.find((scenario) => scenario.name === NAME)?.steps ?? []) as ScenarioStep[]
const told = (doc: ArchDocument): string => {
  const scenario = doc.factory?.scenarios.find((one) => one.name === NAME)
  return scenario ? describeScenario(doc, scenario) : ''
}

/** The ticket line whose third step holds a light of each kind, as a file brings them. */
function withLights(): { doc: ArchDocument; lights: StepLight[] } {
  const doc = ticketLine()
  const lights: StepLight[] = [{ node: 'n4' }, { edge: 'e5' }]
  steps(doc)[2].lights = lights
  return { doc, lights }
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
/** What "setStep" on the third step is refused with for these lights. */
const refused = (lights: unknown): string => refusal(ticketLine(), { setStep: { step: 'st3', lights } })

const FORM =
  'an object that names ONE thing: a shape under "node" (its id or what is written on it), or a connector under "connector" (its id, its label, "A -> B" or { "from": …, "to": … }) or under "edge" (its id), like { "node": "Controller" } or { "connector": "Controller -> Account A" }'

describe('setScenario and the lights of a step', () => {
  it('the ticket line is the drawing that these rows name', () => {
    const doc = ticketLine()
    expect(Object.values(doc.nodes).map((node) => `${node.id} ${node.label}`)).toEqual(['n1 Ticket', 'n2 Coding agent', 'n3 CI', 'n4 Reviewer', 'n5 Merged'])
    expect(Object.values(doc.edges).map((edge) => `${edge.id} ${edge.source.nodeId}-${edge.target.nodeId} ${edge.label}`)).toEqual(['e1 n1-n2 ', 'e2 n2-n3 ', 'e3 n3-n4 green', 'e4 n3-n2 red', 'e5 n4-n5 approved', 'e6 n4-n2 changes'])
  })

  it('takes "lights" in "steps", "addStep" and "setStep" alike, where it refused it as a field that is not known', () => {
    const lights = [{ node: 'n4' }, { edge: 'e5' }]
    const whole = said(ticketLine(), { steps: [{ hop: 'Ticket -> Coding agent', say: 'One.', lights }] })
    expect(steps(whole.doc)[0].lights).toEqual(lights)
    const added = said(ticketLine(), { addStep: { say: 'Meanwhile the reviewer reads.', lights } })
    expect(steps(added.doc).at(-1)?.lights).toEqual(lights)
    const set = said(ticketLine(), { setStep: { step: 'st3', lights } })
    expect(steps(set.doc)[2].lights).toEqual(lights)
    expect(set.say).toContain('Step 3 (st3) has its lights as given.')
  })

  it('finds a shape by its id or by what is written on it, and a connector by its id, its label, "A -> B", its two ends or under "edge", and lays each by its id', () => {
    const { doc } = said(ticketLine(), {
      setStep: { step: 'st3', lights: [{ node: 'Reviewer' }, { node: 'n5' }, { connector: 'e1' }, { connector: 'green' }, { connector: 'Reviewer -> Merged' }, { connector: { from: 'CI', to: 'Coding agent' } }, { edge: 'e6' }] },
    })
    expect(steps(doc)[2].lights).toEqual([{ node: 'n4' }, { node: 'n5' }, { edge: 'e1' }, { edge: 'e3' }, { edge: 'e5' }, { edge: 'e4' }, { edge: 'e6' }])
  })

  it('lays what a file keeps: the lights given through the door are written, read again with no repair, and are the same', () => {
    const { doc } = said(ticketLine(), { setStep: { step: 'st3', lights: [{ node: 'Reviewer' }, { connector: 'Reviewer -> Merged' }] } })
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(steps(read.doc)[2].lights).toEqual([{ node: 'n4' }, { edge: 'e5' }])
    expect(Object.keys(steps(read.doc)[2]).slice(-1)).toEqual(['lights'])
  })

  it('lays the same thing once however often and however it is named; an empty list and null lay none', () => {
    const { doc } = said(ticketLine(), { setStep: { step: 'st3', lights: [{ node: 'Reviewer' }, { node: 'n4' }, { connector: 'approved' }, { edge: 'e5' }, { connector: 'Reviewer -> Merged' }] } })
    expect(steps(doc)[2].lights).toEqual([{ node: 'n4' }, { edge: 'e5' }])
    for (const lights of [[], null]) {
      expect(Object.hasOwn(steps(said(ticketLine(), { steps: [{ hop: 'Ticket -> Coding agent', say: 'One.', lights }] }).doc)[0], 'lights')).toBe(false)
      expect(Object.hasOwn(steps(said(ticketLine(), { addStep: { say: 'Last.', lights } }).doc).at(-1) ?? {}, 'lights')).toBe(false)
    }
  })

  it('keeps a light of the connector that the same step travels', () => {
    const { doc } = said(ticketLine(), { steps: [{ hop: 'Ticket -> Coding agent', say: 'One.', lights: [{ connector: 'Ticket -> Coding agent' }] }] })
    expect(steps(doc)[0]).toMatchObject({ hops: [{ edge: 'e1' }], lights: [{ edge: 'e1' }] })
  })

  it('setStep keeps the lights of a step that it is not given, and names them among what is unchanged', () => {
    const { doc: before, lights } = withLights()
    const { doc, say } = said(before, { setStep: { step: 'st3', say: 'CI fails on a flaky test.' } })
    expect(steps(doc)[2].lights).toEqual(lights)
    expect(say).toContain('Step 3 (st3) now says: “CI fails on a flaky test.”. Its connectors, title, shape pointed at, notes, camera, shown shapes and lights are unchanged.')
  })

  it('answers a step that holds no lights without a word of them', () => {
    const { doc, say } = said(ticketLine(), { setStep: { step: 'st3', say: 'CI fails on a flaky test.' } })
    expect(Object.hasOwn(steps(doc)[2], 'lights')).toBe(false)
    expect(say).toContain('Step 3 (st3) now says: “CI fails on a flaky test.”. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged.')
    expect(say).not.toContain('lights')
  })

  it('setStep takes the lights of a step off for null and for an empty list, and says that the step names none now', () => {
    for (const lights of [null, []]) {
      const { doc, say } = said(withLights().doc, { setStep: { step: 'st3', lights } })
      expect(Object.hasOwn(steps(doc)[2], 'lights')).toBe(false)
      expect(say).toContain('Step 3 (st3) names no lights now. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged.')
    }
    expect(said(withLights().doc, { setStep: { step: 'st3', title: 'CI', lights: null } }).say).toContain('Step 3 (st3) has its title as given and names no lights now.')
  })

  it('setStep that takes the lights off a step that held none says that nothing of it changed', () => {
    const { say } = said(ticketLine(), { setStep: { step: 'st3', lights: null } })
    expect(say).toContain('Step 3 (st3) is as it was: the fields given change nothing of it.')
    expect(say).not.toContain('lights')
  })

  it('"steps" given whole lay the lights that they bring and no others', () => {
    const { doc: before } = withLights()
    const sent = JSON.parse(JSON.stringify(steps(before))) as Array<Record<string, unknown>>
    expect(steps(said(before, { steps: sent }).doc)[2].lights).toEqual([{ node: 'n4' }, { edge: 'e5' }])
    delete sent[2].lights
    expect(Object.hasOwn(steps(said(before, { steps: sent }).doc)[2], 'lights')).toBe(false)
  })

  it('refuses what is no list, a bare text, and an entry that names nothing or more than one thing, each with the form', () => {
    expect(refused('Reviewer')).toContain('"setStep.lights" must be a list of the shapes and connectors that take part in this step beside the work, like [{ "node": "Controller" }, { "connector": "Controller -> Account A" }], not "Reviewer".')
    expect(refused(['Reviewer'])).toContain(`"setStep.lights[0]" must be ${FORM}, not "Reviewer".`)
    expect(refused([{ node: 'n4' }, {}])).toContain(`"setStep.lights[1]" names nothing: it must be ${FORM}.`)
    expect(refused([{ node: 'Reviewer', connector: 'approved' }])).toContain(`"setStep.lights[0]" names "node" and "connector" at once: it must be ${FORM}.`)
    expect(refused([{ connector: 'approved', edge: 'e5' }])).toContain('"setStep.lights[0]" names "connector" and "edge" at once')
    expect(refused([{ connector: 7 }])).toContain('"setStep.lights[0].connector" must be a connector\'s id, its label, "A -> B" or { "from": …, "to": … }, not 7.')
  })

  it('refuses a shape or a connector that is not there with what is there, and what a hop reads beside its connector as a field that is not known', () => {
    expect(refused([{ node: 'Auditor' }])).toMatch(/^.*"setStep\.lights\[0\]\.node" "Auditor" .*Ticket.*$/s)
    expect(refused([{ connector: 'rejected' }])).toMatch(/"setStep\.lights\[0\]\.connector" "rejected" is not the id or the label of a connector/)
    expect(refused([{ edge: 'e9' }])).toMatch(/"setStep\.lights\[0\]\.edge" "e9" is not the id or the label of a connector/)
    expect(refused([{ node: 'n4', diagram: 'g9' }])).toContain('g9')
    for (const key of ['back', 'label', 'color']) expect(refused([{ connector: 'approved', [key]: true }]), key).toMatch(new RegExp(`"setStep\\.lights\\[0\\]\\.${key}"`))
    expect(refused([{ connector: { from: 'Reviewer', to: 'Merged', back: true } }])).toMatch(/"setStep\.lights\[0\]\.connector\.back"/)
  })

  it('names the field in the refusal of a connector written by two shapes that no connector joins, or that two join', () => {
    const unjoined = '"setStep.lights[0].connector": no connector goes from "Ticket" (n1) to "Merged" (n5). Connectors that leave "Ticket" (n1): '
    expect(refused([{ connector: 'Ticket -> Merged' }])).toContain(unjoined)
    expect(refused([{ connector: { from: 'Ticket', to: 'Merged' } }])).toContain(unjoined)
    const twice = applyOps(ticketLine(), [{ op: 'connect', from: 'Reviewer', to: 'Merged' }]).doc
    expect(refusal(twice, { setStep: { step: 'st3', lights: [{ connector: 'Reviewer -> Merged' }] } })).toContain('"setStep.lights[0].connector": 2 connectors go from "Reviewer" (n4) to "Merged" (n5) (')
  })

  it('refuses more than 200 entries with the count, and writes nothing', () => {
    const doc = ticketLine()
    const before = serializeDocument(doc)
    expect(refusal(doc, { setStep: { step: 'st3', lights: Array.from({ length: FACTORY_LIMITS.lights + 1 }, () => ({ node: 'n4' })) } })).toContain('"setStep.lights" holds 201 entries; a step takes 200 at most.')
    expect(serializeDocument(doc)).toBe(before)
    expect(steps(said(doc, { setStep: { step: 'st3', lights: Array.from({ length: FACTORY_LIMITS.lights }, () => ({ node: 'n4' })) } }).doc)[2].lights).toEqual([{ node: 'n4' }])
  })

  it('says what was sent cut and cleaned: a name of 100,000 letters and one with a mark of a terminal', () => {
    const escape = String.fromCodePoint(0x1b)
    for (const name of ['x'.repeat(100_000), `${escape}[31mred`]) {
      for (const lights of [[{ node: name }], [{ connector: name }], [{ edge: name }], [name], [{ node: 'n4', [name.slice(0, 40)]: 1 }]]) {
        const sentence = refused(lights)
        expect(sentence).not.toBe('NOT REFUSED')
        expect(sentence.length).toBeLessThan(2_000)
        expect(sentence).not.toContain(escape)
      }
    }
  })

  it('refuses steps that would bring the lights of a document past what its file can hold, with the count', { timeout: 120_000 }, () => {
    const doc = ticketLine()
    const pairs = Object.keys(doc.nodes).flatMap((node) => Object.keys(doc.edges).flatMap((edge) => [{ node }, { edge }]))
    expect(new Set(pairs.map((one) => JSON.stringify(one))).size).toBe(11)
    const scenarios = Math.ceil((FACTORY_LIMITS.lightsInAll + 1) / (FACTORY_LIMITS.steps * 11))
    let now = doc
    let last = ''
    for (let index = 0; index < scenarios && last === ''; index++) {
      const fields = { op: 'setScenario', scenario: `Lit ${index}`, steps: Array.from({ length: FACTORY_LIMITS.steps }, () => ({ say: 'Told.', lights: [...new Set(pairs.map((one) => JSON.stringify(one)))].map((one) => JSON.parse(one) as unknown) })) }
      try {
        now = applyOps(now, [fields]).doc
      } catch (error) {
        last = (error as Error).message
      }
    }
    expect(last).toMatch(/^.*"steps" would bring the scenarios of this document to 20[0-9],[0-9]{3} entries of "lights" in all \(4,400 of them in .*\); a document holds 200,000 at most, or its file could not be opened again\. Name fewer under "lights", or remove a scenario first \(\{ "op": "removeScenario", "scenario": … \}\)\.$/s)
    expect(parseDocument(serializeDocument(now)).warnings).toEqual([])
  })
})

describe('the text of a story that holds lights', () => {
  it('says under a step the shapes by their ids and then each connector with the word before it, after "looks:" and before "notes:"', () => {
    const { doc } = said(ticketLine(), { setStep: { step: 'st3', shows: ['Reviewer'], looks: [{ node: 'CI', label: 'CI: red' }], lights: [{ connector: 'approved' }, { node: 'Reviewer' }, { node: 'Merged' }], notes: 'Say why.' } })
    expect(told(doc)).toContain('    shows: n4; looks: n3; lights: n4, n5, connector e5; notes: "Say why."\n')
  })

  it('marks one that is not in the diagram and one in a diagram inside, as it marks a shape that a step brings', () => {
    const { doc } = withLights()
    steps(doc)[2].lights = [{ node: 'n9' }, { node: 'n4', diagram: 'g1' }, { edge: 'e9' }, { edge: 'e5', diagram: 'g1' }, { edge: 'e5' }]
    expect(told(doc)).toContain('lights: n9 (not in the diagram), n4 (not in the diagram) in g1, connector e9 (not in the diagram), connector e5 (not in the diagram) in g1, connector e5')
  })

  it('says twelve at the most and then how many more, and nothing of what is no list or no reference', () => {
    const { doc } = withLights()
    steps(doc)[2].lights = Array.from({ length: 200 }, (_, index) => ({ edge: `e${index + 1}` }))
    expect(told(doc)).toMatch(/lights: connector e1, .*connector e12 \(not in the diagram\) and 188 more/)
    for (const held of ['n4', 7, {}, [7, 'n4', null, {}, { node: 7 }, { edge: {} }, { node: 'n4', diagram: 7 }]]) {
      Object.assign(steps(doc)[2], { lights: held })
      expect(told(doc), JSON.stringify(held)).not.toContain('lights:')
    }
  })

  it('says no label, no name and no text of a person there', () => {
    const { doc } = said(ticketLine(), { setStep: { step: 'st3', lights: [{ connector: 'approved' }, { node: 'Reviewer' }] } })
    const line = told(doc).split('\n').find((one) => one.includes('lights:')) ?? ''
    expect(line.trim()).toBe('lights: n4, connector e5')
  })

  it('says once under the steps of a story that has a light what the field says, and not under one that has none', () => {
    const { doc } = withLights()
    steps(doc)[4].lights = [{ node: 'n1' }]
    expect(told(doc).split(LIGHTS_BESIDE)).toHaveLength(2)
    expect(scenarioOutline(doc).join('\n').split(LIGHTS_BESIDE)).toHaveLength(2)
    expect(told(ticketLine())).not.toContain('lights')
    expect(scenarioOutline(ticketLine()).join('\n')).not.toContain('lights')
  })

  it('the sentence names the field and says what is seen of it in Story, and the page for a caller says it to the letter, once', () => {
    expect(LIGHTS_BESIDE).toContain('"lights"')
    expect(LIGHTS_BESIDE).toMatch(/lit in Story at that step/)
    expect(LIGHTS_BESIDE).toMatch(/moves no work and changes no run\.$/)
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page.split(LIGHTS_BESIDE.replace('"lights"', '`lights`'))).toHaveLength(2)
  })
})
