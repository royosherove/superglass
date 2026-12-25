import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { shippedPacks } from '../packs/shipped'
import { MAKER_SHAPES } from '../testing/makerPacks'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory, zoneOfNode } from './factory'
import type { ArchDocument } from './types'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Network" (builtin/network): the devices of a computer network, from a router and a
 * switch to a server, and three zones for a site, a rack and a VLAN. Icon tiles draws each device with a tile of
 * its own; the other sets show the picture of the built-in shape it is most like. A zone has no picture and
 * looks the same in every icon set. No name, no hint and no word says a maker of network gear.
 */
const device = (part: string, name: string, kind: string, fill: string, sign: string, wears: string) => ({ id: `net-${part}`, name, kind, fill, sign, wears })
const DEVICES = [
  device('router', 'Router', 'ellipse', '#6f8cff', 'route', 'gateway'),
  device('switch', 'Switch', 'roundedBox', '#4fd1a5', 'arrow-right-left', 'gateway'),
  device('firewall', 'Firewall', 'box', '#ff6b5a', 'flame', 'egress-gateway'),
  device('load-balancer', 'Load balancer', 'hexagon', '#b79cff', 'custom:load-balancer', 'gateway'),
  device('server', 'Server', 'box', '#aab8d4', 'server-cog', 'computer'),
  device('access-point', 'Access point', 'ellipse', '#ffb84d', 'custom:access-point', 'gateway'),
  device('modem', 'Modem', 'roundedBox', '#b5d85a', 'custom:modem', 'gateway'),
  device('internet', 'Internet', 'cloud', '#8ecdf7', 'custom:internet', 'external'),
]
const zone = (part: string, name: string, fill: string) => ({ id: `net-${part}`, name, kind: 'zone', fill })
const ZONES = [zone('site', 'Site', '#2fc55e'), zone('rack', 'Rack', '#8a94a6'), zone('vlan', 'VLAN', '#8f7df2')]
const SHAPES = [...DEVICES, ...ZONES]
const IDS: readonly string[] = SHAPES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'network')
const SIGNS = signs as Record<string, { glyph: string }>

describe('the shapes of the pack "Network"', () => {
  it('are the files of the pack: the eight devices, from what faces the internet to the internet itself, and then the three zones', () => {
    expect(pack()?.name).toBe('Network')
    expect(pack()?.shapes.map((one) => one.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('net-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack that says what it is, when to use it and how its shapes go together', () => {
    expect(pack()?.about).toBe('The devices of a computer network as shapes, from a router to a server, with zones for a site, a rack and a VLAN.')
    expect(pack()?.use).toBe('When a drawing shows the devices of an office, a site or a data room and how they are joined. For the frames of a cloud, see Cloud; for services, Architecture.')
    expect(pack()?.together).toBe('The Internet reaches a site by its Modem and Router, with a Firewall behind them. Switches join Servers and Access points; a Load balancer stands in front of several Servers. A Site holds Racks; a VLAN goes round the devices it keeps apart.')
  })

  it('stand in Architecture after every older shape of it, the services of a cloud maker left out, each under its name, which is its label, with its outline and its colour', () => {
    for (const { id, name, kind, fill } of SHAPES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, style: { fill } })
    const ofDataPlatforms = new Set(SHIPPED_PACKS.find((pack) => pack.id === 'data-platforms')?.shapes.map((shape) => shape.id))
    const ofAMaker = new Set(MAKER_SHAPES.map((shape) => shape.id))
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture' && !ofAMaker.has(spec.id) && !spec.id.startsWith('programs-') && !ofDataPlatforms.has(spec.id) && !spec.id.startsWith('threat-') && !spec.id.startsWith('incident-') && !spec.id.startsWith('data-parts-') && !spec.id.startsWith('identity-parts-')).map((spec) => spec.id)
    expect(architecture.slice(-IDS.length)).toEqual(IDS)
  })

  it('say in their files nothing of a run where they are devices and that they take no part where they are zones; none says what it is like, a sign, a plain outline or a label', () => {
    const files = shippedPacks().find((taken) => taken.id === 'network')?.shapes ?? []
    expect(files.map((file) => file.id).sort()).toEqual([...IDS].sort())
    for (const file of files) {
      const said = JSON.parse(file.text) as Record<string, unknown>
      expect(said.run, file.id).toEqual(ZONES.some((one) => one.id === file.id) ? { role: 'none' } : undefined)
      expect(Object.keys(said).filter((key) => ['like', 'glyph', 'plain', 'label'].includes(key)), file.id).toEqual([])
    }
  })

  it('run a device as a plain step, as API gateway runs, and a zone not at all, as Boundary', () => {
    const drawing = createDocument()
    const runOf = (id: string) => resolveNodeFactory(drawing, createNode({ concept: id, layerId: drawing.layers[0].id }))
    for (const { id } of DEVICES) expect(runOf(id), id).toEqual(runOf('gateway'))
    for (const { id } of ZONES) expect(runOf(id), id).toEqual(runOf('boundary'))
  })

  it('say a maker of network gear in no name, no hint and no word', () => {
    const makers = ['cisco', 'juniper', 'aruba', 'ubiquiti', 'unifi', 'netgear', 'fortinet', 'mikrotik', 'huawei', 'arista', 'meraki', 'f5']
    for (const id of IDS) {
      const said = `${concept(id).name} ${concept(id).hint} ${concept(id).words ?? ''}`.toLowerCase().split(/[^a-z0-9]+/)
      expect(said.filter((word) => makers.includes(word)), id).toEqual([])
    }
  })

  it('come in a pack that stays off the left bar and is no cloud maker’s: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('network')
  })
})

describe('how a device of the pack "Network" is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in its own colour, and no two of the eight are alike', () => {
    for (const { id, fill } of DEVICES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(fill)
    }
    expect(new Set(DEVICES.map(({ id }) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(DEVICES.length)
  })

  it('is the tile that the app’s own tile maker draws with the sign of its row in the table of signs, and the tile shows that sign', () => {
    for (const { id, sign } of DEVICES) {
      expect(SIGNS[id]?.glyph, id).toBe(sign)
      const made = fallbackTile({ ...concept(id), glyph: sign })
      expect(made, id).toContain('data-role="mark"')
      expect(packArtwork(`tiles/${id}`), id).toEqual(parseArtwork(made as string).artwork)
    }
  })

  it('wears, in each of the other sets, that set’s picture of the built-in shape it is most like', () => {
    expect(others).toHaveLength(7)
    for (const { id, wears } of DEVICES) {
      expect(wearsPictureOf(id), id).toBe(wears)
      for (const set of others) {
        expect(conceptLook(concept(id), set).art, `${id} in ${set}`).toBe(`${set}/${id}`)
        expect(packArtwork(`${set}/${id}`), `${id} in ${set}`).toEqual(packArtwork(`${set}/${wears}`))
      }
    }
  })

  it('is its outline in its colour in Classic shapes', () => {
    for (const { id, kind, fill } of DEVICES) {
      const look = conceptLook(concept(id), 'classic')
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, id).toEqual({ kind, art: undefined, fill })
    }
  })

  it('has a sign that no other of the eight has, and no other shape of Architecture, of Flow, of Environments or of a cloud maker’s pack', () => {
    const mine = DEVICES.map((one) => one.sign)
    expect(new Set(mine).size).toBe(DEVICES.length)
    const ofAMaker = new Set(cloudMakers().flatMap((maker) => maker.shapes.map((one) => one.id)))
    const neighbours = CONCEPTS.filter((spec) => (['Architecture', 'Flow', 'Environments'].includes(spec.group) || ofAMaker.has(spec.id)) && !IDS.includes(spec.id))
    expect(neighbours.length).toBeGreaterThan(ofAMaker.size)
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph) || (spec.glyph !== undefined && mine.includes(spec.glyph))).map((spec) => spec.id)).toEqual([])
  })
})

describe('a zone of the pack "Network"', () => {
  it('is a zone in every icon set, with no picture, in its own colour', () => {
    for (const theme of shapeThemes().map((set) => set.id)) {
      for (const { id, fill } of ZONES) {
        const look = conceptLook(concept(id), theme)
        expect({ kind: look.kind, art: look.art, fill: look.style.fill }, `${id} in ${theme}`).toEqual({ kind: 'zone', art: undefined, fill })
      }
    }
  })

  it('has a colour that neither of the two others has: a Rack in a Site and a VLAN across them are told apart', () => {
    expect(new Set(ZONES.map(({ id }) => conceptLook(concept(id), 'classic').style.fill)).size).toBe(ZONES.length)
  })
})

describe('finding the shapes of the pack "Network"', () => {
  const entries = libraryEntries()
  const found = (typed: string) => searchLibrary(entries, typed)
  const leads = (typed: string): string | undefined => found(typed).entries[found(typed).best]?.id

  it.each(SHAPES.map((one) => [one.name.toLowerCase(), one.id]))('"%s", the whole name of a shape of the pack, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each(['wifi', 'wlan'])('"%s", a word that people type for an Access point and that found nothing before, leads to it in the Library', (typed) => {
    expect(leads(typed)).toBe('net-access-point')
  })

  it.each([
    ['network', 'cloud-virtual-network'],
    ['net', 'cloud-virtual-network'],
    ['serv', 'service-twin'],
    ['access', 'access-policy'],
    ['lan', 'factory-stage'],
  ])('"%s" still leads to the shape it led to before the pack came: "%s"', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it('an agent that asks the catalogue finds each shape among the first three by its whole name', () => {
    for (const { id, name } of SHAPES) expect(findConcepts(name).slice(0, 3).map((one) => one.id), name).toContain(id)
  })
})

describe('a drawing with the eleven', () => {
  /** The zones a shape stands in, from the one right round it outwards. */
  const standsIn = (doc: ArchDocument, label: string): string[] => {
    const zones: string[] = []
    for (let at = zoneOfNode(doc, Object.values(doc.nodes).find((node) => node.label === label)!); at; at = zoneOfNode(doc, at)) zones.push(at.label)
    return zones
  }

  it('is saved and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('An office'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.concept)).toEqual(IDS)
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(SHAPES.map((one) => one.name))
  })

  it('holds a Rack in a Site and a VLAN in the Rack: a Server in the VLAN stands in all three', () => {
    const nested: Op[] = [
      { op: 'addShape', concept: 'net-site', size: { width: 1500, depth: 1100 } },
      { op: 'addShape', concept: 'net-rack', in: 'Site', size: { width: 1100, depth: 700 } },
      { op: 'addShape', concept: 'net-vlan', in: 'Rack', size: { width: 700, depth: 400 } },
      { op: 'addShape', concept: 'net-server', in: 'VLAN' },
    ]
    const doc = applyOps(createDocument('An office'), nested).doc
    expect(standsIn(doc, 'Server')).toEqual(['VLAN', 'Rack', 'Site'])
    expect(standsIn(doc, 'Rack')).toEqual(['Site'])
  })
})
