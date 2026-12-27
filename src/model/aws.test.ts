import { readdirSync, readFileSync } from 'node:fs'
import { deflateSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, officialConceptIds, shapeThemes } from '../art'
import { fontVariant, layoutText } from '../scene/nodes/textFit'
import { AWS_CATEGORY_TABLE, AWS_HEADINGS, AWS_NAMED_BEFORE, AWS_ROWS, AWS_TODAY, awsNameBefore } from './aws'
import {
  AWS_CATEGORIES,
  AWS_CONCEPTS,
  AWS_RESOURCE_CONCEPTS,
  AWS_ROWS_LEFT,
  conceptById,
  conceptLook,
  CONCEPTS,
  createDocument,
  createEdge,
  createNode,
  KINDS,
  runsLike,
} from './defaults'
import type { ConceptSpec } from './defaults'
import { defaultLinkRole, resolveEdgeFactory, resolveNodeFactory } from './factory'
import { nameKey } from './shapeFilter'
import type { ArchDocument, NodeItem } from './types'
import { parseDocument, serializeDocument } from './validate'

/** The concepts of the catalogue that are AWS's own: they keep their rows in `CONCEPTS`. */
const TODAY = ['bedrock', 'codepipeline', 'sagemaker-endpoint']

/** The rows whose label stands on three lines: the first is marked so in the inventory (`labelLines: 3`), the second is a name of five words. */
const THREE_LINES = ['aws-elemental-appliances-software', 'aws-continuum-software-supply-chain']

/**
 * Rows of the inventory kept out: marked "not sure", and nothing on the disk confirms the name.
 * (Two more were out and are in now: Anthropic Claude and OpenAI in Amazon Bedrock.)
 */
const KEPT_OUT = [
  'aws-bedrock-evaluations',
  'aws-bedrock-agentcore-policy',
  'aws-bedrock-agentcore-evaluations',
  'aws-nova-premier',
  'aws-q-business',
  'aws-nova-multimodal-embeddings',
]

const today = (): ConceptSpec[] => TODAY.map((id) => conceptById(id) as ConceptSpec)

function docWith(...concepts: string[]): { doc: ArchDocument; nodes: NodeItem[] } {
  const doc = createDocument('AWS')
  const nodes = concepts.map((concept, i) => createNode({ concept, layerId: doc.groundLayerId, x: i * 240, id: `n${i}`, theme: 'tiles' }))
  for (const node of nodes) doc.nodes[node.id] = node
  return { doc, nodes }
}

describe('the AWS concepts: a list of its own', () => {
  it('is 343 rows beside the catalogue, with the three of today marked', () => {
    expect(AWS_CONCEPTS).toHaveLength(343)
    expect(AWS_ROWS).toHaveLength(343)
    expect(CONCEPTS.filter((concept) => concept.aws).map((concept) => concept.id).sort()).toEqual([...TODAY].sort())
    expect(AWS_TODAY.map((row) => row[0]).sort()).toEqual([...TODAY].sort())
    for (const id of KEPT_OUT) expect(conceptById(id), id).toBeUndefined()
    // The model families Bedrock serves carry no maker's mark and run as a model does.
    expect(conceptById('aws-bedrock-anthropic-claude')).toMatchObject({ name: 'Anthropic Claude in AWS Bedrock', group: 'Models', aws: { short: 'Claude', like: 'llm-inference' } })
    expect(conceptById('aws-bedrock-openai')).toMatchObject({ name: 'OpenAI in AWS Bedrock', hint: 'OpenAI’s models, called through Bedrock', aws: { short: 'OpenAI', like: 'llm-inference' } })
  })

  it('shelves every concept in one of AWS’s 24 categories, Artificial Intelligence first', () => {
    expect(AWS_CATEGORIES).toHaveLength(24)
    expect(AWS_CATEGORIES[0].name).toBe('Artificial Intelligence')
    expect(AWS_CATEGORIES.map((category) => category.name)).toContain('Security & Identity')
    const names = AWS_CATEGORY_TABLE.map((row) => row[0])
    for (const concept of [...AWS_CONCEPTS, ...today()]) expect(names, concept.id).toContain(concept.aws?.category)
    for (const { name, colour } of AWS_CATEGORIES) expect(colour, name).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('finds a concept of either list by id, and one added to the catalogue the same day', () => {
    expect(conceptById('aws-lambda')?.name).toBe('AWS Lambda')
    expect(conceptById('bedrock')?.name).toBe('AWS Bedrock')
    expect(conceptById('queue')).toBe(CONCEPTS.find((concept) => concept.id === 'queue'))
    expect(conceptById('aws-bedrock')).toBeUndefined()
    expect(conceptById(undefined)).toBeUndefined()
    const tomorrow: ConceptSpec = { id: 'aws-test-tomorrow', name: 'Tomorrow', group: 'Tools', kind: 'hexagon', label: 'Tomorrow', hint: 'Not in the catalogue yet' }
    CONCEPTS.push(tomorrow)
    try {
      expect(conceptById('aws-test-tomorrow')).toBe(tomorrow)
    } finally {
      CONCEPTS.splice(CONCEPTS.indexOf(tomorrow), 1)
    }
    // Nothing of that answer was kept.
    expect(conceptById('aws-test-tomorrow')).toBeUndefined()
  })

  it('gives every id once, each but a zone known to the pictures’ index', () => {
    const ids = AWS_CONCEPTS.map((concept) => concept.id)
    expect(new Set(ids).size).toBe(ids.length)
    const drawn = new Set(officialConceptIds())
    for (const id of [...ids, ...TODAY]) expect(drawn.has(id), id).toBe(conceptById(id)?.kind !== 'zone')
    for (const id of ids) expect(id.startsWith('aws-'), id).toBe(true)
    for (const id of ids) expect(CONCEPTS.some((concept) => concept.id === id), id).toBe(false)
  })
})

describe('three texts a concept', () => {
  it('names each concept as no other is named in either list, capitals and runs of blanks not counted', () => {
    const seen = new Map<string, string>()
    for (const concept of [...CONCEPTS, ...AWS_CONCEPTS]) {
      const key = nameKey(concept.name)
      expect(seen.get(key), `${concept.id} and ${seen.get(key)} are both named ${concept.name}: give the newer shape its pack's word first in its name and say the plain word as its "label"`).toBeUndefined()
      seen.set(key, concept.id)
    }
  })

  it('begins no name with the word Bedrock, and says “AWS” where AWS writes “Amazon” before a name', () => {
    for (const concept of AWS_CONCEPTS) {
      expect(/^bedrock\b/i.test(concept.name), concept.name).toBe(false)
      expect(concept.name.trim(), concept.id).toBe(concept.name)
      expect(concept.name.length, concept.id).toBeGreaterThan(0)
    }
    expect(conceptById('aws-simple-storage-service')?.name).toBe('AWS Simple Storage Service')
    expect(conceptById('aws-bedrock-agentcore-runtime')?.name).toBe('AWS Bedrock AgentCore Runtime')
  })

  it('labels a new shape with the service’s short form after the word “AWS”, on two lines at the most', () => {
    expect(conceptById('aws-simple-storage-service')?.label).toBe('AWS S3')
    expect(conceptById('aws-ec2')?.label).toBe('AWS EC2')
    expect(conceptById('aws-simple-queue-service')?.label).toBe('AWS SQS')
    expect(conceptById('aws-lambda')?.label).toBe('AWS Lambda')
    expect(conceptById('aws-bedrock-agentcore-runtime')?.label).toBe('AWS Bedrock AgentCore Runtime')
    expect(conceptById('aws-managed-streaming-for-apache-kafka')?.label).toBe('AWS MSK')
    const plain = fontVariant(false, false)
    for (const concept of AWS_CONCEPTS) {
      expect(concept.label.length, concept.id).toBeGreaterThan(0)
      const lines = layoutText(concept.label, KINDS.art.style?.fontSize ?? 17, 140, plain).lines
      expect(lines, `${concept.id}: "${concept.label}"`).toBeLessThanOrEqual(THREE_LINES.includes(concept.id) ? 3 : 2)
    }
  })

  it('labels a new shape of the catalogue’s own two services of AWS as it names them, “AWS …”; the SageMaker endpoint keeps its label', () => {
    expect(conceptById('bedrock')?.label).toBe('AWS Bedrock')
    expect(conceptById('codepipeline')?.label).toBe('AWS CodePipeline')
    expect(conceptById('sagemaker-endpoint')?.label).toBe('SageMaker endpoint')
    // No concept of the catalogue that is named with the vendor's word drops it from its label.
    const named = CONCEPTS.filter((concept) => concept.name.startsWith('AWS '))
    expect(named.map((concept) => concept.id)).toEqual(['bedrock', 'aws-context', 'codepipeline'])
    for (const concept of named) expect(concept.label, concept.id).toBe(concept.name)
    expect(docWith('bedrock', 'codepipeline').nodes.map((node) => node.label)).toEqual(['AWS Bedrock', 'AWS CodePipeline'])
  })

  it('leaves a shape that was saved as “Bedrock” the label it was saved with', () => {
    const { doc, nodes } = docWith('bedrock')
    nodes[0].label = 'Bedrock'
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.repairs).toBe(0)
    expect(Object.values(read.doc.nodes).map((node) => node.label)).toEqual(['Bedrock'])
  })

  it('has a short word for every concept, which is never the whole of a longer vendor name by accident', () => {
    for (const concept of [...AWS_CONCEPTS, ...today()]) {
      const short = concept.aws?.short ?? ''
      expect(short.length, concept.id).toBeGreaterThan(0)
      expect(short.trim(), concept.id).toBe(short)
    }
    expect(conceptById('aws-simple-storage-service')?.aws?.short).toBe('S3')
    expect(conceptById('aws-simple-queue-service')?.aws?.short).toBe('SQS')
    expect(conceptById('aws-lambda')?.aws?.short).toBe('Lambda')
    expect(conceptById('aws-bedrock-agentcore-runtime')?.aws?.short).toBe('AgentCore Runtime')
  })

  it('writes a hint as one line with no full stop, name and hint within 116 letters', () => {
    for (const concept of AWS_CONCEPTS) {
      expect(concept.hint.includes('\n'), concept.id).toBe(false)
      expect(concept.hint.endsWith('.'), `${concept.id}: "${concept.hint}"`).toBe(false)
      expect(concept.hint.trim(), concept.id).toBe(concept.hint)
      expect(concept.name.length + concept.hint.length, `${concept.id}: "${concept.hint}"`).toBeLessThanOrEqual(116)
    }
  })

  it('cuts Artificial Intelligence by headings that each begin at a concept of the list', () => {
    expect(AWS_HEADINGS.map((row) => row[0])).toEqual([
      'AWS Bedrock',
      'Models in AWS Bedrock',
      'AWS Bedrock AgentCore',
      'AWS Nova',
      'AWS Q',
      'AWS SageMaker AI',
      'More AI services',
    ])
    for (const [heading, first] of AWS_HEADINGS) expect(conceptById(first)?.aws?.category, heading).toBe('Artificial Intelligence')
    for (const row of AWS_TODAY) expect(row[4] === '' || conceptById(row[4])?.aws?.category === row[3], row[0]).toBe(true)
  })
})

describe('what an AWS concept is in a factory', () => {
  it('runs like a concept of the catalogue, and takes its family, shape and size', () => {
    for (const concept of AWS_CONCEPTS) {
      const like = CONCEPTS.find((other) => other.id === concept.aws?.like)
      expect(like, `${concept.id} runs like ${concept.aws?.like}`).toBeDefined()
      if (!like) continue
      expect(like.aws, `${concept.id} runs like an AWS concept`).toBeUndefined()
      expect(concept.group, concept.id).toBe(like.group)
      expect(concept.kind, concept.id).toBe(like.kind)
      expect(concept.size, concept.id).toEqual(like.size)
      expect(concept.sim, concept.id).toEqual(like.sim)
      expect(runsLike(concept.id), concept.id).toBe(like.id)
    }
    expect(runsLike('bedrock')).toBe('bedrock')
    expect(runsLike('queue')).toBe('queue')
    expect(runsLike('nothing-of-the-kind')).toBe('nothing-of-the-kind')
  })

  it('resolves a shape of each to exactly what a shape of the concept it is like resolves to', () => {
    for (const concept of AWS_CONCEPTS) {
      const { doc, nodes } = docWith(concept.id, concept.aws?.like ?? '')
      expect(resolveNodeFactory(doc, nodes[0]), concept.id).toEqual(resolveNodeFactory(doc, nodes[1]))
    }
  })

  it('reads a connector to it as one to the concept it is like', () => {
    const pairs: Array<[string, string]> = [
      ['aws-bedrock-agentcore-identity', 'credential-vault'],
      ['aws-bedrock-agentcore-gateway', 'tool-gateway'],
      ['aws-nova-pro', 'llm-inference'],
      ['aws-ec2', 'computer'],
      ['aws-simple-queue-service', 'queue'],
      ['aws-x-ray', 'traces'],
    ]
    for (const [aws, like] of pairs) {
      expect(runsLike(aws), aws).toBe(like)
      const roles = [aws, like].map((target) => {
        const { doc, nodes } = docWith('agent', target)
        const edge = createEdge({ source: nodes[0].id, target: nodes[1].id, id: 'e' })
        doc.edges[edge.id] = edge
        return { role: defaultLinkRole(doc, edge), factory: resolveEdgeFactory(doc, edge) }
      })
      expect(roles[0], aws).toEqual(roles[1])
    }
    const { doc, nodes } = docWith('agent', 'aws-bedrock-agentcore-identity')
    const edge = createEdge({ source: nodes[0].id, target: nodes[1].id, id: 'e' })
    doc.edges[edge.id] = edge
    expect(defaultLinkRole(doc, edge)).toBe('call')
  })

  it('leaves Bedrock a model that serves 8 at once in 6 s', () => {
    const { doc, nodes } = docWith('bedrock', 'aws-nova-pro', 'aws-bedrock-agentcore-runtime')
    expect(resolveNodeFactory(doc, nodes[0])).toMatchObject({ by: 'system', workers: 8, takes: 6, tokens: 4000 })
    expect(resolveNodeFactory(doc, nodes[1])).toMatchObject({ by: 'system', workers: 8, takes: 6, tokens: 4000 })
    // A place where agents run: code's values, with no limit of its own.
    expect(resolveNodeFactory(doc, nodes[2])).toEqual(resolveNodeFactory(doc, createNode({ concept: 'service', layerId: doc.groundLayerId, id: 'svc' })))
  })
})

describe('the zone AWS account', () => {
  const ZONE = 'aws-account'
  const zone = (): ConceptSpec => conceptById(ZONE) as ConceptSpec
  const like = (): ConceptSpec => conceptById('cloud-account') as ConceptSpec

  it('is the one row that is a zone: it runs like the zone Cloud account and stands in Management Tools right after AWS Organizations', () => {
    expect(AWS_CONCEPTS.filter((concept) => concept.kind === 'zone').map((concept) => concept.id)).toEqual([ZONE])
    expect(zone()).toMatchObject({ name: 'AWS account', label: 'AWS account', kind: like().kind, group: like().group, aws: { category: 'Management Tools', like: like().id, short: 'Account' } })
    expect({ size: zone().size, sim: zone().sim }).toEqual({ size: like().size, sim: like().sim })
    expect(AWS_CONCEPTS[AWS_CONCEPTS.indexOf(zone()) - 1].id).toBe('aws-organizations')
  })

  it('is a region under its name in every shape theme, drawn as the zone Cloud account is drawn, with no picture and no colour of a category', () => {
    expect(officialConceptIds()).not.toContain(ZONE)
    for (const theme of shapeThemes()) {
      const look = conceptLook(zone(), theme.id)
      expect(look, theme.id).toEqual(conceptLook(like(), theme.id))
      expect({ kind: look.kind, art: look.art }, theme.id).toEqual({ kind: 'zone', art: undefined })
      const laid = createNode({ concept: ZONE, layerId: 'ground', theme: theme.id })
      expect({ kind: laid.kind, label: laid.label, art: laid.art, fill: laid.style.fill }, theme.id).toEqual({ kind: 'zone', label: zone().name, art: undefined, fill: KINDS.zone.style.fill })
    }
  })

  it('is saved and opened again as the same drawing, with nothing mended', () => {
    const { doc } = docWith(ZONE, 'aws-lambda')
    const opened = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (drawing: ArchDocument) => Object.values(drawing.nodes).map((node) => ({ concept: node.concept, kind: node.kind, label: node.label, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(doc))
    expect(shapes(opened.doc)[0]).toMatchObject({ concept: ZONE, kind: 'zone', label: zone().name })
  })
})

describe('how an AWS concept is drawn', () => {
  it('is an artwork shape of 100 by 100 in Icon tiles and in Slate, and its basic shape in Classic, but for a zone', () => {
    for (const concept of AWS_CONCEPTS.filter((one) => one.kind !== 'zone')) {
      for (const theme of ['tiles', 'slate']) {
        const look = conceptLook(concept, theme)
        expect(look.kind, `${concept.id} in ${theme}`).toBe('art')
        expect(look.art, concept.id).toBe(`${theme}/${concept.id}`)
        expect(look.size, concept.id).toMatchObject({ width: 100, depth: 100 })
      }
      const classic = conceptLook(concept, CLASSIC_THEME)
      expect(classic.kind, concept.id).toBe(concept.kind)
      expect(classic.art, concept.id).toBeUndefined()
      expect(classic.style.fill, concept.id).toBe(AWS_CATEGORIES.find((category) => category.name === concept.aws?.category)?.colour)
    }
  })

  it('is the same picture in every theme with pictures (three concepts stand for the rest)', () => {
    for (const id of ['aws-simple-storage-service', 'aws-bedrock-agentcore-runtime', 'aws-braket']) {
      const concept = conceptById(id) as ConceptSpec
      for (const theme of shapeThemes()) {
        const look = conceptLook(concept, theme.id)
        if (theme.id === CLASSIC_THEME) expect(look.kind, id).toBe(concept.kind)
        else expect(look, `${id} in ${theme.id}`).toMatchObject({ kind: 'art', art: `${theme.id}/${id}`, size: { width: 100, depth: 100 } })
      }
    }
  })

  it('labels a new shape with the label and keeps its own id', () => {
    const { nodes } = docWith('aws-simple-storage-service')
    expect(nodes[0]).toMatchObject({ concept: 'aws-simple-storage-service', label: 'AWS S3', kind: 'art', art: 'tiles/aws-simple-storage-service' })
    expect(nodes[0].size).toMatchObject({ width: 100, depth: 100 })
  })
})

describe('a document with AWS concepts', () => {
  it('is written and read back with no repair, and nothing of it changes', () => {
    const { doc, nodes } = docWith('aws-simple-storage-service', 'aws-bedrock-agentcore-runtime', 'aws-nova-pro', 'bedrock')
    const edge = createEdge({ source: nodes[2].id, target: nodes[0].id, id: 'e1' })
    doc.edges[edge.id] = edge
    const text = serializeDocument(doc)
    const read = parseDocument(JSON.parse(text))
    expect(read.repairs).toBe(0)
    expect(read.warnings).toEqual([])
    expect(serializeDocument(read.doc)).toBe(text)
    expect(Object.values(read.doc.nodes).map((node) => node.concept)).toEqual(['aws-simple-storage-service', 'aws-bedrock-agentcore-runtime', 'aws-nova-pro', 'bedrock'])
  })
})

describe('what the table costs', () => {
  const TABLE = readFileSync(new URL('../../builtin/aws/service-rows.json', import.meta.url), 'utf8')
  /** The list of the services as it stands in the table: from its key to the key of the parts. */
  const SERVICES = TABLE.slice(TABLE.indexOf('"services"'), TABLE.indexOf('"parts"'))

  it('is at most 85,000 characters and 24 KB when packed for the services, and 101,000 characters and 22 KB for the whole table with the parts', () => {
    expect(SERVICES.length).toBeGreaterThan(50_000)
    expect(SERVICES.length).toBeLessThanOrEqual(85_000)
    expect(deflateSync(SERVICES, { level: 9 }).length).toBeLessThanOrEqual(24 * 1024)
    expect(TABLE.length).toBeLessThanOrEqual(101_000)
    expect(deflateSync(TABLE, { level: 9 }).length).toBeLessThanOrEqual(22 * 1024)
  })

  it('adds, with the pictures of the first paint, at most 96 KB packed to the first download: under 7% of what it was', () => {
    // Each seat's own number, never a difference between two builds: the table, and the pictures' first set with
    // its index (the 76 that come with the first paint; the other 227 are a later download).
    const packed = (bytes: Buffer) => gzipSync(bytes, { level: 9 }).length
    const table = packed(Buffer.from(SERVICES))
    const folder = new URL('../../builtin/aws/official/first/', import.meta.url)
    const files = readdirSync(folder).sort()
    expect(files).toHaveLength(76)
    const pictures = packed(Buffer.concat(files.map((file) => readFileSync(new URL(file, folder))))) + packed(readFileSync(new URL('../../builtin/aws/official/index.json', import.meta.url)))
    expect(table).toBeLessThanOrEqual(24_000)
    expect(pictures).toBeLessThanOrEqual(72_000)
    expect(table + pictures).toBeLessThanOrEqual(96_000)
    /** What the app's first download was at checkpoint 4, before either seat: bytes, gzip. */
    const BEFORE = 1_396_684
    expect((table + pictures) / BEFORE).toBeLessThan(0.07)
  })
})

describe('the name a service had before AWS renamed it', () => {
  it('stands beside an id of the table, and is no name, label or short word that a service has today', () => {
    const today = new Set(AWS_CONCEPTS.flatMap((concept) => [concept.name, concept.label, concept.aws?.short ?? concept.name]).map(nameKey))
    expect(AWS_NAMED_BEFORE.length).toBeGreaterThan(0)
    expect(AWS_NAMED_BEFORE.filter(([id, name]) => conceptById(id)?.aws === undefined || today.has(nameKey(name)))).toEqual([])
  })

  it('is answered by the id, and a service that was never renamed has none', () => {
    expect(AWS_NAMED_BEFORE.map(([id]) => awsNameBefore(id))).toEqual(AWS_NAMED_BEFORE.map(([, name]) => name))
    expect(awsNameBefore('aws-lambda')).toBeUndefined()
  })

  it('leaves a drawing that was saved under it as it was saved: read back with no repair, the label under the shape its own, in a picture theme and in Classic', () => {
    for (const theme of ['tiles', CLASSIC_THEME]) {
      const doc = createDocument('Saved before the rename')
      for (const [id, name] of AWS_NAMED_BEFORE) doc.nodes[id] = { ...createNode({ concept: id, layerId: doc.groundLayerId, id, theme }), label: name }
      const text = serializeDocument(doc)
      const read = parseDocument(JSON.parse(text))
      expect(read.repairs, theme).toBe(0)
      expect(read.warnings, theme).toEqual([])
      expect(serializeDocument(read.doc), theme).toBe(text)
      expect(Object.values(read.doc.nodes).map((node) => node.label), theme).toEqual(AWS_NAMED_BEFORE.map(([, name]) => name))
    }
  })
})

describe('the rows of the table, each through the reader of a shape file', () => {
  it('are all shapes: 343 services and 419 parts of services, and no row is left', () => {
    expect(AWS_ROWS_LEFT).toEqual([])
    expect([AWS_CONCEPTS.length, AWS_RESOURCE_CONCEPTS.length]).toEqual([343, 419])
  })

  it('run as shapes of the catalogue of which none is itself like another, so what a row runs as is its own cell', () => {
    const runAs = [...new Set([...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS].map((concept) => concept.aws?.like))]
    expect(runAs.length).toBeGreaterThan(50)
    expect(runAs.filter((id) => !CONCEPTS.some((concept) => concept.id === id) || conceptById(id)?.like !== undefined)).toEqual([])
    expect([...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS].filter((concept) => 'like' in concept)).toEqual([])
  })
})
