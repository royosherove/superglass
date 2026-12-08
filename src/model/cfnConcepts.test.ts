import { describe, expect, it, vi } from 'vitest'
import { makeSet } from '../art/grammar'
import { CLASSIC_THEME, registerShapeTheme, shapeThemes } from '../art/registry'
import { AWS_CATEGORY_TABLE } from './aws'
import { cfnType, cfnTypes } from './cfn'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS, conceptById, conceptLook, createDocument, createNode, runsLike } from './defaults'
import type { ConceptSpec } from './defaults'
import { restyleNode } from './themes'
import { parseDocument, serializeDocument } from './validate'

/**
 * AWS CloudFormation's resource types as concepts: a type the list holds is a concept by AWS's own name of it
 * ("AWS::S3::Bucket"), made when that name is first asked. It runs as its service runs and wears the picture AWS
 * drew for that very resource, else its service's; a name the list does not hold is no concept, and no list of
 * concepts gains a row.
 */

// The questions the list is asked are counted: the rule's own `cfnType`, wrapped and otherwise as it is.
vi.mock('./cfn', async (original) => {
  const actual = await original<typeof import('./cfn')>()
  return { ...actual, cfnType: vi.fn(actual.cfnType) }
})

/** The one name of the list that is longer than a plain id may be (64 letters). */
const LONGEST = 'AWS::Notifications::ManagedNotificationAdditionalChannelAssociation'

/** A type of a service that AWS drew no icon for and the app has no concept of. */
const NO_PICTURE = 'AWS::AccountAccess::Application'

const THEMES = shapeThemes().map((theme) => theme.id)

function known(id: string): ConceptSpec {
  const concept = conceptById(id)
  if (!concept) throw new Error(`${id} is no concept`)
  return concept
}

/** What a concept gives a new shape that is not its name: where it is shelved aside. */
function runsAndLooks(concept: ConceptSpec): unknown {
  return [concept.group, concept.kind, concept.style, concept.size, concept.sim, runsLike(concept.id)]
}

describe("CloudFormation's resource types as concepts", () => {
  // First of the file: nothing here has asked for a type yet.
  it('makes a type when its name is first asked, and never asks the list for an id with no "::" in it', () => {
    const asked = vi.mocked(cfnType)
    for (const id of ['queue', 'aws-simple-storage-service', 'blockchain', 'x-pack.shape', 'tiles/queue', 'AWS:S3:Bucket', '']) conceptById(id)
    expect(asked).not.toHaveBeenCalled()

    const topic = conceptById('AWS::SNS::Topic')
    expect(topic?.label).toBe('SNS Topic')
    expect(conceptById('AWS::SNS::Topic')).toBe(topic)
    expect(asked.mock.calls).toEqual([['AWS::SNS::Topic']])
  })

  it('answers every type of the list by its own name, with the same object the second time', () => {
    const types = cfnTypes()
    expect(types).toHaveLength(1843)
    const wrong = types.filter(({ type, label }) => {
      const concept = conceptById(type)
      return !concept || conceptById(type) !== concept || concept.id !== type || concept.name !== label || concept.label !== label || concept.hint !== type
    })
    expect(wrong.map(({ type }) => type)).toEqual([])
  })

  it('makes a type like its service: shelved, shaped, coloured and run as it, under a label of its own', () => {
    const [bucket, s3] = [known('AWS::S3::Bucket'), known('aws-simple-storage-service')]
    expect(bucket).toMatchObject({ id: 'AWS::S3::Bucket', name: 'S3 Bucket', label: 'S3 Bucket', hint: 'AWS::S3::Bucket' })
    expect(bucket.aws).toEqual({ category: 'Storage', like: s3.aws?.like, short: 'S3 Bucket', wears: 'aws-res-simple-storage-service-bucket' })
    expect(known('AWS::S3::BucketPolicy').aws?.wears).toBe('aws-simple-storage-service')
    expect(runsAndLooks(bucket)).toEqual(runsAndLooks(s3))

    // Every type that has a concept to run as, the catalogue's own "AWS Bedrock" among them.
    const unlike = cfnTypes().filter(({ type, concept, picture }) => {
      if (concept === null) return false
      const [made, worn] = [known(type), known(concept)]
      return made.aws?.wears !== (picture ?? concept) || made.aws.category !== worn.aws?.category || JSON.stringify(runsAndLooks(made)) !== JSON.stringify(runsAndLooks(worn))
    })
    expect(unlike.map(({ type }) => type)).toEqual([])
    expect(runsLike('AWS::Bedrock::Agent')).toBe('bedrock')
    // And no type wears a type: making one never asks for another.
    expect(cfnTypes().filter(({ concept }) => concept?.includes('::'))).toEqual([])
  })

  it('lets a type that is a part the app has wear and run as that part', () => {
    const [runtime, part] = [known('AWS::BedrockAgentCore::Runtime'), known('aws-bedrock-agentcore-runtime')]
    expect(runtime.aws?.wears).toBe('aws-bedrock-agentcore-runtime')
    expect(runtime.label).toBe('AgentCore Runtime')
    expect(runsAndLooks(runtime)).toEqual(runsAndLooks(part))
  })

  it("draws a new shape of a type with the picture AWS drew for that very resource, else with its service's, and names the picture and not the type", () => {
    for (const theme of THEMES) {
      const [made, service, bucket] = ['AWS::S3::Bucket', 'aws-simple-storage-service', 'aws-res-simple-storage-service-bucket'].map((concept) => createNode({ layerId: 'l1', concept, theme }))
      expect(made, theme).toMatchObject({ concept: 'AWS::S3::Bucket', label: 'S3 Bucket' })
      // Where the theme draws pictures the shape is the bucket's; where it draws none (Classic) it is its service's shape and colour.
      const like = bucket.art ? bucket : service
      expect([made.kind, made.art, made.size, made.style], theme).toEqual([like.kind, like.art, like.size, like.style])
      expect(made.art ?? '', theme).not.toContain('::')
      const [policy, plainService] = [createNode({ layerId: 'l1', concept: 'AWS::S3::BucketPolicy', theme }), service]
      expect([policy.kind, policy.art, policy.size, policy.style], theme).toEqual([plainService.kind, plainService.art, plainService.size, plainService.style])
    }
    expect(createNode({ layerId: 'l1', concept: 'AWS::S3::Bucket', theme: 'tiles' }).art).toBe('tiles/aws-res-simple-storage-service-bucket')
    expect(createNode({ layerId: 'l1', concept: 'AWS::S3::BucketPolicy', theme: 'tiles' }).art).toBe('tiles/aws-simple-storage-service')
    // Every type with a picture of its own is drawn with that picture, which is there.
    const undrawn = cfnTypes().filter(({ type, picture }) => picture !== null && conceptLook(known(type), 'tiles').art !== `tiles/${picture}`)
    expect(undrawn.map(({ type }) => type)).toEqual([])
    expect(cfnTypes().filter(({ picture }) => picture !== null && conceptLook(known(picture), 'tiles').art !== `tiles/${picture}`)).toEqual([])
  })

  it("leaves a shape that was made with its service's picture as it is, through a save, an opening and a change of the shape theme", () => {
    const doc = createDocument('Types')
    const made = createNode({ layerId: doc.groundLayerId, concept: 'AWS::S3::Bucket', theme: 'tiles' })
    // As a build made it before a type had a picture of its own.
    const older = { ...made, art: 'tiles/aws-simple-storage-service' }
    doc.nodes[older.id] = older
    const opened = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(opened.warnings).toEqual([])
    expect(opened.doc.nodes[older.id]).toEqual(older)
    // The theme's change turns a shape that still wears what its concept wears, and this one no longer does.
    expect(restyleNode(older, 'tiles', CLASSIC_THEME)).toBe(older)
    expect(restyleNode(made, 'tiles', CLASSIC_THEME).art).toBeUndefined()
  })

  it("gives a type of a service with no picture a plain shape in AWS's dark colour, in every theme", () => {
    const dark = AWS_CATEGORY_TABLE.find(([name]) => name === 'General Icons')?.[1]
    const plain = known(NO_PICTURE)
    expect(dark).toBe('#232f3e')
    expect(plain).toMatchObject({ label: 'Account Access Manager Application', hint: NO_PICTURE, group: 'Architecture', kind: 'roundedBox', style: { fill: dark } })
    expect(plain.aws).toEqual({ category: 'General Icons', like: 'service', short: 'Account Access Manager Application' })
    expect(runsLike(NO_PICTURE)).toBe('service')
    for (const theme of THEMES) {
      const look = conceptLook(plain, theme)
      expect([look.kind, look.art, look.style.fill], theme).toEqual(['roundedBox', undefined, dark])
    }
    const without = cfnTypes().filter(({ concept, picture }) => concept === null && picture === null)
    expect(without).toHaveLength(37)
    expect(without.filter(({ type }) => known(type).aws?.wears !== undefined || known(type).style?.fill !== dark)).toEqual([])
    // Two services the app has no concept of wear the sign AWS drew for them, and run as a plain service. One is the type whose name does not begin "AWS::".
    expect(cfnTypes().filter(({ concept, picture }) => concept === null && picture !== null).map(({ type }) => type)).toEqual(['AWS::DLM::LifecyclePolicy', 'Alexa::ASK::Skill'])
    const skill = known('Alexa::ASK::Skill')
    expect(skill).toMatchObject({ label: 'Alexa Skills Kit Skill', hint: 'Alexa::ASK::Skill', group: 'Architecture', kind: 'roundedBox', style: { fill: dark } })
    expect(skill.aws).toEqual({ category: 'General Icons', like: 'service', short: 'Alexa Skills Kit Skill', wears: 'aws-res-iot-alexa-skill' })
    expect(runsLike('Alexa::ASK::Skill')).toBe('service')
    expect(conceptLook(skill, 'tiles').art).toBe('tiles/aws-res-iot-alexa-skill')
    expect([conceptLook(skill, CLASSIC_THEME).kind, conceptLook(skill, CLASSIC_THEME).style.fill]).toEqual(['roundedBox', dark])
  })

  // A set's own pictures are refused under a type's name where a set is checked (src/art/check.test.ts).
  it("is not drawn by the grammar of an icon set from outside: no picture is made under a type's name", () => {
    const grammar = makeSet({ paper: '#0b3d91', ink: '#ffffff', pen: 2, dash: false, corner: 6, frames: { else: 'square' }, sign: 'glyph' })
    const giveBack = registerShapeTheme({ id: 'x-outside', name: 'Outside', description: '' }, {}, grammar)
    try {
      const [worn, plain] = [conceptLook(known('AWS::S3::Bucket'), 'x-outside'), conceptLook(known(NO_PICTURE), 'x-outside')]
      expect([worn.kind, worn.art]).toEqual(['art', 'x-outside/aws-res-simple-storage-service-bucket'])
      expect([plain.kind, plain.art, plain.style.fill]).toEqual(['roundedBox', undefined, '#232f3e'])
      // A drawing that names such a picture loses it, as it does any picture this build has not got.
      const doc = createDocument('Types')
      const node = createNode({ layerId: doc.groundLayerId, concept: 'AWS::S3::Bucket', theme: 'x-outside' })
      doc.nodes[node.id] = { ...node, art: 'x-outside/AWS::S3::Bucket' }
      const opened = parseDocument(JSON.parse(serializeDocument(doc)))
      expect([opened.doc.nodes[node.id].kind, opened.doc.nodes[node.id].art]).toEqual(['box', undefined])
    } finally {
      giveBack()
    }
  })

  it('keeps a type on a shape through a save and an opening, the longest name too', () => {
    expect(LONGEST).toHaveLength(67)
    const doc = createDocument('Types')
    for (const concept of ['AWS::S3::Bucket', LONGEST, NO_PICTURE]) {
      const node = createNode({ layerId: doc.groundLayerId, concept, theme: 'tiles' })
      doc.nodes[node.id] = node
    }
    const opened = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(opened.warnings).toEqual([])
    expect(Object.values(opened.doc.nodes)).toEqual(Object.values(doc.nodes))
    expect(Object.values(opened.doc.nodes).map((node) => [node.concept, node.label])).toEqual([
      ['AWS::S3::Bucket', 'S3 Bucket'],
      [LONGEST, 'User Notifications Managed Notification Additional Channel Association'],
      [NO_PICTURE, 'Account Access Manager Application'],
    ])
  })

  it('answers no name the list does not hold', () => {
    const none = [
      'AWS::S3::Bukcet',
      'AWS::S3',
      'AWS::S3::',
      'AWS::::Bucket',
      'AWS::S3::Bucket::Bucket',
      'AWS:S3:Bucket',
      'AWS::__proto__::x',
      'AWS::constructor::prototype',
      'AWS::S3::constructor',
      'AWS::S3::__proto__',
      '__proto__',
      'constructor',
      // Another case.
      'aws::s3::bucket',
      'Aws::S3::Bucket',
      'AWS::s3::Bucket',
      'AWS::S3::bucket',
      'alexa::ask::skill',
      // White space and a break of the line.
      'AWS::S3::Bucket ',
      ' AWS::S3::Bucket',
      'AWS::S3::Bucket\n',
      'AWS::S3::\nBucket',
      'AWS::S3::Bucket\u0000',
      'AWS::S3::Bucket​',
      // A letter that looks alike: a Cyrillic capital in "Bucket", a Greek one in "AWS", a full-width colon.
      'AWS::S3::Вucket',
      'ΑWS::S3::Bucket',
      'AWS：：S3：：Bucket',
      // Ten thousand letters.
      `AWS::S3::${'B'.repeat(10_000)}`,
      `AWS::${'S'.repeat(10_000)}::Bucket`,
      'A'.repeat(10_000),
    ]
    expect(none.filter((name) => conceptById(name) !== undefined || cfnType(name) !== undefined)).toEqual([])
    // A drawing that names one loses the name, as it does for any concept the app does not know.
    const doc = createDocument('Types')
    const node = createNode({ layerId: doc.groundLayerId, concept: 'AWS::S3::Bucket' })
    doc.nodes[node.id] = { ...node, concept: 'AWS::S3::Bukcet' }
    const opened = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(opened.doc.nodes[node.id].concept).toBeUndefined()
    expect(opened.warnings).toEqual([`Shape "${node.id}": "concept" was "AWS::S3::Bukcet", which is not a known concept; ignored.`])
  })

  it('answers nothing, and does not throw, for a value that is no text', () => {
    for (const value of [5, true, {}, ['AWS::S3::Bucket'], Symbol.iterator]) expect(conceptById(value as never), String(value)).toBeUndefined()
  })

  it('adds no row to any list of concepts, whatever was asked', () => {
    const before = [CONCEPTS.length, AWS_CONCEPTS.length, AWS_RESOURCE_CONCEPTS.length]
    for (const { type } of cfnTypes()) conceptById(type)
    expect([CONCEPTS.length, AWS_CONCEPTS.length, AWS_RESOURCE_CONCEPTS.length]).toEqual(before)
    // And no id of a list holds "::", which is how a type's name is told from every other id.
    expect([...CONCEPTS, ...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS].filter((concept) => concept.id.includes('::'))).toEqual([])
  })

  // Last of the file: the rows it makes up stay made.
  it('makes a plain shape of a type whose row names a type to wear: itself, a ring of two, or another type', () => {
    const asked = vi.mocked(cfnType)
    const listed = asked.getMockImplementation()
    const wearing = new Map([
      ['AWS::Ring::Itself', 'AWS::Ring::Itself'],
      ['AWS::Ring::One', 'AWS::Ring::Two'],
      ['AWS::Ring::Two', 'AWS::Ring::One'],
      ['AWS::Ring::Other', 'AWS::S3::Bucket'],
    ])
    asked.mockImplementation((name) => (wearing.has(name) ? { type: name, label: 'Ring', concept: wearing.get(name) ?? null, picture: null } : listed?.(name)))
    try {
      for (const name of wearing.keys()) expect(conceptById(name)?.aws, name).toEqual({ category: 'General Icons', like: 'service', short: 'Ring' })
    } finally {
      asked.mockImplementation((name) => listed?.(name))
    }
  })
})
