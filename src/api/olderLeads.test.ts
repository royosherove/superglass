import { describe, expect, it } from 'vitest'
import { findConcepts } from './catalogue'

const firstTwo = (typed: string): string[] =>
  findConcepts(typed)
    .slice(0, 2)
    .map((concept) => concept.id)
const firstOf = (typed: string): string | undefined => firstTwo(typed)[0]

/**
 * Fourteen typings that find one of the eleven shapes that came later to the pack "Azure services", each with what the search listed first
 * before those shapes came and the shape that now stands right under it.
 */
const LED_BEFORE: readonly (readonly [typed: string, first: string, under: string])[] = [
  // A general shape, found by an everyday word, by its hint or by the word that it stands for.
  ['machine', 'computer', 'azure-virtual-machines'],
  ['postgres', 'database', 'azure-database-for-postgresql'],
  ['disk', 'shared-filesystem', 'azure-disk-storage'],
  ['disk storage', 'storage', 'azure-disk-storage'],
  ['static', 'lint', 'azure-static-web-apps'],
  // A service of AWS.
  ['instance', 'aws-reserved-instance-reporting', 'azure-container-instances'],
  ['instances', 'aws-elastic-inference', 'azure-container-instances'],
  ['virtual machines', 'aws-ec2', 'azure-virtual-machines'],
  ['container registry', 'aws-elastic-container-registry', 'azure-container-registry'],
  ['postgresql', 'aws-aurora', 'azure-database-for-postgresql'],
  ['mysql', 'aws-aurora', 'azure-database-for-mysql'],
  // A service of a maker that was there before, found by its hint.
  ['virtual machine', 'gcp-compute-engine', 'azure-virtual-machines'],
  ['scale', 'azure-container-apps', 'azure-virtual-machine-scale-sets'],
  // No older shape holds both words: the shape whose hint says them leads, and what was listed first for one of the two stands under it.
  ['managed disks', 'azure-disk-storage', 'databricks-managed-table'],
]

/**
 * Sixteen typings that find one of the eleven shapes that came to the pack after those, at least one for each, with what the search listed first
 * before they came and the shape that now stands right under it.
 */
const LED_BEFORE_THE_LATER_SET: readonly (readonly [typed: string, first: string, under: string])[] = [
  // A general shape or a shape of another pack, found by an everyday word, by its name or by its hint.
  ['redis', 'cache', 'azure-managed-redis'],
  ['in-memory cache', 'cache', 'azure-managed-redis'],
  ['virtual network', 'cloud-virtual-network', 'azure-virtual-network'],
  ['firewall traffic', 'net-firewall', 'azure-firewall'],
  ['private', 'cloud-private-subnet', 'azure-private-link'],
  // A service of AWS.
  ['readers', 'aws-kinesis-data-streams', 'azure-event-hubs'],
  ['listens', 'aws-eventbridge', 'azure-event-grid'],
  ['application gateway', 'aws-storage-gateway', 'azure-application-gateway'],
  ['managed firewall', 'aws-network-firewall', 'azure-firewall'],
  ['vpn', 'aws-client-vpn', 'azure-vpn-gateway'],
  ['tunnels', 'aws-site-to-site-vpn', 'azure-vpn-gateway'],
  ['express', 'aws-express-workflows', 'azure-expressroute'],
  ['private line', 'aws-direct-connect', 'azure-expressroute'],
  // A service of a maker that was there before.
  ['steps in order', 'cloudflare-workflows', 'azure-logic-apps'],
  ['addresses', 'gcp-cloud-dns', 'azure-dns'],
  ['domain names', 'gcp-cloud-dns', 'azure-dns'],
]

/**
 * Fourteen typings that find one of the ten shapes that came later to the pack "Google Cloud services", at least one for each, with what the search
 * listed first before they came and where the shape stands now: right under it, or under the shapes of a maker that are found alike.
 */
const LED_BEFORE_THE_SECOND_SET_OF_GOOGLE_CLOUD: readonly (readonly string[])[] = [
  // A general shape or a shape of another pack, found by its name, by an everyday word or by its hint.
  ['batch', 'batch', 'azure-batch', 'gcp-batch'],
  ['jobs', 'edelbyte-table', 'azure-batch', 'gcp-batch'],
  ['mount', 'strands-stash', 'azure-files', 'gcp-filestore'],
  ['in-memory cache', 'cache', 'azure-managed-redis', 'gcp-memorystore'],
  ['large', 'data-warehouse', 'text-blocks-title', 'gcp-bigquery', 'gcp-alloydb'],
  ['asked', 'customer-need', 'acceptance-tests', 'azure-managed-redis', 'gcp-bigtable'],
  // A service of AWS.
  ['block storage', 'aws-elastic-block-store', 'gcp-hyperdisk'],
  ['file shares', 'aws-fsx-for-wfs', 'azure-files', 'gcp-filestore'],
  ['streams', 'aws-kinesis-data-streams', 'gcp-dataflow'],
  ['clusters', 'aws-emr', 'gcp-dataproc'],
  // A service of a maker that was there before, found by its hint.
  ['scales', 'azure-container-apps', 'gcp-cloud-run', 'gcp-app-engine'],
  ['disks', 'azure-disk-storage', 'gcp-hyperdisk'],
  ['regions', 'azure-cosmos-db', 'gcp-spanner'],
  ['relational', 'azure-sql-database', 'gcp-cloud-sql', 'gcp-spanner', 'gcp-alloydb'],
]

/**
 * Twelve typings that find one of the seven shapes of the fourth set of the pack "Azure services", at least one for each, with what the search
 * listed first before they came and the shape that now stands right under it.
 */
const LED_BEFORE_THE_FOURTH_SET_OF_AZURE: readonly (readonly [typed: string, first: string, under: string])[] = [
  // A general shape or a shape of another pack, found by its name, by an everyday word or by its hint.
  ['directory', 'folder', 'azure-entra-id'],
  ['sign-in', 'domain-owner', 'azure-entra-id'],
  ['analytics', 'data-warehouse', 'azure-log-analytics'],
  ['agents built', 'strands-factory', 'azure-foundry'],
  ['learning', 'self-learning-loop', 'azure-machine-learning'],
  // A service of AWS.
  ['identity secret', 'aws-secrets-manager', 'azure-managed-identities'],
  ['alerts', 'aws-chatbot', 'azure-monitor'],
  ['insights', 'aws-supply-chain', 'azure-application-insights'],
  ['log analytics', 'aws-opensearch-service', 'azure-log-analytics'],
  ['machine learning', 'aws-deep-learning-amis', 'azure-machine-learning'],
  ['trains', 'aws-sagemaker-ai-training-job', 'azure-machine-learning'],
  ['deploys', 'aws-elastic-beanstalk', 'azure-machine-learning'],
]

/**
 * Sixteen typings that find one of the four shapes of the third set of the pack "Google Cloud services", at least one for each, with what the search
 * listed first before they came and where the shape stands now: right under it, or under the shapes that are found alike.
 */
const LED_BEFORE_THE_THIRD_SET_OF_GOOGLE_CLOUD: readonly (readonly string[])[] = [
  // A general shape or a shape of another pack, found by its name, by an everyday word or by its hint.
  ['cloud tasks', 'open-factory-foreman', 'gcp-cloud-tasks'],
  ['tasks', 'task-board', 'gcp-cloud-tasks'],
  ['task', 'task-item', 'task-board', 'gcp-cloud-tasks'],
  ['queue task', 'work-queue', 'gcp-cloud-tasks'],
  ['task waits', 'open-factory-gate', 'gcp-cloud-tasks'],
  ['schedule', 'schedule', 'gcp-cloud-scheduler'],
  ['times', 'schedule', 'gcp-cloud-scheduler'],
  ['calls a service', 'identity', 'gcp-cloud-scheduler'],
  ['workflow', 'durable-workflow', 'cloudflare-workflows', 'gcp-workflows'],
  ['call services', 'identity', 'gcp-workflows'],
  ['quotas', 'llm-gateway', 'gcp-apigee'],
  ['every call', 'agent-session', 'gcp-apigee'],
  // A shape of another maker or a service of AWS.
  ['workflows', 'cloudflare-workflows', 'gcp-workflows'],
  ['scheduler', 'aws-parallel-computing-service', 'gcp-cloud-scheduler'],
  ['apis', 'azure-api-management', 'gcp-apigee'],
  ['api keys', 'azure-api-management', 'gcp-apigee'],
]

/**
 * Three typings that find Google Cloud Interconnect, a shape of the fourth set of the pack "Google Cloud services", with the older shapes that the search
 * lists first and that shape right under them.
 */
const UNDER_OLDER_SHAPES_IN_THE_FOURTH_SET_OF_GOOGLE_CLOUD: readonly (readonly string[])[] = [
  ['interconnect', 'cloudflare-network-interconnect', 'gcp-cloud-interconnect'],
  ['direct line', 'cloudflare-network-interconnect', 'gcp-cloud-interconnect'],
  ['direct connect', 'aws-direct-connect', 'cloudflare-network-interconnect', 'gcp-cloud-interconnect'],
]

/**
 * Three typings that find Google Cloud VPN, a shape of the same set, with the older shapes that the search lists first and that shape right under them.
 */
const UNDER_OLDER_SHAPES_FOR_A_VPN_OF_GOOGLE_CLOUD: readonly (readonly string[])[] = [
  ['vpn', 'aws-client-vpn', 'azure-vpn-gateway', 'gcp-cloud-vpn'],
  ['tunnel', 'cloudflare-tunnel', 'azure-vpn-gateway', 'gcp-cloud-vpn'],
  ['encrypted tunnel', 'aws-site-to-site-vpn', 'azure-vpn-gateway', 'gcp-cloud-vpn'],
]

/**
 * Typings on the way to the label and to the name of Google Cloud Secret Manager, and typings that say a word of it, each with the shape that the search
 * listed first before that shape came.
 */
/** Typings that say a word of Google Cloud KMS or of its hint, or stand on the way to its label, each with the shape that the search listed first before that shape came. */
const LED_BEFORE_CLOUD_KMS: readonly (readonly [typed: string, first: string])[] = [
  ['kms', 'aws-key-management-service'],
  ['km', 'aws-key-management-service'],
  ['kms key', 'aws-key-management-service'],
  ['key management', 'azure-api-management'],
  ['cloud', 'cloud-session'],
  ['cloud k', 'cloud-virtual-network'],
  ['google', 'gcp-cloud-run'],
  ['google k', 'gcp-kubernetes-engine'],
  ['google cloud k', 'gcp-kubernetes-engine'],
  ['key', 'data-parts-key'],
  ['keys', 'llm-gateway'],
  ['enc', 'opencode'],
  ['encrypt', 'aws-wickr'],
  ['makes', 'aws-nova-canvas'],
  ['keeps', 'chief-of-staff'],
]

const LED_BEFORE_SECRET_MANAGER: readonly (readonly [typed: string, first: string])[] = [
  ['sec', 'security-scan'],
  ['secret', 'secret'],
  ['secret m', 'credential-vault'],
  ['secret ma', 'open-factory-webhook'],
  ['secret man', 'aws-secrets-manager'],
  ['secret manage', 'aws-secrets-manager'],
  ['secrets', 'secret'],
  ['secrets m', 'credential-vault'],
  ['secrets manager', 'aws-secrets-manager'],
  ['manager', 'aws-systems-manager'],
  ['password', 'secret'],
  ['certificate manager', 'aws-certificate-manager'],
  ['google cloud s', 'gcp-cloud-run-functions'],
  ['google cloud se', 'gcp-cloud-sql'],
]

/**
 * Typings that say a word of Google Cloud Monitoring or of its hint, or stand on the way to its label or its name, each with the shape that the search
 * listed first before that shape came.
 */
const LED_BEFORE_CLOUD_MONITORING: readonly (readonly [typed: string, first: string])[] = [
  ['monitoring', 'monitoring'],
  ['MONITORING', 'monitoring'],
  ['monitor', 'monitor'],
  ['mon', 'monitor'],
  ['moni', 'monitor'],
  ['monit', 'monitor'],
  ['monitori', 'monitoring'],
  ['cloud m', 'computer'],
  ['cloud mo', 'kiro-mobile'],
  ['google cloud m', 'gcp-compute-engine'],
  ['google cloud mo', 'gcp-memorystore'],
  ['gcp m', 'gcp-compute-engine'],
  ['metrics', 'monitoring'],
  ['dashboards', 'aws-quick'],
  ['alerts', 'aws-chatbot'],
  ['observability', 'monitoring'],
  ['logs', 'monitoring'],
  ['cloudwatch', 'aws-cloudwatch'],
  ['azure monitor', 'azure-monitor'],
  ['metric', 'metric'],
  ['dashboard', 'dashboard'],
  ['alert', 'aws-chatbot'],
  ['and', 'handoff'],
  ['for', 'kiro-vscode'],
  ['everything', 'inbox'],
  ['that', 'chief-of-staff'],
  ['runs', 'always-on-agent'],
  ['on', 'always-on-agent'],
  ['google', 'gcp-cloud-run'],
  ['cloud', 'cloud-session'],
]

/** Typings that say a word of Google Cloud VPC or stand on the way to its name, each with the shape that the search listed first before that shape came. */
const LED_BEFORE_CLOUD_VPC: readonly (readonly [typed: string, first: string])[] = [
  ['vpc', 'aws-virtual-private-cloud'],
  ['VPC', 'aws-virtual-private-cloud'],
  ['aws vpc', 'aws-virtual-private-cloud'],
  ['private', 'cloud-private-subnet'],
  ['virtual', 'cloud-virtual-network'],
  ['virtual private cloud', 'aws-virtual-private-cloud'],
  ['network', 'cloud-virtual-network'],
  ['private network', 'cloud-virtual-network'],
  ['google cloud v', 'gcp-cloud-run-functions'],
  ['gcp v', 'gcp-cloud-vpn'],
]

/** Typings that say a word of Google Cloud IAM or stand on the way to its name, each with the shape that the search listed first before that shape came. */
const LED_BEFORE_CLOUD_IAM: readonly (readonly [typed: string, first: string])[] = [
  ['iam', 'aws-identity-and-access-management'],
  ['IAM', 'aws-identity-and-access-management'],
  ['aws iam', 'aws-identity-and-access-management'],
  ['identity', 'identity'],
  ['access', 'access-policy'],
  ['management', 'cloudflare-bot-management'],
  ['identity and access management', 'aws-identity-and-access-management'],
  ['iam role', 'aws-identity-and-access-management'],
  ['iam policy', 'access-policy'],
  ['roles', 'aws-identity-and-access-management'],
  ['google cloud i', 'gcp-cloud-run-functions'],
  ['gcp i', 'gcp-cloud-run-functions'],
  ['cloud i', 'cloud-session'],
]

/** Typings that say a word of Google Cloud NAT or stand on the way to its name, each with the shape that the search listed first before that shape came. */
const LED_BEFORE_CLOUD_NAT: readonly (readonly [typed: string, first: string])[] = [
  ['nat gateway', 'llm-gateway'],
  ['internet', 'net-internet'],
  ['machines', 'cloud-security-group'],
  ['way out', 'llm-gateway'],
  ['google cloud n', 'gcp-cloud-run'],
  ['gcp n', 'gcp-cloud-run'],
  ['cloud n', 'cloud-session'],
]

/** Typings that say a word of Azure Data Factory or stand on the way to its name, each with the shape that the search listed first before that shape came. */
const LED_BEFORE_DATA_FACTORY: readonly (readonly [typed: string, first: string])[] = [
  ['data', 'database'],
  ['factory', 'factory-engineer'],
  ['data f', 'programs-data-file'],
  ['data file', 'programs-data-file'],
  ['azure d', 'azure-devops'],
  ['azure data', 'azure-data-explorer'],
  ['azure data f', 'azure-database-for-postgresql'],
]

/**
 * Typings that say a word of Google Cloud Gemini platform or of its hint, or stand on the way to its label or its name, each with the shape that the
 * search listed first before that shape came.
 */
const LED_BEFORE_GEMINI_PLATFORM: readonly (readonly [typed: string, first: string])[] = [
  ['gemini', 'gemini-cli'],
  ['GEMINI', 'gemini-cli'],
  ['g', 'ephemeral-agent'],
  ['ge', 'ephemeral-agent'],
  ['gem', 'gemini-cli'],
  ['gemi', 'gemini-cli'],
  ['gemin', 'gemini-cli'],
  ['platform', 'claude-platform'],
  ['google ge', 'gcp-cloud-storage'],
  ['google gemini', 'gemini-cli'],
  ['google cloud g', 'gcp-cloud-run'],
  ['gcp g', 'gcp-cloud-run'],
  ['gcp v', 'gcp-cloud-vpn'],
  ['ai', 'domain-owner'],
  ['ai g', 'incoming-email'],
  ['ai platform', 'edelbyte'],
  ['agent platform', 'abstract-platform-context-memory'],
  ['ai agent', 'agent'],
  ['model', 'embedding-model'],
  ['models', 'deepseek-harness'],
  ['agents', 'spawn-sub-agents'],
  ['tune', 'factory-engineer'],
  ['tunes', 'factory-engineer'],
  ['bedrock', 'bedrock'],
  ['foundry', 'azure-foundry'],
  ['machine learning', 'aws-deep-learning-amis'],
  ['gemini cli', 'gemini-cli'],
  ['claude platform', 'claude-platform'],
  ['runs', 'always-on-agent'],
  ['and', 'handoff'],
  ['on', 'always-on-agent'],
  ['google', 'gcp-cloud-run'],
  ['cloud', 'cloud-session'],
  ['before', 'planning'],
  ['as', 'ask-person'],
]

/**
 * Typings that say a word of Google Cloud Logging or of its hint, or stand on the way to its label or its name, each with the shape that the search
 * listed first before that shape came.
 */
const LED_BEFORE_CLOUD_LOGGING: readonly (readonly [typed: string, first: string])[] = [
  ['logging', 'llm-gateway'],
  ['LOGGING', 'llm-gateway'],
  ['log', 'audit-log'],
  ['logs', 'monitoring'],
  ['logg', 'llm-gateway'],
  ['loggi', 'llm-gateway'],
  ['loggin', 'llm-gateway'],
  ['cloud l', 'cloud-session'],
  ['cloud lo', 'cloud-session'],
  ['cloud log', 'aws-cloudwatch'],
  ['google cloud l', 'gcp-cloud-run'],
  ['google cloud lo', 'gcp-cloud-run'],
  ['gcp l', 'gcp-cloud-run'],
  ['gcp lo', 'gcp-cloud-run'],
  ['audit log', 'audit-log'],
  ['log file', 'programs-log-file'],
  ['log analytics', 'aws-opensearch-service'],
  ['azure log', 'azure-logic-apps'],
  ['cloudwatch', 'aws-cloudwatch'],
  ['cloudwatch logs', 'aws-cloudwatch'],
  ['operations', 'aws-appfabric'],
  ['observability', 'monitoring'],
  ['monitoring', 'monitoring'],
  ['keeps', 'chief-of-staff'],
  ['the', 'human-in-the-loop'],
  ['of', 'chief-of-staff'],
  ['everything', 'inbox'],
  ['that', 'chief-of-staff'],
  ['runs', 'always-on-agent'],
  ['on', 'always-on-agent'],
  ['google', 'gcp-cloud-run'],
  ['cloud', 'cloud-session'],
]

/**
 * Typings that say a word of Google Cloud Security Command Center or of its hint, or stand on the way to its label or its name, each with the shape that
 * the search listed first before that shape came.
 */
const LED_BEFORE_SECURITY_COMMAND_CENTER: readonly (readonly [typed: string, first: string])[] = [
  ['security', 'security-scan'],
  ['SECURITY', 'security-scan'],
  ['sec', 'security-scan'],
  ['secu', 'security-scan'],
  ['security c', 'security-scan'],
  ['security co', 'threat-control'],
  ['security com', 'cloudflare-email-security'],
  ['security hub', 'aws-security-hub'],
  ['security scan', 'security-scan'],
  ['security center', 'aws-iam-identity-center'],
  ['command', 'saved-command'],
  ['comm', 'saved-command'],
  ['command c', 'saved-command'],
  ['center', 'aws-iam-identity-center'],
  ['cent', 'cloud-availability-zone'],
  ['cloud', 'cloud-session'],
  ['cloud security', 'cloud-security-group'],
  ['google', 'gcp-cloud-run'],
  ['google cloud s', 'gcp-cloud-run-functions'],
  ['google cloud se', 'gcp-cloud-sql'],
  ['google cloud sec', 'gcp-secret-manager'],
  ['findings', 'aws-detective'],
  ['security findings', 'aws-security-hub'],
  ['gathers', 'aws-security-hub'],
  ['checks', 'reviewer-agent'],
  ['check', 'checkpoint'],
  ['checks the', 'reviewer-agent'],
  ['checks the security', 'reviewer-agent'],
  ['security of', 'cloud-security-group'],
]

describe('a search of the catalogue that finds a shape of a maker that came later', () => {
  it('lists first what it listed first before the shape came, and the shape right under it', () => {
    expect(LED_BEFORE.map(([typed]) => [typed, ...firstTwo(typed)])).toEqual(LED_BEFORE)
    expect(LED_BEFORE_THE_LATER_SET.map(([typed]) => [typed, ...firstTwo(typed)])).toEqual(LED_BEFORE_THE_LATER_SET)
  })

  it('lists a shape of the second set of Google Cloud services under what it listed first before the shape came', () => {
    const listed = LED_BEFORE_THE_SECOND_SET_OF_GOOGLE_CLOUD.map(([typed, ...shapes]) => [typed, ...findConcepts(typed).slice(0, shapes.length).map((concept) => concept.id)])
    expect(listed).toEqual(LED_BEFORE_THE_SECOND_SET_OF_GOOGLE_CLOUD)
  })

  it('lists a shape of the fourth set of Azure services right under what it listed first before the shape came', () => {
    expect(LED_BEFORE_THE_FOURTH_SET_OF_AZURE.map(([typed]) => [typed, ...firstTwo(typed)])).toEqual(LED_BEFORE_THE_FOURTH_SET_OF_AZURE)
  })

  it('lists a shape of the third set of Google Cloud services under what it listed first before the shape came', () => {
    const listed = LED_BEFORE_THE_THIRD_SET_OF_GOOGLE_CLOUD.map(([typed, ...shapes]) => [typed, ...findConcepts(typed).slice(0, shapes.length).map((concept) => concept.id)])
    expect(listed).toEqual(LED_BEFORE_THE_THIRD_SET_OF_GOOGLE_CLOUD)
  })

  it('leads with Google Cloud Workflows where the typing names its maker, and with Cloudflare Workflows where the typing names that maker or none', () => {
    expect(['google workflows', 'gcp workflows', 'google cloud workflows'].map((typed) => firstTwo(typed))).toEqual(Array(3).fill(['gcp-workflows', 'cloudflare-workflows']))
    expect([firstTwo('cloudflare workflows')[0], firstTwo('workflows')]).toEqual(['cloudflare-workflows', ['cloudflare-workflows', 'gcp-workflows']])
    expect([firstTwo('apigee'), firstTwo('cloud scheduler')[0]]).toEqual([['gcp-apigee'], 'gcp-cloud-scheduler'])
  })

  it('lists Google Cloud Interconnect, a shape of the fourth set of Google Cloud services, under the older shapes that the search lists first', () => {
    const listed = UNDER_OLDER_SHAPES_IN_THE_FOURTH_SET_OF_GOOGLE_CLOUD.map(([typed, ...shapes]) => [typed, ...findConcepts(typed).slice(0, shapes.length).map((concept) => concept.id)])
    expect(listed).toEqual(UNDER_OLDER_SHAPES_IN_THE_FOURTH_SET_OF_GOOGLE_CLOUD)
  })

  it('leads with Google Cloud Interconnect where the typing names its maker, and with the shape of Cloudflare where it names none', () => {
    expect(['gcp cloud interconnect', 'google cloud interconnect'].map((typed) => firstTwo(typed))).toEqual(Array(2).fill(['gcp-cloud-interconnect', 'cloudflare-network-interconnect']))
    expect(firstTwo('interconnect')[0]).toBe('cloudflare-network-interconnect')
  })

  it('lists Google Cloud VPN, a shape of the fourth set of Google Cloud services, under the older shapes that the search lists first', () => {
    const listed = UNDER_OLDER_SHAPES_FOR_A_VPN_OF_GOOGLE_CLOUD.map(([typed, ...shapes]) => [typed, ...findConcepts(typed).slice(0, shapes.length).map((concept) => concept.id)])
    expect(listed).toEqual(UNDER_OLDER_SHAPES_FOR_A_VPN_OF_GOOGLE_CLOUD)
  })

  it('leads with Google Cloud VPN where the typing names its maker or is its whole label, and with the older shapes where it says vpn alone', () => {
    expect(['gcp cloud vpn', 'google cloud vpn'].map((typed) => firstTwo(typed))).toEqual(Array(2).fill(['gcp-cloud-vpn', 'gcp-cloud-run']))
    expect([firstTwo('cloud vpn')[0], firstTwo('vpn')]).toEqual(['gcp-cloud-vpn', ['aws-client-vpn', 'azure-vpn-gateway']])
  })

  it('leads with Google Cloud Secret Manager where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['secret manager', 'SECRET MANAGER', 'Secret Manager', 'google cloud secret manager', 'GOOGLE CLOUD SECRET MANAGER']
    expect(typed.map((whole) => firstTwo(whole)[0])).toEqual(Array(5).fill('gcp-secret-manager'))
    expect(firstTwo('secret manager')).toEqual(['gcp-secret-manager', 'aws-secrets-manager'])
  })

  it('leaves every shorter typing with the shape that led before Google Cloud Secret Manager came', () => {
    expect(LED_BEFORE_SECRET_MANAGER.map(([typed]) => [typed, firstTwo(typed)[0]])).toEqual(LED_BEFORE_SECRET_MANAGER)
  })

  it('leads with Google Cloud KMS where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['cloud kms', 'CLOUD KMS', 'Cloud KMS', 'google cloud kms', 'GOOGLE CLOUD KMS']
    expect(typed.map((whole) => firstTwo(whole)[0])).toEqual(Array(5).fill('gcp-cloud-kms'))
    expect(firstTwo('cloud kms')).toEqual(['gcp-cloud-kms', 'cloud-session'])
  })

  it('leaves every shorter typing where another shape holds every word with the shape that led before Google Cloud KMS came', () => {
    expect(LED_BEFORE_CLOUD_KMS.map(([typed]) => [typed, firstTwo(typed)[0]])).toEqual(LED_BEFORE_CLOUD_KMS)
    expect(firstTwo('kms')).toEqual(['aws-key-management-service', 'gcp-cloud-kms'])
  })

  it('leads with Google Cloud KMS for a typing on the way to its label or its name where no other shape holds every word', () => {
    expect(['cloud km', 'google cloud km', 'gcp kms'].map((typed) => firstTwo(typed)[0])).toEqual(Array(3).fill('gcp-cloud-kms'))
  })

  it('leads with Google Cloud Security Command Center where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['security command center', 'SECURITY COMMAND CENTER', 'Security Command Center', 'google cloud security command center', 'GOOGLE CLOUD SECURITY COMMAND CENTER']
    expect(typed.map((whole) => firstTwo(whole)[0])).toEqual(typed.map(() => 'gcp-security-command-center'))
    expect(firstTwo('security command center')).toEqual(['gcp-security-command-center', 'saved-command'])
  })

  it('leaves every shorter typing where another shape led with the shape that led before Google Cloud Security Command Center came: the older shape of the two that lead only for their whole name', () => {
    expect(LED_BEFORE_SECURITY_COMMAND_CENTER.map(([typed]) => [typed, firstTwo(typed)[0]])).toEqual(LED_BEFORE_SECURITY_COMMAND_CENTER)
    expect(firstTwo('google cloud sec')).toEqual(['gcp-secret-manager', 'gcp-security-command-center'])
    expect(firstTwo('security')).toEqual(['security-scan', 'security-tests'])
  })

  it('leads with Google Cloud Security Command Center for a typing on the way to its label or its name where no other shape holds every word', () => {
    const typed = ['security command', 'security command c', 'command center', 'cloud security command center', 'google cloud secu', 'google cloud security', 'gcp security', 'gcp security command center']
    expect(typed.map((onTheWay) => firstTwo(onTheWay)[0])).toEqual(typed.map(() => 'gcp-security-command-center'))
  })

  it('leads with Google Cloud Monitoring where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['cloud monitoring', 'CLOUD MONITORING', 'Cloud Monitoring', 'google cloud monitoring', 'GOOGLE CLOUD MONITORING']
    expect(typed.map((whole) => firstTwo(whole)[0])).toEqual(typed.map(() => 'gcp-cloud-monitoring'))
    expect(firstTwo('cloud monitoring')).toEqual(['gcp-cloud-monitoring', 'cloud-session'])
  })

  it('leaves every shorter typing where another shape led with the shape that led before Google Cloud Monitoring came: monitoring typed alone lists Monitoring first and the new shape under it', () => {
    expect(LED_BEFORE_CLOUD_MONITORING.map(([typed]) => [typed, firstTwo(typed)[0]])).toEqual(LED_BEFORE_CLOUD_MONITORING)
    expect(firstTwo('monitoring')).toEqual(['monitoring', 'gcp-cloud-monitoring'])
    expect(firstTwo('monitor')).toEqual(['monitor', 'monitoring'])
  })

  it('leads with Google Cloud Monitoring for a typing on the way to its label or its name where no other shape holds every word', () => {
    const typed = ['cloud mon', 'cloud monitor', 'google cloud mon', 'google cloud monitor', 'gcp monitoring', 'gcp cloud monitoring']
    expect(typed.map((onTheWay) => firstTwo(onTheWay)[0])).toEqual(typed.map(() => 'gcp-cloud-monitoring'))
  })

  it('leads with Google Cloud Logging where its whole label or its whole name is typed, in small letters and in capitals', () => {
    const typed = ['cloud logging', 'CLOUD LOGGING', 'Cloud Logging', 'google cloud logging', 'GOOGLE CLOUD LOGGING']
    expect(typed.map((whole) => firstTwo(whole)[0])).toEqual(typed.map(() => 'gcp-cloud-logging'))
    expect(firstTwo('cloud logging')).toEqual(['gcp-cloud-logging', 'cloud-session'])
  })

  it('leaves every shorter typing where another shape holds every word with the shape that led before Google Cloud Logging came: logging typed alone lists LLM gateway first and the new shape under it', () => {
    expect(LED_BEFORE_CLOUD_LOGGING.map(([typed]) => [typed, firstTwo(typed)[0]])).toEqual(LED_BEFORE_CLOUD_LOGGING)
    expect(firstTwo('logging')).toEqual(['llm-gateway', 'gcp-cloud-logging'])
    expect(firstTwo('log')).toEqual(['audit-log', 'programs-log-file'])
    expect(firstTwo('logs')).toEqual(['monitoring', 'traces'])
  })

  it('leads with Google Cloud Logging for a typing on the way to its label or its name where no other shape holds every word', () => {
    const typed = ['cloud logg', 'google cloud log', 'google cloud logg', 'gcp log', 'gcp logging', 'gcp cloud logging']
    expect(typed.map((onTheWay) => firstTwo(onTheWay)[0])).toEqual(typed.map(() => 'gcp-cloud-logging'))
  })

  it('leads with Google Cloud Gemini platform where its whole label or its whole name is typed, in small letters and in capitals, and for vertex ai, the words of its id', () => {
    const typed = ['gemini platform', 'GEMINI PLATFORM', 'Gemini platform', 'google cloud gemini platform', 'GOOGLE CLOUD GEMINI PLATFORM', 'vertex ai', 'VERTEX AI']
    expect(typed.map((whole) => firstTwo(whole)[0])).toEqual(typed.map(() => 'gcp-vertex-ai'))
    expect(firstTwo('gemini platform')).toEqual(['gcp-vertex-ai', 'gemini-cli'])
  })

  it('leaves every shorter typing where another shape holds every word with the shape that led before Google Cloud Gemini platform came: gemini typed alone lists Gemini CLI first and the new shape under it', () => {
    expect(LED_BEFORE_GEMINI_PLATFORM.map(([typed]) => [typed, firstTwo(typed)[0]])).toEqual(LED_BEFORE_GEMINI_PLATFORM)
    expect(firstTwo('gemini')).toEqual(['gemini-cli', 'gcp-vertex-ai'])
    expect(firstTwo('platform')).toEqual(['claude-platform', 'gcp-vertex-ai'])
  })

  it('leads with Google Cloud Gemini platform for a typing on the way to its label, its name or the words of its id where no other shape holds every word', () => {
    const typed = ['gemini p', 'gemini pl', 'google cloud gemini', 'google cloud gemini p', 'gcp gemini', 'gcp gemini platform', 'vertex', 'VERTEX', 'vertex a', 'google vertex ai', 'google cloud vertex ai', 'gcp vertex', 'gcp vertex ai', 'known']
    expect(typed.map((onTheWay) => firstTwo(onTheWay)[0])).toEqual(typed.map(() => 'gcp-vertex-ai'))
  })

  it('leads with Google Cloud VPC where its whole label or its whole name is typed, in small letters and in capitals, and for google vpc and gcp vpc', () => {
    const typed = ['cloud vpc', 'CLOUD VPC', 'google cloud vpc', 'GOOGLE CLOUD VPC', 'google vpc', 'gcp vpc']
    expect(typed.map(firstOf)).toEqual(typed.map(() => 'gcp-virtual-private-cloud'))
  })

  it('leaves every shorter typing where another shape led with that shape after Google Cloud VPC came: vpc typed alone leads with the VPC of AWS, and gcp v with Google Cloud VPN', () => {
    expect(LED_BEFORE_CLOUD_VPC.map(([typed]) => [typed, firstOf(typed)])).toEqual(LED_BEFORE_CLOUD_VPC)
  })

  it('leads with Google Cloud IAM where its whole label or its whole name is typed, in small letters and in capitals, and for google iam and gcp iam', () => {
    const typed = ['cloud iam', 'CLOUD IAM', 'google cloud iam', 'GOOGLE CLOUD IAM', 'google iam', 'gcp iam']
    expect(typed.map(firstOf)).toEqual(typed.map(() => 'gcp-identity-and-access-management'))
  })

  it('leaves every shorter typing where another shape led with that shape after Google Cloud IAM came: iam typed alone leads with the IAM of AWS', () => {
    expect(LED_BEFORE_CLOUD_IAM.map(([typed]) => [typed, firstOf(typed)])).toEqual(LED_BEFORE_CLOUD_IAM)
  })

  it('leads with Google Cloud NAT where its whole label or its whole name is typed, in small letters and in capitals, and for google nat and gcp nat', () => {
    const typed = ['cloud nat', 'CLOUD NAT', 'google cloud nat', 'GOOGLE CLOUD NAT', 'google nat', 'gcp nat']
    expect(typed.map(firstOf)).toEqual(typed.map(() => 'gcp-cloud-nat'))
  })

  it('leaves every shorter typing where another shape led with that shape after Google Cloud NAT came: nat gateway leads with what it led with', () => {
    expect(LED_BEFORE_CLOUD_NAT.map(([typed]) => [typed, firstOf(typed)])).toEqual(LED_BEFORE_CLOUD_NAT)
  })

  it('leads with Azure Data Factory where its whole label or its whole name is typed, in small letters and in capitals, and for azure data fa', () => {
    const typed = ['data factory', 'DATA FACTORY', 'azure data factory', 'AZURE DATA FACTORY', 'azure data fa']
    expect(typed.map(firstOf)).toEqual(typed.map(() => 'azure-data-factory'))
  })

  it('leaves every shorter typing where another shape led with that shape after Azure Data Factory came: azure data leads with Azure Data Explorer', () => {
    expect(LED_BEFORE_DATA_FACTORY.map(([typed]) => [typed, firstOf(typed)])).toEqual(LED_BEFORE_DATA_FACTORY)
  })

  it('leads with a shape of that set where the typing names its maker, and with no shape of another maker that bears the same label', () => {
    expect(['google cloud spanner', 'google batch', 'gcp batch', 'gcp-spanner'].map((typed) => firstTwo(typed)[0])).toEqual(['gcp-spanner', 'gcp-batch', 'gcp-batch', 'gcp-spanner'])
    expect(firstTwo('azure batch')).toEqual(['azure-batch', 'batch'])
  })

  it('leads with a shape of that set where its label finds nothing older', () => {
    expect(['hyperdisk', 'filestore', 'spanner', 'alloydb', 'bigtable', 'memorystore', 'dataflow', 'dataproc'].map(firstTwo)).toEqual(
      ['gcp-hyperdisk', 'gcp-filestore', 'gcp-spanner', 'gcp-alloydb', 'gcp-bigtable', 'gcp-memorystore', 'gcp-dataflow', 'gcp-dataproc'].map((shape) => [shape]),
    )
  })

  it('leads with the shape where the typing begins with the name of its maker', () => {
    expect(firstTwo('azure disk')[0]).toBe('azure-disk-storage')
    expect(firstTwo('azure virtual machines')).toEqual(['azure-virtual-machines', 'azure-virtual-machine-scale-sets'])
    expect(firstTwo('azure-files')[0]).toBe('azure-files')
    expect(['azure dns', 'azure firewall', 'azure virtual network', 'azure expressroute'].map((typed) => firstTwo(typed)[0])).toEqual(['azure-dns', 'azure-firewall', 'azure-virtual-network', 'azure-expressroute'])
  })

  it('leads with the shape where nothing older holds every word', () => {
    expect(firstTwo('queue storage')[0]).toBe('azure-queue-storage')
    expect(firstTwo('database for mysql')[0]).toBe('azure-database-for-mysql')
    expect(firstTwo('vmss')).toEqual(['azure-virtual-machine-scale-sets'])
    expect(['managed redis', 'event hubs', 'event grid', 'logic apps'].map((typed) => firstTwo(typed)[0])).toEqual(['azure-managed-redis', 'azure-event-hubs', 'azure-event-grid', 'azure-logic-apps'])
    expect(firstTwo('expressroute')).toEqual(['azure-expressroute'])
  })

  it('leaves a typing that leads with an older shape of a maker as it was', () => {
    expect(firstTwo('azure')).toEqual(['azure-devops', 'azure-pipelines'])
    expect(firstTwo('storage')).toEqual(['storage', 'azure-blob-storage'])
    // The typing begins with the maker's name and names neither gateway that came later: the older shape that every word finds leads.
    expect(firstTwo('azure api gateway')).toEqual(['azure-api-management', 'azure-application-gateway'])
  })
})
