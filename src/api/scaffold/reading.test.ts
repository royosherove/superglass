import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { NOTE_WORDS, stickyNote } from '../../model/testing/documentNote'
import { scaffoldOf } from './index'
import { example, shapeNamed } from './testkit'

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

describe('a sticky note that is a small document, in a starter', () => {
  it('is named by its words on every page that names it', () => {
    const doc = example()
    const agent = shapeNamed(doc, 'Coding agent')
    const note = stickyNote(agent.layerId)
    const line = createEdge({ source: note.id, target: agent.id })
    doc.nodes[note.id] = note
    doc.edges[line.id] = line
    const pages = scaffoldOf(doc).files.map((file) => file.text).join('\n')
    expect(pages).toContain(`Related to ${NOTE_WORDS}.`)
    expect(pages).not.toContain(String.raw`first\*\*`)
  })
})
