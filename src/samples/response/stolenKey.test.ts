import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { adviseFactory } from '../../factory/advice'
import { readFactory } from '../../factory/engine'
import type { ArchDocument, NodeItem } from '../../model/types'
import { groupsOf } from '../../model/group'
import { INCIDENT, STRIDE, STRIDE_MARK, kindsSaid } from '../../threats/stride'
import { threatModelTold } from '../../threats/told'
import { SAMPLES } from '../index'
import { drawingProblems, factoryProblems } from '../standards'
import { themesUnderTest } from '../testThemes'
import { ROLES, SOURCE, stolenAccessKey } from './stolenKey'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => stolenAccessKey(theme)

const on = (drawing: ArchDocument, layer: string): NodeItem[] => {
  const id = drawing.layers.find(({ name }) => name === layer)?.id
  return Object.values(drawing.nodes).filter((node) => node.layerId === id)
}
const labels = (shapes: readonly NodeItem[]): string[] => shapes.map((shape) => shape.label)
const STEPS = ['human-step', 'incident-action', 'decision']
const steps = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => STEPS.includes(node.concept ?? ''))
const ofKind = (drawing: ArchDocument, concept: string): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.concept === concept)

/** The shapes that the connectors leaving a shape lead to. */
const waysOut = (drawing: ArchDocument, id: string): NodeItem[] => Object.values(drawing.edges).filter((edge) => edge.source.nodeId === id).map((edge) => drawing.nodes[edge.target.nodeId])

/** The words of a shape's explanation, as one string. */
const said = (drawing: ArchDocument, shape: NodeItem): string => (drawing.explanations?.[shape.explainedBy ?? '']?.blocks ?? []).flatMap((block) => ('runs' in block ? block.runs.map((run) => run.text) : [])).join(' ')

/** Every word that a person can read on the drawing: names, the words on lines, explanations, the story and its notes. */
function words(drawing: ArchDocument): string[] {
  const told = (drawing.factory?.scenarios ?? []).flatMap((scenario) => [scenario.name, scenario.about, ...scenario.starts.map((start) => start.label ?? ''), ...scenario.steps.flatMap((step) => [step.title ?? '', step.say, step.notes ?? ''])])
  const explained = Object.values(drawing.explanations ?? {}).flatMap((explanation) => explanation.blocks.flatMap((block) => ('runs' in block ? block.runs.map((run) => run.text) : [])))
  const facts = Object.values(drawing.nodes).flatMap((node) => Object.values(node.factory?.facts ?? {}))
  return [drawing.name, ...drawing.layers.map((layer) => layer.name), ...Object.values(drawing.nodes).map((node) => node.label), ...Object.values(drawing.edges).map((edge) => edge.label), ...told, ...explained, ...facts]
}

describe('a stolen access key', () => {
  it('stands on three named layers: who above, the response in the middle, what is involved below', () => {
    expect(doc().layers.map((layer) => layer.name)).toEqual(['What is involved', 'The response', 'Who'])
  })

  it('names roles above and never a person: the three that hold the steps', () => {
    expect(labels(on(doc(), 'Who'))).toEqual(Object.values(ROLES))
  })

  it('lays the response as four Response phases in a row, the steps of each one under the other, with the evidence under the steps that contain', () => {
    const drawing = doc()
    const response = on(drawing, 'The response')
    const parts = response.filter((shape) => shape.kind === 'zone')
    expect(parts.map((part) => [part.label, part.concept])).toEqual([['Detect and analyse', 'incident-phase'], ['Contain', 'incident-phase'], ['Eradicate and recover', 'incident-phase'], ['Afterwards', 'incident-phase']])
    expect([...new Set(parts.map((part) => part.position.z))]).toHaveLength(1)
    const held = (part: NodeItem): string[] => labels(response.filter((shape) => shape.kind !== 'zone' && shape.position.x === part.position.x).sort((a, b) => a.position.z - b.position.z))
    expect(parts.map(held)).toEqual([
      ['Triage the alarm', 'Is the key stolen?', 'Call for help'],
      ['Switch the key off', 'Watch for 30 minutes', 'Switched-off key'],
      ['Remove what was added', 'Is the stranger gone?', 'Issue a new key'],
      ['Write the timeline', 'Review without blame'],
    ])
  })

  it('stands the alarm, the incident with its mark and the note before the first phase, from north to south', () => {
    const drawing = doc()
    const response = on(drawing, 'The response')
    const [first] = response.filter((shape) => shape.kind === 'zone')
    const before = response.filter((shape) => shape.kind !== 'zone' && shape.position.x + shape.size.width / 2 < first.position.x - first.size.width / 2).sort((a, b) => a.position.z - b.position.z)
    expect(before.map((shape) => shape.concept ?? shape.kind)).toEqual(['alarm', INCIDENT, STRIDE_MARK, 'note'])
    expect(labels(before.slice(0, 3))).toEqual(['Key seen in public', 'Stolen access key', 'S E'])
  })

  it('says the kinds of threat at the incident and nowhere else: spoofing and elevation of privilege, which have a response', () => {
    const drawing = doc()
    const [incident, ...more] = ofKind(drawing, INCIDENT)
    expect(more).toEqual([])
    expect(kindsSaid(drawing).map((said) => [said.shape, said.kinds.map((kind) => kind.letter).join(' '), said.response])).toEqual([[incident.id, 'S E', true]])
  })

  it('lays one STRIDE mark, in a group with the incident alone, at 80 by 40 with a bold letter, south of the incident where the 3D view does not hide it', () => {
    const drawing = doc()
    const [incident] = ofKind(drawing, INCIDENT)
    const marks = ofKind(drawing, STRIDE_MARK)
    expect(marks).toHaveLength(1)
    const [mark] = marks
    expect(groupsOf(drawing)).toEqual([[incident.id, mark.id]])
    expect([mark.size.width, mark.size.depth, mark.style.bold]).toEqual([80, 40, true])
    expect(mark.position.z - mark.size.depth / 2).toBeGreaterThan(incident.position.z + incident.size.depth / 2)
  })

  it('explains the mark by the everyday sentence of each of its kinds, and says on the note and on the card that the kinds are a reading of our own', () => {
    const drawing = doc()
    const [mark] = ofKind(drawing, STRIDE_MARK)
    const kinds = STRIDE.filter((kind) => ['S', 'E'].includes(kind.letter))
    for (const kind of kinds) expect(said(drawing, mark)).toContain(`${kind.name}: ${kind.means}`)
    const named = kinds.map((kind) => kind.name.toLowerCase()).join(' and ')
    const [note] = Object.values(drawing.nodes).filter((node) => node.kind === 'note')
    expect(note.label).toContain(`${named}, is our own reading`)
    expect(SAMPLES.find((sample) => sample.id === 'stolen-access-key')?.description).toBe(`An incident response playbook for a stolen access key, a case of ${named}: who does what and in which order, to walk step by step as an exercise.`)
  })

  it('makes the three steps that change the system Response actions, which keep who is in charge and work at all hours as the other steps do', () => {
    const drawing = doc()
    const actions = ofKind(drawing, 'incident-action')
    expect(labels(actions)).toEqual(['Switch the key off', 'Remove what was added', 'Issue a new key'])
    expect(actions.map((action) => [action.factory?.facts?.owner, action.factory?.hours])).toEqual([[ROLES.account, 'always'], [ROLES.account, 'always'], [ROLES.application, 'always']])
    expect(labels(ofKind(drawing, 'human-step'))).toEqual(['Triage the alarm', 'Call for help', 'Watch for 30 minutes', 'Write the timeline', 'Review without blame'])
  })

  it('keeps one evidence, explained by what it is and until when it is kept', () => {
    const drawing = doc()
    const evidence = ofKind(drawing, 'incident-evidence')
    expect(labels(evidence)).toEqual(['Switched-off key'])
    expect(said(drawing, evidence[0])).toMatch(/^Kept as proof\b.*\buntil\b/)
  })

  it('has every step and every fork held by a role of the layer above, by the fact owner', () => {
    const drawing = doc()
    expect(steps(drawing)).toHaveLength(10)
    for (const step of steps(drawing)) expect(Object.values(ROLES), step.label).toContain(step.factory?.facts?.owner)
  })

  it('says who is in charge first in the words of every step and fork, and what each role and each part with a word to look up is', () => {
    const drawing = doc()
    for (const step of steps(drawing)) expect(said(drawing, step), step.label).toMatch(new RegExp(`^In charge: the ${step.factory?.facts?.owner?.toLowerCase()}\\. [A-Z]`))
    const unsaid = [...on(drawing, 'Who'), ...on(drawing, 'The response').filter((shape) => ['Contain', 'Eradicate and recover'].includes(shape.label))].filter((shape) => said(drawing, shape) === '')
    expect(labels(unsaid)).toEqual([])
  })

  it('names each way out of a fork on its connector', () => {
    const drawing = doc()
    const ways = (label: string): string[] => {
      const fork = Object.values(drawing.nodes).find((node) => node.label === label)
      return Object.values(drawing.edges).filter((edge) => edge.source.nodeId === fork?.id).map((edge) => `${edge.label || 'on'} to ${drawing.nodes[edge.target.nodeId].label}`)
    }
    expect(ways('Is the key stolen?')).toEqual(['yes to Switch the key off', 'cannot tell to Call for help'])
    expect(ways('Is the stranger gone?')).toEqual(['yes to Issue a new key', 'not yet to Switch the key off'])
    // The way back is taken three times at the most: then the step that it passes sends the work to the same call for help.
    expect(ways('Watch for 30 minutes')).toEqual(['on to Remove what was added', 'still at work to Call for help'])
    expect(ways('Call for help')).toEqual(['stolen to Switch the key off'])
    expect(Object.values(drawing.nodes).filter((node) => node.factory?.laps !== undefined).map((node) => [node.label, node.factory?.laps])).toEqual([['Watch for 30 minutes', 3]])
  })

  it('gives each fork at least two ways out, each to a shape that leads on', () => {
    const drawing = doc()
    const forks = Object.values(drawing.nodes).filter((node) => node.concept === 'decision')
    expect(forks).toHaveLength(2)
    for (const fork of forks) {
      const ways = waysOut(drawing, fork.id)
      expect(ways.length, fork.label).toBeGreaterThanOrEqual(2)
      expect(labels(ways.filter((way) => waysOut(drawing, way.id).length === 0)), fork.label).toEqual([])
    }
  })

  it('ends at the review alone: every other step has a way on, and the words of the review name none', () => {
    const drawing = doc()
    const ends = steps(drawing).filter((step) => waysOut(drawing, step.id).length === 0)
    expect(labels(ends)).toEqual(['Review without blame'])
    expect(said(drawing, ends[0])).not.toMatch(/\b(go(es)? (on|to|back)|call for help)\b/i)
  })

  it('says of two things below that they are planned, and of nothing else a state', () => {
    const drawing = doc()
    expect(labels(on(drawing, 'What is involved'))).toEqual(['Evidence store', 'Audit trail', 'Access key', 'Report job', 'Short-lived access'])
    expect(Object.values(drawing.nodes).filter((node) => node.state !== undefined).map((node) => `${node.label}: ${node.state}`)).toEqual(['Evidence store: planned', 'Short-lived access: planned'])
  })

  it('names its source on the note, by the address of the repository once and the commit, says whose reading it is and to make it yours', () => {
    const [note] = Object.values(doc().nodes).filter((node) => node.kind === 'note')
    for (const part of [SOURCE.playbook, SOURCE.address, `commit ${SOURCE.commit}`, 'in our own words', 'our own reading', 'make it yours']) expect(note.label).toContain(part)
    expect(note.label.split('aws-incident-response-playbooks')).toHaveLength(2)
    expect(SOURCE.commit).toBe('6e2341d')
  })

  it('holds no key, no twelve digits in a row and no resource name of a cloud in any word', () => {
    const all = words(doc())
    expect(all.length).toBeGreaterThan(80)
    const key = new RegExp(`\\b(A${'KIA'}|A${'SIA'})[A-Z0-9]{8,}|[A-Za-z0-9+/]{32,}`)
    const refused = [key, /\d{12}/, /\barn:/i]
    expect(all.filter((word) => refused.some((pattern) => pattern.test(word)))).toEqual([])
  })

  it('has at the most 27 shapes, no diagram inside, no shape that links to another drawing and of the threat shapes the one mark alone, so no trust boundary', () => {
    const drawing = doc()
    expect(Object.keys(drawing.nodes)).toHaveLength(27)
    expect(drawing.diagrams).toBeUndefined()
    expect(Object.values(drawing.nodes).filter((node) => node.concept === 'diagram' || (node.concept?.startsWith('threat-') && node.concept !== STRIDE_MARK) || node.explodesTo !== undefined)).toEqual([])
  })

  it('leaves the roles and the things out of a run, so that Build lists no finding unasked: only the alarm, the steps and the forks take part', () => {
    const drawing = doc()
    const outside = Object.values(drawing.nodes).filter((node) => node.factory?.role === 'none')
    expect(labels(outside)).toEqual([...Object.values(ROLES), 'Evidence store', 'Audit trail', 'Access key', 'Report job'])
    expect(adviseFactory(drawing, readFactory(drawing)).map((finding) => finding.code)).toEqual([])
  })

  it('tells one story of at the most 14 steps, each with words for whoever leads the walk but the last', () => {
    const scenarios = doc().factory?.scenarios ?? []
    expect(scenarios.map((scenario) => scenario.name)).toEqual(['A key leaks into a public code repository'])
    const [story] = scenarios
    expect(story.steps.length).toBeLessThanOrEqual(14)
    expect(story.steps.filter((step) => !step.notes).map((step) => step.title)).toEqual(['Make it yours'])
    expect([story.load, story.expects ?? []]).toEqual(['one', []])
  })

  it('gives the reader of a threat model nothing worth fixing, and no line begins or ends at the incident', () => {
    const drawing = doc()
    const told = threatModelTold(drawing)
    expect('notRead' in told).toBe(false)
    expect('rows' in told ? told.rows.filter((row) => row.level === 'warning') : null).toEqual([])
    const [incident] = ofKind(drawing, INCIDENT)
    expect(Object.values(drawing.edges).filter((edge) => edge.source.nodeId === incident.id || edge.target.nodeId === incident.id)).toEqual([])
  })

  it('keeps a view "Overview" for the 3D view', () => {
    expect(doc().views.map((view) => view.name)).toEqual(['Overview'])
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('a stolen access key, in the %s theme', (theme) => {
  it('meets the standard of the examples for how it is drawn', () => {
    expect(drawingProblems(doc(theme))).toEqual([])
  })

  it('meets the standard of the examples for how it runs: the story is a lead that finishes', () => {
    expect(factoryProblems(doc(theme))).toEqual([])
  })

  it('leaves the check of a drawing nothing to say', () => {
    expect(checkDocument(doc(theme)).map((finding) => `${finding.kind}: ${finding.message}`)).toEqual([])
  })
})
