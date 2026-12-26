import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { conceptOfType } from '../aws/kinds'
import { readResourceTypes } from '../packs/resourceTypes'
import { shippedResourceTypes } from '../packs/shipped'
import { AWS_RESOURCE_ROWS } from './awsResources'
import { AWS_FOLDER } from './awsRowsRead'
import { cfnTableFault, cfnType, cfnTypes } from './cfn'
import { conceptById } from './defaults'

const root = fileURLToPath(new URL('../..', import.meta.url))

/** A row of the table a person writes (`scripts/cfn-types.table.json`): "is" where the app has the service itself. */
interface HandRow {
  short: string
  is?: string
  of?: string
}
/** The list as the pack's file holds it: the day, the address and the rows that the model reads. */
const { read: CFN_READ, source: CFN_SOURCE, services: CFN_SERVICES, typeConcepts: CFN_TYPE_CONCEPTS, pictures: CFN_PICTURES } = readResourceTypes(shippedResourceTypes(AWS_FOLDER))

const hand = JSON.parse(readFileSync(path.join(root, 'scripts', 'cfn-types.table.json'), 'utf8')) as { services: Record<string, HandRow>; pictures: Record<string, string> }

/** What a label must be, for types a person meets every day and for every turn of the rule. */
const LABELS: ReadonlyArray<readonly [type: string, label: string]> = [
  ['AWS::S3::Bucket', 'S3 Bucket'],
  ['AWS::Lambda::Function', 'Lambda Function'],
  ['AWS::SQS::Queue', 'SQS Queue'],
  ['AWS::RDS::DBInstance', 'RDS DB Instance'],
  ['AWS::EC2::VPC', 'EC2 VPC'],
  ['AWS::EC2::VPCDHCPOptionsAssociation', 'EC2 VPCDHCP Options Association'],
  ['AWS::EC2::IPv4Pool', 'EC2 IPv4 Pool'],
  ['AWS::WAFv2::WebACL', 'WAF V2 Web ACL'],
  ['AWS::Logs::LogGroup', 'CloudWatch Logs Log Group'],
  ['AWS::ApiGatewayV2::Api', 'API Gateway V2 Api'],
  ['AWS::StepFunctions::StateMachine', 'Step Functions State Machine'],
  ['Alexa::ASK::Skill', 'Alexa Skills Kit Skill'],
  // A type named after its service does not say the service twice.
  ['AWS::EC2::EC2Fleet', 'EC2 Fleet'],
  ['AWS::AutoScaling::AutoScalingGroup', 'EC2 Auto Scaling Group'],
  ['AWS::Config::ConfigRule', 'Config Rule'],
  ['AWS::Config::ConfigurationRecorder', 'Config Configuration Recorder'],
  ['AWS::CloudFront::CloudFrontOriginAccessIdentity', 'CloudFront Origin Access Identity'],
  // AWS's words with a capital in their middle are not cut.
  ['AWS::BedrockAgentCore::OAuth2CredentialProvider', 'AgentCore OAuth2 Credential Provider'],
  ['AWS::DataSync::LocationFSxOpenZFS', 'DataSync Location FSx OpenZFS'],
  ['AWS::MediaLive::CloudWatchAlarmTemplate', 'Elemental MediaLive CloudWatch Alarm Template'],
]

describe("CloudFormation's list", () => {
  const types = cfnTypes()
  const shortOf = new Map(CFN_SERVICES.map(([namespace, short]) => [namespace, short]))

  it('holds 274 services and 1,843 resource types, read whole', () => {
    expect(CFN_SERVICES).toHaveLength(274)
    expect(types).toHaveLength(1843)
    expect(cfnTableFault()).toBeUndefined()
  })

  it('answers every type as the list of 5 December 2026 was answered: its name, label, concept and picture, by a count and a sum over the lines', () => {
    const lines = types.map(({ type, label, concept, picture }) => [type, label, concept ?? '', picture ?? ''].join(' | '))
    let sum = 0
    for (const char of lines.join('\n')) sum = (sum * 31 + char.charCodeAt(0)) >>> 0
    expect([lines.length, sum]).toEqual([1843, 3054351389])
  })

  it("says the day it was read and AWS's page it was read from", () => {
    expect(CFN_READ).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(CFN_SOURCE).toBe('https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-template-resource-type-ref.html')
  })

  it('gives every service one row, with a short word that is its own and carries no vendor’s word', () => {
    const namespaces = CFN_SERVICES.map(([namespace]) => namespace)
    const shorts = CFN_SERVICES.map(([, short]) => short)
    expect(new Set(namespaces).size).toBe(namespaces.length)
    expect(new Set(shorts.map((short) => short.toLowerCase())).size).toBe(shorts.length)
    for (const namespace of namespaces) expect(namespace).toMatch(/^[A-Za-z0-9]+::[A-Za-z0-9]+$/)
    expect(shorts.filter((short) => /^(Amazon|AWS)\b/.test(short) || short.trim() !== short || short === '')).toEqual([])
  })

  it('names, for a service and for a type that is a concept, only AWS concepts the app has', () => {
    const named = [...CFN_SERVICES.map(([, , concept]) => concept), ...CFN_TYPE_CONCEPTS.map(([, concept]) => concept)].filter((concept) => concept !== '')
    expect(named.filter((concept) => conceptById(concept)?.aws === undefined)).toEqual([])
    expect(CFN_TYPE_CONCEPTS.filter(([type]) => cfnType(type) === undefined)).toEqual([])
  })

  it('calls a service the app has itself by that concept’s own short word', () => {
    const own = Object.entries(hand.services).filter(([, row]) => row.is !== undefined)
    expect(own.length).toBeGreaterThan(100)
    expect(own.filter(([, row]) => conceptById(row.is ?? '')?.aws?.short !== row.short).map(([namespace]) => namespace)).toEqual([])
  })

  it('names every type as AWS does: three words of letters and digits, 80 letters at the most, each once', () => {
    const names = types.map(({ type }) => type)
    expect(names.filter((name) => !/^[A-Za-z0-9]+::[A-Za-z0-9]+::[A-Za-z0-9]+$/.test(name) || name.length > 80)).toEqual([])
    expect(new Set(names).size).toBe(names.length)
  })

  it('labels a type with its service’s short word and the type’s own words', () => {
    expect(LABELS).toHaveLength(20)
    for (const [type, label] of LABELS) expect(cfnType(type)?.label, type).toBe(label)
  })

  it('cuts a type’s own words out of its name without changing a letter or leaving one alone, and gives no two types one label', () => {
    for (const { type, label } of types) {
      const [vendor, service, last] = type.split('::')
      const short = shortOf.get(`${vendor}::${service}`) ?? ''
      const own = label.slice(short.length + 1)
      expect(label.startsWith(`${short} `), type).toBe(true)
      expect([last, last.slice(service.length)], type).toContain(own.replace(/ /g, ''))
      // A letter that stands alone is a word of AWS's cut in two ("I Pv4", "O Auth"): it belongs in the rule's list of uncut words.
      expect(own.split(' ').filter((word) => word.length === 1), type).toEqual([])
    }
    expect(new Set(types.map(({ label }) => label.toLowerCase())).size).toBe(types.length)
  })

  it('wears its service’s concept, the concept that IS the type where the app has one, and none where the app has neither', () => {
    expect(cfnType('AWS::S3::Bucket')?.concept).toBe('aws-simple-storage-service')
    expect(cfnType('AWS::S3Express::DirectoryBucket')?.concept).toBe('aws-simple-storage-service')
    expect(cfnType('AWS::BedrockAgentCore::Runtime')?.concept).toBe('aws-bedrock-agentcore-runtime')
    expect(cfnType('AWS::BedrockAgentCore::BrowserCustom')?.concept).toBe('aws-bedrock-agentcore')
    expect(cfnType('AWS::CodeStar::GitHubRepository')?.concept).toBeNull()
  })

  it('gives a type the picture AWS drew for that very resource: by its own row, else by its namespace’s, else none', () => {
    expect(cfnType('AWS::S3::Bucket')?.picture).toBe('aws-res-simple-storage-service-bucket')
    expect(cfnType('AWS::Lambda::Function')?.picture).toBe('aws-res-lambda-lambda-function')
    expect(cfnType('AWS::DynamoDB::Table')?.picture).toBe('aws-res-dynamodb-table')
    // A service AWS drew a sign for, of which the app has no concept: every type of the namespace wears the sign.
    expect(cfnType('AWS::Logs::LogGroup')?.picture).toBe('aws-res-cloudwatch-logs')
    expect(cfnType('AWS::EventSchemas::Registry')?.picture).toBe('aws-res-eventbridge-schema-registry')
    // A type's own row is read before its namespace's.
    expect(cfnType('AWS::EventSchemas::Schema')?.picture).toBe('aws-res-eventbridge-schema')
    // AWS drew none: the type wears what its concept wears, or nothing.
    expect(cfnType('AWS::S3::BucketPolicy')?.picture).toBeNull()
    expect(cfnType('AWS::CodeStar::GitHubRepository')?.picture).toBeNull()
    expect(types.filter(({ picture }) => picture !== null)).toHaveLength(157)
  })

  it('names, in every row of the pictures, a type or a namespace of the list and a resource icon the app has, and lays every row a person wrote', () => {
    const icons = new Set(AWS_RESOURCE_ROWS.map(([id]) => id))
    const namespaces = new Set(CFN_SERVICES.map(([namespace]) => namespace))
    expect(CFN_PICTURES.filter(([of, picture]) => !(namespaces.has(of) || cfnType(of) !== undefined) || !icons.has(picture))).toEqual([])
    expect(CFN_PICTURES).toEqual(Object.entries(hand.pictures).sort(([a], [b]) => (a < b ? -1 : 1)))
    expect([CFN_PICTURES.length, CFN_PICTURES.filter(([of]) => namespaces.has(of)).length, new Set(CFN_PICTURES.map(([, picture]) => picture)).size]).toEqual([103, 25, 99])
  })

  it('answers the thirteen types live AWS knows as live AWS answers them', () => {
    const plain = conceptOfType('AWS::NoSuchService::Thing')
    const known = types.filter(({ type }) => conceptOfType(type) !== plain)
    expect(known).toHaveLength(13)
    for (const { type, concept } of known) expect(concept, type).toBe(conceptOfType(type))
  })

  it('knows no name the list does not hold, and answers a name with the same thing twice', () => {
    for (const name of ['AWS::S3::Bukcet', 'aws::s3::bucket', 'AWS::S3', 'AWS::S3::Bucket ', '', '__proto__', 'constructor']) expect(cfnType(name), name).toBeUndefined()
    expect(cfnType('AWS::S3::Bucket')).toBe(cfnType('AWS::S3::Bucket'))
  })
})

describe("CloudFormation's list, before anything asked for a type", () => {
  it('is read at the first name that holds "::", for no other id, and once', async () => {
    let made = 0
    vi.resetModules()
    vi.doMock('../packs/shipped', async (original) => {
      const shipped = await original<typeof import('../packs/shipped')>()
      // The door as it is, counting each time the list is asked of it.
      const counted = (folder: string): string | undefined => {
        made++
        return shipped.shippedResourceTypes(folder)
      }
      return { ...shipped, shippedResourceTypes: counted }
    })
    const fresh = await import('./cfn')
    vi.doUnmock('../packs/shipped')
    for (const id of ['queue', 'aws-simple-storage-service', 'aws-res-simple-storage-service-bucket', 'tiles/queue', 'AWS:S3:Bucket', '']) expect(fresh.cfnType(id), id).toBeUndefined()
    expect(made).toBe(0)
    expect(fresh.cfnType('AWS::S3::Bucket')?.label).toBe('S3 Bucket')
    expect(fresh.cfnType('AWS::SQS::Queue')?.label).toBe('SQS Queue')
    expect(made).toBe(1)
  })
})

describe('scripts/cfn-types.mjs, which keeps the list', () => {
  const script = path.join(root, 'scripts', 'cfn-types.mjs')
  const scratch = path.join(root, 'tmp', `cfn-types-test-${process.pid}`)
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' })
  const TABLE = 'resource-types.json'
  const standing = path.join(root, 'builtin', 'aws', TABLE)
  const table = (folder: string) => readFileSync(path.join(folder, TABLE), 'utf8')

  afterAll(() => rmSync(scratch, { recursive: true, force: true }))

  /** A page as AWS serves it, cut down to what the script reads: the body and its links. */
  const page = (links: ReadonlyArray<readonly [href: string, words: string]>) =>
    `<html><body><div id="main-col-body"><h1 class="topictitle">A page</h1><ul>${links.map(([href, words]) => `<li><a href="./${href}"><code class="code">${words}</code></a></li>`).join('')}</ul></div></body></html>`

  /** Saves a main page that links each service's page and the pages with their types, on 5 December 2026. Answers the folder. */
  function saved(name: string, services: Record<string, readonly string[]>): string {
    const folder = path.join(scratch, name)
    mkdirSync(path.join(folder, 'services'), { recursive: true })
    const main = path.join(folder, 'aws-template-resource-type-ref.html')
    writeFileSync(main, page(Object.keys(services).map((file) => [file, `The service of ${file}`])))
    utimesSync(main, new Date('2026-12-05T08:41:00Z'), new Date('2026-12-05T08:41:00Z'))
    for (const [file, types] of Object.entries(services)) writeFileSync(path.join(folder, 'services', file), page(types.map((type) => [`aws-resource-${type.toLowerCase().replace(/::/g, '-')}.html`, type])))
    return folder
  }

  it('says what the tables hold with no page read: the day, the counts and the services with no picture', () => {
    const result = run()
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`CloudFormation's list, read on ${CFN_READ} from ${CFN_SOURCE}`)
    expect(result.stdout).toContain('274 services, 1,843 resource types.')
    expect(result.stdout).toContain('With no concept of the app, wearing the sign AWS drew for them: 2 services (2 types)')
    expect(result.stdout).toMatch(/^With no picture: 19 services \(37 types\): AWS::AccountAccess, AWS::AgentRegistry, /m)
    expect(result.stdout).toContain("Wearing the picture AWS drew for the resource itself: 157 types (78 by a row of their own, 79 by their namespace's).")
  })

  it('lists, with --missing, every service the app has no concept of its own for and no other', () => {
    const result = run('--missing')
    expect(result.status).toBe(0)
    const listed = [...result.stdout.matchAll(/^ {2}([A-Za-z0-9]+::[A-Za-z0-9]+) \(/gm)].map(([, namespace]) => namespace)
    const lacking = Object.entries(hand.services).filter(([, row]) => row.is === undefined).map(([namespace]) => namespace)
    expect([...listed].sort()).toEqual([...lacking].sort())
    expect(result.stdout).toContain('  AWS::ApiGatewayV2 (API Gateway V2, ')
    expect(result.stdout).toMatch(/^ {2}AWS::Logs \(CloudWatch Logs, \d+ types\): aws-cloudwatch$/m)
    expect(result.stdout).toMatch(/^ {2}AWS::AgentRegistry \(Agent Registry, \d+ types\)$/m)
    expect(result.stdout).toMatch(/^ {2}AWS::DLM \(Data Lifecycle Manager, 1 type\): aws-res-elastic-block-store-amazon-data-lifecycle-manager$/m)
  })

  it('lays the same bytes twice from two small saved pages, with the day the main page was saved', () => {
    const pages = saved('twice', { 'AWS_S3.html': ['AWS::S3::BucketPolicy', 'AWS::S3::Bucket'], 'AWS_Lambda.html': ['AWS::Lambda::Function'] })
    const out = path.join(scratch, 'twice-out')
    const first = run(pages, '--write', '--out', out)
    expect(first.stderr).toBe('')
    expect(first.stdout).toContain('No tables stand in ')
    const laid = table(out)
    const second = run(pages, '--write', '--out', out)
    expect(second.status).toBe(0)
    expect(second.stdout).toContain('read on 2026-12-05: nothing added, nothing taken away.')
    expect(table(out)).toBe(laid)
    expect(laid.startsWith(`{\n"read": "2026-12-05",\n"source": "${CFN_SOURCE}",\n"services": [\n["AWS::Lambda","Lambda","aws-lambda"],\n["AWS::S3","S3","aws-simple-storage-service"]\n],\n`)).toBe(true)
    expect(laid.endsWith('"types": [\n["AWS::Lambda","Function"],\n["AWS::S3","Bucket BucketPolicy"]\n]\n}\n')).toBe(true)
    expect(Object.keys(JSON.parse(laid))).toEqual(['read', 'source', 'services', 'typeConcepts', 'pictures', 'types'])
  })

  it('lays, with --write and no page, the bytes that stand in builtin/aws', () => {
    const out = path.join(scratch, 'standing-out')
    mkdirSync(out, { recursive: true })
    writeFileSync(path.join(out, TABLE), readFileSync(standing))
    const result = run('--write', '--out', out)
    expect(result.stderr).toBe('')
    expect(result.stdout).toMatch(/^Laid .*resource-types\.json \([0-9,]+ bytes\)\.$/m)
    expect(table(out)).toBe(readFileSync(standing, 'utf8'))
    expect(/^[\x20-\x7e\n]+$/.test(table(out))).toBe(true)
  })

  it('says of a folder that holds other tables and not its own that no tables stand there, and leaves what the folder holds', () => {
    const out = path.join(scratch, 'others-out')
    const others = ['cfnServices.ts', 'cfnTypes.ts'].map((name) => path.join(out, name))
    mkdirSync(out, { recursive: true })
    for (const file of others) writeFileSync(file, `export const MADE = '${path.basename(file)}'\n`)
    const kept = others.map((file) => readFileSync(file, 'utf8'))
    const unread = run('--out', out)
    expect(unread.status).toBe(1)
    expect(unread.stderr).toContain('are not there or not as this script lays them')
    expect(existsSync(path.join(out, TABLE))).toBe(false)
    const result = run(saved('others', { 'AWS_S3.html': ['AWS::S3::Bucket'] }), '--write', '--out', out)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('No tables stand in ')
    expect(table(out)).toContain('["AWS::S3","Bucket"]')
    expect(others.map((file) => readFileSync(file, 'utf8'))).toEqual(kept)
  })

  it('says what saved pages add to the tables and take away, and writes nothing unless told to', () => {
    const out = path.join(scratch, 'against-out')
    run(saved('before', { 'AWS_S3.html': ['AWS::S3::Bucket', 'AWS::S3::BucketPolicy'], 'AWS_Lambda.html': ['AWS::Lambda::Function'] }), '--write', '--out', out)
    const laid = table(out)
    const result = run(saved('after', { 'AWS_S3.html': ['AWS::S3::Bucket', 'AWS::S3::Shiny'], 'AWS_SQS.html': ['AWS::SQS::Queue'] }), '--out', out)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('  AWS added 1 service and 2 resource types: AWS::S3::Shiny, AWS::SQS::Queue')
    expect(result.stdout).toContain('  AWS took away 1 service and 2 resource types: AWS::Lambda::Function, AWS::S3::BucketPolicy')
    expect(result.stdout).toContain('Nothing written: --write lays the tables again.')
    expect(table(out)).toBe(laid)
  })

  it('stops, with nothing written, at a namespace nobody gave a row, a text that does not fit a type’s name and a page that is not saved', () => {
    const stops: ReadonlyArray<readonly [name: string, services: Record<string, readonly string[]>, says: string]> = [
      ['no-row', { 'AWS_S3.html': ['AWS::S3::Bucket'], 'AWS_Shiny.html': ['AWS::ShinyNewService::Thing'] }, 'AWS::ShinyNewService: no row in '],
      ['no-fit', { 'AWS_S3.html': ['AWS::S3::Bucket', "AWS::S3::Bucket'], [alert(1)"] }, "a link whose words look like a resource type's name and are none"],
      ['too-long', { 'AWS_S3.html': [`AWS::S3::${'B'.repeat(80)}`] }, "a link whose words look like a resource type's name and are none"],
      ['listed-twice', { 'AWS_S3.html': ['AWS::S3::Bucket'], 'AWS_Lambda.html': ['AWS::S3::Bucket'] }, 'AWS::S3::Bucket is listed twice'],
    ]
    for (const [name, services, says] of stops) {
      const out = path.join(scratch, `${name}-out`)
      const result = run(saved(name, services), '--write', '--out', out)
      expect(result.status, name).toBe(1)
      expect(result.stderr, name).toContain('STOPPED, nothing written: ')
      expect(result.stderr, name).toContain(says)
      expect(result.stdout, name).toBe('')
      expect(existsSync(out), name).toBe(false)
    }
    const unsaved = saved('not-saved', { 'AWS_S3.html': ['AWS::S3::Bucket'], 'AWS_Lambda.html': ['AWS::Lambda::Function'] })
    rmSync(path.join(unsaved, 'services', 'AWS_Lambda.html'))
    const result = run(unsaved, '--write', '--out', path.join(scratch, 'not-saved-out'))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('AWS_Lambda.html is not saved')
    expect(existsSync(path.join(scratch, 'not-saved-out'))).toBe(false)
  })

  it('stops at a picture of its hand table that is no part of the table of rows, and names both tables', () => {
    // The script finds both tables from its own place: a copy of it stands in a folder whose table of rows holds two made parts.
    const copy = path.join(scratch, 'made-rows')
    mkdirSync(path.join(copy, 'scripts'), { recursive: true })
    mkdirSync(path.join(copy, 'builtin', 'aws'), { recursive: true })
    for (const file of ['cfn-types.mjs', 'cfn-types.table.json']) writeFileSync(path.join(copy, 'scripts', file), readFileSync(path.join(root, 'scripts', file)))
    const parts = [
      ['orchard-res-cellar-barrel', 'Orchard Cellar', 'Barrel', 'Cellars'],
      ['orchard-res-press-crank', '', 'Crank', 'Presses'],
    ]
    writeFileSync(path.join(copy, 'builtin', 'aws', 'service-rows.json'), JSON.stringify({ services: [], parts }))
    const [of, picture] = Object.entries(JSON.parse(readFileSync(path.join(root, 'scripts', 'cfn-types.table.json'), 'utf8')).pictures as Record<string, string>)[0]
    const result = spawnSync(process.execPath, [path.join(copy, 'scripts', 'cfn-types.mjs')], { cwd: copy, encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(result.stderr.trim()).toBe(`STOPPED, nothing written: scripts/cfn-types.table.json: the picture of "${of}", "${picture}", is no resource icon of builtin/aws/service-rows.json`)
    expect(result.stdout).toBe('')
  })

  it('refuses a call it does not understand, with how it is called', () => {
    for (const args of [['--nope'], ['--out'], ['a', 'b']]) {
      const result = run(...args)
      expect(result.status, args.join(' ')).toBe(2)
      expect(result.stderr, args.join(' ')).toContain('Usage: node scripts/cfn-types.mjs [<saved pages>] [--write] [--missing] [--out <folder>]')
      expect(result.stdout, args.join(' ')).toBe('')
    }
  })
})
