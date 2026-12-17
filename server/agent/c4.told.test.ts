import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { Backend } from '../../mcp/backend'
import { createMcpServer } from '../../mcp/server'
import { applyOps } from '../../src/api'
import { createDocument, SHIPPED_PACKS } from '../../src/model/defaults'
import { zoneOfNode } from '../../src/model/factory'
import type { ArchDocument, NodeItem } from '../../src/model/types'
import { systemPrompt } from './context'
import { CHAT_TOOLS } from './harnesses'
import { toolsNamed } from './testkit'
import { NO_WEB } from './web'

/**
 * What the chat's agent is told of the C4 model in its standing instructions, which every chat carries: one point
 * under "Drawing well". It says when (the person asks for a C4 model or a C4 diagram), which shapes (the ten of the
 * pack c4, by their ids) and what goes into what. The words are fixed: nothing of a drawing, of an installed pack
 * or of the person is read into them.
 */

const POINT =
  '- When the person asks for a C4 model or a C4 diagram, draw each box as the C4 concept of what it is: c4-person, c4-software-system, c4-external-system, c4-container, c4-database, c4-queue, c4-component, c4-infrastructure-node, and the two zones c4-boundary and c4-deployment-node (only when you cannot tell which one a box is: get_catalogue with "pack": "c4" says what each is). People and systems stand on the main diagram. A system\'s containers go into the diagram inside it, and a container\'s components into the diagram inside that container (createSubDiagram with a "name", then that name as "diagram" on each operation). In a deployment diagram, draw each container again in the c4-deployment-node that runs it ("in").'
/** The point as it is laid, with its "- " and its line feed. */
const LAID = 726
/** The most that the point may come to. */
const MOST = 760
/** The one tool that the point names, and the field that it gives it. */
const TOOL = 'get_catalogue'
const FIELD = 'pack'

const PACK = SHIPPED_PACKS.find((taken) => taken.id === 'c4')!
/** Every word of the point that begins c4-, each once, in the alphabet's order. */
const idsNamed = (text: string): string[] => [...new Set(text.match(/\bc4-[a-z]+(?:-[a-z]+)*/g) ?? [])].sort()
const lines = (): string[] => systemPrompt().split('\n')
/** The point as the agent is handed it: the line of the standing instructions that speaks of a C4 model. */
const told = (): string => lines().find((line) => line.startsWith('- When the person asks for a C4 model')) ?? ''

/** The shape of a drawing with this label, in the main diagram or in a diagram inside a shape. */
function shape(doc: ArchDocument, label: string, inside?: string): NodeItem {
  const content = inside === undefined ? doc : Object.values(doc.diagrams ?? {}).find((diagram) => diagram.name === inside)!
  return Object.values(content.nodes).find((node) => node.label === label)!
}

describe('the standing instructions of the chat\'s agent, asked for a C4 model', () => {
  it('say in one point under "Drawing well", right after the point on AWS, which shape each box is and what goes into what', () => {
    const all = lines()
    const at = all.indexOf(POINT)
    expect(at).toBeGreaterThan(0)
    expect(all.slice(0, at)).toContain('Drawing well')
    expect(all[at - 1].startsWith('- When the person draws on AWS or names one of its services')).toBe(true)
    expect(all[at + 1].startsWith('- Shapes are named by id (n4)')).toBe(true)
    // Between the heading and the point stands no other heading: a heading is a line that is no point.
    const heading = all.lastIndexOf('Drawing well', at)
    expect(all.slice(heading + 1, at).every((line) => line.startsWith('- '))).toBe(true)
  })

  it(`make ${LAID} characters of it, ${MOST} at the most, and say C4 in no other line`, () => {
    expect(POINT.length + 1).toBe(LAID)
    expect(LAID).toBeLessThanOrEqual(MOST)
    const without = lines().filter((line) => line !== POINT)
    expect(systemPrompt().length - without.join('\n').length).toBe(LAID)
    expect(without.filter((line) => /c4/i.test(line))).toEqual([])
  })

  it('say it once at every start of a chat: plain and in a folder of the person, with none of the web, some of it and all of it', () => {
    for (const inFolder of [false, true]) {
      for (const web of [NO_WEB, ['example.com'], 'all'] as const) expect(systemPrompt(inFolder, web).split(`\n${POINT}\n`), `in a folder: ${inFolder}, the web: ${JSON.stringify(web)}`).toHaveLength(2)
    }
  })

  it('say it in fixed words of plain ASCII on one line, with no brace', () => {
    expect(told()).toMatch(/^[ -~]+$/)
    expect(told()).not.toMatch(/[{}]/)
  })

  it('name the ten shapes of the pack c4 that comes with the app, all of them and no other id, and call zones the two that are zones', () => {
    const ofThePack = PACK.shapes.map((one) => one.id).sort()
    expect(ofThePack).toHaveLength(10)
    expect(idsNamed(told())).toEqual(ofThePack)
    // No other word of the point is shaped like an id of a concept of several words (aws-lambda, claude-code).
    expect((told().match(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/g) ?? []).filter((word) => !ofThePack.includes(word))).toEqual([])
    const zones = PACK.shapes.filter((one) => one.kind === 'zone').map((one) => one.id).sort()
    expect(idsNamed(/the two zones (.+?) \(/.exec(told())![1])).toEqual(zones)
    expect(zones).toHaveLength(2)
  })

  it('name one tool, which the chat\'s agent is allowed, with a field that the tool takes, and its answer says what each of the ten is', async () => {
    expect(toolsNamed(told())).toEqual([TOOL])
    expect(told()).toContain(`${TOOL} with "${FIELD}": "${PACK.id}"`)
    expect(CHAT_TOOLS).toContain(TOOL)
    const dir = await mkdtemp(path.join(tmpdir(), 'agent-c4-told-'))
    const backend = new Backend({ dir, port: 0, env: {} })
    const server = createMcpServer(backend, { launch: () => true, chatId: 'c1' })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'agent-c4-told-test', version: '1.0.0' })
    try {
      await Promise.all([server.connect(serverSide), client.connect(clientSide)])
      const tool = (await client.listTools()).tools.find((one) => one.name === TOOL)
      expect(Object.keys(tool?.inputSchema.properties ?? {})).toContain(FIELD)
      const answer = (await client.callTool({ name: TOOL, arguments: { [FIELD]: PACK.id } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
      const page = answer.content.map((block) => block.text ?? '').join('\n')
      expect(answer.isError).toBeUndefined()
      for (const id of idsNamed(told())) expect(page, id).toContain(`\`${id}\``)
    } finally {
      await client.close()
      await server.close()
      await backend.close()
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('name operations and fields that put each box where the point says: a diagram inside a shape by its name, a node in a node, a container in a node', () => {
    for (const word of ['createSubDiagram with a "name"', 'that name as "diagram" on each operation', 'the c4-deployment-node that runs it ("in")']) expect(told(), word).toContain(word)
    const { doc } = applyOps(createDocument('Shop'), [
      { op: 'addShape', concept: 'c4-person', label: 'Customer' },
      { op: 'addShape', concept: 'c4-software-system', label: 'Shop' },
      { op: 'createSubDiagram', shape: 'Shop', name: 'In the shop' },
      { op: 'addShape', diagram: 'In the shop', concept: 'c4-container', label: 'Web app' },
      { op: 'createSubDiagram', diagram: 'In the shop', shape: 'Web app', name: 'In the web app' },
      { op: 'addShape', diagram: 'In the web app', concept: 'c4-component', label: 'Basket' },
      { op: 'addShape', concept: 'c4-deployment-node', label: 'Region' },
      { op: 'addShape', concept: 'c4-deployment-node', label: 'Server', in: 'Region' },
      { op: 'addShape', concept: 'c4-container', label: 'Web app', in: 'Server' },
    ])
    expect(Object.values(doc.nodes).map((node) => node.label).sort()).toEqual(['Customer', 'Region', 'Server', 'Shop', 'Web app'])
    expect(shape(doc, 'Web app', 'In the shop').concept).toBe('c4-container')
    expect(shape(doc, 'Basket', 'In the web app').concept).toBe('c4-component')
    expect(zoneOfNode(doc, shape(doc, 'Server'))?.label).toBe('Region')
    expect(zoneOfNode(doc, shape(doc, 'Web app'))?.label).toBe('Server')
  })

  it('send the agent to the page that the skill names for what each shape of a pack means', () => {
    const skill = readFileSync(new URL('../../skills/superglass/SKILL.md', import.meta.url), 'utf8')
    expect(skill).toContain(`\`--${FIELD} ${PACK.id}\``)
    expect(skill).toContain(`tool \`${TOOL}\``)
    expect(told()).toContain(`"${FIELD}": "${PACK.id}"`)
  })
})
