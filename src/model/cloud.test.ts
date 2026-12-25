import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { shapeThemes } from '../art/registry'
import { zoneContents } from '../commands/move'
import { shippedPacks } from '../packs/shipped'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory, zoneOfNode } from './factory'
import type { ArchDocument, NodeItem } from './types'
import { parseDocument, serializeDocument } from './validate'

/**
 * The zones of the pack "Cloud" (builtin/cloud): where a system runs on a cloud, from the account down to a subnet
 * and a security group. Each is a zone, which holds other shapes and takes no part in a run; a zone has no
 * picture, so each looks the same in every icon set. No name and no hint says a vendor: a vendor's word stands
 * only among the words a zone is also found by.
 */
const zone = (part: string, name: string, fill: string | undefined, words?: string) => ({ id: `cloud-${part}`, name, fill, words })
const ZONES = [
  zone('account', 'Cloud account', undefined, 'subscription'),
  zone('region', 'Region', '#45b6ff'),
  zone('virtual-network', 'Virtual network', '#8f7df2', 'vpc vnet'),
  zone('availability-zone', 'Availability zone', '#8a94a6', 'az'),
  zone('public-subnet', 'Public subnet', '#2fc55e'),
  zone('private-subnet', 'Private subnet', '#3d6dff'),
  zone('security-group', 'Security group', '#ff9a3d'),
]
const IDS: readonly string[] = ZONES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'cloud')
/** A set that the app does not have: a diagram that names one still draws a zone as a zone. */
const AWAY = 'no-such-set'

describe('the zones of the pack "Cloud"', () => {
  it('are the files of the pack, in the order from the account down to a subnet and a security group', () => {
    expect(pack()?.name).toBe('Cloud')
    expect(pack()?.shapes.map((one) => one.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => IDS.includes(spec.id)).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack that says what it is, when to use it and how its zones go together', () => {
    expect(pack()?.about).toBe('The frames of a cloud drawing as zones, from an account and a region down to a subnet and a security group.')
    expect(pack()?.use).toBe('When a drawing must show where each part of a system runs on a cloud and what the internet can reach. For the shapes that go inside, see Architecture.')
    expect(pack()?.together).toBe('Nest them as your cloud does. Often a cloud account holds a region, a region holds a virtual network, and the network holds availability zones with public and private subnets. A security group stands round the shapes that share its rules.')
  })

  it('stand in Architecture between the shapes of the Open Factory Spec and the abstract bindings, each a zone under its name, which is its label', () => {
    for (const { id, name } of ZONES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind: 'zone' })
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id)
    const first = architecture.indexOf(IDS[0])
    expect(architecture.slice(first, first + IDS.length)).toEqual(IDS)
    const before = SHIPPED_PACKS.find((taken) => taken.id === 'open-factory')?.shapes.map((one) => one.id) ?? []
    expect(before).toContain(architecture[first - 1])
    expect(architecture[first + IDS.length]).toBe('abstract-definition')
  })

  it('say a vendor in no name and in no hint, and are found by a vendor’s word only where their files list it', () => {
    const vendors = ['aws', 'amazon', 'azure', 'microsoft', 'google', 'gcp', 'oracle', 'alibaba', 'vpc', 'vnet']
    for (const id of IDS) {
      const said = `${concept(id).name} ${concept(id).hint}`.toLowerCase().split(/[^a-z0-9]+/)
      expect(said.filter((word) => vendors.includes(word)), id).toEqual([])
    }
    expect(Object.fromEntries(ZONES.map(({ id }) => [id, concept(id).words]))).toEqual(Object.fromEntries(ZONES.map(({ id, words }) => [id, words])))
  })

  it('take no part in a run, as Boundary takes none', () => {
    const drawing = createDocument()
    const runOf = (id: string) => resolveNodeFactory(drawing, createNode({ concept: id, layerId: drawing.layers[0].id }))
    for (const id of IDS) expect(runOf(id), id).toEqual(runOf('boundary'))
  })

  it('say in their files that they take no part in a run, and neither what they are like nor a sign nor a plain outline', () => {
    const files = shippedPacks().find((taken) => taken.id === 'cloud')?.shapes ?? []
    expect(files.map((file) => file.id).sort()).toEqual([...IDS].sort())
    for (const file of files) {
      const said = JSON.parse(file.text) as Record<string, unknown>
      expect(said.run, file.id).toEqual({ role: 'none' })
      expect(Object.keys(said).filter((key) => ['like', 'glyph', 'plain', 'label'].includes(key)), file.id).toEqual([])
    }
  })
})

describe('a zone of the pack "Cloud"', () => {
  it('is a zone in every icon set and in a set the app does not have, with no picture, in its own colour', () => {
    const plain = conceptLook(concept('boundary'), 'classic').style.fill
    for (const theme of [...shapeThemes().map((set) => set.id), AWAY]) {
      for (const { id, fill } of ZONES) {
        const look = conceptLook(concept(id), theme)
        expect({ kind: look.kind, art: look.art, fill: look.style.fill }, `${id} in ${theme}`).toEqual({ kind: 'zone', art: undefined, fill: fill ?? plain })
      }
    }
  })

  it('has a colour that no zone it usually stands in or holds has: no two that nest are alike', () => {
    const nests = [
      ['account', 'region'],
      ['region', 'virtual-network'],
      ['virtual-network', 'availability-zone'],
      ['availability-zone', 'public-subnet'],
      ['availability-zone', 'private-subnet'],
      ['public-subnet', 'security-group'],
      ['private-subnet', 'security-group'],
    ]
    const fillOf = (part: string) => conceptLook(concept(`cloud-${part}`), 'classic').style.fill
    for (const [outer, inner] of nests) expect(fillOf(outer), `${outer} and ${inner}`).not.toBe(fillOf(inner))
  })
})

describe('finding the zones of the pack "Cloud"', () => {
  const entries = libraryEntries()
  const found = (typed: string) => searchLibrary(entries, typed)
  const leads = (typed: string): string | undefined => found(typed).entries[found(typed).best]?.id
  const lists = (typed: string): string[] => found(typed).entries.map((entry) => entry.id)

  it.each(ZONES.map((one) => [one.name.toLowerCase(), one.id]))('"%s", the whole name of a zone of the pack, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['vnet', 'cloud-virtual-network'],
    ['subnet', 'cloud-public-subnet'],
    ['subscription', 'cloud-account'],
  ])('"%s", a word that found nothing before the pack came, leads to a zone of it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['account', 'cloud-account'],
    ['zone', 'cloud-availability-zone'],
    ['network', 'cloud-virtual-network'],
  ])('"%s", the last word of a zone’s name, leads to that zone in the Library, where an older shape found by an everyday word led', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it('"group", the last word of the name Security group, leads in the Library to the shape Group of the pack "Identity parts", whose whole name it is and which came later; the zone is listed under it and leads for its own name', () => {
    expect(leads('group')).toBe('identity-parts-group')
    expect(found('group').entries.map((entry) => entry.id)).toContain('cloud-security-group')
    expect(leads('security group')).toBe('cloud-security-group')
  })

  it.each([
    ['vpc', 'boundary', 'cloud-virtual-network'],
    ['az', 'azure-devops', 'cloud-availability-zone'],
    ['project', 'strands-labs', 'cloud-account'],
    ['security', 'security-scan', 'cloud-security-group'],
    ['cloud', 'cloud-session', 'cloud-account'],
  ])('"%s" still leads to the shape it led to before the pack came, "%s", and lists the zone too', (typed, id, listed) => {
    expect(leads(typed)).toBe(id)
    expect(lists(typed)).toContain(listed)
  })

  it.each([
    ['aws', 'bedrock'],
    ['aws account', 'aws-context'],
  ])('"%s" still leads to the shape it led to before the pack came, "%s", and finds no zone: the words of Cloud account name no vendor', (typed, id) => {
    expect(leads(typed)).toBe(id)
    expect(lists(typed).filter((listed) => IDS.includes(listed))).toEqual([])
  })

  it('an agent that asks the catalogue finds each zone first by its whole name', () => {
    for (const { id, name } of ZONES) expect(findConcepts(name)[0]?.id, name).toBe(id)
  })
})

describe('a drawing with the seven', () => {
  const labelled = (doc: ArchDocument, label: string): NodeItem => Object.values(doc.nodes).find((node) => node.label === label)!
  /** The zones a shape stands in, from the one right round it outwards. */
  const standsIn = (doc: ArchDocument, label: string): string[] => {
    const zones: string[] = []
    for (let at = zoneOfNode(doc, labelled(doc, label)); at; at = zoneOfNode(doc, at)) zones.push(at.label)
    return zones
  }
  const DEEP = ['Private subnet', 'Availability zone', 'Virtual network', 'Region', 'Cloud account']
  /** A service in a private subnet, in an availability zone, in a virtual network, in a region, in a cloud account: each zone laid with room for the next. */
  const NESTED: Op[] = [
    { op: 'addShape', concept: 'cloud-account', size: { width: 1800, depth: 1400 } },
    { op: 'addShape', concept: 'cloud-region', in: 'Cloud account', size: { width: 1500, depth: 1100 } },
    { op: 'addShape', concept: 'cloud-virtual-network', in: 'Region', size: { width: 1200, depth: 800 } },
    { op: 'addShape', concept: 'cloud-availability-zone', in: 'Virtual network', size: { width: 900, depth: 500 } },
    { op: 'addShape', concept: 'cloud-private-subnet', in: 'Availability zone' },
    { op: 'addShape', concept: 'service', in: 'Private subnet' },
  ]
  const deep = (...then: Op[]): ArchDocument => applyOps(createDocument('A booking site'), [...NESTED, ...then]).doc
  const places = (doc: ArchDocument) => Object.fromEntries(Object.values(doc.nodes).map((node) => [node.label, { ...node.position, ...node.size }]))

  it('is saved and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('A cloud'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.concept)).toEqual(IDS)
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(ZONES.map((one) => one.name))
  })

  it('holds a zone in a zone five deep: a shape in the innermost stands in all five, from the subnet out to the account', () => {
    expect(standsIn(deep(), 'Service')).toEqual(DEEP)
    expect(standsIn(deep(), 'Availability zone')).toEqual(DEEP.slice(2))
  })

  it('carries everything in the outermost zone when that zone is moved by the pointer or by keys: the four zones in it and the shape', () => {
    const doc = deep()
    expect(zoneContents(doc, labelled(doc, 'Cloud account')).map((node) => node.label).sort()).toEqual([...DEEP.slice(0, 4), 'Service'].sort())
    expect(zoneContents(doc, labelled(doc, 'Availability zone')).map((node) => node.label).sort()).toEqual(['Private subnet', 'Service'])
  })

  it('loses nothing when the outermost zone is made larger by an operation: every zone and the shape stay where they stood, the shape in all five', () => {
    const before = places(deep())
    const sized = deep({ op: 'updateShape', shape: 'Cloud account', size: { width: 2400, depth: 1800 } })
    expect(places(sized)).toEqual({ ...before, 'Cloud account': { ...before['Cloud account'], width: 2400, depth: 1800 } })
    expect(standsIn(sized, 'Service')).toEqual(DEEP)
  })

  it('loses nothing when the outermost zone is removed: the four zones in it and the shape stay where they stood, the shape in the four', () => {
    const before = places(deep())
    const removed = deep({ op: 'removeShape', shape: 'Cloud account' })
    const { 'Cloud account': _gone, ...rest } = before
    expect(places(removed)).toEqual(rest)
    expect(standsIn(removed, 'Service')).toEqual(DEEP.slice(0, 4))
  })
})
