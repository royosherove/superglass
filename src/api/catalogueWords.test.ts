import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../model/defaults'
import { findConcepts, isAwsConcept, listConcepts } from './catalogue'

const SYSTEM_SERVICE = 'programs-system-service'
const SCHEDULE = 'schedule'
const SCRIPT = 'programs-script'

/** A shape, and the everyday words of its file that lead to it. */
const LED_TO_BY: Record<string, readonly string[]> = {
  'programs-terminal-session': ['tmux'],
  [SYSTEM_SERVICE]: ['systemd'],
  [SCRIPT]: ['bash', 'zsh'],
  'programs-process': ['pid'],
  'programs-data-file': ['csv'],
  'programs-config-file': ['yaml', 'toml'],
  gauge: ['meter'],
  metric: ['kpi'],
  counter: ['tally'],
  user: ['shopper', 'buyer'],
  person: ['seller'],
  'everyday-van': ['delivery'],
  'business-apps-crm': ['leads', 'contacts', 'opportunities', 'prospects'],
}

/** A search, and a shape that an everyday word finds for it behind shapes that a word of the search names. */
const AMONG_THE_FIRST_THREE: readonly (readonly [search: string, shape: string])[] = [
  ['daemon', SYSTEM_SERVICE],
  ['systemd unit', SYSTEM_SERVICE],
  ['env', 'programs-environment-variable'],
  ['customer data', 'business-apps-crm'],
]

/** The everyday words that one of AWS's matches where no name, hint or section of the catalogue does: it leads, as it did before these words were read. */
const AWS_LEADS: Record<string, string> = {
  acceleration: 'aws-elastic-inference',
  accelerator: 'aws-global-accelerator',
  activity: 'aws-detective',
  adapter: 'aws-elastic-fabric-adapter',
  alerts: 'aws-chatbot',
  archive: 'aws-simple-storage-service-glacier',
  autonomous: 'aws-oracle-database-at-aws',
  backup: 'aws-backup',
  backups: 'aws-backup',
  branches: 'aws-step-functions',
  broadcast: 'aws-elemental-medialive',
  calling: 'aws-tools-and-sdks',
  campaign: 'aws-pinpoint',
  campaigns: 'aws-pinpoint',
  chain: 'aws-supply-chain',
  chaos: 'aws-fault-injection-service',
  chatbot: 'aws-chatbot',
  codebuild: 'aws-codebuild',
  compliance: 'aws-artifact',
  continuous: 'aws-audit-manager',
  controller: 'aws-application-recovery-controller',
  controls: 'aws-command-line-interface',
  cryptography: 'aws-payment-cryptography',
  dashboards: 'aws-quick',
  deadline: 'aws-deadline-cloud',
  development: 'aws-cloud-development-kit',
  digital: 'aws-iot-twinmaker',
  disaster: 'aws-elastic-disaster-recovery',
  distribution: 'aws-eks-distro',
  ecr: 'aws-elastic-container-registry',
  entities: 'aws-comprehend',
  experiments: 'aws-fault-injection-service',
  features: 'aws-sagemaker-ai-feature-store',
  field: 'aws-thinkbox-stoke',
  firehose: 'aws-data-firehose',
  fleet: 'aws-iot-fleetwise',
  gather: 'aws-security-hub',
  governs: 'aws-lake-formation',
  green: 'aws-iot-greengrass',
  groups: 'aws-organizations',
  guardrails: 'aws-bedrock-guardrails',
  gui: 'aws-launch-wizard',
  guide: 'aws-launch-wizard',
  health: 'aws-healthimaging',
  iam: 'aws-identity-and-access-management',
  injection: 'aws-fault-injection-service',
  instance: 'aws-reserved-instance-reporting',
  kms: 'aws-key-management-service',
  lambda: 'aws-lambda',
  launch: 'aws-launch-wizard',
  licence: 'aws-license-manager',
  manager: 'aws-systems-manager',
  marketplace: 'aws-marketplace',
  media: 'aws-elemental-mediaconnect',
  memcached: 'aws-elasticache',
  mesh: 'aws-app-mesh',
  messaging: 'aws-end-user-messaging',
  migrate: 'aws-mainframe-modernization',
  notifications: 'aws-user-notifications',
  npm: 'aws-codeartifact',
  operate: 'aws-managed-services',
  origin: 'aws-elemental-delta',
  parameters: 'aws-systems-manager',
  partner: 'aws-partner-central',
  party: 'aws-data-exchange',
  patch: 'aws-systems-manager',
  permissions: 'aws-verified-permissions',
  poll: 'aws-polly',
  profiling: 'aws-codeguru',
  provision: 'aws-proton',
  publish: 'aws-serverless-application-repository',
  reader: 'aws-kinesis-data-streams',
  recovery: 'aws-application-recovery-controller',
  replica: 'aws-application-migration-service',
  replication: 'aws-elastic-disaster-recovery',
  rerank: 'aws-bedrock-cohere',
  retrieval: 'aws-bedrock-titan-text-embeddings',
  roles: 'aws-identity-and-access-management',
  rota: 'aws-secrets-manager',
  runbook: 'aws-systems-manager',
  s3: 'aws-simple-storage-service',
  saas: 'aws-appflow',
  scheduler: 'aws-parallel-computing-service',
  secure: 'aws-vpc-lattice',
  shift: 'aws-application-recovery-controller',
  speech: 'aws-nova-sonic',
  sqs: 'aws-simple-queue-service',
  studio: 'aws-sagemaker-studio-lab',
  support: 'aws-support',
  third: 'aws-data-exchange',
  tracking: 'aws-location-service',
  train: 'aws-sagemaker-ai-training-job',
  training: 'aws-sagemaker-ai-training-job',
  transfer: 'aws-data-transfer-terminal',
  usage: 'aws-cost-and-usage-report',
  volume: 'aws-express-workflows',
  vpc: 'aws-virtual-private-cloud',
  vpn: 'aws-client-vpn',
  vulnerabilities: 'aws-continuum-code-vulnerabilities',
  workloads: 'aws-transform',
}

/** A search, and the shapes that lead its list, in their order: what a name says stands before what an everyday word says. */
const LEAD_IN_ORDER: readonly (readonly [search: string, first: readonly string[]])[] = [
  ['timer', ['programs-timer', SCHEDULE]],
  ['cron', [SCHEDULE]],
  // One of AWS's that matches the word leads, and the shape that the everyday word finds stands right under it, or under a shape whose name says the word.
  ['kms', [AWS_LEADS.kms, 'gcp-cloud-kms', 'credential-vault']],
  ['memcached', [AWS_LEADS.memcached, 'cache']],
  // A word that stands for a word of a name: under the shape that has the word in its name, and first with a second word.
  ['shell', ['strands-shell', SCRIPT]],
  ['shell command', [SCRIPT]],
]

const ids = (search: string): string[] => findConcepts(search).map((concept) => concept.id)
const everydayWords = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

describe('a search of the catalogue by the everyday words of a shape file', () => {
  const leads = Object.entries(LED_TO_BY).flatMap(([shape, words]) => words.map((word) => [word, shape] as const))
  const said = CONCEPTS.flatMap((concept) => everydayWords(concept.words ?? '').map((word) => [word, concept.id] as const))

  it.each(leads)('"%s" leads to %s', (word, shape) => {
    expect(ids(word)[0]).toBe(shape)
  })

  it.each(AMONG_THE_FIRST_THREE)('"%s" lists %s among the first three', (search, shape) => {
    expect(ids(search).slice(0, 3)).toContain(shape)
  })

  it('finds a shape by the start of an everyday word and not by its middle', () => {
    const [word, shape] = leads[0]
    expect(ids(word.slice(0, -1))).toContain(shape)
    expect(ids(word.slice(1))).not.toContain(shape)
  })

  it.each(LEAD_IN_ORDER)('"%s" lists first, in their order: %j', (search, first) => {
    expect(ids(search).slice(0, first.length)).toEqual(first)
  })

  it('answers a shape that an everyday word finds as the catalogue lists it, with no field more', () => {
    const [word, shape] = leads[0]
    expect(findConcepts(word)[0]).toEqual(listConcepts().find((concept) => concept.id === shape))
  })

  it('lists its shape for every everyday word of every shape that comes with the app', () => {
    expect(said.length).toBeGreaterThan(leads.length)
    expect(said.filter(([word, shape]) => !ids(word).includes(shape))).toEqual([])
  })

  it('leaves the first place to one of AWS\'s for every everyday word that it led for, and for no other', () => {
    const led = said.flatMap(([word]) => {
      const [first] = findConcepts(word)
      return isAwsConcept(first) ? [[word, first.id] as const] : []
    })
    expect(Object.fromEntries(led)).toEqual(AWS_LEADS)
  })
})
