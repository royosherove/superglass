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
import { ROLES, SOURCE, dataLeavesThroughAStaffAccount } from './insider'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => dataLeavesThroughAStaffAccount(theme)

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

/** How long the shape of that name takes, in seconds. */
const takes = (drawing: ArchDocument, label: string): number => resolveNodeFactory(drawing, Object.values(drawing.nodes).find((node) => node.label === label) as NodeItem).takes

const card = SAMPLES.find((sample) => sample.id === 'data-leaves-through-a-staff-account')

/** A role as a sentence names it: the first words of a step say who is in charge so. */
const NAMED: Record<string, string> = { [ROLES.lead]: 'the response lead', [ROLES.legal]: 'legal counsel', [ROLES.hr]: 'the HR lead', [ROLES.data]: 'the data owner' }

/**
 * The words that name, accuse or judge a person. The drawing speaks of a staff account and of what it did. The
 * word insider stands in the name of the playbook, and where the trade's name for this kind of case is said.
 */
/** The one sentence of the drawing that says the trade's word, as the name of a kind of case. */
const KIND_OF_CASE = 'The trade calls such a case an insider threat: that is the name of a kind of case, never of a person.'

const JUDGING = /\b(insiders?|culprits?|guilt\w*|thie\w+|theft|steal\w*|stole\w*|suspects?|suspected|suspicio\w+|offenders?|perpetrators?|wrongdoers?|malicious|disloyal|dishonest|traitors?|crim\w+|fraud\w*|accus\w+|punish\w*|dismiss\w*|fired|sack\w*|confront\w*|interrogat\w*|motive\w*|intent\w*|deliberate\w*|on purpose|he|she|him|his|her|hers|employees?|the subject)\b/i

describe('data leaves through a staff account', () => {
  it('is the ninth card of Security, with one sentence that says the kinds, what is kept first and who decides', () => {
    expect(SAMPLES.filter((sample) => sample.category === 'security').map((sample) => sample.id).indexOf('data-leaves-through-a-staff-account')).toBe(8)
    expect(card?.name).toBe('Data leaves through a staff account')
    expect(card?.description).toBe('An incident response playbook for data that leaves through a staff account (an insider threat), a case of information disclosure and repudiation: what is kept as evidence before anything is switched off, and who decides.')
    expect(card?.description.match(/[.!?](\s|$)/g)).toHaveLength(1)
    expect(loadSample('data-leaves-through-a-staff-account')?.name).toBe(doc().name)
  })

  it('stands on three named layers: who above, the response in the middle, what is involved below', () => {
    expect(doc().layers.map((layer) => layer.name)).toEqual(['What is involved', 'The response', 'Who'])
  })

  it('names roles above and never a person: legal counsel and the HR lead among the four, each said in a sentence', () => {
    const drawing = doc()
    expect(labels(on(drawing, 'Who'))).toEqual(['Response lead', 'Legal counsel', 'HR lead', 'Data owner'])
    expect(labels(on(drawing, 'Who'))).toEqual(Object.values(ROLES))
    expect(saidAt(drawing, ROLES.legal)).toMatch(/Decides what may be looked at, the work laptop included, whether all access of the staff account ends, and who is told\./)
    expect(saidAt(drawing, ROLES.hr)).toMatch(/^Leads HR, the people who look after staff\./)
    expect(saidAt(drawing, ROLES.hr)).toMatch(/is the only one who speaks about this with the person whose account it is\.$/)
    expect(saidAt(drawing, ROLES.lead)).toMatch(/decides nothing about a person\.$/)
    expect(saidAt(drawing, ROLES.data)).toMatch(/knows which use of it is ordinary/)
    expect(saidAt(drawing, ROLES.data)).toMatch(/says after the seal which data left and whose it is\. Is told no more than the question needs, and tells nobody of it\.$/)
  })

  it('lays the response as four Response phases in a row, the steps of each one under the other', () => {
    const response = on(doc(), 'The response')
    const phases = response.filter(are('incident-phase'))
    expect(phases.map((phase) => [phase.label, phase.kind])).toEqual([['Detect and analyse', 'zone'], ['Keep evidence and pause', 'zone'], ['Decide', 'zone'], ['Close and learn', 'zone']])
    expect([...new Set(phases.map((phase) => phase.position.z))]).toHaveLength(1)
    expect(response.filter((shape) => shape.kind === 'zone')).toEqual(phases)
    const held = (phase: NodeItem): string[] => labels(response.filter((shape) => shape !== phase && shape.position.x === phase.position.x).sort((a, b) => a.position.z - b.position.z))
    expect(phases.map(held)).toEqual([
      ['Triage the alarm', 'Is data still leaving?', 'Keep all evidence'],
      ['Copy evidence fast', 'Pause data access', 'Seal the evidence'],
      ['End all access?', 'Switch off the sign-in'],
      ['Close the ways out', 'Review without blame'],
    ])
  })

  it('draws the steps that change the system as Response actions and the others as Human steps', () => {
    const drawing = doc()
    expect(labels(Object.values(drawing.nodes).filter(are('incident-action')))).toEqual(['Pause data access', 'Switch off the sign-in', 'Close the ways out'])
    expect(labels(Object.values(drawing.nodes).filter(are('human-step')))).toEqual(['Triage the alarm', 'Keep all evidence', 'Copy evidence fast', 'Seal the evidence', 'Review without blame'])
    expect(labels(Object.values(drawing.nodes).filter(are('decision')))).toEqual(['Is data still leaving?', 'End all access?'])
  })

  it('stands one alarm, one Incident and one note west of the first phase, the Incident before it', () => {
    const response = on(doc(), 'The response')
    const [first] = response.filter(are('incident-phase'))
    const west = response.filter((shape) => shape.position.x < first.position.x - first.size.width / 2)
    expect(west.map((shape) => shape.concept ?? shape.kind)).toEqual(['alarm', INCIDENT, STRIDE_MARK, 'note'])
  })

  it('says I and R at the Incident and nowhere else, by one mark in its group: 80 by 40, its letters bold', () => {
    const drawing = doc()
    const marks = Object.values(drawing.nodes).filter(are(STRIDE_MARK))
    const [incident, ...others] = Object.values(drawing.nodes).filter(are(INCIDENT))
    expect([marks.length, others.length]).toEqual([1, 0])
    expect([marks[0].label, marks[0].size.width, marks[0].size.depth, marks[0].style.bold]).toEqual(['I R', 80, 40, true])
    // The reader says the kinds in the order of the word STRIDE, whatever the order of the letters on the mark.
    expect(kindsSaid(drawing).map((one) => [one.shape, one.kinds.map((kind) => kind.letter).join(' '), one.response])).toEqual([[incident.id, 'R I', true]])
  })

  it('says at the mark what its two kinds mean, in the sentences of the one table of the six', () => {
    const drawing = doc()
    const [mark] = Object.values(drawing.nodes).filter(are(STRIDE_MARK))
    const meant = STRIDE.filter((kind) => ['I', 'R'].includes(kind.letter)).map((kind) => `${kind.name}: ${kind.means}`)
    expect(meant).toHaveLength(2)
    expect(said(drawing, mark).split(meant[0]).join('').split(meant[1]).join('').trim()).toBe('')
    const [incident] = Object.values(drawing.nodes).filter(are(INCIDENT))
    expect(said(drawing, incident)).toMatch(/information disclosure, because data reaches the wrong hands, and repudiation, because without evidence nobody can show what the account did\./)
  })

  it('has every step, action and fork held by a role of the layer above, by the fact owner', () => {
    const drawing = doc()
    expect(steps(drawing)).toHaveLength(10)
    for (const step of steps(drawing)) expect(Object.values(ROLES), step.label).toContain(step.factory?.facts?.owner)
    expect(Object.fromEntries(steps(drawing).filter((step) => step.factory?.facts?.owner !== ROLES.lead).map((step) => [step.label, step.factory?.facts?.owner]))).toEqual({
      'End all access?': 'Legal counsel',
      'Switch off the sign-in': 'HR lead',
    })
  })

  it('says who is in charge first in the words of every step, action and fork, and what each role, each phase and each thing is', () => {
    const drawing = doc()
    for (const step of steps(drawing)) expect(said(drawing, step), step.label).toMatch(new RegExp(`^In charge: ${NAMED[step.factory?.facts?.owner ?? '']}\\. [A-Z]`))
    const unsaid = [...on(drawing, 'Who'), ...on(drawing, 'What is involved'), ...on(drawing, 'The response').filter((shape) => shape.kind !== 'note')].filter((shape) => said(drawing, shape) === '')
    expect(labels(unsaid)).toEqual([])
  })

  it('names each way out of a fork by its answer, and keeps evidence on every way before anything is switched off', () => {
    const drawing = doc()
    expect(ways(drawing, 'Is data still leaving?')).toEqual(['yes or not sure to Copy evidence fast', 'it has clearly stopped to Keep all evidence'])
    expect(ways(drawing, 'Copy evidence fast')).toEqual(['on to Pause data access'])
    expect(ways(drawing, 'Keep all evidence')).toEqual(['on to Pause data access'])
    expect(ways(drawing, 'End all access?')).toEqual(['yes to Switch off the sign-in', 'no or not sure to Close the ways out'])
    expect(ways(drawing, 'Switch off the sign-in')).toEqual(['on to Close the ways out'])
    // Whatever way is taken, a step that keeps evidence stands before the first step that changes the system.
    const before = (id: string, seen: readonly string[] = []): string[][] => {
      const from = Object.values(drawing.edges).filter((edge) => edge.target.nodeId === id).map((edge) => edge.source.nodeId)
      return from.length === 0 ? [[...seen]] : from.flatMap((source) => before(source, [...seen, drawing.nodes[source].label]))
    }
    const pause = Object.values(drawing.nodes).find((node) => node.label === 'Pause data access') as NodeItem
    const waysThere = before(pause.id)
    expect(waysThere).toHaveLength(2)
    for (const way of waysThere) {
      expect(way.filter((label) => /evidence/.test(label)), way.join(' < ')).toHaveLength(1)
      expect(way.filter((label) => labels(Object.values(drawing.nodes).filter(are('incident-action'))).includes(label))).toEqual([])
    }
  })

  it('gives evidence first a bound: a quarter of an hour at most while data leaves or nobody can tell, two hours when it has clearly stopped', () => {
    const drawing = doc()
    const fork = saidAt(drawing, 'Is data still leaving?')
    expect(fork).toMatch(/and yes if you cannot tell/)
    expect(fork).toMatch(/It is the safe way, because data that has left cannot be called back, while a pause can be lifted\. Lifting it takes the word of legal counsel, so for the person it lasts hours or days: keep it narrow and short\./)
    expect(fork).toMatch(/Only if it has clearly stopped is there time to keep all evidence before anything is paused\./)
    expect(fork).toMatch(/The quarter of an hour and the two hours are the figures of this sample: set your own\.$/)
    const fast = saidAt(drawing, 'Copy evidence fast')
    expect(fast).toMatch(/^In charge: the response lead\. Take as little time as you can, a quarter of an hour at most\. Copy first what the pause itself changes: the access that the account has and its open sessions, with where they come from\./)
    expect(fast).toMatch(/Then go to the step Pause data access, whether the copy is complete or not: it says on whose word\./)
    const all = saidAt(drawing, 'Keep all evidence')
    expect(all).toMatch(/^In charge: the response lead\. Take two hours, no more\. Copy first what the pause will change: the access that the account has and its open sessions, with where they come from\. Then all else that is listed under Evidence set aside, below\. Leave everything else as you find it while you do, and keep the audit trail in view\./)
    expect([takes(drawing, 'Copy evidence fast'), takes(drawing, 'Keep all evidence')]).toEqual([HOUR / 4, 2 * HOUR])
    expect(saidAt(drawing, 'Seal the evidence')).toMatch(/^In charge: the response lead\. Copy into the store what is listed under Evidence set aside and is not in it yet, and how things stand after the pause\./)
  })

  it('counts one quarter of an hour while data leaves: the yes is asked in the call of triage, and the copy and the wait for it run side by side', () => {
    const drawing = doc()
    expect(saidAt(drawing, 'Triage the alarm')).toMatch(/If it does not, phone legal counsel now, write down the time of the call, and ask in the same call for the yes to pause\. Tell nobody else, but for the HR lead at the minute of a pause, as the step Pause data access says: from here on only those who must know are told\.$/)
    expect(saidAt(drawing, 'Copy evidence fast')).toMatch(/It is the same quarter of an hour in which legal counsel is awaited: it began with the call at triage\.$/)
    const pause = saidAt(drawing, 'Pause data access')
    expect(pause).toMatch(/Only if neither of them could be reached a quarter of an hour after your first call, pause all the same\./)
    expect(pause).not.toMatch(/phone legal counsel now/)
    // On the clock the copy is the quarter, and the pause itself is done in minutes.
    expect([takes(drawing, 'Copy evidence fast'), takes(drawing, 'Pause data access')]).toEqual([HOUR / 4, HOUR / 12])
    // No word promises that a pause costs nobody anything, or how fast it is lifted: only that it can be, where data that has left cannot be called back.
    expect(sentences(drawing).filter((sentence) => /in a minute\b|within minutes|takes nothing from|undone/i.test(sentence) && !/^Within minutes the response lead knows/.test(sentence))).toEqual([])
    expect(pause).toMatch(/A pause can be lifted, data that has left cannot be called back\./)
  })

  it('pauses narrowly and says one order of acts that reads one way: which access, what in doubt, a second look, whose word, a no or a wait, and what when nobody is reached while data leaves', () => {
    const drawing = doc()
    const pause = saidAt(drawing, 'Pause data access')
    // The word it takes stands first, before any act; then the acts in their order.
    expect(pause).toMatch(/^In charge: the response lead\. First, on whose word: do nothing here before this is met\./)
    expect(pause).toMatch(/Only if neither of them could be reached a quarter of an hour after your first call, pause all the same\. Then, in this order: take away the access of the staff account to the data that is leaving, and nothing else: the rest of its work goes on\. End the sessions in which that data is open\./)
    for (const word of ['that is a no, whatever was agreed', 'wait for the yes', 'pause without a yes', 'pause on the spoken yes', 'pause all the same']) expect(pause.indexOf(word), word).toBeLessThan(pause.indexOf('take away the access'))
    expect(pause).toMatch(/Stop the links, the rules and the sign-in keys by which that data leaves, and delete none of them\. If you cannot tell which data is leaving, take away the ways out of the account instead, sharing with outsiders and downloading in bulk, and not all its work\. Check in the audit trail that it has stopped, and write down the time and what you took away\./)
    // The trail runs late: what is done when a second look shows that the pause did not stop it, and where more than that is decided.
    expect(pause).toMatch(/Look again a quarter of an hour later, for the trail runs late: if data still leaves, take away the ways out of the account as well, sharing with outsiders and downloading in bulk, and phone legal counsel: more than that waits for those who decide whether all access ends\./)
    // Whose word it takes is said once, in one order. A no or a wait is a no whatever was agreed, and leads on to the next step in words; data that has clearly stopped waits for the yes whatever was agreed.
    expect(pause).toMatch(/If legal counsel, or whoever stands in for them, has said no or wait, that is a no, whatever was agreed: write it down with its time, pause nothing, go on to Seal the evidence, and legal counsel says what else is done\. If data then leaves again, phone again and say so\. If the data has clearly stopped, wait for the yes of legal counsel, whatever was agreed\. If data is leaving or may be and nobody has said no, pause without a yes where legal counsel and the HR lead agreed to that in writing beforehand, in a rule that all staff can read\. If nothing was agreed, pause on the spoken yes of legal counsel, or of whoever stands in for them, and write down who said it and when\./)
    expect([pause.match(/pause without a yes/g)?.length, pause.match(/wait for the yes/g)?.length, pause.match(/pause all the same/g)?.length]).toEqual([1, 1, 1])
    expect(saidAt(drawing, ROLES.lead)).toMatch(/If legal counsel and the HR lead agreed to it in writing beforehand, in a rule that all staff can read, may pause, without waiting for a yes, the access of a staff account to data that is leaving or may be, never to data that has clearly stopped and never against a no or a wait of legal counsel; without that, as the step Pause data access says\./)
    expect(saidAt(drawing, ROLES.legal)).toMatch(/Is asked before anything is done that was not agreed beforehand\.$/)
    expect(Object.values(drawing.nodes).filter((node) => /approv/i.test(`${node.concept} ${node.label}`))).toEqual([])
  })

  it('waits for the yes where data has clearly stopped: no pause comes before it on that way', () => {
    const drawing = doc()
    expect(saidAt(drawing, 'Pause data access')).toMatch(/If the data has clearly stopped, wait for the yes of legal counsel, whatever was agreed\./)
    const all = saidAt(drawing, 'Keep all evidence')
    expect(all).toMatch(/Then pause the access to the data on the yes of legal counsel, and wait for that yes: what has stopped can start again\./)
    // Data that starts again: the sessions are in the store before the pause ends them, and whose word it takes is the pause's own.
    expect(all).toMatch(/If data starts to leave again, drop this: see that the access and the open sessions are in the store, phone legal counsel again, and go by the step Pause data access\. If neither legal counsel nor whoever stands in answers that call, pause all the same a quarter of an hour after it\.$/)
    expect(all).not.toMatch(/at once|long over/)
    const [story] = drawing.factory?.scenarios ?? []
    expect(story.steps.find((step) => step.title === 'When it has clearly stopped')?.say).toMatch(/Then the team waits for the yes of legal counsel\.$/)
  })

  it('gives the pause an owner and an end: who is told in writing at its minute, who confirms it, when it is asked again, how long it stands unconfirmed, who lifts it and what the person hears', () => {
    const drawing = doc()
    const pause = saidAt(drawing, 'Pause data access')
    // The telling stands where a pause was made: after the acts and their check, never after a no.
    expect(pause).toMatch(/write down the time and what you took away\. Once you have paused, tell legal counsel and the HR lead in writing at that minute: which access is paused and since when, and nothing more\. Keep calling until legal counsel or whoever stands in for them has answered, and write down each call with its time\./)
    expect(pause).not.toMatch(/Whichever way it went/)
    expect(pause).toMatch(/Legal counsel confirms the pause or has it lifted, and names the day when it is asked again\./)
    expect(pause).toMatch(/A pause that nobody has confirmed by the start of the next working day is put in writing, that morning, to legal counsel and to whoever stands in for them, and one of them confirms it or has it lifted: it does not stand longer on your word alone\. If neither answers that morning, the HR lead is asked, and the pause stands on the written word of the HR lead until legal counsel answers\./)
    expect(pause).toMatch(/The person will see that access is refused, and the HR lead says what they are told: the HR lead tells the person as soon as the HR lead has read it, the same working day at the latest\./)
    expect(saidAt(drawing, ROLES.lead)).toMatch(/Tells legal counsel and the HR lead in writing at the minute of a pause\./)
    expect(pause).toMatch(/If the person asks you why, explain nothing and ask them nothing: say only that the access is being checked, and pass it to the HR lead\./)
    expect(saidAt(drawing, ROLES.hr)).toMatch(/Is told at the minute of a pause and says what the person whose account it is hears\./)
    expect(saidAt(drawing, ROLES.legal)).toMatch(/Confirms a pause or has it lifted, and names the day when that is asked again\./)
    const decides = saidAt(drawing, 'End all access?')
    expect(decides).toMatch(/No, and also when not sure: a pause that stands stays, the account keeps the rest of its work, and legal counsel names the day, a few days on at most, when the question is asked again\./)
    expect(decides).toMatch(/Legal counsel owns the pause until it is lifted\./)
    expect(decides).toMatch(/If the HR lead knows an ordinary reason, it was a false alarm after all: legal counsel has the pause lifted and says so in writing, the HR lead tells the person, and nothing more of this drawing is done but the review\./)
    expect(saidAt(drawing, 'Close the ways out')).toMatch(/The response lead lifts the pause only when legal counsel says so in writing, and the HR lead tells the person that day\.$/)
    expect(saidAt(drawing, 'Review without blame')).toMatch(/The response is not over while a pause stands: the day that legal counsel named is kept\.$/)
    const [story] = drawing.factory?.scenarios ?? []
    expect(story.steps.find((step) => step.title === 'When nobody is sure')?.say).toBe('Not sure: the pause stays, and legal counsel names the day when it is asked again. If an ordinary reason is found, the pause is lifted and the HR lead tells the person.')
    expect(story.steps.find((step) => step.title === 'Pause data access')?.say).toBe('Agreed in writing beforehand, in a rule that all staff can read: no yes is needed. The account can no longer reach that data. Legal counsel and the HR lead are told at that minute.')
  })

  it('gives a false alarm a way out in the words of triage, on a written task, and takes the alarm for proof of nothing', () => {
    const drawing = doc()
    const triage = saidAt(drawing, 'Triage the alarm')
    expect(triage).toMatch(/Ask the data owner whether ordinary work explains it: [^.]*\. Ask about the data and do not name the account\. If ordinary work explains it, and a written task shows that, the alarm was false: note who said so and stop here\./)
    expect(saidAt(drawing, 'Bulk download seen')).toMatch(/The alarm is a reason to look, and proof of nothing\.$/)
  })

  it('orders no act on a sign-in that a stranger may hold: the open sessions are copied first, legal counsel and the HR lead are told, and the person within the hour', () => {
    const drawing = doc()
    const triage = saidAt(drawing, 'Triage the alarm')
    expect(triage).toMatch(/Does it come from a place or a device that the account never used\? Then a stranger may hold the sign-in, or the person is travelling or has a new device: the trail cannot tell which\. Copy the open sessions of the account, with where they come from, into the evidence store first: they are what can show that it was not the person\./)
    expect(triage).toMatch(/From there it is another response with a playbook of its own: this drawing orders no act on the sign-in, and what is done to it goes by that playbook and by the ordinary rule of your organisation for a sign-in that a stranger may hold\. This drawing goes on beside it: go on with triage here\. What it takes away is access to data, never the sign-in\. Tell legal counsel and the HR lead at that minute\./)
    expect(triage).toMatch(/The HR lead sees that the person is told within the hour, as anyone is told whose sign-in is in doubt: that a sign-in from an unknown place was seen, and how to sign in again if that is needed\. If the HR lead is not reached, that notice goes out in the ordinary way of your organisation for a sign-in in doubt, and the HR lead is told in writing\. Nothing more is said and nothing is asked\./)
    // No step ends sessions or changes a password at once, on a doubt: sessions end at the pause and at the switch-off alone (the story says the second too).
    expect(sentences(drawing).filter((sentence) => /\bpasswords?\b/i.test(sentence) && /\bat once\b|\bchange\b/i.test(sentence))).toEqual([])
    expect(sentences(drawing).filter((sentence) => /\bends? (its|the|every|all) sessions?\b/i.test(sentence)).map((sentence) => sentence.slice(0, 40))).toEqual(['At the hour that the HR lead sets, the r', 'End the sessions in which that data is o', 'At that hour, and not before, the respon'])
  })

  it('has a stand-in named beforehand for legal counsel and for the response lead, and never sends the team to the person whose account it is', () => {
    const drawing = doc()
    const triage = saidAt(drawing, 'Triage the alarm')
    expect(triage).toMatch(/If the account is that of the data owner or of the HR lead, go to legal counsel first: legal counsel names someone else for that role\. If it is that of legal counsel, go to whoever stands in for legal counsel, named in writing beforehand, and legal counsel is not told\. If it is your own, hand the response to whoever stands in for you and take no part in it\./)
    expect(triage).not.toMatch(/anyone in this response/)
    // Whose account it is comes before the first sentence that tells anyone: no later sentence tells a role about its own account.
    expect(triage.indexOf('If the account is that of the data owner')).toBeGreaterThan(0)
    // Who is named or stands in is the role from then on, in every step, so that no later sentence writes to the one whose account it is.
    expect(triage).toMatch(/and is it leaving right now\? If the account is that of the data owner or of the HR lead, /)
    expect(triage).toMatch(/take no part in it\. Whoever is named or stands in holds that role in every step of this drawing: where a step says legal counsel, the HR lead or the response lead, it means them\. The one whose account it is hears nothing from the response team\. Does it come from a place/)
    expect(triage.indexOf('If the account is that of the data owner')).toBeLessThan(triage.search(/\b(Tell|Ask|phone)\b/))
    expect(saidAt(drawing, ROLES.legal)).toMatch(/Names in writing beforehand who stands in when legal counsel cannot be reached or is the one whose account it is\./)
    expect(saidAt(drawing, ROLES.lead)).toMatch(/Has a stand-in, named in writing beforehand, who leads instead when the account is that of the response lead\./)
  })

  it('names, accuses and judges no person: it speaks of a staff account and of what it did', () => {
    const drawing = doc()
    const all = words(drawing)
    expect(all.length).toBeGreaterThan(90)
    // The drawing is named for what happens to data. The trade's word stands only as the name of a kind of case: once on the card, in one sentence of the Incident, and in the name of the playbook on the note.
    expect([drawing.name, card?.name, card?.id]).toEqual(['Data leaves through a staff account', 'Data leaves through a staff account', 'data-leaves-through-a-staff-account'])
    expect(sentences(drawing).filter((sentence) => /insider/i.test(sentence.replace(SOURCE.playbook, '')))).toEqual([KIND_OF_CASE])
    expect(all.filter((word) => JUDGING.test(word.replace(SOURCE.playbook, '').replace(KIND_OF_CASE, '')))).toEqual([])
    expect(card?.description.match(/insider/gi)).toHaveLength(1)
    expect([card?.name, card?.description].filter((word) => JUDGING.test((word ?? '').replace('(an insider threat)', '')))).toEqual([])
    expect((drawing.factory?.scenarios ?? []).flatMap((scenario) => [scenario.name, scenario.about, ...scenario.steps.flatMap((step) => [step.title ?? '', step.say, step.notes ?? ''])]).filter((word) => /insider/i.test(word))).toEqual([])
    // Blame is said only to refuse it.
    expect(sentences(drawing).filter((sentence) => /\bblame\b/i.test(sentence) && !/never who is to blame|without blame/i.test(sentence))).toEqual([])
    expect(saidAt(drawing, 'Staff account')).toMatch(/That says nothing about a person: someone else may have used the account, and an odd use can have an ordinary reason\.$/)
    expect(saidAt(drawing, 'Seal the evidence')).toMatch(/Say what happened, never why\.$/)
    expect(saidAt(drawing, 'End all access?')).toMatch(/The response team gives facts here and no opinion\.$/)
    // The row can fail: a sentence that judges is refused, one that speaks of the account is not.
    expect([JUDGING.test('The thief is confronted.'), JUDGING.test('Ask him why.'), JUDGING.test('A suspected employee.'), JUDGING.test('The staff account copied the files.')]).toEqual([true, true, true, false])
  })

  it('tells nobody to read what is private, the work mailbox and the work chat included: triage looks at the trail of what the account did', () => {
    const drawing = doc()
    expect(saidAt(drawing, 'Triage the alarm')).toMatch(/Look only at the trail of what the account did in the systems of the organisation: which data, when, where to\. Nobody opens its messages or files to read them, the work mailbox and the work chat included, and nobody asks the person: both are for legal counsel and the HR lead to decide\./)
    // What is private is named once, to say that it is nobody's to open.
    expect(sentences(drawing).filter((sentence) => /\b(private|personal)\b/i.test(sentence))).toEqual(['A copy outside, such as a private mailbox, drive or device, is not yours to open or delete: write down where it is, and legal counsel decides how it is asked back.'])
    expect(sentences(drawing).filter((sentence) => /\b(watch|monitor|follow|observe|track)(s|ed|ing)?\b/i.test(sentence) && !/monitoring tool|^Follows the playbook/i.test(sentence))).toEqual([])
  })

  it('leaves what happens to a person to the lawyers, in one line of the note, and the decision to legal counsel and the HR lead', () => {
    const drawing = doc()
    const [note] = Object.values(drawing.nodes).filter((node) => node.kind === 'note')
    expect(note.label.split('What happens to a person is for the lawyers of the organisation, not for this drawing.')).toHaveLength(2)
    // The note is small where the drawing opens: the last caption of the story says the line too.
    expect(drawing.factory?.scenarios?.[0].steps.at(-1)?.say).toContain('What happens to a person is for the lawyers of the organisation, not for this drawing.')
    const decides = saidAt(drawing, 'End all access?')
    expect(decides).toMatch(/^In charge: legal counsel\. Legal counsel decides this together with the HR lead, on what the evidence shows the account did and on what the HR lead knows of the work\./)
    const off = saidAt(drawing, 'Switch off the sign-in')
    expect(off).toMatch(/^In charge: the HR lead\. The HR lead sets the hour\. At that hour, and not before, the response lead adds a list of the open sessions beside the sealed evidence, then switches off the sign-in of the staff account and ends every session that was opened with it\./)
    expect(off).toMatch(/If, before that hour, other data starts to leave, or logs, the audit trail or the settings that say who outside the organisation may be given data are changed through the account, or it gives itself access, phone legal counsel, add a list of the open sessions beside the sealed evidence first, and take that access away as well, as the step Pause data access says\. Ordinary work, which changes and deletes files all day, is no reason\. The account is not deleted/)
    expect(off).toMatch(/hears of it from the HR lead, not from a screen that refuses the sign-in\.$/)
  })

  it('binds a yes to end all access to what ordinary work does not do, and closes only the ways by which this data left where the pause alone stands', () => {
    const drawing = doc()
    const decides = saidAt(drawing, 'End all access?')
    expect(decides).toMatch(/Yes, if the pause does not keep the data in: data left by a way that the pause cannot close, logs or the audit trail were deleted or changed through the account, the settings that say who outside the organisation may be given data were changed, or the account gave itself access or can give itself back what the pause took away\. Ordinary work, which changes and deletes files all day, is no reason\./)
    expect(sentences(drawing).filter((sentence) => /more than one way|something was deleted or changed|delete or change things/i.test(sentence))).toEqual([])
    const [story] = drawing.factory?.scenarios ?? []
    expect(story.steps.find((step) => step.title === 'Who decides')?.say).toBe('A way out is found that the pause cannot close. Legal counsel and the HR lead decide to end all access. An hour on this clock is a day or more in a real response; the rest takes days.')
    const close = saidAt(drawing, 'Close the ways out')
    expect(close).toMatch(/Write each one down, add it beside the sealed evidence with a check number of its own, and give the list to legal counsel\. Where legal counsel said no to a pause, close nothing without the yes of legal counsel\. Otherwise close those by which this data left and that lie in the systems of the organisation\. A way by which data only could leave is left open until the sign-in is switched off or legal counsel says yes\. Where only the pause stands, the account keeps the rest of its work\./)
    expect(close).toMatch(/New values go the same way: a password or secret that the account could read, and by which this data left, gets a new value now; every other that it could read only once the sign-in is switched off or on the word of legal counsel\. The password of the staff account itself is not changed here: that is the sign-in, which ends only by the decision of legal counsel and the HR lead\./)
    // The frame around the step says what the step says: no word closes every way out.
    expect(saidAt(drawing, 'Close and learn')).toBe('Close the ways by which this data left. Then learn from it, and change what let it happen.')
    expect(sentences(drawing).filter((sentence) => /\bevery way out\b/i.test(sentence))).toEqual([])
    expect(close).not.toMatch(/Every password and secret/)
  })

  it('says of the Evidence what a team can do: what is kept and from when, where, who reaches it, that it is only added to after the seal, and who ends it', () => {
    const drawing = doc()
    const evidence = saidAt(drawing, 'Evidence set aside')
    expect(evidence).toMatch(/^What is kept to show what happened, in a store of its own that the staff account cannot reach: a copy of the audit trail for that account, from well before the first odd use, the list of the data it reached, the access it had, its open sessions with where they came from, the links, the rules and the sign-in keys by which data was shared or sent on, and a list that says for each file who of the response team put it there, at what hour and with which tool\./)
    expect(evidence).toMatch(/Only whoever leads the response and whoever acts as legal counsel can reach it; if the account is that of one of them, the stand-in sees first that it can no longer reach the store\. Nothing in it is changed once it is sealed, only added to: the check numbers show that\. Legal counsel says how long it is kept and when it is destroyed\.$/)
    const seal = saidAt(drawing, 'Seal the evidence')
    expect(seal).toMatch(/who of the response team put it there, at what hour and with which tool, and its check number: a number worked out from the file that no longer fits once the file is changed\./)
    expect(seal).toMatch(/From now on nothing that is in the store is changed: what is found later is added beside it, with a check number of its own\. See that no log of that time is deleted by a timer\./)
    const close = saidAt(drawing, 'Close the ways out')
    expect(close).toMatch(/^In charge: the response lead\. The data owner says which data it is and whose\./)
    expect(close).toMatch(/Find every way by which data left through this staff account, or still could: /)
    // Who put a file into the store is asked, never who copied the data.
    expect(words(drawing).filter((word) => /who copied/i.test(word))).toEqual([])
  })

  it('tells legal counsel early whose data it is, and says one sentence about the law: what a careful organisation has had checked', () => {
    const drawing = doc()
    const law = sentences(drawing).filter((sentence) => /\bthe law\b|\blaws?\b|must be reported|within days/i.test(sentence))
    expect(law).toEqual(['Give legal counsel the list of what is kept and, in plain words, what the account did, which data left and whose it is, as soon as you know it and not at the end: whether and when that must be reported is for legal counsel to say, and a careful organisation has had that checked before an alarm comes.'])
    expect(saidAt(drawing, 'Seal the evidence')).toContain(law[0])
    expect(saidAt(drawing, 'Close the ways out')).toMatch(/Tell legal counsel what more you found\./)
  })

  it('gives each fork one way for doubt, named on its line, and says why doubt goes that way', () => {
    const drawing = doc()
    for (const fork of Object.values(drawing.nodes).filter(are('decision'))) expect(ways(drawing, fork.label).filter((way) => /\bnot sure\b/.test(way)), fork.label).toHaveLength(1)
    expect(saidAt(drawing, 'End all access?')).toMatch(/Doubt goes that way because the pause already keeps the data in\./)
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
    const column = (id: string): number => drawing.nodes[id].position.x
    expect(Object.values(drawing.edges).filter((edge) => column(edge.target.nodeId) < column(edge.source.nodeId))).toEqual([])
  })

  it('calls two acts by two names, to pause and to switch off, and means the staff account by every account', () => {
    const drawing = doc()
    const all = words(drawing)
    // What stands before the word account: never a second thing of that name, such as an account of a cloud.
    const before = all.flatMap((word) => [...word.matchAll(/(\S+)\s+accounts?\b/gi)].map((found) => found[1].toLowerCase()))
    expect(before.length).toBeGreaterThanOrEqual(20)
    expect([...new Set(before)].sort()).toEqual(['one', 'staff', 'that', 'the', 'which', 'whose'])
    // The pause is of the access to the data; what is switched off is the sign-in.
    expect(sentences(drawing).filter((sentence) => /\bpaus\w+\b/i.test(sentence) && /\bsign-in\b/i.test(sentence))).toEqual([])
    expect(sentences(drawing).filter((sentence) => /\bswitch(es|ed)? off\b/i.test(sentence) && !/sign-in|switched off it can do nothing/i.test(sentence))).toEqual([])
    // A key is always a sign-in key, a record is never said for two things, and no word is left for the reader to look up.
    expect(all.flatMap((word) => [...word.matchAll(/(\S+)\s+keys?\b/gi)].map((found) => found[1].toLowerCase())).filter((word) => word !== 'sign-in')).toEqual([])
    expect(all.filter((word) => /\brecord(s|ed|ing)?\b|\bcontain(s|ed|ing)?\b|\bchecksums?\b|\bexfiltrat\w*|\bforensic\w*|\bcustody\b|\brevok\w*|\bprivileges?\b|\bpermissions?\b/i.test(word))).toEqual([])
  })

  it('keeps one Evidence below, beside the things that the steps touch, and says no state of any shape', () => {
    const drawing = doc()
    expect(labels(on(drawing, 'What is involved'))).toEqual(['Evidence set aside', 'Audit trail', 'Sensitive data', 'Staff account'])
    expect(labels(Object.values(drawing.nodes).filter(are('incident-evidence')))).toEqual(['Evidence set aside'])
    expect(Object.values(drawing.nodes).filter((node) => node.state !== undefined)).toEqual([])
  })

  it('names its source on the note once, by the address and the commit, and says whose words and whose reading it is, where it goes further than its source, and that nothing is run', () => {
    const [note] = Object.values(doc().nodes).filter((node) => node.kind === 'note')
    for (const part of [SOURCE.playbook, SOURCE.address, `commit ${SOURCE.commit}`, 'in our own words, except here: the drawing looks at the alarm and may pause before a yes, where its source touches no access and looks at nothing before its lawyers say yes. Choose your way beforehand, in writing.', 'That this is information disclosure and repudiation is our own reading.', 'The app runs no step.', 'The step times are guesses: change them.', 'make it yours']) expect(note.label).toContain(part)
    expect(note.label.split('aws-incident-response-playbooks')).toHaveLength(2)
    expect([SOURCE.playbook, SOURCE.commit]).toEqual(['IRP-InsiderThreat', '6e2341d'])
    expect(saidAt(doc(), 'Pause data access')).toMatch(/Here the drawing goes further than its source, which touches no access before its lawyers say yes: choose your way beforehand, in writing\.$/)
  })

  it('holds no key, no twelve digits in a row, no resource name of a cloud, no command and no promise in any word', () => {
    const all = words(doc())
    const key = new RegExp(`\\b(A${'KIA'}|A${'SIA'})[A-Z0-9]{8,}|[A-Za-z0-9+/]{32,}`)
    const refused = [key, /\d{12}/, /\barn:/i, /\bSELECT\b|--[a-z]|\$\(|\baws [a-z]/, /\b(always|guarantee\w*|will never|cannot fail|is safe from)\b/i]
    expect(all.filter((word) => refused.some((pattern) => pattern.test(word)))).toEqual([])
  })

  it('says the words of a cloud maker only below and on the note', () => {
    const drawing = doc()
    const maker = /\b(aws|amazon|azure|google|gcp|cloudtrail|s3|ebs|kms|rds|iam|guardduty|macie|athena|cloudwatch|vpc)\b/i
    const below = new Set(on(drawing, 'What is involved').map((shape) => shape.explainedBy))
    const elsewhere = Object.entries(drawing.explanations ?? {}).filter(([id]) => !below.has(id)).flatMap(([, explanation]) => explanation.blocks.flatMap((block) => ('runs' in block ? block.runs.map((run) => run.text) : [])))
    const told = (drawing.factory?.scenarios ?? []).flatMap((scenario) => [scenario.name, scenario.about, ...scenario.steps.flatMap((step) => [step.title ?? '', step.say, step.notes ?? ''])])
    const names = [...Object.values(drawing.nodes).filter((node) => node.kind !== 'note').map((node) => node.label), ...Object.values(drawing.edges).map((edge) => edge.label)]
    expect([...elsewhere, ...told, ...names, card?.description ?? ''].filter((word) => maker.test(word))).toEqual([])
    expect(saidAt(drawing, 'Audit trail')).toMatch(/such as AWS CloudTrail/)
  })

  it('has 26 shapes, 27 at the most, no diagram inside, no shape that links to another drawing and no trust boundary', () => {
    const drawing = doc()
    expect(Object.keys(drawing.nodes)).toHaveLength(26)
    expect(Object.keys(drawing.nodes).length).toBeLessThanOrEqual(27)
    expect(drawing.diagrams).toBeUndefined()
    expect(Object.values(drawing.nodes).filter((node) => node.concept === 'diagram' || (node.concept?.startsWith('threat-') && node.concept !== STRIDE_MARK) || node.explodesTo !== undefined)).toEqual([])
  })

  it('leaves the roles, the things, the Incident and its mark out of a run, so that Build lists no finding unasked', () => {
    const drawing = doc()
    const taking = Object.values(drawing.nodes).filter((node) => resolveNodeFactory(drawing, node).role !== 'none')
    expect(labels(taking)).toEqual(['Bulk download seen', ...labels(steps(drawing))])
    expect(adviseFactory(drawing, readFactory(drawing)).map((finding) => finding.code)).toEqual([])
  })

  it('tells one story of at the most 14 steps, each with words for whoever leads the walk but the last', () => {
    const scenarios = doc().factory?.scenarios ?? []
    expect(scenarios.map((scenario) => scenario.name)).toEqual(['A staff account copies customer data'])
    const [story] = scenarios
    expect(story.steps.length).toBeLessThanOrEqual(14)
    expect(story.steps.filter((step) => !step.notes).map((step) => step.title)).toEqual(['Make it yours'])
    expect([story.load, story.expects ?? []]).toEqual(['one', []])
  })

  it('tells a story of hours inside a working day: the first hour holds the first copy and the pause, what follows takes hours, and the story says that a real response takes days', () => {
    const drawing = doc()
    const graph = readFactory(drawing)
    const [story] = drawing.factory?.scenarios ?? []
    const lead = simulate(graph, story, { part: 'lead' })
    expect(lead.ended).toBeGreaterThan(6 * HOUR)
    expect(lead.ended).toBeLessThan(8 * HOUR)
    expect(runHeadline(lead, graph)).toMatch(/^Done in \d+(\.\d+)? h$/)
    expect(story.steps.find((step) => step.title === 'Close the ways out')?.say).toMatch(/In a real response this takes days\.$/)
    expect(story.steps.find((step) => step.title === 'Who decides')?.say).toMatch(/An hour on this clock is a day or more in a real response; the rest takes days\.$/)
    expect(['Triage the alarm', 'Is data still leaving?', 'Copy evidence fast', 'Pause data access'].map((label) => takes(drawing, label)).reduce((sum, one) => sum + one, 0)).toBeLessThanOrEqual(HOUR)
    for (const long of ['Seal the evidence', 'Close the ways out']) expect(takes(drawing, long), long).toBeGreaterThanOrEqual(1.5 * HOUR)
    for (const long of ['End all access?', 'Review without blame']) expect(takes(drawing, long), long).toBeGreaterThanOrEqual(HOUR)
  })

  it('shows the caption of every step of the story whole: none is cut on its three lines', () => {
    const [story] = doc().factory?.scenarios ?? []
    expect(story.steps.filter((step) => captionCut(step.say) !== null).map((step) => step.title)).toEqual([])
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

describe.each(THEMES)('data leaves through a staff account, in the %s theme', (theme) => {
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
