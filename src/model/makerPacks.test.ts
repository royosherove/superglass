import { describe, expect, it } from 'vitest'
import { MAKER_SHAPES } from '../testing/makerPacks'
import { contrast, inkFor } from './colors'
import { BACKGROUNDS, conceptById, CONCEPTS, createDocument, createNode, runsLike, SHIPPED_PACKS } from './defaults'
import { resolveNodeFactory } from './factory'
import { parseDocument } from './validate'

/** How a new shape of a concept runs on a new drawing. */
function runOf(concept: string) {
  return resolveNodeFactory(createDocument(), createNode({ concept, layerId: 'layer' }))
}

/** The shapes of the table that the catalogue has: none before a maker's pack is laid. */
const LAID = MAKER_SHAPES.filter((shape) => conceptById(shape.id) !== undefined)
const general = (id: string): boolean => CONCEPTS.some((concept) => concept.id === id)

describe('the shapes of a cloud maker’s services', () => {
  it('have a row of the table each, and the table names no shape twice', () => {
    const named = new Set(MAKER_SHAPES.map((shape) => shape.id))
    const packs = SHIPPED_PACKS.filter((pack) => pack.shapes.some((shape) => named.has(shape.id)))
    expect(packs.flatMap((pack) => pack.shapes.map((shape) => shape.id)).sort()).toEqual(LAID.map((shape) => shape.id).sort())
    expect(new Set(MAKER_SHAPES.map((shape) => shape.id)).size).toBe(MAKER_SHAPES.length)
  })

  it('are named as the table names them, with the service’s own name as the label', () => {
    for (const { id, name } of LAID) {
      expect(conceptById(id)?.name, id).toBe(name)
      expect(name.endsWith(` ${conceptById(id)?.label}`), id).toBe(true)
    }
  })

  it('each run as its AWS twin runs: `like` names a shape of the catalogue, never an id of AWS, and a new shape resolves in a run to what a new shape of its twin resolves to', () => {
    for (const { id, twin } of LAID.filter((shape) => shape.twin !== null)) {
      expect(conceptById(twin!)?.aws, `${twin} is AWS's`).toBeDefined()
      expect(runsLike(id), id).toBe(runsLike(twin!))
      expect(general(conceptById(id)!.like!), id).toBe(true)
      expect(runOf(id), id).toEqual(runOf(twin!))
    }
  })

  it('one with no twin is named as such in the table and runs as the general shape that its file names', () => {
    const alone = LAID.filter((shape) => shape.twin === null)
    expect(alone.map((shape) => shape.id)).toEqual(LAID.length === 0 ? [] : ['cloudflare-durable-objects', 'cloudflare-images', 'cloudflare-ai-gateway', 'cloudflare-client-side-security', 'cloudflare-browser-isolation', 'cloudflare-email-security', 'gcp-security-command-center'])
    for (const { id } of alone) {
      expect(general(runsLike(id)), id).toBe(true)
      expect(runOf(id), id).toEqual(runOf(runsLike(id)))
    }
  })

  it('carry a name that stands out from the colour of each by 4.5 to 1 or more', () => {
    for (const { id } of LAID) {
      const fill = conceptById(id)!.style!.fill!
      expect(contrast(inkFor(fill), fill), `${id} on ${fill}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('wear a colour that stands out from every canvas of a drawing by 3 to 1 or more', () => {
    for (const { id } of LAID) {
      const fill = conceptById(id)!.style!.fill!
      for (const canvas of BACKGROUNDS) expect(contrast(fill, canvas.color), `${id} on ${canvas.name}`).toBeGreaterThanOrEqual(3)
    }
  })

  it('wear one colour a pack, and no two packs the same', () => {
    const laid = new Set(LAID.map((shape) => shape.id))
    const packs = SHIPPED_PACKS.filter((pack) => pack.shapes.some((shape) => laid.has(shape.id)))
    const colours = packs.map((pack) => [...new Set(pack.shapes.map((shape) => conceptById(shape.id)!.style!.fill!))])
    for (const [at, own] of colours.entries()) expect(own, packs[at].id).toHaveLength(1)
    expect(new Set(colours.flat()).size).toBe(packs.length)
  })

  it('a drawing written with the id of a service of the fourth set of Azure as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'azure-monitor', label: 'Harbour watch' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['azure-monitor', 'Harbour watch', []])
  })

  it('a drawing written with the id of a service of the third set of Google Cloud as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-workflows', label: 'Quay steps' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-workflows', 'Quay steps', []])
  })

  it('a drawing written with the id of Google Cloud Armor as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-cloud-armor', label: 'Pier gate' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-cloud-armor', 'Pier gate', []])
  })

  it('a drawing written with the id of Google Cloud Interconnect as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-cloud-interconnect', label: 'Pier line' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-cloud-interconnect', 'Pier line', []])
  })

  it('a drawing written with the id of Google Cloud VPN as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-cloud-vpn', label: 'Pier tunnel' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-cloud-vpn', 'Pier tunnel', []])
  })

  it('a drawing written with the id of Google Cloud Secret Manager as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-secret-manager', label: 'Harbour keys' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-secret-manager', 'Harbour keys', []])
  })

  it('a drawing written with the id of Google Cloud KMS as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-cloud-kms', label: 'Lighthouse ring' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-cloud-kms', 'Lighthouse ring', []])
  })

  it('a drawing written with the id of Google Cloud Security Command Center as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-security-command-center', label: 'Night watch desk' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-security-command-center', 'Night watch desk', []])
  })

  it('a drawing written with the id of Google Cloud Monitoring as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-cloud-monitoring', label: 'Tide table wall' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-cloud-monitoring', 'Tide table wall', []])
  })

  it('a drawing written with the id of Google Cloud Logging as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-cloud-logging', label: 'Mill race journal' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-cloud-logging', 'Mill race journal', []])
  })

  it('a drawing written with the id of Google Cloud Gemini platform as the concept of a shape opens with its one shape, under that concept, with its label', () => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept: 'gcp-vertex-ai', label: 'Quarry bell rota' }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual(['gcp-vertex-ai', 'Quarry bell rota', []])
  })

  it.each([
    ['gcp-virtual-private-cloud', 'Quayside herb plot'],
    ['gcp-identity-and-access-management', 'Lamp store rota'],
    ['gcp-cloud-nat', 'Weir sluice'],
    ['azure-data-factory', 'Cider press yard'],
  ])('a drawing written with the id %s as the concept of a shape opens with its one shape, under that concept, with its label', (concept, label) => {
    const doc = createDocument()
    const node = createNode({ concept: 'service', layerId: doc.groundLayerId })
    doc.nodes[node.id] = { ...node, concept, label }
    const again = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect(Object.keys(again.doc.nodes)).toHaveLength(1)
    expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].label, again.warnings]).toEqual([concept, label, []])
  })
})
