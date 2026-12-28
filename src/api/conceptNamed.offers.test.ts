import { afterEach, describe, expect, it, vi } from 'vitest'
import { cloudMakers } from '../model/cloudMakers'
import { MAKER_SHAPES, NAMED_AGENTS, NAMED_SERVICES } from '../model/productShapes'
import { findConcept } from './conceptNamed'

/**
 * Which shapes an operation suggests for a shape kind that the catalogue does not hold, and in which order: a general
 * shape before a shape that names a product, and no shape of another maker where the text names one maker.
 */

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

const PRODUCTS = new Set([...NAMED_SERVICES, ...MAKER_SHAPES, ...NAMED_AGENTS].map(([shape]) => shape))

describe('a shape that names a product is suggested after a general shape that the same words find', () => {
  it('"claude" suggests Claude Code, and no shape that names a product before it', () => {
    const ids = suggested('claude')
    expect(ids).toContain('claude-code')
    expect(ids.slice(0, ids.indexOf('claude-code')).filter((id) => PRODUCTS.has(id))).toEqual([])
  })

  it('"Kubernetes service" suggests the service of AWS before the one of Azure', () => {
    const ids = suggested('Kubernetes service')
    expect(ids).toContain('azure-kubernetes-service')
    expect(ids.indexOf('aws-elastic-kubernetes-service')).toBeLessThan(ids.indexOf('azure-kubernetes-service'))
    expect(ids.indexOf('aws-elastic-kubernetes-service')).toBeGreaterThanOrEqual(0)
  })

  it.each(['duet', 'duet claude'])('"%s" holds a word of Claude Duet\'s own and suggests it first', (written) => {
    expect(suggested(written)[0]).toBe('claude-duet')
  })

  it.each([
    ['App Service', 'azure-app-service'],
  ])('"%s" finds a product alone and suggests it', (written, product) => {
    expect(suggested(written)).toEqual([product])
  })

  describe('a product that comes to the catalogue later', () => {
    /** A made-up product at the head of the catalogue: its name begins with the own word of Hermes Agent and holds a word of Claude Code. It has no word of its own. */
    const MADE_UP = 'hermes-claude-bridge'

    afterEach(() => {
      vi.doUnmock('../model/defaults')
      vi.doUnmock('../model/productShapes')
      vi.resetModules()
    })

    it('takes no suggestion from the shapes that are there: "claude" still suggests Claude Code and "hermes" Hermes Agent first', async () => {
      vi.resetModules()
      vi.doMock('../model/defaults', async (importOriginal) => {
        const real = await importOriginal<typeof import('../model/defaults')>()
        return { ...real, CONCEPTS: [{ ...real.conceptById('always-on-agent')!, id: MADE_UP, name: 'Hermes Claude Bridge', label: 'Hermes Claude Bridge' }, ...real.CONCEPTS] }
      })
      vi.doMock('../model/productShapes', async (importOriginal) => {
        const real = await importOriginal<typeof import('../model/productShapes')>()
        return { ...real, aProductGivesWay: (shape: string, word: string) => shape === MADE_UP || real.aProductGivesWay(shape, word) }
      })
      const withIt = await import('./conceptNamed')
      const ids = (written: string): string[] => answerOf(written, withIt.findConcept).suggested
      expect(ids('claude')).toContain('claude-code')
      expect(ids('claude')).not.toContain(MADE_UP)
      expect(ids('hermes').slice(0, 2)).toEqual(['hermes-agent', MADE_UP])
    })
  })
})

describe('a text that names one maker is suggested no shape of another maker', () => {
  /** The words that name the maker of a pack: its folder and the first word of its name. */
  const wordsOf = (pack: { id: string; name: string }): string[] => [...new Set([pack.id, pack.name.split(' ')[0].toLowerCase()])]
  const AWS_WORDS = ['aws', 'amazon']

  it('there is a pack of a cloud maker to hold this against, and each is named by words of its own', () => {
    const words = cloudMakers().flatMap(wordsOf)
    expect(words.length).toBeGreaterThan(0)
    expect(new Set([...words, ...AWS_WORDS]).size).toBe(words.length + AWS_WORDS.length)
  })

  it('the label of a shape of a maker, written behind the word of another maker, is suggested no shape of its pack', () => {
    for (const pack of cloudMakers()) {
      const own = new Set(pack.shapes.map((shape) => shape.id))
      const others = [...AWS_WORDS, ...cloudMakers().filter((other) => other !== pack).flatMap(wordsOf)]
      for (const shape of pack.shapes) {
        for (const word of others) {
          const { taken, suggested: ids } = answerOf(`${word} ${shape.label}`)
          expect([taken, ...ids].filter((id) => id !== undefined && own.has(id)), `${word} ${shape.label}`).toEqual([])
        }
      }
    }
  })

  it('the label of a shape of a maker, written behind a word of its own maker, is that shape where the text is its name, and else suggests it first', () => {
    for (const pack of cloudMakers()) {
      for (const shape of pack.shapes) {
        for (const word of wordsOf(pack)) {
          const { taken, suggested: ids } = answerOf(`${word} ${shape.label}`)
          expect(taken ?? ids[0], `${word} ${shape.label}`).toBe(shape.id)
        }
      }
    }
  })

  it.each([
    ['AWS load balancer', ['net-load-balancer']],
    ['aws load balancing', ['aws-elastic-load-balancing']],
    ['google load balancer', ['gcp-cloud-load-balancing', 'net-load-balancer']],
    ['cloudflare load balancer', ['cloudflare-load-balancing', 'net-load-balancer']],
    ['azure api gateway', ['azure-api-management', 'azure-application-gateway', 'azure-vpn-gateway']],
    ['azure event bus', ['azure-service-bus', 'azure-event-hubs', 'azure-event-grid']],
    ['aws vpn gateway', ['aws-res-vpc-vpn-gateway', 'aws-api-gateway', 'gateway']],
  ])('"%s" suggests %j', (written, ids) => {
    expect(suggested(written)).toEqual(ids)
  })

  it('a shape of no maker is suggested whatever maker the text names', () => {
    expect(suggested('aws SQL Database')).toEqual(['database'])
    expect(suggested('gcp API Gateway')).toEqual(['gateway'])
    expect(answerOf('Azure DevOps').taken).toBe('azure-devops')
    expect(answerOf('Google Cloud Tasks').taken).toBe('gcp-cloud-tasks')
    expect(answerOf('Google Cloud Armor').taken).toBe('gcp-cloud-armor')
    expect(answerOf('Google Cloud Interconnect').taken).toBe('gcp-cloud-interconnect')
    expect(answerOf('Google Cloud VPN').taken).toBe('gcp-cloud-vpn')
    expect(answerOf('Google Cloud Secret Manager').taken).toBe('gcp-secret-manager')
    expect(answerOf('Google Cloud KMS').taken).toBe('gcp-cloud-kms')
    // A name of the Key Management Service of AWS suggests that service first, as before Google Cloud KMS came.
    expect(['KMS', 'AWS KMS', 'KMS key', 'Key Management Service'].map((written) => suggested(written)[0])).toEqual(Array(4).fill('aws-key-management-service'))
    expect(answerOf('Google Cloud Security Command Center').taken).toBe('gcp-security-command-center')
    // A name that says security or command and is not that whole name is answered as before Google Cloud Security Command Center came.
    expect(['Security Hub', 'Security scan', 'Security group', 'Security tests', 'Command line'].map((written) => answerOf(written).taken ?? suggested(written)[0])).toEqual(['aws-security-hub', 'security-scan', 'cloud-security-group', 'security-tests', 'aws-command-line-interface'])
    expect(answerOf('Google Cloud Monitoring').taken).toBe('gcp-cloud-monitoring')
    // A name of a shape that watches what runs and is not that whole name is taken as the shape that took it before Google Cloud Monitoring came.
    expect(['Monitoring', 'Monitor', 'Azure Monitor', 'AWS CloudWatch'].map((written) => answerOf(written).taken)).toEqual(['monitoring', 'monitor', 'azure-monitor', 'aws-cloudwatch'])
    expect(suggested('CloudWatch')[0]).toBe('aws-cloudwatch')
    expect(answerOf('Google Cloud Logging').taken).toBe('gcp-cloud-logging')
    // A name of a shape that keeps or reads logs and is not that whole name is taken as the shape that took it before Google Cloud Logging came.
    expect(['Audit log', 'Log file', 'Azure Log Analytics', 'Monitoring', 'AWS CloudWatch'].map((written) => answerOf(written).taken)).toEqual(['audit-log', 'programs-log-file', 'azure-log-analytics', 'monitoring', 'aws-cloudwatch'])
    expect([suggested('Log')[0], suggested('CloudWatch Logs')[0]]).toEqual(['audit-log', 'aws-res-cloudwatch-logs'])
    expect(answerOf('Google Cloud Gemini platform').taken).toBe('gcp-vertex-ai')
    // A name of an older shape that says gemini, platform, bedrock, foundry or model is answered as before Google Cloud Gemini platform came.
    expect(['Gemini CLI', 'Claude Platform', 'AWS Bedrock', 'Microsoft Foundry'].map((written) => answerOf(written).taken)).toEqual(['gemini-cli', 'claude-platform', 'bedrock', 'azure-foundry'])
    expect(['Model', 'Gemini', 'Platform'].map((written) => suggested(written)[0])).toEqual(['model', 'gemini-cli', 'claude-platform'])
    // Vertex AI, the words of the id, is no name of the shape: it is not taken, and the shape is suggested first.
    expect([answerOf('Vertex AI').taken, suggested('Vertex AI')[0]]).toEqual([undefined, 'gcp-vertex-ai'])
    expect(answerOf('Google Cloud VPC').taken).toBe('gcp-virtual-private-cloud')
    // VPC alone and the names that AWS writes are taken and suggested as before Google Cloud VPC came, which is suggested behind the VPC of AWS.
    expect(['AWS VPC', 'Google Cloud VPN', 'Boundary'].map((written) => answerOf(written).taken ?? suggested(written)[0])).toEqual(['aws-virtual-private-cloud', 'gcp-cloud-vpn', 'boundary'])
    expect(suggested('VPC')).toEqual(['aws-virtual-private-cloud', 'gcp-virtual-private-cloud'])
    expect(['Google VPC', 'GCP VPC'].map((written) => suggested(written)[0])).toEqual(Array(2).fill('gcp-virtual-private-cloud'))
    expect(answerOf('Google Cloud IAM').taken).toBe('gcp-identity-and-access-management')
    expect(['IAM', 'AWS IAM', 'Identity and Access Management'].map((written) => suggested(written)[0])).toEqual(Array(3).fill('aws-identity-and-access-management'))
    expect(['Google IAM', 'GCP IAM'].map((written) => suggested(written)[0])).toEqual(Array(2).fill('gcp-identity-and-access-management'))
    expect(answerOf('Google Cloud NAT').taken).toBe('gcp-cloud-nat')
    expect(['NAT gateway', 'AWS NAT gateway'].map((written) => suggested(written)[0])).toEqual(['gateway', 'aws-res-vpc-nat-gateway'])
    expect(['Google NAT', 'GCP NAT'].map((written) => suggested(written)[0])).toEqual(Array(2).fill('gcp-cloud-nat'))
    expect(answerOf('Azure Data Factory').taken).toBe('azure-data-factory')
    expect([suggested('Azure data')[0], answerOf('Data file').taken, answerOf('Azure Data Explorer').taken]).toEqual(['azure-data-explorer', 'programs-data-file', 'azure-data-explorer'])
    expect(answerOf('API gateway').taken).toBe('gateway')
    expect(suggested('Workflows')).toEqual(['aws-express-workflows', 'aws-managed-workflows-for-apache-airflow', 'cloudflare-workflows'])
  })

  it('a text that names two makers is suggested shapes of both', () => {
    expect(suggested('cloudflare gcp cdn')).toEqual(['cloudflare-cdn', 'gcp-cloud-cdn'])
    expect(suggested('amazon azure kubernetes')).toContain('azure-kubernetes-service')
  })
})

describe('the shapes of the packs of cloud makers', () => {
  it('are the shapes that the table of products names as a maker\'s, each once', () => {
    const ofThePacks = cloudMakers().flatMap((pack) => pack.shapes.map((shape) => shape.id))
    expect(MAKER_SHAPES.map(([shape]) => shape).sort()).toEqual(ofThePacks.sort())
    expect(new Set(ofThePacks).size).toBe(ofThePacks.length)
  })
})

describe('a shape that is near by its letters and that the written words find too', () => {
  afterEach(() => {
    vi.doUnmock('../model/defaults')
    vi.resetModules()
  })

  const idOf = (name: string): string => name.toLowerCase().replaceAll(' ', '-')

  /** What a text is suggested where made-up shapes stand at the head of the catalogue, in the order given. */
  async function suggestedWith(names: readonly string[], written: string): Promise<string[]> {
    vi.resetModules()
    vi.doMock('../model/defaults', async (importOriginal) => {
      const real = await importOriginal<typeof import('../model/defaults')>()
      const made = names.map((name) => ({ ...real.conceptById('always-on-agent')!, id: idOf(name), name, label: name }))
      return { ...real, CONCEPTS: [...made, ...real.CONCEPTS] }
    })
    const withThem = await import('./conceptNamed')
    return answerOf(written, withThem.findConcept).suggested
  }

  // "Quay Oak Hoist" is two letters from "quay ore hoist" and holds two of its words; "Quay Ore Ledger" holds two as well, "ore" among them.
  it.each([[['Quay Ore Ledger', 'Quay Oak Hoist']], [['Quay Oak Hoist', 'Quay Ore Ledger']]])(
    'two shapes that hold as many of the written words are suggested in the order of the catalogue: %j',
    async (names) => {
      expect(await suggestedWith(names, 'quay ore hoist')).toEqual(names.map(idOf))
    },
  )

  it.each([[['Quay Ore Hoist Beam', 'Quay Rope']], [['Quay Rope', 'Quay Ore Hoist Beam']]])(
    'a shape that holds more of the written words is suggested first wherever it stands: %j',
    async (names) => {
      expect((await suggestedWith(names, 'quay ore hoist rope'))[0]).toBe('quay-ore-hoist-beam')
    },
  )

  it.each([
    ['awlays-on agent', ['always-on-agent', 'agent']],
    ['aip gateway', ['gateway', 'aws-api-gateway']],
    ['lnog-term memory', ['long-term-memory', 'short-term-memory']],
  ])('"%s" has two letters of a name swapped and no other shape holds that word: the shape of that name is suggested first', (written, ids) => {
    expect(suggested(written)).toEqual(ids)
  })
})
