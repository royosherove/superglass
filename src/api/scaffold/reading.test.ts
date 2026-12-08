import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { scaffoldOf } from './index'

/** The home a starter gives a shape whose name gives no part of a path: it is named after the shape's concept. */
describe("a shape's home in a starter, where its name has no letter or digit", () => {
  it("is its concept's id as one part of a path, the name of a resource type of CloudFormation too", () => {
    const doc = createDocument('Types')
    const unnamed = (concept: string, label: string, x: number) => ({ ...createNode({ concept, layerId: doc.groundLayerId, x }), label })
    const role = unnamed('AWS::IAM::Role', '', 0)
    const agent = unnamed('AWS::Bedrock::Agent', '?', 400)
    const pipeline = unnamed('ci-pipeline', '-', 800)
    doc.nodes = { [role.id]: role, [agent.id]: agent, [pipeline.id]: pipeline }
    const paths = scaffoldOf(doc).files.map((file) => file.path)
    expect(paths.filter((path) => path.includes(':'))).toEqual([])
    expect(paths).toContain('access/aws-iam-role.md')
    expect(paths.some((path) => path.includes('aws-bedrock-agent'))).toBe(true)
    expect(paths.some((path) => path.includes('ci-pipeline'))).toBe(true)
  })
})
