import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { adviseFactory } from '../../factory/advice'
import { readFactory } from '../../factory/engine'
import { captionCut, titleCut } from '../../factory/story/captionFit'
import { isTour, resolveNodeFactory } from '../../model/factory'
import { groupsOf } from '../../model/group'
import type { ArchDocument, NodeItem, Scenario } from '../../model/types'
import { kindsLines } from '../../threats/kindsTold'
import { INCIDENT, STRIDE, STRIDE_MARK, kindsOfLabel, kindsSaid } from '../../threats/stride'
import { threatModelTold } from '../../threats/told'
import { SAMPLES } from '../index'
import { drawingProblems } from '../standards'
import { themesUnderTest } from '../testThemes'
import { RESPONSES, THREATS, sixThreatsAndResponses } from './sixThreats'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => sixThreatsAndResponses(theme)

const ID = 'six-threats-and-responses'
const card = SAMPLES.find((sample) => sample.id === ID)

const BOUNDARY = 'threat-trust-boundary'

const on = (drawing: ArchDocument, layer: string): NodeItem[] => {
  const id = drawing.layers.find(({ name }) => name === layer)?.id
  return Object.values(drawing.nodes).filter((node) => node.layerId === id)
}
const named = (drawing: ArchDocument, label: string): NodeItem => Object.values(drawing.nodes).find((node) => node.label === label && node.concept !== STRIDE_MARK) as NodeItem
const letters = (kinds: ReadonlyArray<{ letter: string }>): string => kinds.map((kind) => kind.letter).join(' ')

/** The words of a shape's explanation, as one string. */
const said = (drawing: ArchDocument, shape: NodeItem): string => (drawing.explanations?.[shape.explainedBy ?? '']?.blocks ?? []).flatMap((block) => ('runs' in block ? block.runs.map((run) => run.text) : [])).join(' ')

/** The mark that stands in the group of a shape. */
const markAt = (drawing: ArchDocument, shape: NodeItem): NodeItem => {
  const together = groupsOf(drawing).find((ids) => ids.includes(shape.id)) ?? []
  return together.map((id) => drawing.nodes[id]).find((node) => node.concept === STRIDE_MARK) as NodeItem
}

/** The shapes that the lines of a shape lead to, by their names. */
const leadsTo = (drawing: ArchDocument, from: NodeItem): string[] => Object.values(drawing.edges).filter((edge) => edge.source.nodeId === from.id).map((edge) => drawing.nodes[edge.target.nodeId].label)

/** The kind of threat that each shape of the bike share is marked with, and whether an Incident says that kind. */
const NAMED_AT: ReadonlyArray<readonly [shape: string, letter: string, response: boolean]> = [
  ['Gateway', 'S', true],
  ['Payments', 'E', true],
  ['Rentals database', 'I', true],
  ['Audit log', 'R', true],
  ['Dock events', 'T', false],
  ['Rentals', 'D', false],
]

/** The two Incidents, each with the letters of its mark in the order of the word STRIDE and the shapes that its lines lead down to. */
const INCIDENTS: ReadonlyArray<readonly [name: string, kinds: string, down: readonly string[]]> = [
  ['A stolen access key', 'S E', ['Gateway', 'Payments']],
  ['Data leaves through a staff account', 'R I', ['Audit log', 'Rentals database']],
]

/** What the reader of a threat model says of the kinds, to the letter. */
const KINDS_TOLD = [
  'Kinds of threat that STRIDE marks name',
  '- Spoofing: named at "Gateway"; has a response at "A stolen access key".',
  '- Tampering: named at "Dock events".',
  '- Repudiation: named at "Audit log"; has a response at "Data leaves through a staff account".',
  '- Information disclosure: named at "Rentals database"; has a response at "Data leaves through a staff account".',
  '- Denial of service: named at "Rentals".',
  '- Elevation of privilege: named at "Payments"; has a response at "A stolen access key".',
  'Named with no response in this document: Tampering and Denial of service.',
  'A kind has a response where a mark of that kind is grouped with an Incident in this document: by kind alone, not threat by threat.',
]

/** The stops of the story by the names of their shapes, in their order: a threat, then the Incident whose response covers it; last the two threats with no response. */
const STOPS = ['Gateway', 'A stolen access key', 'Payments', 'Rentals database', 'Audit log', 'Data leaves through a staff account', 'Dock events', 'Rentals']

/** The longest opening sentence that the list of stories shows whole. */
const OPENING_SEEN_WHOLE = 172

const stories = (drawing: ArchDocument): Scenario[] => drawing.factory?.scenarios ?? []

/** Every word of the stories of a drawing: the name, the opening sentence, and the title and the caption of each step. */
const told = (drawing: ArchDocument): string[] => stories(drawing).flatMap((story) => [story.name, story.about, ...story.steps.flatMap((step) => [step.title ?? '', step.say])])

describe('a bike share: six threats and which have a response', () => {
  it('is the tenth card of Security, opens flat, and says in one sentence what stands below, what above and what has no response', () => {
    expect(SAMPLES.filter((sample) => sample.category === 'security').map((sample) => sample.id).indexOf(ID)).toBe(9)
    expect(card?.name).toBe('A bike share: six threats and which have a response')
    expect(card?.name).toBe(doc().name)
    expect(card?.description).toBe('A threat model and incident response in one drawing: the six kinds of threat of STRIDE at six parts of a bike share, and two incidents that the team has a response for, with lines down to the threats they cover; tampering and denial of service have none yet.')
    expect(card?.opens).toEqual({ mode: '2d' })
  })

  it('names each of the six kinds once below, at the shape that its mark is grouped with', () => {
    const drawing = doc()
    const below = kindsSaid(drawing).filter((one) => !one.response)
    expect(below.map((one) => [drawing.nodes[one.shape].label, letters(one.kinds)])).toEqual(NAMED_AT.map(([shape, letter]) => [shape, letter]))
    expect(below.map((one) => letters(one.kinds)).sort()).toEqual(STRIDE.map((kind) => kind.letter).sort())
    expect(THREATS.map((threat) => threat.letter)).toEqual(STRIDE.map((kind) => kind.letter))
  })

  it('says two kinds at each of its two Incidents above: S E at the stolen access key, I R at the staff account', () => {
    const drawing = doc()
    const above = kindsSaid(drawing).filter((one) => one.response)
    expect(above.map((one) => [drawing.nodes[one.shape].label, drawing.nodes[one.shape].concept, letters(one.kinds)])).toEqual(INCIDENTS.map(([name, kinds]) => [name, INCIDENT, kinds]))
    expect(RESPONSES.map((response) => letters(kindsOfLabel(response.letters)))).toEqual(INCIDENTS.map(([, kinds]) => kinds))
  })

  it('has the reader of a threat model say all six kinds, the four with a response and the two without, to the letter', () => {
    expect(kindsLines(doc())).toEqual(KINDS_TOLD)
  })

  it('gives the reader of a threat model nothing to look at: no row, no level of trust, both flows over the boundary encrypted', () => {
    const told = threatModelTold(doc())
    expect('notRead' in told).toBe(false)
    if ('notRead' in told) return
    expect(told.rows).toEqual([])
    expect(told.read).toEqual({ boundaries: ['"Bike share cloud"'], shapes: 19, flows: 8, crossing: 2 })
    expect(told.crossings.map((crossing) => crossing.sentence)).toEqual([
      '"Rider\'s app" to "Gateway" says "ride requests HTTPS": into "Bike share cloud".',
      '"Dock" to "Gateway" says "bike taken or back MQTT over TLS": into "Bike share cloud".',
    ])
  })

  it('draws from each Incident one line down to every shape whose kind it says, and none to the two kinds with no response', () => {
    const drawing = doc()
    for (const [name, , down] of INCIDENTS) expect([...leadsTo(drawing, named(drawing, name))].sort(), name).toEqual([...down].sort())
    const struck = Object.values(drawing.edges).filter((edge) => drawing.nodes[edge.source.nodeId].concept === INCIDENT || drawing.nodes[edge.target.nodeId].concept === INCIDENT)
    expect(struck.map((edge) => drawing.nodes[edge.target.nodeId].label).sort()).toEqual(NAMED_AT.filter(([, , response]) => response).map(([shape]) => shape).sort())
    // A line down: it begins on the layer above and ends on the bike share.
    for (const edge of struck) expect([drawing.nodes[edge.source.nodeId].layerId, drawing.nodes[edge.target.nodeId].layerId]).toEqual([drawing.layers[1].id, drawing.layers[0].id])
  })

  it('lays the bike share below in one trust boundary and the Incidents on a layer of their own above', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['The bike share', 'Incident response'])
    const boundaries = Object.values(drawing.nodes).filter((node) => node.concept === BOUNDARY)
    expect(boundaries.map((node) => node.label)).toEqual(['Bike share cloud'])
    const [frame] = boundaries
    const inside = (node: NodeItem): boolean => Math.abs(node.position.x - frame.position.x) + node.size.width / 2 <= frame.size.width / 2 && Math.abs(node.position.z - frame.position.z) + node.size.depth / 2 <= frame.size.depth / 2
    for (const [shape] of NAMED_AT) {
      expect(inside(named(drawing, shape)), shape).toBe(true)
      expect(inside(markAt(drawing, named(drawing, shape))), `the mark of ${shape}`).toBe(true)
    }
    expect(['Rider\'s app', 'Dock'].map((shape) => inside(named(drawing, shape)))).toEqual([false, false])
    expect(on(drawing, 'Incident response').map((node) => node.concept)).toEqual([INCIDENT, STRIDE_MARK, INCIDENT, STRIDE_MARK])
    // On the plan an Incident and its mark stand north of the boundary, over no shape of the bike share.
    for (const above of on(drawing, 'Incident response')) expect(above.position.z + above.size.depth / 2).toBeLessThan(frame.position.z - frame.size.depth / 2)
  })

  it('has each mark of the bike share say the sentence of its kind first, then what it means there and whether a response is drawn for it', () => {
    const drawing = doc()
    for (const [shape, letter, response] of NAMED_AT) {
      const kind = STRIDE.find((one) => one.letter === letter)
      const words = said(drawing, markAt(drawing, named(drawing, shape)))
      expect(words.startsWith(`${kind?.name}: ${kind?.means} Here: `), shape).toBe(true)
      const drawn = INCIDENTS.find(([, , down]) => down.includes(shape))?.[0]
      expect(words.endsWith(response ? `A response is drawn for it: follow the dashed line up to the red shape "${drawn}". A response is what the team does once it has happened: it prevents nothing.` : 'No response is drawn for it yet.'), shape).toBe(true)
    }
  })

  it('names, at each Incident, the example of the tab Security that walks a response of its kind for another system, by the name of its card', () => {
    const drawing = doc()
    for (const response of RESPONSES) {
      const walked = SAMPLES.find((sample) => sample.name === response.walkedBy)
      expect(walked?.category, response.walkedBy).toBe('security')
      expect(said(drawing, named(drawing, response.label))).toContain(`The team has a response for it. The example "${response.walkedBy}" (Browse examples, Security) walks a response of this kind step by step, for another system: the bike share's own would name its own parts and roles, and who may switch what off.`)
    }
    // No shape is a door that does not open: no Diagram, no diagram inside, no link out.
    expect(Object.values(drawing.nodes).filter((node) => node.concept === 'diagram' || node.explodesTo !== undefined)).toEqual([])
    expect(drawing.diagrams).toBeUndefined()
  })

  it('says in its note that tampering and denial of service have no response yet and that the sample leaves the gap open, in the room that the note has', () => {
    const note = Object.values(doc().nodes).find((node) => node.kind === 'note')?.label ?? ''
    expect(note).toContain('Tampering and denial of service have no response yet. The sample leaves that gap open so that you see how a gap looks: in your own drawing, a mark with no line to it is a question for the team.')
    expect(note).toContain('two incidents that the team has prepared a response for; neither has happened.')
    expect(note).toContain('A dashed line is a response, not a flow of data: it leads down to a threat that the response covers.')
    expect(note.endsWith('A sample, not official advice: make it yours.')).toBe(true)
    expect(note.length).toBeLessThanOrEqual(620)
  })

  it('says of no gap that it is there on purpose, of no response that it is on a layer above or on this tab, and of no kind that every threat of it is covered', () => {
    const drawing = doc()
    const explained = Object.values(drawing.explanations ?? {}).flatMap((explanation) => explanation.blocks.flatMap((block) => ('runs' in block ? block.runs.map((run) => run.text) : [])))
    const words = [drawing.name, ...Object.values(drawing.nodes).map((node) => node.label), ...Object.values(drawing.edges).map((edge) => edge.label), ...explained, card?.name ?? '', card?.description ?? '', ...told(drawing)]
    expect(words.filter((word) => /on purpose|layer above|on this tab|of its kinds|of their kinds/i.test(word))).toEqual([])
  })

  it('says at each Incident what could go wrong, never that it went wrong, and which threats its response covers', () => {
    const drawing = doc()
    for (const [name, , down] of INCIDENTS) {
      const words = said(drawing, named(drawing, name))
      expect(words.startsWith('What could go wrong, as the team would name it on the day: '), name).toBe(true)
      expect(words, name).not.toMatch(/went wrong/)
      expect(words, name).toContain(`The mark above it says its kinds of threat`)
      expect(words, name).toContain(`Its dashed lines lead down to the threats its response covers: ${down.join(' and ')}.`)
    }
  })

  it('draws the line of a response dashed and with no head at either end, so that it is not read as a flow of data', () => {
    const drawing = doc()
    const struck = Object.values(drawing.edges).filter((edge) => drawing.nodes[edge.source.nodeId].concept === INCIDENT)
    expect(struck).toHaveLength(4)
    for (const edge of struck) expect([edge.style.dash, edge.style.arrowStart, edge.style.arrowEnd], edge.id).toEqual(['dashed', 'none', 'none'])
  })

  it('says that the gateway is the way in for riders and docks, that staff reach the data another way, and names a staff account at the database and at the log', () => {
    const drawing = doc()
    expect(said(drawing, named(drawing, 'Gateway'))).toBe('The one way in for riders and docks. It takes a request only from a rider who signed in, and an event only from a dock that signed it. Staff reach the data another way, which this drawing does not show.')
    expect(said(drawing, markAt(drawing, named(drawing, 'Rentals database')))).toContain('Here: a staff account that has no need of it copies out of the database where every rider rode.')
    expect(said(drawing, markAt(drawing, named(drawing, 'Audit log')))).toContain('Here: a staff account reads or changes a ride, and the log is changed or runs out before anyone has kept a copy: then nobody can show which account it was.')
    expect(said(drawing, named(drawing, 'Bike share cloud'))).toContain('Inside is not safe for that: all six marks lie inside.')
  })

  it('is made of shapes that stand already: 19 shapes of the packs Threat modelling and Incident response and one note', () => {
    const drawing = doc()
    expect(Object.keys(drawing.nodes)).toHaveLength(20)
    expect([...new Set(Object.values(drawing.nodes).map((node) => node.concept ?? node.kind))].sort()).toEqual([INCIDENT, 'note', 'threat-data-store', 'threat-process', STRIDE_MARK, BOUNDARY].sort())
  })

  it('has no shape that takes part in a run, so that Build lists no finding, and holds one story, a tour', () => {
    const drawing = doc()
    expect(Object.values(drawing.nodes).filter((node) => resolveNodeFactory(drawing, node).role !== 'none').map((node) => node.label)).toEqual([])
    expect(adviseFactory(drawing, readFactory(drawing)).map((finding) => finding.code)).toEqual([])
    expect(stories(drawing).map((story) => [story.name, isTour(story)])).toEqual([['From a threat to its response', true]])
  })

  it('tells its story at eight shapes at the most, from a threat to the Incident whose response covers it, with no hop and no start, and nothing of it is cut', () => {
    const drawing = doc()
    const [story] = stories(drawing)
    expect(story?.steps.length).toBeLessThanOrEqual(8)
    expect(story?.steps.map((step) => drawing.nodes[step.at?.node ?? '']?.label)).toEqual(STOPS)
    expect(story?.steps.filter((step) => step.hops.length > 0 || !step.title?.trim() || !step.say.trim())).toEqual([])
    expect(story?.starts).toEqual([])
    expect(story?.about.length).toBeLessThanOrEqual(OPENING_SEEN_WHOLE)
    expect([captionCut(story?.about ?? ''), ...(story?.steps ?? []).flatMap((step) => [captionCut(step.say), titleCut(step.title ?? '')])].filter((cut) => cut !== null)).toEqual([])
  })

  it('calls the marks purple in its story, as the note does, and never violet', () => {
    const words = told(doc())
    expect(words.filter((word) => /purple/.test(word))).not.toEqual([])
    expect(words.filter((word) => /violet/i.test(word))).toEqual([])
  })

  it('says at its last two stops that no response is drawn yet, and at the last that the sample leaves the gap open', () => {
    const [story] = stories(doc())
    expect(story?.steps.slice(-2).map((step) => step.say.includes('No response is drawn for it yet.'))).toEqual([true, true])
    expect(story?.steps.at(-1)?.say).toContain('The sample leaves the gap open so that you see how a gap looks.')
  })

  it('opens its story by the counts that the drawing draws: six threats, two responses over four of them, two threats with none', () => {
    const [story] = stories(doc())
    expect(story?.about).toContain('six threats')
    expect(story?.about).toContain('Two responses that the team has prepared cover four of them')
    expect(story?.about).toContain('for two threats no response is drawn yet')
    expect(story?.about).not.toMatch(/each threat/)
  })

  it('calls a purple mark a kind of threat at its first stop, as the marks at the Incidents name two kinds each', () => {
    const [story] = stories(doc())
    expect(story?.steps[0]?.say.startsWith('A purple mark names a kind of threat. ')).toBe(true)
  })

  it('says at Payments what makes the threat elevation of privilege, and of the dashed line that leads there, not of every dashed line, that it is a response', () => {
    const drawing = doc()
    const atPayments = stories(drawing)[0]?.steps.find((step) => drawing.nodes[step.at?.node ?? '']?.label === 'Payments')?.say
    expect(atPayments).toContain('could pay money back to any card, a right nobody gave them.')
    expect(atPayments).toContain('The other dashed line leads here: ')
    expect(told(drawing).filter((word) => /A dashed line is/.test(word))).toEqual([])
  })

  it('keeps a view "Overview" for the 3D view', () => {
    expect(doc().views.map((view) => view.name)).toEqual(['Overview'])
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('a bike share: six threats and which have a response, in the %s theme', (theme) => {
  it('meets the standard of the examples for how it is drawn', () => {
    expect(drawingProblems(doc(theme))).toEqual([])
  })

  it('leaves the check of a drawing nothing to say', () => {
    expect(checkDocument(doc(theme)).map((finding) => `${finding.kind}: ${finding.message}`)).toEqual([])
  })
})
