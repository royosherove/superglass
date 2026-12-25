import { afterEach, describe, expect, it, vi } from 'vitest'
import { cloudMakers } from '../model/cloudMakers'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { ALSO_CALLED, awsResourceDrawn } from './awsResourceIcons'
import { DRAWN_FOR_AWS, findConcept, PART_OF_ANOTHER_THING } from './conceptNamed'
import { distance } from './fields'

/**
 * Which shapes an operation suggests for a name that the catalogue does not hold where the name is the word of a
 * vendor before what a shape of no maker is called: what AWS has for the name first and that shape right behind
 * it, the shape first where AWS has nothing for it or only a part of another thing, and behind the word of a cloud
 * maker no shape of no maker before a shape of that maker.
 */

// What a refusal asks of the icons' search is counted: the API's own `awsResourceDrawn`, wrapped and otherwise as it is.
vi.mock('./awsResourceIcons', async (original) => {
  const actual = await original<typeof import('./awsResourceIcons')>()
  return { ...actual, awsResourceDrawn: vi.fn(actual.awsResourceDrawn) }
})

class Refused extends Error {}

function refuse(message: string): never {
  throw new Refused(message)
}

/** What a written text is answered with: the shape it is taken as, or the ids that its refusal suggests, in their order. */
function answerOf(written: string, find = findConcept): { taken?: string; suggested: string[] } {
  try {
    return { taken: find(refuse, written).id, suggested: [] }
  } catch (error) {
    if (!(error instanceof Refused)) throw error
    return { suggested: [...(error.message.match(/Did you mean ([^?]*)\?/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((hit) => hit[1]) }
  }
}

const suggested = (written: string): string[] => answerOf(written).suggested

/** The words of a text without the vendor's, as a refusal reads them. */
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '' && word !== 'aws' && word !== 'amazon')

const MAKERS = cloudMakers()
const MAKER_OF = new Map(MAKERS.flatMap((pack) => pack.shapes.map((shape) => [shape.id, pack] as const)))
const OF_AWS = [...CONCEPTS, ...AWS_CONCEPTS].filter((spec) => spec.aws !== undefined)
const AWS_IDS = new Set([...OF_AWS, ...AWS_RESOURCE_CONCEPTS].map((spec) => spec.id))
/** The shapes of no maker: no shape of AWS and no shape of a pack of one cloud maker's services. */
const GENERAL = CONCEPTS.filter((spec) => spec.aws === undefined && !MAKER_OF.has(spec.id))

/** How the word of AWS is written before a name: as a label, as an id that was guessed, with an underscore, by its other word. */
const AWS_FORMS: ReadonlyArray<readonly [form: string, write: (name: string) => string]> = [
  ['AWS and a blank', (name) => `AWS ${name}`],
  ['aws and a hyphen', (name) => `aws-${wordsOf(name).join('-')}`],
  ['aws and an underscore', (name) => `aws_${wordsOf(name).join('_')}`],
  ['Amazon and a blank', (name) => `Amazon ${name}`],
]

/** How a cloud maker is written before a name: by the folder of its pack, by the first word of the pack's name and by that name whole. */
const MAKER_FORMS = MAKERS.flatMap((pack) => [...new Set([pack.id, pack.name.split(' ')[0], pack.name])].map((word) => [word, pack] as const))

/** What a shape of AWS is called, each as its words without the vendor's. */
const calledBy = (spec: ConceptSpec): string[] => [spec.id, spec.name, spec.label, spec.aws?.short ?? spec.name].map((text) => wordsOf(text).join(' '))

/**
 * What AWS has for the name of a shape of no maker, asked of the tables and of the icons' search and not of the
 * refusal: `leads` are the ids of which one stands first, `all` every id that may stand before the shape itself.
 * A shape of AWS that is called so too; else the icon of the part that AWS drew, behind the vendor's word alone;
 * then the services whose row says that they run like the shape and that are a letter away or hold its every word;
 * and where AWS has none of these, the shape that the app draws for the word. For a name of `PART_OF_ANOTHER_THING`
 * AWS has nothing that may stand before the shape.
 */
function awsHasFor(shape: ConceptSpec, written: string): { leads: string[]; all: string[] } {
  const rest = wordsOf(shape.name)
  const plain = rest.join(' ')
  if (PART_OF_ANOTHER_THING.has(plain)) return { leads: [], all: [] }
  const calledSo = OF_AWS.filter((spec) => calledBy(spec).includes(plain)).map((spec) => spec.id)
  const icon = AWS_RESOURCE_CONCEPTS.find((one) => wordsOf(one.name).join(' ') === plain) ?? awsResourceDrawn(written, [[]], ALSO_CALLED)
  const runLike = OF_AWS.filter((spec) => {
    const called = calledBy(spec)
    const own = new Set(called.flatMap((text) => text.split(' ')))
    return spec.aws?.like === shape.id && (rest.every((word) => own.has(word)) || (plain.length > 3 && called.some((text) => distance(plain, text) === 1)))
  }).map((spec) => spec.id)
  const drawnFor = DRAWN_FOR_AWS.get(plain)
  const ways = [calledSo, icon ? [icon.id] : [], runLike, drawnFor ? [drawnFor] : []]
  return { leads: ways.find((way) => way.length > 0) ?? [], all: ways.flat() }
}

/** The names behind the word of AWS that the shape of no maker answers first, each with what follows it: the part that AWS drew by the word is a part of another thing. */
const SHAPE_FIRST: ReadonlyArray<readonly [name: string, ids: string[]]> = [
  ['Function', ['function']],
  ['Service', ['service', 'aws-opensearch-service', 'aws-managed-service-for-apache-flink']],
  ['Developer', ['developer', 'aws-q-developer']],
  ['Automation', ['automation', 'aws-bedrock-data-automation']],
  ['Database', ['database', 'aws-database-migration-service', 'aws-oracle-database-at-aws']],
  ['Storage', ['storage', 'aws-simple-storage-service', 'aws-simple-storage-service-glacier']],
]

/** The names behind the word of AWS that AWS answers first by the rule, each with its whole answer: the last id is the shape of no maker, but for App, whose service stands before and behind it. */
const AWS_FIRST: ReadonlyArray<readonly [name: string, ids: string[]]> = [
  ['Email', ['aws-res-simple-email-service-email', 'aws-simple-email-service', 'email']],
  ['App', ['aws-app-studio', 'app', 'aws-app-runner']],
  ['Alarm', ['aws-res-cloudwatch-alarm', 'alarm']],
  ['Guardrail', ['aws-bedrock-guardrails', 'guardrail']],
  ['Budget', ['aws-budgets', 'budget']],
  ['Table', ['aws-res-dynamodb-table', 'table']],
  ['Queue', ['aws-res-simple-queue-service-queue', 'aws-simple-queue-service', 'queue']],
  ['Router', ['aws-res-vpc-router', 'net-router']],
  ['Data catalog', ['aws-res-glue-data-catalog', 'data-catalog']],
  ['Topic', ['aws-res-simple-notification-service-topic', 'topic']],
  ['Notebook', ['aws-res-sagemaker-ai-notebook', 'notebook']],
  ['Data lake', ['aws-res-lake-formation-data-lake', 'data-lake']],
  ['Index', ['aws-res-opensearch-service-index', 'data-parts-index']],
  ['Schema', ['aws-res-eventbridge-schema', 'data-parts-schema']],
  ['Role', ['aws-res-identity-access-management-role', 'identity-parts-role']],
  ['Token', ['aws-res-identity-access-management-temporary-security-credential', 'identity-parts-token']],
  ['Permission', ['aws-res-identity-access-management-permissions', 'identity-parts-permission']],
  ['Group', ['cloud-security-group', 'identity-parts-group']],
]

describe('the word of AWS before what a shape of no maker is called', () => {
  it.each(AWS_FORMS)('%s: what AWS has for the name stands first and the shape right behind it; the shape stands first where AWS has nothing', (_form, write) => {
    const led: string[] = []
    for (const shape of GENERAL) {
      const written = write(shape.name)
      vi.mocked(awsResourceDrawn).mockClear()
      const { taken, suggested: ids } = answerOf(written)
      expect(vi.mocked(awsResourceDrawn).mock.calls.length, written).toBeLessThanOrEqual(1)
      const has = awsHasFor(shape, written)
      if (taken !== undefined) {
        expect([shape.id, ...has.all], written).toContain(taken)
        continue
      }
      expect(ids.length, written).toBeLessThanOrEqual(3)
      expect(ids, written).toContain(shape.id)
      const before = ids.slice(0, ids.indexOf(shape.id))
      if (has.leads.length === 0) {
        expect(before, written).toEqual([])
        continue
      }
      expect(has.leads, written).toContain(ids[0])
      for (const id of before) expect(has.all, written).toContain(id)
      if (!AWS_IDS.has(shape.id) && !OF_AWS.some((spec) => calledBy(spec).includes(wordsOf(shape.name).join(' ')))) led.push(shape.name)
    }
    // The names that the rule answers with AWS first are those of the table, and no other: fourteen and the four identity parts.
    expect(led.toSorted()).toEqual(AWS_FIRST.map(([name]) => name).toSorted())
    expect(led).toHaveLength(18)
  })

  describe.each(AWS_FORMS)('%s', (_form, write) => {
    it.each(SHAPE_FIRST)('before "%s" suggests %j: the shape first, as where AWS drew no part by the word', (name, ids) => {
      expect(suggested(write(name))).toEqual(ids)
    })

    it.each(AWS_FIRST)('before "%s" suggests %j: what AWS has first', (name, ids) => {
      expect(suggested(write(name))).toEqual(ids)
    })
  })

  it('keeps the shape first for six names and no seventh, each exactly what a shape of no maker is called', () => {
    expect([...PART_OF_ANOTHER_THING].toSorted()).toEqual(['automation', 'database', 'developer', 'function', 'service', 'storage'])
    expect(SHAPE_FIRST.map(([name]) => name.toLowerCase()).toSorted()).toEqual([...PART_OF_ANOTHER_THING].toSorted())
    for (const name of PART_OF_ANOTHER_THING) expect(GENERAL.filter((shape) => wordsOf(shape.name).join(' ') === name), name).toHaveLength(1)
    expect(PART_OF_ANOTHER_THING.has('queue')).toBe(false)
  })

  it.each([
    ['AWS queue', ['aws-res-simple-queue-service-queue', 'aws-simple-queue-service', 'queue']],
    ['aws-budget', ['aws-budgets', 'budget']],
    ['Amazon email', ['aws-res-simple-email-service-email', 'aws-simple-email-service', 'email']],
    ['AWS topic', ['aws-res-simple-notification-service-topic', 'topic']],
  ])('"%s" suggests %j: the icon that AWS drew, the service that runs like the shape, then the shape', (written, ids) => {
    expect(suggested(written)).toEqual(ids)
  })

  it('answers the word that the app draws a shape of its own for with that shape, then with the shape that is called so', () => {
    expect(suggested('AWS group')).toEqual([DRAWN_FOR_AWS.get('group'), 'identity-parts-group'])
    expect(suggested('aws_group')).toEqual([DRAWN_FOR_AWS.get('group'), 'identity-parts-group'])
  })

  it('takes a shape of the catalogue that is of AWS by the vendor\'s word and its name, as before', () => {
    expect(suggested('aws-bedrock')).toEqual(['bedrock'])
    expect(suggested('aws-codepipeline')).toEqual(['codepipeline'])
  })

  it('asks the icons once for a name that a shape of no maker is called by, and never for a text longer than a search reads', () => {
    vi.mocked(awsResourceDrawn).mockClear()
    expect(suggested('AWS topic')[0]).toBe('aws-res-simple-notification-service-topic')
    expect(vi.mocked(awsResourceDrawn)).toHaveBeenCalledTimes(1)
    vi.mocked(awsResourceDrawn).mockClear()
    expect(suggested(`AWS ${'topic '.repeat(60)}`)).not.toContain('aws-res-simple-notification-service-topic')
    expect(vi.mocked(awsResourceDrawn)).not.toHaveBeenCalled()
  })
})

describe('the word of a cloud maker before what a shape of no maker is called', () => {
  it.each(MAKER_FORMS)('%s: three ids at the most, and no shape of no maker before a shape of that maker', (word, pack) => {
    for (const shape of GENERAL) {
      const written = `${word} ${shape.name}`
      const { taken, suggested: ids } = answerOf(written)
      if (taken !== undefined) {
        expect(MAKER_OF.get(taken), written).toBe(pack)
        continue
      }
      expect(ids.length, written).toBeLessThanOrEqual(3)
      if (ids.some((id) => MAKER_OF.get(id) === pack)) expect(MAKER_OF.get(ids[0]), written).toBe(pack)
    }
  })
})

describe('a shape of no maker that comes to the catalogue', () => {
  afterEach(() => {
    vi.doUnmock('../model/defaults')
    vi.resetModules()
  })

  /** What a text is suggested where made-up shapes of no maker stand at the head of the catalogue. */
  async function suggestedWith(made: ReadonlyArray<readonly [id: string, name: string]>, written: string): Promise<string[]> {
    vi.resetModules()
    vi.doMock('../model/defaults', async (importOriginal) => {
      const real = await importOriginal<typeof import('../model/defaults')>()
      const shapes = made.map(([id, name]) => ({ ...real.conceptById('always-on-agent')!, id, name, label: name }))
      return { ...real, CONCEPTS: [...shapes, ...real.CONCEPTS] }
    })
    const withThem = await import('./conceptNamed')
    return answerOf(written, withThem.findConcept).suggested
  }

  const MADE = [
    ['harbour-bucket', 'Bucket'],
    ['harbour-quillwort', 'Quillwort'],
  ] as const

  it('stands behind the icon of the part that AWS drew by its name, from its first day', async () => {
    expect(suggested('bucket')).not.toContain('harbour-bucket')
    expect(await suggestedWith(MADE, 'AWS bucket')).toEqual(['aws-res-simple-storage-service-bucket', 'harbour-bucket'])
  })

  it('answers first where AWS has nothing for its name', async () => {
    expect(await suggestedWith(MADE, 'AWS quillwort')).toEqual(['harbour-quillwort'])
  })
})

describe('what is taken, behind no refusal', () => {
  it('takes every id of the catalogue, of the services of AWS and of its icons as that shape', () => {
    const all = [...CONCEPTS, ...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS]
    expect(all.length).toBeGreaterThan(GENERAL.length + AWS_IDS.size - 1)
    for (const spec of all) expect(answerOf(spec.id).taken, spec.id).toBe(spec.id)
  })

  it('takes the name of every icon of AWS as a shape that is named so', () => {
    const byId = new Map([...CONCEPTS, ...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS].map((spec) => [spec.id, spec]))
    for (const icon of AWS_RESOURCE_CONCEPTS) {
      const { taken } = answerOf(icon.name)
      expect(taken, icon.name).toBeDefined()
      expect(AWS_IDS.has(taken!), icon.name).toBe(true)
      expect(byId.get(taken!)!.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, ''), icon.name).toBe(icon.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, ''))
    }
  })
})
