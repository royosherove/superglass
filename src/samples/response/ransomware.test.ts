import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { adviseFactory } from '../../factory/advice'
import { readFactory, simulate } from '../../factory/engine'
import { captionCut } from '../../factory/story/captionFit'
import { runHeadline } from '../../factory/words'
import { resolveNodeFactory } from '../../model/factory'
import type { ArchDocument, NodeItem } from '../../model/types'
import { INCIDENT, STRIDE, STRIDE_MARK, kindsSaid } from '../../threats/stride'
import { threatModelTold } from '../../threats/told'
import { HOUR } from '../factory/kit'
import { SAMPLES, loadSample } from '../index'
import { drawingProblems, factoryProblems } from '../standards'
import { themesUnderTest } from '../testThemes'
import { ROLES, SOURCE, ransomware } from './ransomware'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => ransomware(theme)

const on = (drawing: ArchDocument, layer: string): NodeItem[] => {
  const id = drawing.layers.find(({ name }) => name === layer)?.id
  return Object.values(drawing.nodes).filter((node) => node.layerId === id)
}
const labels = (shapes: readonly NodeItem[]): string[] => shapes.map((shape) => shape.label)
const are = (...concepts: string[]) => (node: NodeItem): boolean => concepts.includes(node.concept ?? '')

/** The steps of the response: the ones a person does, the ones that change the system, and the forks. */
const steps = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter(are('human-step', 'incident-action', 'decision'))

/** The shapes that the connectors leaving a shape lead to. */
const waysOut = (drawing: ArchDocument, id: string): NodeItem[] => Object.values(drawing.edges).filter((edge) => edge.source.nodeId === id).map((edge) => drawing.nodes[edge.target.nodeId])

/** The ways out of the shape of that name, each as its word and where it leads. */
const ways = (drawing: ArchDocument, label: string): string[] => {
  const from = Object.values(drawing.nodes).find((node) => node.label === label)
  return Object.values(drawing.edges).filter((edge) => edge.source.nodeId === from?.id).map((edge) => `${edge.label || 'on'} to ${drawing.nodes[edge.target.nodeId].label}`)
}

/** The words of a shape's explanation, as one string. */
const said = (drawing: ArchDocument, shape: NodeItem): string => (drawing.explanations?.[shape.explainedBy ?? '']?.blocks ?? []).flatMap((block) => ('runs' in block ? block.runs.map((run) => run.text) : [])).join(' ')

/** Every word that a person can read on the drawing: names, the words on lines, explanations, the story and its notes. */
function words(drawing: ArchDocument): string[] {
  const told = (drawing.factory?.scenarios ?? []).flatMap((scenario) => [scenario.name, scenario.about, ...scenario.starts.map((start) => start.label ?? ''), ...scenario.steps.flatMap((step) => [step.title ?? '', step.say, step.notes ?? ''])])
  const explained = Object.values(drawing.explanations ?? {}).flatMap((explanation) => explanation.blocks.flatMap((block) => ('runs' in block ? block.runs.map((run) => run.text) : [])))
  const facts = Object.values(drawing.nodes).flatMap((node) => Object.values(node.factory?.facts ?? {}))
  return [drawing.name, ...drawing.layers.map((layer) => layer.name), ...Object.values(drawing.nodes).map((node) => node.label), ...Object.values(drawing.edges).map((edge) => edge.label), ...told, ...explained, ...facts]
}

/** Every sentence that a person can read on the drawing. */
const sentences = (drawing: ArchDocument): string[] => words(drawing).flatMap((word) => word.split(/(?<=[.!?])\s+/))

/** The explanation of the shape of that name. */
const saidAt = (drawing: ArchDocument, label: string): string => said(drawing, Object.values(drawing.nodes).find((node) => node.label === label) as NodeItem)

const card = SAMPLES.find((sample) => sample.id === 'ransomware-in-a-cloud-account')

describe('ransomware in a cloud account', () => {
  it('is the eighth card of Security, with one sentence that says the kinds and what comes first', () => {
    expect(SAMPLES.filter((sample) => sample.category === 'security').map((sample) => sample.id).indexOf('ransomware-in-a-cloud-account')).toBe(7)
    expect(card?.name).toBe('Ransomware in a cloud account')
    expect(card?.description).toBe('An incident response playbook for ransomware in a cloud account, a case of tampering and denial of service: stop the damage first, then find out whether the backups still hold.')
    expect(card?.description.match(/[.!?](\s|$)/g)).toHaveLength(1)
    expect(loadSample('ransomware-in-a-cloud-account')?.name).toBe(doc().name)
  })

  it('stands on three named layers: who above, the response in the middle, what is involved below', () => {
    expect(doc().layers.map((layer) => layer.name)).toEqual(['What is involved', 'The response', 'Who'])
  })

  it('names roles above and never a person: the three that hold the steps', () => {
    expect(labels(on(doc(), 'Who'))).toEqual(Object.values(ROLES))
  })

  it('lays the response as four Response phases in a row, the steps of each one under the other', () => {
    const response = on(doc(), 'The response')
    const phases = response.filter(are('incident-phase'))
    expect(phases.map((phase) => [phase.label, phase.kind])).toEqual([['Detect and analyse', 'zone'], ['Contain and eradicate', 'zone'], ['Recover', 'zone'], ['Afterwards', 'zone']])
    expect([...new Set(phases.map((phase) => phase.position.z))]).toHaveLength(1)
    expect(response.filter((shape) => shape.kind === 'zone')).toEqual(phases)
    const held = (phase: NodeItem): string[] => labels(response.filter((shape) => shape !== phase && shape.position.x === phase.position.x).sort((a, b) => a.position.z - b.position.z))
    expect(phases.map(held)).toEqual([
      ['Triage the alarm', 'Is it still going on?', 'Record what you see'],
      ['Cut off the intruder', 'Block all deleting', 'Remove what was added'],
      ['Do backups hold?', 'Search for other copies', 'Restore the data'],
      ['Review without blame'],
    ])
  })

  it('draws the steps that change the system as Response actions and the others as Human steps', () => {
    const drawing = doc()
    expect(labels(Object.values(drawing.nodes).filter(are('incident-action')))).toEqual(['Cut off the intruder', 'Block all deleting', 'Remove what was added', 'Restore the data'])
    expect(labels(Object.values(drawing.nodes).filter(are('human-step')))).toEqual(['Triage the alarm', 'Record what you see', 'Search for other copies', 'Review without blame'])
    expect(labels(Object.values(drawing.nodes).filter(are('decision')))).toEqual(['Is it still going on?', 'Do backups hold?'])
  })

  it('stands one alarm, one Incident and one note west of the first phase, the Incident before it', () => {
    const response = on(doc(), 'The response')
    const [first] = response.filter(are('incident-phase'))
    const west = response.filter((shape) => shape.position.x < first.position.x - first.size.width / 2)
    expect(west.map((shape) => shape.concept ?? shape.kind)).toEqual(['alarm', INCIDENT, STRIDE_MARK, 'note'])
  })

  it('says T and D at the Incident and nowhere else, by one mark in its group: 80 by 40, its letters bold', () => {
    const drawing = doc()
    const marks = Object.values(drawing.nodes).filter(are(STRIDE_MARK))
    const [incident, ...others] = Object.values(drawing.nodes).filter(are(INCIDENT))
    expect([marks.length, others.length]).toEqual([1, 0])
    expect([marks[0].label, marks[0].size.width, marks[0].size.depth, marks[0].style.bold]).toEqual(['T D', 80, 40, true])
    expect(kindsSaid(drawing).map((one) => [one.shape, one.kinds.map((kind) => kind.letter).join(' '), one.response])).toEqual([[incident.id, 'T D', true]])
  })

  it('says at the mark what its two kinds mean, in the sentences of the one table of the six', () => {
    const drawing = doc()
    const [mark] = Object.values(drawing.nodes).filter(are(STRIDE_MARK))
    const meant = STRIDE.filter((kind) => ['T', 'D'].includes(kind.letter)).map((kind) => `${kind.name}: ${kind.means}`)
    expect(meant).toHaveLength(2)
    expect(said(drawing, mark)).toBe(meant.join(' '))
    const [incident] = Object.values(drawing.nodes).filter(are(INCIDENT))
    expect(said(drawing, incident)).toMatch(/tampering and denial of service/)
  })

  it('has every step, action and fork held by a role of the layer above, by the fact owner', () => {
    const drawing = doc()
    expect(steps(drawing)).toHaveLength(10)
    for (const step of steps(drawing)) expect(Object.values(ROLES), step.label).toContain(step.factory?.facts?.owner)
  })

  it('says who is in charge first in the words of every step, action and fork, and what each role and each phase is', () => {
    const drawing = doc()
    for (const step of steps(drawing)) expect(said(drawing, step), step.label).toMatch(new RegExp(`^In charge: the ${step.factory?.facts?.owner?.toLowerCase()}\\. [A-Z]`))
    const unsaid = [...on(drawing, 'Who'), ...on(drawing, 'What is involved'), ...on(drawing, 'The response').filter((shape) => ['Detect and analyse', 'Contain and eradicate', 'Recover', 'Afterwards', 'Mass deletion seen'].includes(shape.label))].filter((shape) => said(drawing, shape) === '')
    expect(labels(unsaid)).toEqual([])
  })

  it('lets the response lead stop the damage with no yes from above: no approval stands before containing, and the step says so', () => {
    const drawing = doc()
    expect(Object.values(drawing.nodes).filter((node) => /approv/i.test(`${node.concept} ${node.label}`))).toEqual([])
    const [cutOff] = Object.values(drawing.nodes).filter((node) => node.label === 'Cut off the intruder')
    expect(cutOff.factory?.facts?.owner).toBe(ROLES.lead)
    expect(said(drawing, cutOff)).toMatch(/needs no yes/)
  })

  it('names each way out of a fork by its answer, and stops the damage before the evidence is complete', () => {
    const drawing = doc()
    expect(ways(drawing, 'Is it still going on?')).toEqual(['yes or not sure to Cut off the intruder', 'it has clearly stopped to Record what you see'])
    expect(ways(drawing, 'Record what you see')).toEqual(['on to Cut off the intruder'])
    expect(ways(drawing, 'Do backups hold?')).toEqual(['yes to Restore the data', 'no or not sure to Search for other copies'])
    expect(ways(drawing, 'Search for other copies')).toEqual(['on to Restore the data'])
  })

  it('sends doubt the fast way at the first fork: who cannot tell answers yes, and what was not recorded is recorded later', () => {
    const drawing = doc()
    const fork = saidAt(drawing, 'Is it still going on?')
    expect(fork).toMatch(/yes if you cannot tell/)
    expect(fork).toMatch(/Only if it has clearly stopped/)
    expect(fork).not.toMatch(/will wait/)
    expect(saidAt(drawing, 'Remove what was added')).toMatch(/^In charge: the account owner\. If the state was not recorded yet, record it now/)
  })

  it('gives a false alarm a way out in the words of triage, and takes a message from a stranger for no proof', () => {
    const drawing = doc()
    expect(saidAt(drawing, 'Triage the alarm')).toMatch(/If nothing was deleted or changed and no sign-in was misused, it is a false alarm: [^.]*stop here\.$/)
    expect(saidAt(drawing, 'Triage the alarm')).toMatch(/with which sign-in/)
    expect(saidAt(drawing, 'Mass deletion seen')).toMatch(/claims to hold your data is a reason to look, and no proof yet\.$/)
  })

  it('gives recording an end: a quarter of an hour, and at once to the cut-off when the deleting starts again', () => {
    const record = saidAt(doc(), 'Record what you see')
    expect(record).toMatch(/^In charge: the response lead\. Take a quarter of an hour, no more\./)
    expect(record).toMatch(/If the deleting starts again, leave this and cut the intruder off at once\.$/)
  })

  it('says one truth of the backups: a backup holds when a trial restore of a copy from before the attack works', () => {
    const drawing = doc()
    const [story] = drawing.factory?.scenarios ?? []
    expect(saidAt(drawing, 'Do backups hold?')).toMatch(/only if a trial restore into an empty place gives back data that works, from a backup made before the intruder got in\./)
    expect(saidAt(drawing, 'Backups')).toMatch(/is the one most likely to hold\.$/)
    expect(story.about).toMatch(/finds backups that still hold/)
    expect(story.steps.map((step) => step.title)).toContain('Some backups hold')
    expect(story.steps.find((step) => step.title === 'Some backups hold')?.say).toMatch(/^Some backups were protected against deletion before the attack, and a trial restore from one of them works\./)
    expect(sentences(drawing).filter((sentence) => /\bthe backups (hold|were protected)\b/i.test(sentence) && !/\b(whether|if|that)\b/i.test(sentence))).toEqual([])
  })

  it('has a way for no at the second fork, on one line with doubt, and that way leads on', () => {
    const drawing = doc()
    const fork = Object.values(drawing.nodes).find((node) => node.label === 'Do backups hold?') as NodeItem
    const no = Object.values(drawing.edges).filter((edge) => edge.source.nodeId === fork.id && /\bno\b/.test(edge.label))
    expect(no).toHaveLength(1)
    expect(waysOut(drawing, no[0].target.nodeId).length).toBeGreaterThan(0)
  })

  it('says of the cut-off, the block and its lifting what a team can follow to the letter', () => {
    const drawing = doc()
    const [story] = drawing.factory?.scenarios ?? []
    const cutOff = saidAt(drawing, 'Cut off the intruder')
    expect(cutOff).toMatch(/end the sessions that were opened with it\./)
    expect(cutOff).toMatch(/If you cannot tell which sign-in it is, go straight on to Block all deleting\.$/)
    const block = saidAt(drawing, 'Block all deleting')
    expect(block).toMatch(/^In charge: the response lead\. In every account that was struck, forbid deleting for everyone but the people of the response: data, backups, the audit trail, and the data keys/)
    const restore = saidAt(drawing, 'Restore the data')
    expect(restore).toMatch(/When the data is back and the audit trail has shown nothing of the intruder for a day, the response lead lifts the block on deleting\./)
    expect(story.steps.find((step) => step.title === 'Restore')?.say).toMatch(/Then the response lead lifts the block on deleting\.$/)
    expect(saidAt(drawing, ROLES.lead)).toMatch(/if the organisation agreed to that in writing before any attack\.$/)
    expect(words(drawing).filter((word) => /honest work|everything that was started/.test(word))).toEqual([])
  })

  it('says before the attack for the time before, and none of the words that are read twice', () => {
    const all = words(doc())
    expect(all.filter((word) => /before the day|\btonight\b|\bwhole\b|\bcontain(ing)?\b|most important work|takes away|\bexports\b/.test(word))).toEqual([])
    expect(all.filter((word) => /before the attack/.test(word)).length).toBeGreaterThanOrEqual(4)
  })

  it('says of each role what it does in the response, and of the Evidence who reaches it', () => {
    const drawing = doc()
    expect(saidAt(drawing, ROLES.account)).toMatch(/removes or sets back what the intruder made or changed\.$/)
    expect(saidAt(drawing, ROLES.backups)).toMatch(/Starts the trial restore as soon as the damage is stopped\.$/)
    expect(saidAt(drawing, 'Evidence set aside')).toMatch(/Only the people of the response can reach it, and nothing in it can be changed\.$/)
    expect(saidAt(drawing, 'Search for other copies')).toMatch(/they may know places that you do not/)
  })

  it('gives each fork one way for doubt, named on its line', () => {
    const drawing = doc()
    for (const fork of Object.values(drawing.nodes).filter(are('decision'))) expect(ways(drawing, fork.label).filter((way) => /\bnot sure\b/.test(way)), fork.label).toHaveLength(1)
  })

  it('calls the two kinds of key by two names, a sign-in key and a data key, and never says a bare key', () => {
    const before = words(doc()).flatMap((word) => [...word.matchAll(/(\S+)\s+keys?\b/gi)].map((found) => found[1].toLowerCase()))
    expect(before.length).toBeGreaterThanOrEqual(5)
    expect(before.filter((word) => !['sign-in', 'data'].includes(word))).toEqual([])
    expect([...new Set(before)].sort()).toEqual(['data', 'sign-in'])
  })

  it('tells nobody to remove, delete or take away a key that opens data: the step that removes says to keep it', () => {
    const drawing = doc()
    const taking = /\b(removes?|deletes?|takes? (\S+ ){0,5}away|sets? (\S+ ){0,5}back|destroys?)\b/i
    const ofDataKeys = sentences(drawing).filter((sentence) => /\bdata keys?\b/i.test(sentence))
    expect(ofDataKeys.length).toBeGreaterThanOrEqual(4)
    expect(ofDataKeys.filter((sentence) => taking.test(sentence))).toEqual([])
    const remove = saidAt(drawing, 'Remove what was added')
    expect(remove).toMatch(/Keep every data key/)
    expect(remove).toMatch(/new sign-in keys/)
    expect(remove).toMatch(/set for later[^.]*\. Cancel it\./)
    expect(remove).toMatch(/got in and close that way/)
    // The row can fail: a sentence that takes a data key away is refused, one that keeps it is not.
    expect([taking.test('Remove the data key.'), taking.test('Take the new data keys away.'), taking.test('Keep every data key.')]).toEqual([true, true, false])
  })

  it('gives each fork at least two ways out, each to a shape that leads on', () => {
    const drawing = doc()
    const forks = Object.values(drawing.nodes).filter(are('decision'))
    expect(forks).toHaveLength(2)
    for (const fork of forks) {
      const out = waysOut(drawing, fork.id)
      expect(out.length, fork.label).toBeGreaterThanOrEqual(2)
      expect(labels(out.filter((way) => waysOut(drawing, way.id).length === 0)), fork.label).toEqual([])
    }
  })

  it('ends at the review alone: every other step has a way on, and no way leads back', () => {
    const drawing = doc()
    const ends = steps(drawing).filter((step) => waysOut(drawing, step.id).length === 0)
    expect(labels(ends)).toEqual(['Review without blame'])
    expect(said(drawing, ends[0])).not.toMatch(/\b(go(es)? (on|to|back)|call for help)\b/i)
    expect(Object.values(drawing.nodes).filter((node) => node.factory?.laps !== undefined)).toEqual([])
  })

  it('keeps one Evidence below, beside the things that the steps touch, and says no state of any shape', () => {
    const drawing = doc()
    expect(labels(on(drawing, 'What is involved'))).toEqual(['Evidence set aside', 'Audit trail', 'Stored data', 'Backups'])
    expect(labels(Object.values(drawing.nodes).filter(are('incident-evidence')))).toEqual(['Evidence set aside'])
    expect(Object.values(drawing.nodes).filter((node) => node.state !== undefined)).toEqual([])
  })

  it('names its source on the note once, by the address and the commit, and says whose words and whose reading it is and that nothing is run', () => {
    const [note] = Object.values(doc().nodes).filter((node) => node.kind === 'note')
    for (const part of [SOURCE.playbook, SOURCE.address, `commit ${SOURCE.commit}`, 'in our own words', 'our own reading', 'The app runs no step of it.', 'make it yours']) expect(note.label).toContain(part)
    expect(note.label.split('aws-incident-response-playbooks')).toHaveLength(2)
    expect([SOURCE.playbook, SOURCE.commit]).toEqual(['IRP-Ransomware', '6e2341d'])
  })

  it('says no word on paying, anywhere', () => {
    const all = words(doc())
    expect(all.length).toBeGreaterThan(80)
    const paying = /\b(pay|pays|paid|paying|payment|payments|ransom|ransoms|money|price|sum|fee|demand|demands|demanded|negotiat\w*|insur\w*|extort\w*|bitcoin|crypto\w*)\b/i
    expect([...all, card?.name ?? '', card?.description ?? ''].filter((word) => paying.test(word))).toEqual([])
    // The row can fail: a sentence about a ransom is refused, the name of the thing is not.
    expect([paying.test('A ransom is asked.'), paying.test('Nobody pays.'), paying.test('Ransomware in a cloud account')]).toEqual([true, true, false])
  })

  it('holds no key, no twelve digits in a row and no resource name of a cloud in any word', () => {
    const all = words(doc())
    const key = new RegExp(`\\b(A${'KIA'}|A${'SIA'})[A-Z0-9]{8,}|[A-Za-z0-9+/]{32,}`)
    const refused = [key, /\d{12}/, /\barn:/i]
    expect(all.filter((word) => refused.some((pattern) => pattern.test(word)))).toEqual([])
  })

  it('says the words of a cloud maker only below and on the note', () => {
    const drawing = doc()
    const maker = /\b(aws|amazon|azure|google|gcp|cloudtrail|s3|ebs|kms|rds|iam|guardduty)\b/i
    const below = new Set(on(drawing, 'What is involved').map((shape) => shape.explainedBy))
    const elsewhere = Object.entries(drawing.explanations ?? {}).filter(([id]) => !below.has(id)).flatMap(([, explanation]) => explanation.blocks.flatMap((block) => ('runs' in block ? block.runs.map((run) => run.text) : [])))
    const told = (drawing.factory?.scenarios ?? []).flatMap((scenario) => [scenario.name, scenario.about, ...scenario.steps.flatMap((step) => [step.title ?? '', step.say, step.notes ?? ''])])
    const names = [...Object.values(drawing.nodes).filter((node) => node.kind !== 'note').map((node) => node.label), ...Object.values(drawing.edges).map((edge) => edge.label)]
    expect([...elsewhere, ...told, ...names, card?.description ?? ''].filter((word) => maker.test(word))).toEqual([])
  })

  it('has 25 shapes, 27 at the most, no diagram inside, no shape that links to another drawing and no trust boundary', () => {
    const drawing = doc()
    expect(Object.keys(drawing.nodes)).toHaveLength(25)
    expect(Object.keys(drawing.nodes).length).toBeLessThanOrEqual(27)
    expect(drawing.diagrams).toBeUndefined()
    expect(Object.values(drawing.nodes).filter((node) => node.concept === 'diagram' || (node.concept?.startsWith('threat-') && node.concept !== STRIDE_MARK) || node.explodesTo !== undefined)).toEqual([])
  })

  it('leaves the roles, the things, the Incident and its mark out of a run, so that Build lists no finding unasked', () => {
    const drawing = doc()
    const taking = Object.values(drawing.nodes).filter((node) => resolveNodeFactory(drawing, node).role !== 'none')
    expect(labels(taking)).toEqual(['Mass deletion seen', ...labels(steps(drawing))])
    expect(adviseFactory(drawing, readFactory(drawing)).map((finding) => finding.code)).toEqual([])
  })

  it('tells one story of at the most 14 steps, each with words for whoever leads the walk but the last', () => {
    const scenarios = doc().factory?.scenarios ?? []
    expect(scenarios.map((scenario) => scenario.name)).toEqual(['A stolen sign-in deletes backups and data'])
    const [story] = scenarios
    expect(story.steps.length).toBeLessThanOrEqual(14)
    expect(story.steps.filter((step) => !step.notes).map((step) => step.title)).toEqual(['Make it yours'])
    expect([story.load, story.expects ?? []]).toEqual(['one', []])
  })

  it('tells a story of hours and not of one hour: the first hour holds the cut-off and the block, what follows takes hours, and the story says that a real restore takes days', () => {
    const drawing = doc()
    const graph = readFactory(drawing)
    const [story] = drawing.factory?.scenarios ?? []
    const lead = simulate(graph, story, { part: 'lead' })
    expect(lead.ended).toBeGreaterThan(6 * HOUR)
    expect(runHeadline(lead, graph)).toMatch(/^Done in \d+(\.\d+)? h$/)
    expect(runHeadline(lead, graph)).not.toBe('Done in 1 h')
    expect(story.steps.find((step) => step.title === 'Restore')?.say).toMatch(/days of work in a real response/)
    const takes = (label: string): number => resolveNodeFactory(drawing, Object.values(drawing.nodes).find((node) => node.label === label) as NodeItem).takes
    expect(['Triage the alarm', 'Is it still going on?', 'Cut off the intruder', 'Block all deleting'].map(takes).reduce((sum, one) => sum + one, 0)).toBeLessThanOrEqual(HOUR)
    expect(takes('Record what you see')).toBe(HOUR / 4)
    for (const long of ['Remove what was added', 'Do backups hold?', 'Search for other copies', 'Restore the data']) expect(takes(long), long).toBeGreaterThanOrEqual(1.5 * HOUR)
    const [note] = Object.values(drawing.nodes).filter((node) => node.kind === 'note')
    expect(note.label).toContain('The step times are guesses: change them.')
  })

  it('shows the caption of every step of the story whole: none is cut on its three lines', () => {
    const [story] = doc().factory?.scenarios ?? []
    expect(story.steps.filter((step) => captionCut(step.say) !== null).map((step) => step.title)).toEqual([])
    expect(story.steps.find((step) => step.title === 'Remove what was added')?.say).toMatch(/The data key of the intruder is kept and guarded\.$/)
  })

  it('gives the reader of a threat model nothing worth fixing', () => {
    const told = threatModelTold(doc())
    expect('notRead' in told).toBe(false)
    expect('rows' in told ? told.rows.filter((row) => row.level === 'warning') : null).toEqual([])
  })

  it('keeps a view "Overview" for the 3D view', () => {
    expect(doc().views.map((view) => view.name)).toEqual(['Overview'])
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('ransomware in a cloud account, in the %s theme', (theme) => {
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
