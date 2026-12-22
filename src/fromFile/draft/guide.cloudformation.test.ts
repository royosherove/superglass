import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFromOps } from '../../api/ops'
import { cfnType, cfnTypes } from '../../model/cfn'
import type { ArchDocument, NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { COULD_NOT_TELL, LEFT_OUT } from '../note'
import { JUDGED, MADE_FROM, NOT_KNOWN } from './facts'
import { CLOUDFORMATION, NOT_DRAWN_ENDINGS, PLAIN_BEGINNINGS } from './forms/cloudformation'
import { guide } from './guide'
import type { Handed } from './tail'
import { DEPLOY, draftFixture, drawn, recording } from './testing'
import type { Recording } from './testing'
import { whatStands } from './stands'

const FILE = 'shop-stack.yml'
const paragraph = CLOUDFORMATION.join('\n')
const textOf = (name: string): string => new TextDecoder().decode(draftFixture(name))

interface Resource {
  Type: string
  DependsOn?: string | string[]
  Properties?: Record<string, unknown>
}
const template = JSON.parse(textOf('shop-stack.json')) as { Parameters: object; Outputs: object; Resources: Record<string, Resource> }
const resources = Object.entries(template.Resources)
const typeOf = (name: string): string => template.Resources[name].Type
const isCounted = (type: string): boolean => NOT_DRAWN_ENDINGS.some((ending) => type.endsWith(ending))
const isPlain = (type: string): boolean => PLAIN_BEGINNINGS.some((beginning) => type.startsWith(beginning))
const drawnNames = resources.filter(([, { Type }]) => !isCounted(Type)).map(([name]) => name)

/** The other drawn resources that a value names: by "Ref", by "Fn::GetAtt" and inside "Fn::Sub". */
function named(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(named)
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, inner]) => {
    if (key === 'Ref') return [String(inner)]
    if (key === 'Fn::GetAtt') return [String((inner as string[])[0])]
    if (key === 'Fn::Sub') return [...String(inner).matchAll(/\$\{([A-Za-z0-9]+)[.}]/g)].map((match) => match[1])
    return named(inner)
  })
}
const refersTo = (name: string): string[] => {
  const { DependsOn = [], Properties = {} } = template.Resources[name]
  return [...new Set([...named(Properties), ...[DependsOn].flat()])].filter((other) => other !== name && drawnNames.includes(other))
}
/** The zone a resource stands in: a subnet in the VPC of its "VpcId", any other in the one subnet that it names. */
function zoneOf(name: string): string | undefined {
  if (typeOf(name) === 'AWS::EC2::Subnet') return named(template.Resources[name].Properties?.VpcId)[0]
  const subnets = refersTo(name).filter((other) => typeOf(other) === 'AWS::EC2::Subnet')
  return subnets.length === 1 ? subnets[0] : undefined
}

describe('the guide’s paragraph for a CloudFormation template', () => {
  it('stands second, after the paragraph of a CI workflow and before the paragraph of the next form', () => {
    const heads = guide().filter((line) => line.startsWith('If it is '))
    expect(heads.slice(0, 2).map((line) => line.split(/[ (:]/).slice(0, 5).join(' '))).toEqual(['If it is a CI', 'If it is a CloudFormation'])
    const at = guide().indexOf(CLOUDFORMATION[0])
    expect(guide().slice(at, at + CLOUDFORMATION.length + 1)).toEqual([...CLOUDFORMATION, heads[2]])
  })

  it('names whole only resource types of the catalogue', () => {
    const whole = [...paragraph.matchAll(/[A-Za-z]+::[A-Za-z0-9]+::[A-Za-z0-9]+/g)].map((match) => match[0])
    expect(whole.length).toBeGreaterThanOrEqual(4)
    expect(whole.filter((type) => cfnType(type) === undefined)).toEqual([])
  })

  it('names as plain shapes two beginnings that no type of the catalogue has', () => {
    for (const beginning of PLAIN_BEGINNINGS) {
      expect(paragraph).toContain(`"${beginning}"`)
      expect(cfnTypes().filter(({ type }) => type.startsWith(beginning))).toEqual([])
    }
  })

  it('leaves undrawn six endings, each the ending of a type of the catalogue', () => {
    expect(NOT_DRAWN_ENDINGS).toHaveLength(6)
    for (const ending of NOT_DRAWN_ENDINGS) {
      expect(CLOUDFORMATION[4]).toMatch(new RegExp(`[ ,]${ending}[,. ]`))
      expect(cfnTypes().some(({ type }) => type.endsWith(ending))).toBe(true)
    }
  })

  it('says the two lists of the note and the fact of a place by the words of the tail and of the general points', () => {
    for (const words of [MADE_FROM, JUDGED, LEFT_OUT.replace(': ', ''), COULD_NOT_TELL.replace(': ', '')]) {
      expect(paragraph).toContain(`"${words}"`)
      expect(guide().filter((line) => !CLOUDFORMATION.includes(line)).join('\n')).toContain(`"${words}"`)
    }
  })

  it('gives as its example of a place a name that says it is an example, that no fixture bears and that holds neither name that another row counts', () => {
    const example = /\("([^",]+), resource /.exec(paragraph)?.[1]
    expect(example).toMatch(/example/)
    expect(readdirSync(path.join(import.meta.dirname, 'fixtures'))).not.toContain(example)
    for (const counted of ['deploy.yml', 'stack.yaml']) expect(example).not.toContain(counted)
  })

  it('has a long name cut in the fact of its place, and says the most characters that a fact holds', () => {
    expect(CLOUDFORMATION[2]).toMatch(new RegExp(`cut a long name\\b.* ${FACTORY_LIMITS.factValue} characters`))
  })

  it('has no id taken that a refusal offers, as the refusal of a SAM function offers one', () => {
    const sam = `${PLAIN_BEGINNINGS[0]}Function`
    expect(() => createFromOps('Shop', [{ op: 'addShape', concept: sam, label: 'Resize' }])).toThrow(/Did you mean "function"\?/)
    expect(CLOUDFORMATION[3]).toContain('take no id that it offers')
  })

  it('leaves a type of such an ending undrawn whatever the type begins with', () => {
    expect(CLOUDFORMATION[4]).toMatch(/ or Egress, whatever the type begins with\.$/)
  })

  it('holds no curly brace, no line that begins as an operation does and plain ASCII alone', () => {
    expect(paragraph).not.toMatch(/[{}]/)
    expect(CLOUDFORMATION.filter((line) => !/^(If it is |- )/.test(line))).toEqual([])
    expect(paragraph).toMatch(/^[\n\x20-\x7e]*$/)
  })

  it('is named beside a CI workflow where a page says which files the guide is written for', () => {
    const page = (name: string): string => readFileSync(path.join(import.meta.dirname, '../../../docs', name), 'utf8').replace(/\s+/g, ' ')
    expect(page('agent.md')).toContain('written for a CI workflow, for a CloudFormation template and for a Terraform file')
    expect(page('cli.md')).toContain('(a CI workflow, a CloudFormation template or a Terraform file; any text an agent can tell)')
  })

  it('is handed with a guide that takes nothing of a file', () => {
    expect(guide).toHaveLength(0)
  })
})

describe('the two made-up templates', () => {
  it('name the same resources with the same types, in YAML and in JSON', () => {
    const lines = textOf(FILE).split('\n')
    const under = lines.slice(lines.indexOf('Resources:') + 1, lines.indexOf('Outputs:'))
    const inYaml = under.flatMap((line, at) => {
      const name = /^ {2}([A-Za-z0-9]+):$/.exec(line)?.[1]
      return name === undefined ? [] : [[name, /^ {4}Type: (\S+)$/.exec(under[at + 1])?.[1]]]
    })
    expect(inYaml).toEqual(resources.map(([name, { Type }]) => [name, Type]))
    expect(inYaml.length).toBeGreaterThanOrEqual(12)
  })

  it('hold what the paragraph speaks of: three resources that are counted, one that is drawn plain, two parameters and two outputs', () => {
    expect(resources.filter(([, { Type }]) => isCounted(Type))).toHaveLength(3)
    expect(resources.filter(([, { Type }]) => isPlain(Type))).toHaveLength(1)
    expect([Object.keys(template.Parameters).length, Object.keys(template.Outputs).length]).toEqual([2, 2])
    expect(drawnNames.filter((name) => refersTo(name).filter((other) => typeOf(other) === 'AWS::EC2::Subnet').length === 2)).toHaveLength(1)
  })
})

describe('the recorded answer for shop-stack.yml', () => {
  const answer = recording(FILE)
  type Shape = { op: string; concept?: string; kind?: string; label: string; factory: { facts: Record<string, string> } }
  const shapes = answer.ops.filter((op): op is Shape => 'op' in op && op.op === 'addShape')

  it('draws one shape for each resource that is not counted, labelled with its name, and counts the others by type', () => {
    expect(shapes.map((shape) => shape.label).sort()).toEqual([...drawnNames].sort())
    for (const [, { Type }] of resources.filter(([, resource]) => isCounted(resource.Type))) expect(answer.leftOut).toContain(`1 ${Type}`)
    expect(answer.leftOut).toContain('2 parameters, 2 outputs')
  })

  it('gives each shape its type as its concept, or no concept and the type at the end of its place where the catalogue holds none', () => {
    for (const shape of shapes) {
      const type = typeOf(shape.label)
      const place = shape.factory.facts[MADE_FROM]
      if (isPlain(type)) expect([shape.concept, shape.kind, place.endsWith(type)]).toEqual([undefined, 'roundedBox', true])
      else expect([shape.concept, cfnType(type)?.type]).toEqual([type, type])
      expect(place.startsWith(`${FILE}, resource ${shape.label}`)).toBe(true)
      expect(place.endsWith(JUDGED)).toBe(false)
    }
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
    const zones = drawnNames.filter((name) => byLabel(name).kind === 'zone')

    it('makes a VPC and its subnets zones that keep their type', () => {
      expect(zones.map(typeOf).sort()).toEqual(['AWS::EC2::Subnet', 'AWS::EC2::Subnet', 'AWS::EC2::VPC'])
      expect(zones.map((name) => byLabel(name).concept)).toEqual(zones.map(typeOf))
    })

    it('leaves each subnet in its VPC and a resource in the one subnet that it names, after the arranging', () => {
      const stands = drawnNames.map((name) => [name, zones.filter((zone) => zone !== name && liesIn(name, zone))])
      const told = drawnNames.map((name) => {
        const zone = zoneOf(name)
        // What stands in a subnet stands in the VPC around it too.
        return [name, zones.filter((one) => one === zone || (zone !== undefined && one === zoneOf(zone)))]
      })
      expect(stands).toEqual(told)
      expect(told.filter(([, inside]) => inside.length > 0).length).toBe(3)
    })

    it('has one connector labelled "refers to" for each resource that another names, and none where the one stands in the other', () => {
      const lines = Object.values(doc.edges).map((edge) => [doc.nodes[edge.source.nodeId].label, edge.label, doc.nodes[edge.target.nodeId].label].join(' '))
      const told = drawnNames.flatMap((name) => refersTo(name).filter((other) => other !== zoneOf(name)).map((other) => `${name} refers to ${other}`))
      expect([...lines].sort()).toEqual([...told].sort())
      expect(new Set(lines).size).toBe(lines.length)
      expect(lines.length).toBeGreaterThanOrEqual(6)
    })

    describe('with one more resource whose name has 255 letters', () => {
      const long = 'OrdersArchive'.repeat(20).slice(0, 255)
      const place = `${FILE}, resource ${long}`
      const more = (madeFrom: string): Recording => ({
        ...answer,
        ops: [...answer.ops, { op: 'addShape', concept: 'AWS::S3::Bucket', label: long, layer: 'Resources', factory: { facts: { [MADE_FROM]: madeFrom, [NOT_KNOWN]: 'what it costs' } } }],
      })

      it('is carried out where the name is cut in the fact of its place', () => {
        const doc = drawn(handed, more(place.slice(0, FACTORY_LIMITS.factValue)))
        expect(Object.values(doc.nodes).filter((node) => node.label === long)).toHaveLength(1)
        expect(whatStands(doc, FILE).madeFrom).toBe(drawnNames.length + 1)
      })

      it('is refused, and every other shape with it, where the fact holds the name whole', () => {
        expect(() => drawn(handed, more(place))).toThrow(`is too long (${place.length} characters; the limit is ${FACTORY_LIMITS.factValue})`)
      })
    })

    it('counts every shape as made from the file, with the mark set and the words of no guide gone', () => {
      const stands = whatStands(doc, FILE)
      expect([stands.madeFrom, stands.notKnown, stands.unsaid]).toEqual([drawnNames.length, drawnNames.length, 0])
      expect([stands.kept, stands.marked, stands.noGuide, stands.changed]).toEqual([true, true, false, []])
      expect(stands.note?.leftOut).toBe(answer.leftOut)
    })
  })
})
