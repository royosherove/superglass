import { readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFromOps } from '../../api/ops'
import { cfnType } from '../../model/cfn'
import type { ArchDocument, NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { COULD_NOT_TELL, LEFT_OUT } from '../note'
import { JUDGED, MADE_FROM, NOT_KNOWN } from './facts'
import { CLOUDFORMATION } from './forms/cloudformation'
import { ADDRESS_MOST, NOT_DRAWN_TYPE_ENDINGS, TERRAFORM } from './forms/terraform'
import { guide, GUIDE_UNDER, PARAGRAPH_MOST } from './guide'
import type { Handed } from './tail'
import { DEPLOY, draftFixture, drawn, recording } from './testing'
import { whatStands } from './stands'

const FILE = 'parcel-depot.tf'
const paragraph = TERRAFORM.join('\n')
const lines = new TextDecoder().decode(draftFixture(FILE)).split('\n')

/** A block of the fixture, read by its lines: its first line names its kind and its labels, and a brace alone on a line ends it. */
interface Block {
  kind: string
  labels: string[]
  body: string[]
}
const blocks: Block[] = lines.flatMap((line, at) => {
  const head = /^(resource|data|module|variable|output) ((?:"[a-z0-9_]+" )+)\{$/.exec(line)
  return head === null ? [] : [{ kind: head[1], labels: [...head[2].matchAll(/"([a-z0-9_]+)"/g)].map((match) => match[1]), body: lines.slice(at + 1, lines.indexOf('}', at)) }]
})
const ofKind = (kind: string): Block[] => blocks.filter((block) => block.kind === kind)
const addressOf = (block: Block): string => (block.kind === 'module' ? `module.${block.labels[0]}` : block.labels.join('.'))
const typeOf = (address: string): string => address.split('.')[0]
const isCounted = (type: string): boolean => NOT_DRAWN_TYPE_ENDINGS.some((ending) => type.endsWith(ending))
const resources = ofKind('resource')
const drawnResources = resources.filter((block) => !isCounted(block.labels[0]))
const drawnAddresses = [...drawnResources, ...ofKind('module')].map(addressOf)
const bodyOf = (address: string): string[] => drawnResources.find((block) => addressOf(block) === address)?.body ?? []

/** The drawn addresses that some of these lines name: an address stands whole, with no letter and no dot before it. */
const namedIn = (body: readonly string[]): string[] =>
  drawnAddresses.filter((address) => body.some((line) => new RegExp(`(?<![\\w.])${address.replace('.', '\\.')}(?!\\w)`).test(line)))
const refersTo = (address: string): string[] => namedIn(bodyOf(address)).filter((other) => other !== address)
/** The zone a resource stands in: a subnet in the VPC of its vpc_id, any other in the one subnet that it names. */
function zoneOf(address: string): string | undefined {
  if (typeOf(address) === 'aws_subnet') return namedIn(bodyOf(address).filter((line) => /^ {2}vpc_id\b/.test(line)))[0]
  const subnets = refersTo(address).filter((other) => typeOf(other) === 'aws_subnet')
  return subnets.length === 1 ? subnets[0] : undefined
}

describe('the guide’s paragraph for a Terraform file', () => {
  it('stands third, after the paragraph of a CloudFormation template and before the line of another kind of file', () => {
    const heads = guide().filter((line) => line.startsWith('If it is '))
    expect(heads.map((line) => line.split(/[ (:]/).slice(0, 5).join(' '))).toEqual(['If it is a CI', 'If it is a CloudFormation', 'If it is a Terraform', 'If it is another kind'])
    const at = guide().indexOf(TERRAFORM[0])
    expect(guide().slice(at - 1, at + TERRAFORM.length + 1)).toEqual([CLOUDFORMATION.at(-1), ...TERRAFORM, heads[3]])
  })

  it('holds 2,400 characters at the most, in a guide that stays under its bound', () => {
    expect(paragraph.length).toBeLessThanOrEqual(PARAGRAPH_MOST)
    expect(guide().join('\n').length).toBeLessThan(GUIDE_UNDER)
  })

  it('names whole only resource types of the catalogue', () => {
    const whole = [...paragraph.matchAll(/[A-Za-z]+::[A-Za-z0-9]+::[A-Za-z0-9]+/g)].map((match) => match[0])
    expect(whole.length).toBeGreaterThanOrEqual(1)
    expect(whole.filter((type) => cfnType(type) === undefined)).toEqual([])
  })

  it('leaves undrawn four endings of a type, whatever the type begins with', () => {
    expect(NOT_DRAWN_TYPE_ENDINGS).toHaveLength(4)
    for (const ending of NOT_DRAWN_TYPE_ENDINGS) expect(TERRAFORM[5]).toMatch(new RegExp(`[ ,]${ending}[, ]`))
    expect(TERRAFORM[5]).toMatch(/, whatever it begins with\. /)
  })

  it('bounds the three texts that go from a file into a drawing by their signs and by 120 characters: an address, a type in a count and the name of a module', () => {
    expect(ADDRESS_MOST).toBe(120)
    expect(TERRAFORM[2]).toContain('where both are simple (letters, digits, underscores and hyphens alone)')
    for (const line of [TERRAFORM[2], TERRAFORM[5], TERRAFORM[7]]) expect(line).toMatch(new RegExp(`\\bsimple\\b.* ${ADDRESS_MOST} characters`))
    expect(TERRAFORM.filter((line) => line.includes('simple'))).toHaveLength(3)
  })

  it('says the two lists of the note and the fact of a place by the words of the tail and of the general points', () => {
    for (const words of [MADE_FROM, JUDGED, LEFT_OUT.replace(': ', ''), COULD_NOT_TELL.replace(': ', '')]) {
      expect(paragraph).toContain(`"${words}"`)
      expect(guide().filter((line) => !TERRAFORM.includes(line)).join('\n')).toContain(`"${words}"`)
    }
  })

  it('gives as its example of a place a name that says it is an example, that no fixture bears and that holds neither name that another row counts', () => {
    const example = /\("([^",]+), resource /.exec(paragraph)?.[1]
    expect(example).toMatch(/example/)
    expect(readdirSync(path.join(import.meta.dirname, 'fixtures'))).not.toContain(example)
    for (const counted of ['deploy.yml', 'stack.yaml']) expect([example, FILE].filter((name) => name?.includes(counted))).toEqual([])
  })

  it('has a long address cut in the fact of its place, and says the most characters that a fact holds', () => {
    expect(TERRAFORM[3]).toMatch(new RegExp(`cut a long address\\b.* ${FACTORY_LIMITS.factValue} characters`))
  })

  it('has no id taken that a refusal offers, as the refusal of a Terraform type offers ids of the catalogue', () => {
    expect(() => createFromOps('Depot', [{ op: 'addShape', concept: 'aws_s3_bucket', label: 'aws_s3_bucket.labels' }])).toThrow(/Did you mean "aws-/)
    expect(TERRAFORM[4]).toContain('take no id that it offers')
  })

  it('holds no curly brace, no line that begins as an operation does and plain ASCII alone', () => {
    expect(paragraph).not.toMatch(/[{}]/)
    expect(TERRAFORM.filter((line) => !/^(If it is |- )/.test(line))).toEqual([])
    expect(paragraph).toMatch(/^[\n\x20-\x7e]*$/)
  })
})

describe('the made-up Terraform file', () => {
  it('says in its first line that it is made up', () => {
    expect(lines[0]).toMatch(/^# A made-up Terraform file /)
  })

  it('holds what the paragraph speaks of: resources that are counted, one of another provider, one with count, a module, a data source, variables and outputs', () => {
    expect(resources.length).toBeGreaterThanOrEqual(12)
    expect(resources.filter((block) => isCounted(block.labels[0]))).toHaveLength(3)
    expect(drawnResources.filter((block) => !block.labels[0].startsWith('aws_'))).toHaveLength(1)
    expect(resources.filter((block) => block.body.some((line) => /^ {2}count\b/.test(line)))).toHaveLength(1)
    expect(['module', 'data', 'variable', 'output'].map((kind) => ofKind(kind).length)).toEqual([1, 1, 2, 2])
  })

  it('has one resource that names both subnets, and three whose addresses differ in the type alone', () => {
    expect(drawnAddresses.filter((address) => refersTo(address).filter((other) => typeOf(other) === 'aws_subnet').length === 2)).toHaveLength(1)
    expect(drawnAddresses.filter((address) => address.endsWith('.sorter'))).toHaveLength(3)
  })
})

describe('the recorded answer for parcel-depot.tf', () => {
  const answer = recording(FILE)
  type Shape = { op: string; concept?: string; kind?: string; label: string; factory: { facts: Record<string, string> } }
  const shapes = answer.ops.filter((op): op is Shape => 'op' in op && op.op === 'addShape')

  it('draws one shape for each resource that is not counted and for the module, labelled with its address, and counts the others', () => {
    expect(shapes.map((shape) => shape.label).sort()).toEqual([...drawnAddresses].sort())
    for (const block of resources.filter((one) => isCounted(one.labels[0]))) expect(answer.leftOut).toContain(`1 ${block.labels[0]}`)
    expect(answer.leftOut).toContain('1 data source, 2 variables, 2 outputs')
  })

  it('gives a shape a resource type of the catalogue as its concept and says it as judged, or no concept and a plain shape', () => {
    for (const shape of shapes) {
      const place = shape.factory.facts[MADE_FROM]
      const [kind, name] = shape.label.startsWith('module.') ? ['module', shape.label.slice('module.'.length)] : ['resource', shape.label]
      expect(place.startsWith(`${FILE}, ${kind} ${name}`)).toBe(true)
      if (shape.concept === undefined) expect([shape.kind, place.endsWith(JUDGED)]).toEqual(['roundedBox', false])
      else expect([cfnType(shape.concept)?.type, typeOf(shape.label).startsWith('aws_'), place.endsWith(JUDGED)]).toEqual([shape.concept, true, true])
    }
    expect(shapes.filter((shape) => shape.concept === undefined).map((shape) => shape.label)).toEqual(drawnAddresses.filter((address) => !address.startsWith('aws_')))
  })

  it('sets the two facts on every shape and no other field of a run', () => {
    for (const shape of shapes) {
      expect(Object.keys(shape.factory)).toEqual(['facts'])
      expect(Object.keys(shape.factory.facts)).toEqual([MADE_FROM, NOT_KNOWN])
    }
  })

  describe('drawn in one call with the tail', () => {
    const handed: Handed = { ...DEPLOY, name: FILE, card: { ...DEPLOY.card!, name: FILE } }
    const doc: ArchDocument = drawn(handed, answer)
    const byLabel = (label: string): NodeItem => Object.values(doc.nodes).find((node) => node.label === label)!
    const liesIn = (label: string, zone: string): boolean => {
      const [inner, outer] = [byLabel(label), byLabel(zone)]
      return (
        inner.layerId === outer.layerId &&
        Math.abs(inner.position.x - outer.position.x) <= outer.size.width / 2 &&
        Math.abs(inner.position.z - outer.position.z) <= outer.size.depth / 2
      )
    }
    const zones = drawnAddresses.filter((address) => byLabel(address).kind === 'zone')

    it('makes a VPC and its subnets zones that keep their concept', () => {
      expect(zones.map(typeOf).sort()).toEqual(['aws_subnet', 'aws_subnet', 'aws_vpc'])
      expect(zones.map((address) => byLabel(address).concept).sort()).toEqual(['AWS::EC2::Subnet', 'AWS::EC2::Subnet', 'AWS::EC2::VPC'])
    })

    it('leaves each subnet in its VPC and a resource in the one subnet that it names, after the arranging', () => {
      const stands = drawnAddresses.map((address) => [address, zones.filter((zone) => zone !== address && liesIn(address, zone))])
      const told = drawnAddresses.map((address) => {
        const zone = zoneOf(address)
        // What stands in a subnet stands in the VPC around it too.
        return [address, zones.filter((one) => one === zone || (zone !== undefined && one === zoneOf(zone)))]
      })
      expect(stands).toEqual(told)
      expect(told.filter(([, inside]) => inside.length > 0).length).toBe(3)
    })

    it('has one connector labelled "refers to" for each resource or module that a resource names, and none where the one stands in the other', () => {
      const joined = Object.values(doc.edges).map((edge) => [doc.nodes[edge.source.nodeId].label, edge.label, doc.nodes[edge.target.nodeId].label].join(' '))
      const told = drawnAddresses.flatMap((address) => refersTo(address).filter((other) => other !== zoneOf(address)).map((other) => `${address} refers to ${other}`))
      expect([...joined].sort()).toEqual([...told].sort())
      expect(new Set(joined).size).toBe(joined.length)
      expect(joined.filter((line) => line.endsWith(' refers to module.alarms'))).toHaveLength(1)
      expect(joined.length).toBeGreaterThanOrEqual(8)
    })

    it('counts every shape as made from the file, with the mark set and the words of no guide gone', () => {
      const stands = whatStands(doc, FILE)
      expect([stands.madeFrom, stands.notKnown, stands.unsaid]).toEqual([drawnAddresses.length, drawnAddresses.length, 0])
      expect([stands.kept, stands.marked, stands.noGuide, stands.changed]).toEqual([true, true, false, []])
      expect(stands.note?.leftOut).toBe(answer.leftOut)
    })
  })
})
