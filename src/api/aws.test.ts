import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultShapeTheme, loadOfficialArt, officialArtReady, shapeThemes } from '../art/registry'
import { renderSvg } from '../export/svg'
import { AWS_NAMED_BEFORE } from '../model/aws'
import { AWS_CATEGORIES, AWS_CONCEPTS, CONCEPT_GROUPS, CONCEPTS, conceptById, createDocument, createNode } from '../model/defaults'
import { colourParts } from '../model/shapeColours'
import type { ArchDocument, NodeItem } from '../model/types'
import { awsForLibrary, awsListed, searchWithAws } from '../ui/rail/aws'
import { libraryEntries } from '../ui/rail/library'
import { ALSO_CALLED, awsResourceDrawn } from './awsResourceIcons'
import { catalogue, conceptAbout, findConcepts, isAwsConcept, listAwsConcepts, listConcepts } from './catalogue'
import type { ConceptInfo } from './catalogue'
import { closest, distance, OpError } from './fields'
import { applyOps } from './ops'
import { DREW_A_ZONE } from './zoneConcepts'

/**
 * AWS's services as the API knows them: the
 * catalogue lists them beside its own concepts, a search looks through both by the library's one rule of who
 * leads, an operation takes one by id or by name, and no operation turns AWS's icon.
 */

// The shapes a call makes are counted: the model's own `createNode`, wrapped and otherwise as it is.
vi.mock('../model/defaults', async (original) => {
  const actual = await original<typeof import('../model/defaults')>()
  return { ...actual, createNode: vi.fn(actual.createNode) }
})

// And so is what a refusal asks of the icons' search: the API's own `awsResourceDrawn`, wrapped and otherwise as it is.
vi.mock('./awsResourceIcons', async (original) => {
  const actual = await original<typeof import('./awsResourceIcons')>()
  return { ...actual, awsResourceDrawn: vi.fn(actual.awsResourceDrawn) }
})

// And so is what a refusal measures by letters: the API's own `distance` and `closest`, wrapped and otherwise as they are.
vi.mock('./fields', async (original) => {
  const actual = await original<typeof import('./fields')>()
  return { ...actual, closest: vi.fn(actual.closest), distance: vi.fn(actual.distance) }
})

/** The three concepts of the catalogue that are AWS's: in both lists, under the ids they always had. */
const OF_TODAY = ['bedrock', 'codepipeline', 'sagemaker-endpoint']
const PICTURE_THEMES = shapeThemes()
  .map((theme) => theme.id)
  .filter((id) => id !== 'classic')

function blank(shapeTheme?: string): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return shapeTheme === undefined ? doc : applyOps(doc, [{ op: 'setSettings', shapeTheme }]).doc
}

function refusal(ops: unknown[], from: ArchDocument = blank()): string {
  try {
    applyOps(from, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the ops were applied, but should have been refused')
}

const ids = (concepts: readonly ConceptInfo[]): string[] => concepts.map((concept) => concept.id)
const only = (doc: ArchDocument): NodeItem => Object.values(doc.nodes)[0]

describe('the catalogue with AWS\'s set', () => {
  it('keeps its concepts and its sections exactly as they were', () => {
    const full = catalogue()
    // What `concepts` was before the set came: every concept of the catalogue, made the way addShape makes it.
    const was = CONCEPTS.map(({ id, name, group, kind, label, hint }) => {
      const made = createNode({ concept: id, theme: defaultShapeTheme(), layerId: 'catalogue' })
      return { id, name, group, kind, label, hint, size: { ...made.size }, picture: made.kind === 'art', sign: colourParts(made).text.includes('markColor'), fill: made.style.fill }
    })
    expect(full.concepts).toEqual(was)
    expect(full.groups).toEqual([...CONCEPT_GROUPS])
    expect(full.groups).toHaveLength(19)
    expect(full.concepts.some(isAwsConcept)).toBe(false)
    expect(ids(full.concepts).filter((id) => id.startsWith('aws-'))).toEqual(['aws-context'])
  })

  it('gains AWS\'s 24 categories and every AWS concept, in the library\'s order', () => {
    const { aws } = catalogue()
    expect(aws.categories).toEqual(AWS_CATEGORIES.map((category) => category.name))
    expect(aws.categories).toHaveLength(24)
    expect(aws.categories[0]).toBe('Artificial Intelligence')
    expect(ids(aws.concepts)).toEqual(awsListed().map((concept) => concept.id))
    expect(aws.concepts).toHaveLength(AWS_CONCEPTS.length + OF_TODAY.length)
    expect(new Set(ids(aws.concepts)).size).toBe(aws.concepts.length)
    for (const concept of aws.concepts) {
      expect(aws.categories, concept.id).toContain(concept.category)
      expect(concept.short, concept.id).not.toBe('')
      expect(concept.name, concept.id).not.toBe('')
      expect(concept.label, concept.id).not.toBe('')
    }
    // Every category has something, and a category's concepts stand together.
    for (const category of aws.categories) expect(aws.concepts.some((concept) => concept.category === category), category).toBe(true)
    // The three of today are in both lists under their own ids; everything else of the set begins "aws-".
    const full = catalogue()
    for (const id of OF_TODAY) {
      expect(ids(full.concepts)).toContain(id)
      expect(ids(aws.concepts)).toContain(id)
    }
    expect(ids(aws.concepts).filter((id) => !id.startsWith('aws-'))).toEqual(['bedrock', 'sagemaker-endpoint', 'codepipeline'])
    expect(aws.concepts.find((concept) => concept.id === 'aws-simple-storage-service')).toMatchObject({
      name: 'AWS Simple Storage Service',
      label: 'AWS S3',
      short: 'S3',
      category: 'Storage',
      picture: true,
      size: { width: 100, depth: 100, height: 20 },
      fill: '#7aa116',
    })
    expect(JSON.parse(JSON.stringify(aws))).toEqual(aws)
  })

  it('lists each AWS concept but a zone as a shape theme draws it: AWS\'s icon at 100 by 100 in every picture theme, the basic shape in Classic', () => {
    const colour = new Map(AWS_CATEGORIES.map((category) => [category.name, category.colour]))
    expect(PICTURE_THEMES.length).toBeGreaterThan(3)
    for (const theme of PICTURE_THEMES) {
      for (const concept of listAwsConcepts(theme).filter((one) => one.kind !== 'zone')) {
        expect(concept.picture, `${theme} ${concept.id}`).toBe(true)
        expect([concept.size.width, concept.size.depth], `${theme} ${concept.id}`).toEqual([100, 100])
        expect(concept.fill, `${theme} ${concept.id}`).toBe(colour.get(concept.category))
      }
    }
    const classic = listAwsConcepts('classic')
    expect(classic.some((concept) => concept.picture)).toBe(false)
    expect(classic.find((concept) => concept.id === 'aws-simple-storage-service')).toMatchObject({ kind: 'box', size: { width: 160, depth: 80 }, fill: '#7aa116' })
    // In Classic the three of today keep the catalogue's colour.
    expect(classic.find((concept) => concept.id === 'bedrock')?.fill).toBe(catalogue('classic').concepts.find((concept) => concept.id === 'bedrock')?.fill)
    // A theme nobody knows is the one new diagrams start with, as for the catalogue's own concepts.
    expect(listAwsConcepts('no-such-theme')).toEqual(listAwsConcepts())
    expect(catalogue('classic').aws.concepts).toEqual(classic)
  })

  it('finds the zone AWS account first by its name, lists it in Management Tools as a zone with no picture, and adds it by its id or its name, saying that a zone was drawn', () => {
    const ZONE = 'aws-account'
    const name = AWS_CONCEPTS.find((concept) => concept.id === ZONE)?.name ?? ''
    expect(ids(findConcepts('aws account'))[0]).toBe(ZONE)
    for (const theme of ['classic', ...PICTURE_THEMES]) {
      expect(listAwsConcepts(theme).filter((concept) => concept.kind === 'zone'), theme).toMatchObject([{ id: ZONE, name, picture: false, category: 'Management Tools' }])
    }
    for (const concept of [ZONE, name]) {
      const drawn = applyOps(createDocument('An account'), [{ op: 'addShape', concept }])
      expect(Object.values(drawn.doc.nodes).map((node) => ({ concept: node.concept, kind: node.kind, label: node.label })), concept).toEqual([{ concept: ZONE, kind: 'zone', label: name }])
      expect(drawn.results[0], concept).toMatchObject({ op: 'addShape', say: DREW_A_ZONE })
    }
  })

  it('answers a search with each shape as the lists of the catalogue have it, in the theme asked for', () => {
    for (const theme of ['classic', 'slate']) {
      const listed = new Map([...listAwsConcepts(theme), ...listConcepts(theme)].map((concept) => [concept.id, concept]))
      for (const typed of ['queue', 'lambda', 'storage', 'bedrock', 'secret manager', ' ']) {
        const found = findConcepts(typed, theme)
        expect(found.length, typed).toBeGreaterThan(0)
        expect(found, `${typed}, ${theme}`).toEqual(found.map((concept) => listed.get(concept.id)))
      }
    }
  })

  it('makes the shapes of the set once for a theme: a second search makes none of them', async () => {
    // The module anew, so that nothing is kept yet: this is its first search.
    vi.resetModules()
    const fresh = await import('./catalogue')
    const made = vi.mocked((await import('../model/defaults')).createNode)
    const ofAws = (): number => made.mock.calls.filter(([input]) => AWS_CONCEPTS.some((concept) => concept.id === input.concept)).length
    made.mockClear()
    const first = fresh.findConcepts('lambda', 'slate')
    expect(ofAws()).toBe(AWS_CONCEPTS.length)
    made.mockClear()
    const second = fresh.findConcepts('lambda', 'slate')
    expect(ofAws()).toBe(0)
    // Of the catalogue's own it makes those that it answers with, and no more.
    const answered = second.filter((concept) => !isAwsConcept(concept)).map((concept) => concept.id)
    expect(answered.length).toBeGreaterThan(0)
    expect(made.mock.calls.map(([input]) => input.concept)).toEqual(answered)
    expect(second).toEqual(first)
    made.mockClear()
    fresh.catalogue('slate')
    expect(ofAws()).toBe(0)
    // Another theme is made once more, and then kept as well.
    fresh.listAwsConcepts('classic')
    expect(ofAws()).toBe(AWS_CONCEPTS.length)
    fresh.listAwsConcepts('classic')
    expect(ofAws()).toBe(AWS_CONCEPTS.length)
    // What is kept is nobody's to change: an answer that was written into does not come back.
    const answer = fresh.listAwsConcepts('slate')
    answer[0].size.width = 1
    answer[0].hint = 'changed'
    answer.length = 3
    expect(fresh.listAwsConcepts('slate')).toHaveLength(AWS_CONCEPTS.length + OF_TODAY.length)
    expect(fresh.listAwsConcepts('slate')[0]).toMatchObject({ id: 'bedrock', size: { width: 100 }, hint: 'LLM inference on AWS Bedrock' })
  })

  it('says what a concept is in one line: one of AWS\'s with its category, and its name where it has no hint yet', () => {
    const { concepts, aws } = catalogue()
    expect(conceptAbout(concepts.find((concept) => concept.id === 'service')!)).toBe('A deployable service')
    expect(conceptAbout(aws.concepts.find((concept) => concept.id === 'aws-lambda')!)).toMatch(/^.+ \(AWS, Compute\)$/)
    const bare = aws.concepts.filter((concept) => concept.hint === '')
    expect(bare.length).toBeLessThan(10)
    for (const concept of bare) expect(conceptAbout(concept)).toBe(`${concept.name} (AWS, ${concept.category})`)
  })
})

describe('a search looks through the catalogue and AWS\'s set, and who leads is the library\'s rule', () => {
  it('1: a concept of the catalogue that the words name leads as it always did', () => {
    // "bedrock": the catalogue's three, as before, and then AWS's parts of Bedrock.
    const bedrock = ids(findConcepts('bedrock'))
    expect(bedrock.slice(0, 3)).toEqual(['bedrock', 'llm-inference', 'inference-endpoint'])
    expect(bedrock.slice(3, 6)).toEqual(['aws-bedrock-agents', 'aws-bedrock-knowledge-bases', 'aws-bedrock-guardrails'])
    // "queue": the catalogue's four, as before, then the C4 model's, Cloudflare's, Azure's two and Google Cloud Tasks; AWS SQS follows.
    const queue = ids(findConcepts('queue'))
    expect(queue.slice(0, 9)).toEqual(['event-message', 'merge-queue', 'work-queue', 'queue', 'c4-queue', 'cloudflare-queues', 'azure-queue-storage', 'azure-service-bus', 'gcp-cloud-tasks'])
    expect(queue.indexOf('aws-simple-queue-service')).toBe(9)
    // "claude": the four Claude concepts, Claude Code and Claude Desktop first, then the two that name a product.
    expect(ids(findConcepts('claude')).slice(0, 4)).toEqual(['claude-code', 'claude-desktop', 'claude-duet', 'claude-platform'])
    expect(ids(findConcepts('kiro')).slice(0, 9)).toEqual(['kiro-ide', 'kiro-cli', 'kiro-web', 'kiro-mobile', 'kiro-crew', 'kiro-vscode', 'kiro-acp', 'kiro-headless', 'kiro-power'])
    expect(ids(findConcepts('sagemaker'))[0]).toBe('sagemaker-endpoint')
  })

  it('2: else an AWS concept leads when its short word, its label, its name or its id was typed whole', () => {
    expect(ids(findConcepts('s3')).slice(0, 2)).toEqual(['aws-simple-storage-service', 'storage'])
    expect(ids(findConcepts('lambda')).slice(0, 2)).toEqual(['aws-lambda', 'function'])
    expect(ids(findConcepts('agentcore runtime'))[0]).toBe('aws-bedrock-agentcore-runtime')
    expect(ids(findConcepts('agentcore')).slice(0, 3)).toEqual(['aws-bedrock-agentcore', 'aws-bedrock-agentcore-runtime', 'aws-bedrock-agentcore-memory'])
    expect(ids(findConcepts('nova')).slice(0, 3)).toEqual(['aws-nova', 'aws-nova-micro', 'aws-nova-lite'])
    expect(ids(findConcepts('bedrock guardrails'))[0]).toBe('aws-bedrock-guardrails')
    // With the vendor's word, at the head, in the middle or at the end, and in any case.
    expect(ids(findConcepts('Amazon S3'))[0]).toBe('aws-simple-storage-service')
    expect(ids(findConcepts('AWS Lambda'))[0]).toBe('aws-lambda')
    expect(ids(findConcepts('amazon simple storage service'))[0]).toBe('aws-simple-storage-service')
    expect(ids(findConcepts('Anthropic Claude in Amazon Bedrock'))[0]).toBe('aws-bedrock-anthropic-claude')
    expect(ids(findConcepts('PyTorch on AWS'))[0]).toBe('aws-pytorch-on-aws')
    expect(ids(findConcepts('aws-lambda'))[0]).toBe('aws-lambda')
    // "amazon q" is AWS Q, not AWS Q Developer; "amazon bedrock" is the catalogue's Bedrock.
    expect(ids(findConcepts('amazon q'))[0]).toBe('aws-q')
    expect(ids(findConcepts('amazon bedrock'))[0]).toBe('bedrock')
    expect(findConcepts('amazon bedrock').filter((concept) => concept.id === 'bedrock')).toHaveLength(1)
  })

  it('2, for the whole set: the short word, the label and the name of every AWS concept lead to it, as in the library', () => {
    const { aws, concepts } = catalogue()
    const titles = concepts.map((concept) => `${concept.id} ${concept.name} ${concept.label}`.toLowerCase().split(/[^a-z0-9]+/))
    // The library's own search, over the same two lists: who leads there.
    const shelf = libraryEntries(CONCEPTS, CONCEPT_GROUPS, 'tiles')
    const door = awsForLibrary('tiles')
    const ofAws = new Set(AWS_CONCEPTS.map((concept) => concept.id))
    const wrong: string[] = []
    const apart: string[] = []
    let asked = 0
    for (const concept of aws.concepts) {
      for (const typed of new Set([concept.short, concept.label, concept.name])) {
        asked++
        const found = findConcepts(typed)
        const words = typed.toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean)
        // Rule 1 comes first: where the words name a concept of the catalogue, that one keeps its lead.
        const named = titles.some((title) => words.every((word) => title.some((part) => part.startsWith(word))))
        const lead = found[0]
        const same = lead !== undefined && (lead.id === concept.id || (isAwsConcept(lead) && [lead.short, lead.label, lead.name].includes(typed)))
        if (named ? !ids(found).includes(concept.id) : !same) wrong.push(`${JSON.stringify(typed)} for ${concept.id}: ${lead?.id}`)
        // One rule in two places: the library leads with the same concept, or both lead with one of the
        // catalogue's (which of those is each search's own, as it always was).
        const there = searchWithAws(shelf, door, typed)
        const theirs = there.best >= 0 ? there.entries[there.best].id : undefined
        if (theirs !== lead?.id && (theirs === undefined || lead === undefined || ofAws.has(theirs) || ofAws.has(lead.id))) apart.push(`${JSON.stringify(typed)}: the library ${theirs}, the API ${lead?.id}`)
      }
    }
    expect(asked).toBeGreaterThan(650)
    expect(wrong).toEqual([])
    expect(apart).toEqual([])
    // A word that is only a part of another names nothing: "ecr" is in "secret", "ram" in "telegram".
    expect(ids(findConcepts('ECR'))[0]).toBe('aws-elastic-container-registry')
    expect(ids(findConcepts('RAM'))[0]).toBe('aws-resource-access-manager')
  })

  it('3: else the order it always had: the catalogue\'s that match every word, then AWS\'s, then those that match some', () => {
    expect(ids(findConcepts('vector store'))[0]).toBe('rag-db')
    expect(ids(findConcepts('nightly'))[0]).toBe('schedule')
    expect(ids(findConcepts('cron'))[0]).toBe('schedule')
    const store = findConcepts('vector store')
    const firstOfAws = store.findIndex(isAwsConcept)
    expect(firstOfAws).toBeGreaterThan(0)
    // Among AWS's of one score the order is the library's.
    const order = ids(catalogue().aws.concepts)
    const nova = ids(findConcepts('nova')).filter((id) => id.startsWith('aws-nova'))
    expect(nova).toEqual(order.filter((id) => id.startsWith('aws-nova')))
  })

  it('"Amazon" and "AWS" find no AWS concept: with other words they are passed over, alone they find the catalogue\'s own that are named so', () => {
    // "aws queue": the person said whose: AWS SQS, and no concept of the catalogue before it.
    const queue = findConcepts('aws queue')
    expect(queue[0].id).toBe('aws-simple-queue-service')
    // Every AWS concept found matches "queue": none is listed for the word "aws" alone.
    const ofAws = queue.filter(isAwsConcept)
    expect(ofAws.length).toBeLessThan(20)
    for (const concept of ofAws) expect(`${concept.id} ${concept.name} ${concept.label} ${concept.short} ${concept.category} ${concept.hint}`.toLowerCase(), concept.id).toContain('queue')
    // The catalogue's own that say "AWS": three in their name, two in what they are for. "Amazon" is the word
    // people learned for it: it finds the three that are named so.
    expect(ids(findConcepts('aws'))).toEqual(['bedrock', 'aws-context', 'codepipeline', 'llm-inference', 'sagemaker-endpoint'])
    expect(ids(findConcepts('amazon'))).toEqual(['bedrock', 'aws-context', 'codepipeline'])
    expect(findConcepts('AWS Amazon').some(isAwsConcept)).toBe(false)
  })

  it('one of AWS\'s is found where a word BEGINS one of its own, so that a short word does not list the set', () => {
    const ofAws = (query: string) => findConcepts(query).filter(isAwsConcept)
    // "on" is in "Amazon" and "ci" in "capacity": neither lists a concept for that.
    expect(ofAws('ci')).toEqual([])
    expect(ofAws('orchestrator always on').length).toBeLessThan(12)
    for (const concept of ofAws('orchestrator always on')) expect(`${concept.id} ${concept.name} ${concept.label} ${concept.short}`.toLowerCase(), concept.id).toMatch(/\bon/)
    expect(ofAws('agent on aws').length).toBeLessThan(40)
    // The catalogue's stand-in words are its own: "backend" and "api" do not list every "… Service" of AWS.
    expect(ofAws('backend').length).toBeLessThan(5)
    expect(ids(ofAws('api')).slice(0, 3)).toEqual(['aws-pinpoint-apis', 'aws-cloud-control-api', 'aws-api-gateway'])
    expect(ofAws('api').length).toBeLessThan(12)
    // A category is found by a whole word of its name: "storage" lists Storage, "tool" not Developer Tools.
    const { aws } = catalogue()
    const storage = ids(ofAws('storage'))
    for (const concept of aws.concepts.filter((entry) => entry.category === 'Storage')) expect(storage, concept.id).toContain(concept.id)
    expect(ofAws('tool').length).toBeLessThan(aws.concepts.filter((entry) => entry.category === 'Developer Tools').length)
    // What a thing is for is looked through for words of three letters and more.
    expect(ids(ofAws('memory'))).toEqual(expect.arrayContaining(['aws-bedrock-agentcore-memory', 'aws-bedrock-agentcore']))
    expect(ids(ofAws('guard')).slice(0, 2)).toEqual(['aws-bedrock-guardrails', 'aws-guardduty'])
  })

  it('an empty query lists the catalogue alone, and words nothing has find nothing', () => {
    expect(findConcepts('')).toEqual(listConcepts())
    expect(findConcepts('   ')).toHaveLength(CONCEPTS.length)
    expect(findConcepts('zzzz qqqq')).toEqual([])
  })

  it('gives each concept as the shape theme asked for draws it', () => {
    const classic = findConcepts('s3', 'classic')[0]
    expect(classic).toMatchObject({ id: 'aws-simple-storage-service', picture: false, kind: 'box', category: 'Storage', short: 'S3' })
    expect(findConcepts('s3')[0]).toMatchObject({ id: 'aws-simple-storage-service', picture: true, size: { width: 100, depth: 100 } })
  })
})

describe('an operation takes an AWS concept', () => {
  // Tests before this group ask for both later sets of artwork and do not wait for them. In a test run each
  // picture is a module that the runner is asked for, so they are fetched here, before the time of a test runs.
  beforeAll(async () => {
    await Promise.all([loadOfficialArt('rest'), loadOfficialArt('resources')])
  }, 120_000)

  it('by its id and by its name, in any case', () => {
    const made = applyOps(blank(), [
      { op: 'addShape', id: 'a', concept: 'aws-lambda' },
      { op: 'addShape', id: 'b', concept: 'AWS Simple Storage Service' },
      { op: 'addShape', id: 'c', concept: 'amazon  bedrock agentcore RUNTIME' },
      { op: 'addShape', id: 'd', concept: 'AWS Bedrock' },
      { op: 'addShape', id: 'e', concept: 'bedrock' },
    ]).doc
    expect(Object.values(made.nodes).map((node) => node.concept)).toEqual(['aws-lambda', 'aws-simple-storage-service', 'aws-bedrock-agentcore-runtime', 'bedrock', 'bedrock'])
    // And where an operation names concepts as a rule.
    const counted = applyOps(made, [{ op: 'updateWhere', shapes: { concept: 'aws-lambda' }, set: { locked: true } }]).doc
    expect(Object.values(counted.nodes).filter((node) => node.locked).map((node) => node.id)).toEqual(['a'])
  })

  it("and a resource type of CloudFormation by AWS's own name of it, written exactly", () => {
    const made = applyOps(blank('tiles'), [
      { op: 'addShape', id: 'a', concept: 'AWS::S3::Bucket' },
      { op: 'addShape', id: 'b', concept: 'AWS::Lambda::Function' },
      { op: 'addShape', id: 'c', concept: 'AWS::Notifications::ManagedNotificationAdditionalChannelAssociation' },
    ]).doc
    expect(Object.values(made.nodes).map((node) => [node.concept, node.label, node.art])).toEqual([
      ['AWS::S3::Bucket', 'S3 Bucket', 'tiles/aws-res-simple-storage-service-bucket'],
      ['AWS::Lambda::Function', 'Lambda Function', 'tiles/aws-res-lambda-lambda-function'],
      ['AWS::Notifications::ManagedNotificationAdditionalChannelAssociation', 'User Notifications Managed Notification Additional Channel Association', 'tiles/aws-user-notifications'],
    ])
    // A shape that an older build made with its service's picture keeps it, until an operation names its concept again.
    const older = { ...made, nodes: { ...made.nodes, a: { ...made.nodes.a, art: 'tiles/aws-simple-storage-service' } } }
    expect(applyOps(older, [{ op: 'updateShape', shape: 'a', locked: true }]).doc.nodes.a.art).toBe('tiles/aws-simple-storage-service')
    expect(applyOps(older, [{ op: 'updateShape', shape: 'a', concept: 'AWS::S3::Bucket' }]).doc.nodes.a.art).toBe('tiles/aws-res-simple-storage-service-bucket')
    // A rule of an operation names a type as it names any concept.
    const counted = applyOps(made, [{ op: 'updateWhere', shapes: { concept: 'AWS::S3::Bucket' }, set: { locked: true } }]).doc
    expect(Object.values(counted.nodes).filter((node) => node.locked).map((node) => node.id)).toEqual(['a'])
    // A name the list does not hold is refused with the type that was meant: a slip of the pen, or another case.
    expect(refusal([{ op: 'addShape', concept: 'AWS::S3::Bukcet' }])).toContain('"concept" "AWS::S3::Bukcet" is not in the catalogue. Did you mean "AWS::S3::Bucket"? Search the concepts')
    expect(refusal([{ op: 'addShape', concept: 'aws::s3::bucket' }])).toContain('"concept" "aws::s3::bucket" is not in the catalogue. Did you mean "AWS::S3::Bucket"?')
  })

  it('and a concept that is not found is answered with the nearest ids of both lists', () => {
    // What people call it and what stands under its shape are compared too, and no operation takes them.
    expect(refusal([{ op: 'addShape', concept: 'S3' }])).toContain('"concept" "S3" is not in the catalogue. Did you mean "aws-simple-storage-service"? Search the concepts')
    expect(refusal([{ op: 'addShape', concept: 'AWS S3' }])).toContain('Did you mean "aws-simple-storage-service"?')
    expect(refusal([{ op: 'addShape', concept: 'lambda' }])).toContain('Did you mean "aws-lambda"?')
    expect(refusal([{ op: 'addShape', concept: 'Bedrock' }])).toContain('Did you mean "bedrock"?')
    expect(refusal([{ op: 'addShape', concept: 'AgentCore Runtime' }])).toContain('Did you mean "aws-bedrock-agentcore-runtime"?')
    // A slip of the pen in an id of either list.
    expect(refusal([{ op: 'addShape', concept: 'aws-lamda' }])).toContain('Did you mean "aws-lambda"')
    expect(refusal([{ op: 'addShape', concept: 'databse' }])).toContain('Did you mean "database"')
    // A row that was kept out for the owner to confirm is unknown, as any id nobody has.
    expect(refusal([{ op: 'addShape', concept: 'aws-nova-premier' }])).toContain('is not in the catalogue.')
    expect(refusal([{ op: 'addShape', concept: 'zzzzzzzzzzzz' }])).toContain('"concept" "zzzzzzzzzzzz" is not in the catalogue. Search the concepts')
  })

  /** The ids a refusal names, in its order. */
  const suggested = (written: string): string[] =>
    [...(refusal([{ op: 'addShape', concept: written }]).match(/is not in the catalogue\. Did you mean ([^?]*)\?/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((hit) => hit[1])

  it('reads an id that was guessed as "aws-" plus the everyday word, and one with a part left out', () => {
    // "ids begin aws-", the one line says: so this is what a model writes first for the commonest services.
    for (const [written, id] of [
      ['aws-s3', 'aws-simple-storage-service'],
      ['aws-sqs', 'aws-simple-queue-service'],
      ['aws-sns', 'aws-simple-notification-service'],
      ['aws-ecs', 'aws-elastic-container-service'],
      ['aws-eks', 'aws-elastic-kubernetes-service'],
      ['aws-ecr', 'aws-elastic-container-registry'],
      ['aws-elb', 'aws-elastic-load-balancing'],
      ['aws-vpc', 'aws-virtual-private-cloud'],
      ['aws-claude', 'aws-bedrock-anthropic-claude'],
      ['aws-agentcore-runtime', 'aws-bedrock-agentcore-runtime'],
      // With the vendor's other word, another mark between the words, in capitals.
      ['amazon-s3', 'aws-simple-storage-service'],
      ['aws_s3', 'aws-simple-storage-service'],
      ['AWS S3', 'aws-simple-storage-service'],
      // The three of the catalogue that are AWS's keep the ids they always had.
      ['aws-bedrock', 'bedrock'],
      ['aws-codepipeline', 'codepipeline'],
      ['aws-sagemaker-endpoint', 'sagemaker-endpoint'],
      // A part left out or put elsewhere: the one concept whose own words hold every word written.
      ['aws-opensearch', 'aws-opensearch-service'],
      ['aws-bedrock-claude', 'aws-bedrock-anthropic-claude'],
      ['aws-anthropic-claude', 'aws-bedrock-anthropic-claude'],
    ] as const) {
      expect(suggested(written), written).toEqual([id])
    }
    // Every concept of AWS's Artificial Intelligence, by "aws-" and what people call it.
    for (const concept of catalogue().aws.concepts.filter((one) => one.category === 'Artificial Intelligence')) {
      const guess = `aws-${concept.short.toLowerCase().replace(/^(amazon|aws) /, '').replace(/[^a-z0-9]+/g, '-')}`
      if (guess !== concept.id) expect(suggested(guess)[0], guess).toBe(concept.id)
    }
    // Where a shape of the catalogue is called by the word itself, what AWS has for it stands first and the shape
    // right behind it: the vendor's word asked for AWS.
    expect(suggested('aws-queue')).toEqual(['aws-res-simple-queue-service-queue', 'aws-simple-queue-service', 'queue'])
    expect(suggested('aws-budget')).toEqual(['aws-budgets', 'budget'])
    // Nothing is made up for a word no concept has.
    expect(suggested('aws-zzzzzz')).toEqual([])
  })

  it('names the catalogue\'s own concept beside an AWS word that was written exactly', () => {
    // One letter away (a plural): the concept a plain factory is drawn with is still named.
    expect(suggested('guardrails')).toEqual(['aws-bedrock-guardrails', 'guardrail'])
    expect(suggested('Budgets')).toEqual(['aws-budgets', 'budget'])
    // And the catalogue's concepts that hold the word.
    expect(suggested('claude')).toEqual(['aws-bedrock-anthropic-claude', 'claude-code', 'claude-desktop'])
    // A word of three letters or fewer is another service one letter on, and so is a sister in AWS's own list.
    for (const [written, id] of [
      ['S3', 'aws-simple-storage-service'],
      ['SQS', 'aws-simple-queue-service'],
      ['ECS', 'aws-elastic-container-service'],
      ['SES', 'aws-simple-email-service'],
      ['ECS Anywhere', 'aws-ecs-anywhere'],
    ] as const) {
      expect(suggested(written), written).toEqual([id])
    }
    // Google Cloud VPC says the word whole in its name: it is named behind the service of AWS.
    expect(suggested('VPC')).toEqual(['aws-virtual-private-cloud', 'gcp-virtual-private-cloud'])
    // Where nothing is called so: one letter away first, then the concepts that hold the word, the catalogue's first
    // and a shape that names a product after AWS's.
    expect(suggested('agents')).toEqual(['agent', 'spawn-sub-agents', 'aws-bedrock-agents'])
    expect(suggested('runtime')).toEqual(['agent-runtime', 'aws-bedrock-agentcore-runtime'])
    expect(suggested('titan')).toEqual(['aws-bedrock-titan-text-embeddings'])
  })

  it('reads an id that was guessed with one word too many, or by the pattern of Bedrock\'s model families', () => {
    for (const [written, named] of [
      // Terraform's names, which a model guesses first: the service and what is made in it. Where AWS drew an icon
      // for that, the icon is named first, then the service. CloudFormation's with a slip of the pen or in another
      // case names the resource type, which is a concept itself.
      ['aws_s3_bucket', ['aws-res-simple-storage-service-bucket', 'aws-simple-storage-service']],
      ['aws-s3-bucket', ['aws-res-simple-storage-service-bucket', 'aws-simple-storage-service']],
      ['AWS::S3::Bukcet', ['AWS::S3::Bucket']],
      ['s3 bucket', ['aws-res-simple-storage-service-bucket', 'aws-simple-storage-service']],
      ['aws-ec2-instance', ['aws-res-ec2-instance', 'aws-ec2']],
      ['dynamodb table', ['aws-res-dynamodb-table', 'table', 'aws-dynamodb']],
      // Where the catalogue has the other word, both are named: AWS's first where the vendor's word was written.
      ['aws_lambda_function', ['aws-res-lambda-lambda-function', 'aws-lambda', 'function']],
      ['aws::lambda::function', ['AWS::Lambda::Function']],
      ['lambda function', ['aws-res-lambda-lambda-function', 'function', 'aws-lambda']],
      ['aws_api_gateway_rest_api', ['aws-api-gateway', 'gateway']],
      // Bedrock in front of what it serves, as the ids of its model families have it: the longest run leads.
      ['aws-bedrock-nova-pro', ['aws-nova-pro']],
      ['aws-bedrock-nova', ['bedrock', 'aws-nova']],
      ['aws-bedrock-claude-sonnet', ['aws-bedrock-anthropic-claude']],
      ['claude-on-bedrock', ['aws-bedrock-anthropic-claude']],
      // AWS's own former names: the concept that holds the most of the words.
      ['Guardrails for AWS Bedrock', ['aws-bedrock-guardrails']],
      ['Knowledge Bases for AWS Bedrock', ['aws-bedrock-knowledge-bases']],
      // One of a concept's words written as two.
      ['open search', ['aws-opensearch-service']],
    ] as const) {
      expect(suggested(written), written).toEqual(named)
    }
    // A slip of the pen two letters away still leads; what is further away is not named beside what the words say.
    expect(suggested('llm-gatewya')).toEqual(['llm-gateway'])
    expect(suggested('aws-bedrock-nova-pro')).not.toContain('aws-bedrock-cohere')
    // And nothing is made up where no word written is what a concept is called.
    expect(suggested('zzzz yyyy')).toEqual([])
  })

  it.each([
    ['S3 Bucket', 'aws-res-simple-storage-service-bucket', 'aws-simple-storage-service'],
    ['AWS S3 Bucket', 'aws-res-simple-storage-service-bucket', 'aws-simple-storage-service'],
    ['Amazon S3 Bucket', 'aws-res-simple-storage-service-bucket', 'aws-simple-storage-service'],
    ['S3/Bucket', 'aws-res-simple-storage-service-bucket', 'aws-simple-storage-service'],
    ['s3-bucket', 'aws-res-simple-storage-service-bucket', 'aws-simple-storage-service'],
    // A role of IAM has a row of its own, below: the word alone names the general shape Role.
    ['sqs queue', 'aws-res-simple-queue-service-queue', 'aws-simple-queue-service'],
    // "SNS topic" has a row of its own below: its part is also the name of a general shape.
    // A plural for a part that AWS names in the singular, and a singular for one that it names in the plural.
    ['DynamoDB tables', 'aws-res-dynamodb-table', 'aws-dynamodb'],
    ['VPC endpoint', 'aws-res-vpc-endpoints', 'aws-virtual-private-cloud'],
    ['EBS volume', 'aws-res-elastic-block-store-volume', 'aws-elastic-block-store'],
    ['ECS task', 'aws-res-elastic-container-service-task', 'aws-elastic-container-service'],
    // A small word apart, and a service by its name.
    ['the S3 bucket', 'aws-res-simple-storage-service-bucket', 'aws-simple-storage-service'],
    ['Identity and Access Management role', 'aws-res-identity-access-management-role', 'aws-identity-and-access-management'],
    // AWS files this sign under Aurora: its own part says the service. And a part of two words, one of them the service's.
    ['RDS instance', 'aws-res-aurora-amazon-rds-instance', 'aws-rds'],
    ['storage gateway volume', 'aws-res-storage-gateway-volume-gateway', 'aws-storage-gateway'],
  ])('answers a part of a service of AWS, "%s", with the icon that AWS drew for that very part and then the service', (written, icon, service) => {
    expect(suggested(written)).toEqual([icon, service])
  })

  it('answers "SNS topic" with the icon that AWS drew for that part, then the general shape Topic, which the part alone names, and then the service', () => {
    expect(suggested('SNS topic')).toEqual(['aws-res-simple-notification-service-topic', 'topic', 'aws-simple-notification-service'])
  })

  it.each([
    ['IAM Role', ['aws-res-identity-access-management-role', 'identity-parts-role', 'aws-identity-and-access-management']],
    ['iam/role', ['aws-res-identity-access-management-role', 'identity-parts-role', 'aws-identity-and-access-management']],
    ['an iam role', ['aws-res-identity-access-management-role', 'identity-parts-role', 'aws-identity-and-access-management']],
    // Written as one word with the vendor's: the service stands before the general shape.
    ['aws_iam_role', ['aws-res-identity-access-management-role', 'aws-identity-and-access-management', 'identity-parts-role']],
  ])('answers "%s" with the icon that AWS drew for that part first, and behind it the general shape Role, which the part alone names, and the service', (written, named) => {
    expect(suggested(written)).toEqual(named)
  })

  it.each([
    ['the agent', ['agent']],
    ['a agent', ['agent']],
    ['agent icon', ['agent']],
    ['message-queue', ['event-message', 'c4-queue']],
    ['cloud-function', ['function']],
    ['file-system', ['shared-filesystem']],
    ['load-balancer', ['net-load-balancer']],
    ['virtual-machine', ['azure-virtual-machine-scale-sets']],
    ['KMS key', ['aws-key-management-service']],
    ['RDS Postgres', ['aws-rds']],
    ['EFS file system', ['aws-efs']],
    ['Notification service', ['aws-simple-notification-service']],
    ['Kubernetes service', ['aws-elastic-kubernetes-service', 'azure-kubernetes-service']],
    ['Database service', ['aws-database-migration-service']],
    ['the service', ['service']],
    ['a database', ['database', 'c4-database']],
    ['the function', ['function']],
    ['the repo', ['repo']],
    ['the server', ['net-server']],
    ['agent service', ['agent', 'service']],
    ['Message queue', ['event-message', 'c4-queue']],
    ['Cloud Function', ['function']],
    ['File system', ['shared-filesystem']],
    ['Virtual machine', ['azure-virtual-machine-scale-sets']],
    ['Table storage', ['table', 'storage']],
    ['App Service', ['azure-app-service']],
    ['Cloud Functions', ['gcp-cloud-run-functions']],
    ['the bucket', ['storage']],
    ['a bucket', ['storage']],
  ] as const)('names no icon of AWS\'s for "%s": AWS was not named, or it drew no such part of the service', (written, named) => {
    expect(suggested(written)).toEqual(named)
  })

  it('names the service alone where AWS drew no part that the other words say whole', () => {
    expect(suggested('S3 bucket policy')).toEqual(['aws-simple-storage-service'])
    // A part of another service: the general shape Role, which the word alone names, stands before the service.
    expect(suggested('Lambda role')).toEqual(['identity-parts-role', 'aws-lambda'])
    // Also where the service's word begins a word of the part, and a part with a word that was not written.
    expect(suggested('Connect VPN connection')).toEqual(['aws-connect'])
    expect(suggested('ElastiCache Redis')).toEqual(['aws-elasticache'])
    // The beginning of a part's word is not the word, and a service's own name behind a small word is no part of it.
    expect(suggested('S3 buck')).toEqual(['aws-simple-storage-service'])
    expect(suggested('the auto scaling')).toEqual(['aws-auto-scaling'])
  })

  const IAM = 'aws-identity-and-access-management'
  const PERMISSIONS = 'aws-res-identity-access-management-permissions'
  const CREDENTIAL = 'aws-res-identity-access-management-temporary-security-credential'
  /** The general shape Token of the pack "Identity parts": the word alone names it, so it is offered behind the icon of AWS. */
  const TOKEN = 'identity-parts-token'

  it.each([
    ['IAM policy', [PERMISSIONS, IAM]],
    ['IAM policies', [PERMISSIONS, IAM]],
    ['an IAM policy', [PERMISSIONS, IAM]],
    ['iam/policy', [PERMISSIONS, IAM]],
    ['aws_iam_policy', [PERMISSIONS, IAM]],
    ['AWS IAM policy', [PERMISSIONS, IAM]],
    ['Identity and Access Management policy', [PERMISSIONS, IAM]],
    ['IAM token', [CREDENTIAL, TOKEN, IAM]],
    ['IAM STS token', [CREDENTIAL, TOKEN, IAM]],
    // No service of AWS is called STS: the vendor's word says whose the part is.
    ['AWS STS token', [CREDENTIAL, TOKEN]],
    ['aws-sts-token', [CREDENTIAL, TOKEN]],
    ['AWS token', [CREDENTIAL, TOKEN]],
    ['Amazon STS tokens', [CREDENTIAL]],
  ])('answers a part that is written as people call it, "%s", with the icon that AWS drew for it, then the general shape that one of its words alone names and the service that was named', (written, named) => {
    expect(suggested(written)).toEqual(named)
  })

  it.each([
    ['AWS role', ['aws-res-identity-access-management-role', 'identity-parts-role']],
    ['aws-role', ['aws-res-identity-access-management-role', 'identity-parts-role']],
    ['Amazon role', ['aws-res-identity-access-management-role', 'identity-parts-role']],
    ['AWS permission', [PERMISSIONS, 'identity-parts-permission']],
    // AWS drew no part that is called a group: the shape that held the word before any was called so stands first.
    ['AWS group', ['cloud-security-group', 'identity-parts-group']],
    ['aws_group', ['cloud-security-group', 'identity-parts-group']],
  ])('reads "%s", the vendor\'s word before the whole name of a shape of the pack "Identity parts", by its words and not as that name: what AWS has stands first and the general shape behind it', (written, named) => {
    expect(suggested(written)).toEqual(named)
  })

  it.each([
    ['permissions', ['aws-verified-permissions']],
    ['AWS permissions', [PERMISSIONS, 'aws-verified-permissions']],
  ])('answers "%s" with what holds the word whole, and not with the general shape Permission, which is one letter away', (written, named) => {
    expect(suggested(written)).toEqual(named)
  })

  it.each([
    // A part of AWS's own stands before what people call another part, also behind the vendor's word.
    ['AWS policy', ['aws-res-iot-policy', 'access-policy']],
    ['IoT policy', ['aws-res-iot-policy']],
    ['IAM permissions', [PERMISSIONS, IAM]],
    ['IAM MFA token', ['aws-res-identity-access-management-mfa-token', TOKEN, IAM]],
    // A word left over, and a service that the icon is not of.
    ['IAM role policy', ['identity-parts-role', IAM]],
    ['IAM policy document', [IAM]],
    ['S3 token', [TOKEN, 'aws-simple-storage-service']],
    // No AWS is named.
    ['policy', ['access-policy']],
    ['STS token', [TOKEN]],
  ])('answers "%s" without the icon of a part that people call so: an own part, a word left over or no AWS', (written, named) => {
    expect(suggested(written)).toEqual(named)
  })

  it('draws an icon that people call otherwise by its id and by its name, and nothing by what people call it', () => {
    for (const [id] of ALSO_CALLED) {
      const made = applyOps(blank(), [
        { op: 'addShape', id: 'a', concept: id },
        { op: 'addShape', id: 'b', concept: conceptById(id)?.name },
      ]).doc
      expect(Object.values(made.nodes).map((node) => node.concept)).toEqual([id, id])
    }
    for (const written of ['IAM policy', 'AWS STS token']) {
      const doc = blank()
      const before = JSON.stringify(doc)
      expect(refusal([{ op: 'addShape', concept: written }], doc)).toContain('is not in the catalogue. Did you mean')
      expect(JSON.stringify(doc)).toBe(before)
    }
  })

  it('names the icon of a part that was written without its service only behind the vendor\'s word', () => {
    expect(suggested('NAT gateway')).toEqual(['gateway'])
    expect(suggested('AWS NAT gateway')).toEqual(['aws-res-vpc-nat-gateway', 'gateway'])
    expect(suggested('Elastic IP address')).toEqual([])
    expect(suggested('Amazon Elastic IP address')).toEqual(['aws-res-ec2-elastic-ip-address'])
    // One word behind the vendor's word is a part too; a part that is not said whole is not.
    expect(suggested('aws-bucket')).toEqual(['aws-res-simple-storage-service-bucket', 'aws-braket', 'aws-budgets'])
    expect(suggested('AWS load balancer')).toEqual(['net-load-balancer'])
    // Nor is a part with a word left over that is no word of it: a message of SQS is no "message queue".
    expect(suggested('aws-message-queue')).toEqual(['event-message', 'c4-queue'])
    expect(suggested('SQS message queue')).toEqual(['aws-simple-queue-service'])
  })

  it('asks nothing of the icons where the words name no AWS, and asks them once where they do', () => {
    vi.mocked(awsResourceDrawn).mockClear()
    expect(suggested('the agent')).toEqual(['agent'])
    expect(suggested('message-queue')).toEqual(['event-message', 'c4-queue'])
    expect(suggested('bucket')).toEqual(['storage'])
    expect(vi.mocked(awsResourceDrawn)).not.toHaveBeenCalled()
    expect(suggested('KMS key')).toEqual(['aws-key-management-service'])
    expect(vi.mocked(awsResourceDrawn)).toHaveBeenCalledTimes(1)
  })

  it('names an icon so only where no concept of AWS is called by the words written, and never for a text longer than a search reads', () => {
    // One word, a word that is a service's own, and a word that the search does not pass over: answered as before.
    expect(suggested('bucket')).toEqual(['storage'])
    expect(suggested('S3')).toEqual(['aws-simple-storage-service'])
    expect(suggested('bucket for s3')).toEqual(['aws-simple-storage-service'])
    // Words that a concept of AWS is called by in another writing mean that concept: not the part that AWS drew by the same words.
    expect(suggested('aws_auto_scaling')).toEqual(['aws-auto-scaling'])
    expect(suggested('s3_on_outposts')).toEqual(['aws-s3-on-outposts'])
    // Words that a shape of no maker is called by, behind the vendor's word, name the part that AWS drew by them before that shape.
    expect(suggested('aws-queue')).toEqual(['aws-res-simple-queue-service-queue', 'aws-simple-queue-service', 'queue'])
    const long = 's3 bucket '.repeat(30)
    expect(refusal([{ op: 'addShape', concept: long }])).toContain('is not in the catalogue.')
    vi.mocked(awsResourceDrawn).mockClear()
    expect(suggested(long)).not.toContain('aws-res-simple-storage-service-bucket')
    // Nothing of such a text is looked through for a service either: the icons are not asked at all.
    expect(vi.mocked(awsResourceDrawn)).not.toHaveBeenCalled()
  })

  it('names nothing for an empty text or the vendor\'s word alone, and only what is one letter from a text of two', () => {
    for (const written of ['', ' ', '\n', '"', '-', '?', '🙂', 'aws', 'Amazon', 'aws-', 'amazon aws']) {
      expect(refusal([{ op: 'addShape', concept: written }]), JSON.stringify(written)).toContain('is not in the catalogue. Search the concepts')
    }
    // Two letters from a text of two letters is every two-letter word of AWS's ("MQ", "IQ", "S3"): one letter is asked.
    expect(suggested('ap')).toEqual(['app'])
    expect(suggested('S4')).toEqual(['aws-simple-storage-service'])
    expect(suggested('sq')).toEqual(['aws-simple-queue-service', 'aws-mq', 'aws-iq'])
    expect(suggested('rg')).toEqual([])
  })

  it('refuses a very long text at once: it is measured against no text that it cannot be near', () => {
    // The field's own limit, 10,000 characters: as one word, and as a name said 333 times.
    for (const [written, named] of [
      ['q'.repeat(10_000), []],
      ['amazon simple storage service '.repeat(333), ['aws-simple-storage-service', 'aws-simple-storage-service-glacier']],
    ] as const) {
      vi.mocked(distance).mockClear()
      vi.mocked(closest).mockClear()
      expect(suggested(written)).toEqual(named)
      // No letter of it is laid against a text: the nearest by letters are asked of an empty list.
      expect(vi.mocked(distance)).not.toHaveBeenCalled()
      expect(vi.mocked(closest).mock.calls.map(([, candidates]) => candidates.length)).toEqual([0])
    }
    // And a word of ordinary length is measured only against the texts within its reach, not against all of them.
    vi.mocked(closest).mockClear()
    expect(suggested('databse')).toEqual(['database', 'dataset'])
    const [[, candidates]] = vi.mocked(closest).mock.calls
    expect(candidates.length).toBeGreaterThan(0)
    expect(candidates.every((text) => Math.abs(text.length - 'databse'.length) <= 2)).toBe(true)
  })

  for (const [id, label, kind] of [
    ['aws-bedrock-agentcore-runtime', 'AWS Bedrock AgentCore Runtime', 'roundedBox'],
    ['aws-braket', 'AWS Braket', 'roundedBox'],
    ['bedrock', 'AWS Bedrock', 'roundedBox'],
  ] as const) {
    it(`addShape with ${id} makes what the library makes: AWS's icon in Icon tiles, the basic shape in Classic`, () => {
      const tiles = only(applyOps(blank('tiles'), [{ op: 'addShape', concept: id }]).doc)
      expect(tiles).toMatchObject({ kind: 'art', art: `tiles/${id}`, concept: id, label, rotation: 0, size: { width: 100, depth: 100, height: 20 } })
      expect(tiles).toEqual({ ...createNode({ concept: id, theme: 'tiles', layerId: 'l1', id: tiles.id }), position: tiles.position })
      const classic = only(applyOps(blank('classic'), [{ op: 'addShape', concept: id }]).doc)
      expect(classic).toMatchObject({ kind, concept: id, label })
      expect(classic.art).toBeUndefined()
    })
  }

  it('and an export draws each with AWS\'s square and its white sign, a picture of the later download too', async () => {
    const doc = applyOps(blank('tiles'), [
      { op: 'addShape', concept: 'aws-bedrock-agentcore-runtime', position: { x: 0, z: 0 } },
      { op: 'addShape', concept: 'aws-braket', position: { x: 200, z: 0 } },
      { op: 'addShape', concept: 'bedrock', position: { x: 400, z: 0 }, style: { fill: 'red' } },
    ]).doc
    await officialArtReady(doc)
    const { svg } = renderSvg(doc, { embedFont: false })
    // AWS's colours of the two categories, and three signs; the red the Bedrock was given paints nothing.
    expect(svg).toContain('fill="#ed7100"')
    expect(svg).toContain('fill="#01a88d"')
    expect(svg.match(/<path [^>]*fill="#ffffff"/g)?.length).toBeGreaterThanOrEqual(3)
    expect(svg).not.toContain('#ff6b63')
    for (const label of ['AWS Bedrock AgentCore Runtime', 'AWS Braket', 'Bedrock']) expect(svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain(label.split(' ')[0])
  })

  it('keeps a fill that is given, which paints nothing while AWS\'s icon is drawn, and the answer says so', () => {
    const unpainted = (name: string): string => `${name} is drawn with AWS's own icon, which keeps AWS's colours: the fill is kept and paints nothing (it shows in the shape theme "classic").`
    const added = applyOps(blank('tiles'), [{ op: 'addShape', id: 'b', concept: 'bedrock', style: { fill: 'red' } }])
    expect(added.doc.nodes.b).toMatchObject({ kind: 'art', art: 'tiles/bedrock' })
    expect(added.doc.nodes.b.style.fill).toBe('#ff6b63')
    expect(added.warnings).toEqual([`ops[0] (addShape): ${unpainted('"AWS Bedrock" (b)')}`])
    // A shape's change says it too, once a shape; and a change that makes a shape one of AWS's icons with a fill.
    const changed = applyOps(added.doc, [
      { op: 'addShape', id: 'l', concept: 'aws-lambda' },
      { op: 'addShape', id: 's', concept: 'service', label: 'Orders' },
      { op: 'updateShape', shape: 'b', style: { fill: 'blue' } },
      { op: 'updateWhere', shapes: { layer: 'l1' }, set: { style: { fill: 'green' } } },
    ])
    expect(changed.doc.nodes.b.style.fill).toBe(changed.doc.nodes.l.style.fill)
    expect(changed.warnings).toEqual([
      `ops[2] (updateShape): ${unpainted('"AWS Bedrock" (b)')}`,
      `ops[3] (updateWhere): ${unpainted('"AWS Bedrock" (b)')}`,
      `ops[3] (updateWhere): ${unpainted('"AWS Lambda" (l)')}`,
    ])
    expect(applyOps(changed.doc, [{ op: 'updateShape', shape: 's', concept: 'aws-braket', style: { fill: 'red' } }]).warnings).toEqual([`ops[0] (updateShape): ${unpainted('"Orders" (s)')}`])
    // A rule over many of AWS's icons stays a short answer: a sentence for three shapes, one line for the rest.
    const six = applyOps(blank('tiles'), ['aws-lambda', 'aws-braket', 'bedrock', 'aws-nova-pro', 'aws-dynamodb', 'aws-glue'].map((concept, i) => ({ op: 'addShape', id: `n${i}`, concept, label: `Icon ${i}` }))).doc
    const all = applyOps(six, [{ op: 'updateWhere', shapes: { layer: 'l1' }, set: { style: { fill: 'green' } } }])
    expect(Object.values(all.doc.nodes).every((node) => node.style.fill === all.doc.nodes.n0.style.fill)).toBe(true)
    expect(all.warnings).toEqual([
      `ops[0] (updateWhere): ${unpainted('"Icon 0" (n0)')}`,
      `ops[0] (updateWhere): ${unpainted('"Icon 1" (n1)')}`,
      `ops[0] (updateWhere): ${unpainted('"Icon 2" (n2)')}`,
      "ops[0] (updateWhere): and on 3 more shapes that are drawn with AWS's icons the fill is kept and paints nothing.",
    ])
    // And so does a batch that adds many, each with a fill: the three and the line are counted over the whole batch.
    const twenty = applyOps(blank('tiles'), Array.from({ length: 20 }, (_, i) => ({ op: 'addShape', id: `s${i}`, concept: i % 2 ? 'aws-nova-pro' : 'aws-lambda', label: `Icon ${i}`, style: { fill: 'teal' } })))
    expect(Object.keys(twenty.doc.nodes)).toHaveLength(20)
    expect(twenty.warnings).toEqual([
      `ops[0] (addShape): ${unpainted('"Icon 0" (s0)')}`,
      `ops[1] (addShape): ${unpainted('"Icon 1" (s1)')}`,
      `ops[2] (addShape): ${unpainted('"Icon 2" (s2)')}`,
      "ops[3] (addShape): and on 17 more shapes that are drawn with AWS's icons the fill is kept and paints nothing.",
    ])
    const four = applyOps(blank('tiles'), Array.from({ length: 4 }, (_, i) => ({ op: 'addShape', id: `s${i}`, concept: 'aws-glue', label: `Icon ${i}`, style: { fill: 'teal' } })))
    expect(four.warnings.at(-1)).toBe("ops[3] (addShape): and on 1 more shape that is drawn with AWS's icons the fill is kept and paints nothing.")
    // The next batch begins anew.
    expect(applyOps(twenty.doc, [{ op: 'updateShape', shape: 's7', style: { fill: 'red' } }]).warnings).toEqual([`ops[0] (updateShape): ${unpainted('"Icon 7" (s7)')}`])
    // Nothing is said where the fill paints: in Classic, on a shape given another form, on every other concept; nor
    // where a style has no fill.
    expect(applyOps(blank('classic'), [{ op: 'addShape', concept: 'bedrock', style: { fill: 'red' } }]).warnings).toEqual([])
    expect(applyOps(blank('tiles'), [{ op: 'addShape', concept: 'aws-lambda', kind: 'box', style: { fill: 'red' } }]).warnings).toEqual([])
    expect(applyOps(blank('tiles'), [{ op: 'addShape', concept: 'service', style: { fill: 'red' } }]).warnings).toEqual([])
    expect(applyOps(added.doc, [{ op: 'updateShape', shape: 'b', style: { strokeWidth: 2 } }]).warnings).toEqual([])
    expect(applyOps(added.doc, [{ op: 'updateShape', shape: 'b', kind: 'box', style: { fill: 'blue' } }]).warnings).toEqual([])
  })
})

describe('no operation turns AWS\'s icon', () => {
  const NOT_TURNED = "AWS's icons are not turned."
  let turned: ArchDocument

  beforeEach(() => {
    // A diagram saved before the rule: AWS Bedrock turned by 15, and a plain service turned by 15.
    turned = applyOps(blank('tiles'), [
      { op: 'addShape', id: 'icon', concept: 'bedrock', label: 'Models' },
      { op: 'addShape', id: 'plain', concept: 'service', label: 'Orders', rotation: 15 },
    ]).doc
    turned.nodes.icon.rotation = 15
  })

  it('addShape with a rotation other than 0 is refused for an AWS concept in a picture theme; 0 is taken', () => {
    expect(refusal([{ op: 'addShape', concept: 'aws-lambda', rotation: 30 }], blank('tiles'))).toContain(`${NOT_TURNED} A shape of the concept "aws-lambda" is drawn with AWS's own icon in the shape theme "tiles": leave "rotation" out, or give 0.`)
    expect(refusal([{ op: 'addShape', concept: 'bedrock', rotation: -90 }], blank('slate'))).toContain(NOT_TURNED)
    expect(only(applyOps(blank('tiles'), [{ op: 'addShape', concept: 'aws-lambda', rotation: 0 }]).doc)).toMatchObject({ art: 'tiles/aws-lambda', rotation: 0 })
    // In Classic it is a plain shape, and a shape that is given another form or a picture of its own is no icon of AWS's.
    expect(only(applyOps(blank('classic'), [{ op: 'addShape', concept: 'aws-lambda', rotation: 30 }]).doc).rotation).toBe(30)
    expect(only(applyOps(blank('tiles'), [{ op: 'addShape', concept: 'aws-lambda', kind: 'box', rotation: 30 }]).doc)).toMatchObject({ kind: 'box', rotation: 30 })
    // And every other concept is turned as it always was.
    expect(only(applyOps(blank('tiles'), [{ op: 'addShape', concept: 'service', rotation: 30 }]).doc).rotation).toBe(30)
  })

  it('updateShape with a rotation other than 0 is refused on a shape drawn with AWS\'s icon; 0 straightens one from an older file', () => {
    expect(refusal([{ op: 'updateShape', shape: 'icon', rotation: 30 }], turned)).toContain(`${NOT_TURNED} "Models" (icon) is drawn with AWS's own icon: leave "rotation" out, or give 0 to straighten one that was turned.`)
    // Nothing a person made is changed by another change: it stays turned until it is straightened.
    expect(applyOps(turned, [{ op: 'updateShape', shape: 'icon', label: 'Model' }]).doc.nodes.icon.rotation).toBe(15)
    const straight = applyOps(turned, [{ op: 'updateShape', shape: 'icon', rotation: 0 }])
    expect(straight.doc.nodes.icon.rotation).toBe(0)
    expect(straight.warnings).toEqual([])
    // A plain shape is turned as it always was; and by a rule, the whole change is refused where one match is AWS's.
    expect(applyOps(turned, [{ op: 'updateShape', shape: 'plain', rotation: 40 }]).doc.nodes.plain.rotation).toBe(40)
    expect(refusal([{ op: 'updateWhere', shapes: { connected: false }, set: { rotation: 40 } }], turned)).toContain(NOT_TURNED)
    expect(applyOps(turned, [{ op: 'updateWhere', shapes: { concept: 'service' }, set: { rotation: 40 } }]).doc.nodes.plain.rotation).toBe(40)
    // The same change that makes it a plain box may turn it.
    expect(applyOps(turned, [{ op: 'updateShape', shape: 'icon', kind: 'box', rotation: 30 }]).doc.nodes.icon).toMatchObject({ kind: 'box', rotation: 30 })
  })

  it('a turned shape that an operation makes an AWS icon arrives upright, and the answer says so', () => {
    const became = applyOps(turned, [{ op: 'updateShape', shape: 'plain', concept: 'bedrock' }])
    expect(became.doc.nodes.plain).toMatchObject({ kind: 'art', art: 'tiles/bedrock', concept: 'bedrock', rotation: 0 })
    expect(became.warnings).toEqual([`ops[0] (updateShape): "Orders" (plain) was turned by 15 degrees and stands upright now: ${NOT_TURNED}`])
    // By a rule too, once for each shape it straightens.
    const byRule = applyOps(turned, [{ op: 'updateWhere', shapes: { concept: 'service' }, set: { concept: 'aws-lambda' } }])
    expect(byRule.doc.nodes.plain).toMatchObject({ art: 'tiles/aws-lambda', rotation: 0 })
    expect(byRule.warnings).toHaveLength(1)
    // With a rotation of its own in the same change it is refused, and with 0 nothing needs saying.
    expect(refusal([{ op: 'updateShape', shape: 'plain', concept: 'bedrock', rotation: 15 }], turned)).toContain(NOT_TURNED)
    expect(applyOps(turned, [{ op: 'updateShape', shape: 'plain', concept: 'bedrock', rotation: 0 }]).warnings).toEqual([])
    // A shape that was upright says nothing, and one that was an icon before stays as the person left it.
    expect(applyOps(blank('tiles'), [{ op: 'addShape', id: 'n', concept: 'service' }, { op: 'updateShape', shape: 'n', concept: 'bedrock' }]).warnings).toEqual([])
    const other = applyOps(turned, [{ op: 'updateShape', shape: 'icon', concept: 'aws-lambda' }])
    expect(other.doc.nodes.icon).toMatchObject({ art: 'tiles/aws-lambda', rotation: 15 })
    expect(other.warnings).toEqual([])
    // In Classic the concept is a plain shape: it stays turned.
    const classic = applyOps(blank('classic'), [{ op: 'addShape', id: 'n', concept: 'service', rotation: 15 }, { op: 'updateShape', shape: 'n', concept: 'bedrock' }])
    expect(classic.doc.nodes.n.rotation).toBe(15)
    expect(classic.warnings).toEqual([])
  })

  it('an answer stays short however many shapes stand upright: three sentences of a batch, then one line that counts the rest', () => {
    const upright = (op: string, i: number): string => `${op}: "Box ${i}" (b${i}) was turned by ${10 + i} degrees and stands upright now: ${NOT_TURNED}`
    const unpainted = (op: string, i: number): string => `${op}: "Box ${i}" (b${i}) is drawn with AWS's own icon, which keeps AWS's colours: the fill is kept and paints nothing (it shows in the shape theme "classic").`
    const boxes = Array.from({ length: 12 }, (_, i) => ({ op: 'addShape', kind: 'box', id: `b${i}`, label: `Box ${i}`, rotation: 10 + i }))
    // One rule that makes twelve turned boxes AWS's icons.
    const ruled = applyOps(blank('tiles'), [...boxes, { op: 'updateWhere', shapes: { kind: 'box' }, set: { concept: 'aws-lambda' } }])
    expect(Object.values(ruled.doc.nodes).map((node) => [node.art, node.rotation])).toEqual(Array.from({ length: 12 }, () => ['tiles/aws-lambda', 0]))
    const rule = 'ops[12] (updateWhere)'
    expect(ruled.warnings).toEqual([upright(rule, 0), upright(rule, 1), upright(rule, 2), `${rule}: and 9 more shapes that were turned stand upright now.`])
    // With a fill in the same change each of the two sentences is counted by itself.
    const filled = applyOps(blank('tiles'), [...boxes, { op: 'updateShape', shapes: 'all', concept: 'aws-lambda', style: { fill: 'red' } }])
    const all = 'ops[12] (updateShape)'
    expect(filled.warnings).toEqual([
      ...[0, 1, 2].flatMap((i) => [upright(all, i), unpainted(all, i)]),
      `${all}: and 9 more shapes that were turned stand upright now.`,
      `${all}: and on 9 more shapes that are drawn with AWS's icons the fill is kept and paints nothing.`,
    ])
    // Over several operations of one batch, a change of shape theme among them, they are counted together: the
    // line stands where the fourth shape was said and counts what came after it too.
    const classic = applyOps(blank('classic'), [...boxes, { op: 'addShape', id: 'q', concept: 'aws-simple-queue-service', label: 'Jobs', rotation: 45 }]).doc
    const several = applyOps(classic, [
      { op: 'setSettings', shapeTheme: 'tiles' },
      { op: 'updateShape', shape: 'b0', concept: 'aws-lambda' },
      { op: 'updateShape', shape: 'b1', concept: 'aws-nova-pro' },
      { op: 'updateWhere', shapes: { kind: 'box' }, set: { concept: 'bedrock' } },
    ])
    expect(several.warnings).toEqual([
      `ops[0] (setSettings): "Jobs" (q) was turned by 45 degrees and stands upright now: ${NOT_TURNED}`,
      upright('ops[1] (updateShape)', 0),
      upright('ops[2] (updateShape)', 1),
      'ops[3] (updateWhere): and 10 more shapes that were turned stand upright now.',
    ])
    expect(Object.values(several.doc.nodes).every((node) => node.rotation === 0)).toBe(true)
  })

  it('a change of shape theme by an operation says which turned shapes stand upright now, the first three and a count', () => {
    const upright = (name: string, by: number): string => `ops[0] (setSettings): ${name} was turned by ${by} degrees and stands upright now: ${NOT_TURNED}`
    // In Classic an AWS concept is a plain shape and may be turned: two of them, a plain service, and one upright.
    const two = applyOps(blank('classic'), [
      { op: 'addShape', id: 'a', concept: 'aws-lambda', label: 'Resize', rotation: 30 },
      { op: 'addShape', id: 'b', concept: 'bedrock', label: 'Models', rotation: -45 },
      { op: 'addShape', id: 'c', concept: 'service', label: 'Orders', rotation: 15 },
      { op: 'addShape', id: 'd', concept: 'aws-braket' },
    ]).doc
    const themed = applyOps(two, [{ op: 'setSettings', shapeTheme: 'tiles' }])
    expect(themed.doc.nodes.a).toMatchObject({ art: 'tiles/aws-lambda', rotation: 0 })
    expect(themed.doc.nodes.b).toMatchObject({ art: 'tiles/bedrock', rotation: 0 })
    expect(themed.doc.nodes.c.rotation).toBe(15)
    expect(themed.warnings).toEqual([upright('"Resize" (a)', 30), upright('"Models" (b)', -45)])
    // Five of them, one inside a shape's own diagram: a sentence for three and one line for the rest.
    const five = applyOps(two, [
      { op: 'addShape', id: 'e', concept: 'aws-simple-storage-service', label: 'Files', rotation: 90 },
      { op: 'createSubDiagram', shape: 'c' },
      { op: 'addShape', diagram: 'g1', id: 'f', concept: 'aws-nova-pro', label: 'Writer', rotation: 10 },
      { op: 'addShape', diagram: 'g1', id: 'g', concept: 'codepipeline', label: 'Ship', rotation: 20 },
    ]).doc
    const many = applyOps(five, [{ op: 'setSettings', shapeTheme: 'slate' }])
    expect(many.doc.diagrams?.g1.nodes.f).toMatchObject({ art: 'slate/aws-nova-pro', rotation: 0 })
    expect(many.warnings).toEqual([upright('"Resize" (a)', 30), upright('"Models" (b)', -45), upright('"Files" (e)', 90), 'ops[0] (setSettings): and 2 more shapes that were turned stand upright now.'])
    const four = applyOps(five, [{ op: 'removeShape', diagram: 'g1', shape: 'g' }, { op: 'setSettings', shapeTheme: 'tiles' }])
    expect(four.warnings.at(-1)).toBe('ops[1] (setSettings): and 1 more shape that was turned stands upright now.')
    expect(four.warnings).toHaveLength(4)
    // Nothing is said where nothing was straightened: between two picture themes, back to Classic, the same theme
    // again, and a setting that is no theme.
    expect(applyOps(themed.doc, [{ op: 'setSettings', shapeTheme: 'slate' }]).warnings).toEqual([])
    expect(applyOps(themed.doc, [{ op: 'setSettings', shapeTheme: 'classic' }]).warnings).toEqual([])
    expect(applyOps(two, [{ op: 'setSettings', shapeTheme: 'classic' }]).warnings).toEqual([])
    expect(applyOps(two, [{ op: 'setSettings', showGrid: false }]).warnings).toEqual([])
    // A turned icon of an older file stays as the person left it through a theme, and nothing is said of it.
    const kept = applyOps(turned, [{ op: 'setSettings', shapeTheme: 'slate' }])
    expect(kept.doc.nodes.icon.rotation).toBe(15)
    expect(kept.warnings).toEqual([])
  })
})

describe('a service that AWS renamed', () => {
  it('is the first answer of a search for the name it had, with the vendor\'s word and without it', () => {
    for (const [id, name] of AWS_NAMED_BEFORE) {
      expect(ids(findConcepts(name))[0], name).toBe(id)
      expect(ids(findConcepts(name.replace(/^AWS /, '').toLowerCase()))[0], name).toBe(id)
    }
  })

  it('is what an operation makes of the name it had, in any case', () => {
    const made = applyOps(
      blank(),
      AWS_NAMED_BEFORE.flatMap(([, name]) => [name, name.toLowerCase(), name.toUpperCase()]).map((concept, at) => ({ op: 'addShape' as const, id: `n${at}`, concept })),
    ).doc
    expect(Object.values(made.nodes).map((node) => node.concept)).toEqual(AWS_NAMED_BEFORE.flatMap(([id]) => [id, id, id]))
  })
})
