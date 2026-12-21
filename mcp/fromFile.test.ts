import { writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { IMPORT_WORDS } from '../src/api/traces'
import { arrow, box, drawn, file as pages, page } from '../src/drawio/testing/file'
import type { Lists } from '../src/drop/tell'
import { endsSaid, namesSaid, opensAPath, readsSaid } from '../src/import/door'
import { drawio } from '../src/import/drawio/format'
import type { ImportSample } from '../src/import/format'
import { FORMATS } from '../src/import/formats'
import { sample as markdownSample } from '../src/import/markdown/testing/sample'
import { chart, CHART_BYTES, CHART_REFUSALS, chartImporter, chartOf, oldChart } from '../src/import/testing/chart'
import { Backend } from './backend'
import { createMcpServer, fileSource, FROM_DRAWIO, FROM_FILE, IMPORT_NEEDS_WHOLE_PATH } from './server'

/**
 * `create_diagram` with "fromFile": a diagram made from a file of any format of the list at a path. The rows of
 * the tool run over the list by itself, each format by its own sample; the roads of a format with a reader of the
 * list and of a file that is never read are held by `fileSource` with lists of the rows' own.
 */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** Writes a file into the workspace of the rows and returns its whole path. */
async function written(name: string, bytes: string | Uint8Array): Promise<string> {
  const where = path.join(dir, name)
  await mkdir(path.dirname(where), { recursive: true })
  await writeFile(where, bytes)
  return where
}

/** What the tool says where it refuses: one sentence on one line, and the workspace holds what it held. */
async function refusal(args: Record<string, unknown>): Promise<string> {
  const before = (await call('list_diagrams')).text
  const answer = await call('create_diagram', args)
  expect(answer.isError, answer.text).toBe(true)
  expect(answer.text).not.toContain('\n')
  expect((await call('list_diagrams')).text).toBe(before)
  return answer.text
}

const FOUND = import.meta.glob<{ sample: ImportSample }>('../src/import/*/testing/sample.ts', { eager: true })
/** The rows whose files the tool reads: a row with an ending of its own. */
const SAMPLES = FORMATS.filter(opensAPath).map((row) => ({ row, sample: FOUND[`../src/import/${row.word}/testing/sample.ts`].sample }))

/** The lists of the rows' own: the app's formats, a format with a reader of its own, and a file that is never read. */
const OWN: Lists = { formats: [...FORMATS, chart], neverRead: [oldChart] }
const chartRead = vi.spyOn(chartImporter, 'read')
/** What `fileSource` refuses a file of the rows' workspace with, under the lists of the rows. */
const refusedBy = async (name: string, bytes: string | Uint8Array): Promise<string> => fileSource(dir, await written(name, bytes), dir, OWN).then(
  () => 'made',
  (error: Error) => error.message,
)

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-from-file-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

beforeEach(() => {
  chartRead.mockClear()
})

describe('create_diagram with "fromFile": what the tool says of the key', () => {
  it('lists the key as an optional object with "path" and, for shapes, "asShapes", described by its constant, and its line stands before the line of "fromDrawio"', async () => {
    const { tools } = await client.listTools()
    const tool = tools.find((one) => one.name === 'create_diagram')
    const schema = tool?.inputSchema as { required: string[]; properties: Record<string, { type: string; description: string; required: string[]; additionalProperties: boolean; properties: Record<string, unknown> }> }
    expect(schema.required).toEqual(['name'])
    const key = schema.properties.fromFile
    expect(key).toMatchObject({ type: 'object', description: FROM_FILE.key, required: ['path'], additionalProperties: false, properties: { path: { type: 'string', minLength: 1, maxLength: 4000 } } })
    expect(Object.keys(key.properties)).toEqual(['path', 'asShapes', 'asSankey'])
    expect(key.description).toContain('The answer says how many shapes and connectors were made, how many steps a story has that came with the file and what was left out, and holds no word from inside the file.')
    expect(tool?.description?.split('\n').slice(-2)).toEqual([FROM_FILE.tool, FROM_DRAWIO.tool])
  })

  it('names the formats and the endings from the list: no ending that only draw.io\'s own key reads', () => {
    expect(FROM_FILE.key).toContain(`The path must end in ${endsSaid()};`)
    expect(FROM_FILE.key).toContain(`${readsSaid()}.`)
    expect(FROM_FILE.tool).toContain(`(${namesSaid()})`)
    expect(FROM_FILE.ending({ formats: [drawio], neverRead: [] })).toBe('The file of "fromFile" must end in .drawio or .dio.')
    expect(FROM_FILE.ending({ formats: [drawio, chart], neverRead: [oldChart] })).toBe('The file of "fromFile" must end in .drawio, .dio, .chart or .cht.')
    expect(FROM_FILE.ending()).toBe(`The file of "fromFile" must end in ${endsSaid()}.`)
    for (const never of ['.xml', '.json']) expect(`${FROM_FILE.key}${FROM_FILE.ending()}`).not.toContain(never)
  })

  it('docs/mcp.md names the key in the row of the tool and quotes the refusals of the key in the tool\'s own words', async () => {
    const text = await readFile(new URL('../docs/mcp.md', import.meta.url), 'utf8')
    expect(text.split('\n').find((line) => line.startsWith('| `create_diagram`'))).toContain('`fromFile?`')
    const told = text.replace(/\s+/g, ' ')
    for (const quoted of [FROM_FILE.ending(), FROM_FILE.alone('layers'), FROM_FILE.both]) expect(told).toContain(`("${quoted}")`)
  })
})

describe('create_diagram with "fromFile": every format of the list, by its own sample', () => {
  it.each(SAMPLES)('$row.name: makes a diagram of the sample with its counts under the name that was given, says that the file was not changed, and says no word of the file', async ({ row, sample }) => {
    const file = await written(`samples/${sample.name}`, sample.bytes)
    const answer = await call('create_diagram', { name: `Of ${row.word}`, id: `of-${row.word}`, fromFile: { path: `samples/${sample.name}` } })
    expect(answer.isError, answer.text).toBeFalsy()
    const lines = answer.text.split('\n')
    expect(lines[0]).toBe(`Created "of-${row.word}" ("Of ${row.word}"): 1 layer, ${sample.shapes} shapes, ${sample.connectors} connector${sample.connectors === 1 ? '' : 's'}.`)
    expect(lines.at(-1)).toBe(`“${sample.name}” was not changed.`)
    expect(answer.text).not.toContain(sample.word)
    expect((await readFile(file)).equals(Buffer.from(sample.bytes))).toBe(true)
  })

  it('Mermaid: makes of a file that is a Sankey a diagram of its bars and bands and counts a row left out; one with no row that reads makes nothing', async () => {
    await written('flows.mmd', 'sankey-beta\nOrchard,Press,120\nOrchard,Market,45\nPress,Press,5\n')
    const answer = await call('create_diagram', { name: 'Flows', id: 'flows', fromFile: { path: 'flows.mmd' } })
    expect(answer.isError, answer.text).toBeFalsy()
    const lines = answer.text.split('\n')
    expect(lines[0]).toBe('Created "flows" ("Flows"): 1 layer, 3 shapes, 2 connectors.')
    expect(lines).toContain('Left out: 1 row that could not be read.')
    await written('none.mmd', 'sankey-beta\nPress,Press,5\n')
    expect(await refusal({ name: 'No', fromFile: { path: 'none.mmd' } })).toMatch(/^“none\.mmd” has nothing drawn on it that .+ can open, so nothing was made\.$/)
  })

  it('Mermaid: makes of a file that is a sequence diagram a diagram with its messages as a story: the answer says how many steps it has and no word of a message, and the diagram holds the steps', async () => {
    await written('rounds.mmd', 'sequenceDiagram\nNurse->>Ward: Zinnia\nWard-->>Nurse: Quince\nNurse->>Store: Yarrow\n')
    const answer = await call('create_diagram', { name: 'Rounds', id: 'rounds', fromFile: { path: 'rounds.mmd' } })
    expect(answer.isError, answer.text).toBeFalsy()
    const lines = answer.text.split('\n')
    expect(lines[0]).toBe('Created "rounds" ("Rounds"): 1 layer, 3 shapes, 3 connectors.')
    expect(lines).toContain('Its 3 steps are a story.')
    for (const word of ['Zinnia', 'Quince', 'Yarrow']) expect(answer.text).not.toContain(word)
    const kept = (await call('get_diagram', { id: 'rounds', format: 'json' })).text
    for (const caption of ['Nurse to Ward: Zinnia', 'Ward to Nurse: Quince', 'Nurse to Store: Yarrow']) expect(kept).toContain(`"say":"${caption}"`)
  })

  it('PlantUML: makes of a file that is a sequence diagram a diagram with its messages as a story: the answer says how many steps it has and no word of a message, and the diagram holds the steps', async () => {
    await written('calls.puml', '@startuml\nparticipant Nurse\nNurse -> Ward: Zinnia\nWard --> Nurse: Quince\nNurse -> Store: Yarrow\n@enduml\n')
    const answer = await call('create_diagram', { name: 'Calls', id: 'calls', fromFile: { path: 'calls.puml' } })
    expect(answer.isError, answer.text).toBeFalsy()
    const lines = answer.text.split('\n')
    expect(lines[0]).toBe('Created "calls" ("Calls"): 1 layer, 3 shapes, 3 connectors.')
    expect(lines).toContain('Its 3 steps are a story.')
    for (const word of ['Zinnia', 'Quince', 'Yarrow']) expect(answer.text).not.toContain(word)
    const kept = (await call('get_diagram', { id: 'calls', format: 'json' })).text
    for (const caption of ['Nurse to Ward: Zinnia', 'Ward to Nurse: Quince', 'Nurse to Store: Yarrow']) expect(kept).toContain(`"say":"${caption}"`)
  })

  it('PlantUML: makes of a file that declares an actor and no participant a diagram with its story, and refuses a class diagram with a line of a sequence in one sentence', async () => {
    await written('wardround.puml', '@startuml\nactor Nurse\nNurse -> Ward: Zinnia\nWard --> Nurse: Quince\n@enduml\n')
    const answer = await call('create_diagram', { name: 'Ward round', id: 'wardround', fromFile: { path: 'wardround.puml' } })
    expect(answer.isError, answer.text).toBeFalsy()
    expect(answer.text.split('\n')).toContain('Its 2 steps are a story.')
    await written('wards.puml', '@startuml\nclass Zinnia\nclass Quince\nZinnia --> Quince\n== Later ==\n@enduml\n')
    expect(await refusal({ name: 'No', fromFile: { path: 'wards.puml' } })).toBe('“wards.puml” holds lines of a sequence diagram among those of another kind of diagram, so nothing was made.')
  })
})

describe('create_diagram with "fromFile": a draw.io file goes the road of "fromDrawio"', () => {
  it('a file of two pages makes a diagram of each, and the answer is the one of "fromDrawio" line for line', async () => {
    await written('two.drawio', pages(page(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('e', 'a', 'b')), page(box('c', 'Gamma', 0, 0))))
    const byFile = await call('create_diagram', { name: 'By file', fromFile: { path: 'two.drawio' } })
    const byDrawio = await call('create_diagram', { name: 'By file', id: 'by-drawio', fromDrawio: { path: 'two.drawio' } })
    expect(byFile.isError, byFile.text).toBeFalsy()
    expect(byFile.text.split('\n').filter((line) => line.startsWith('Created "'))).toHaveLength(2)
    const afterMade = (text: string): string[] => text.split('\n').slice(text.split('\n').indexOf(''))
    expect(afterMade(byFile.text)).toEqual(afterMade(byDrawio.text))
  })

  it('refuses what the reader refuses in the reader\'s sentence, and a text under its ending as no draw.io diagram', async () => {
    await written('empty.drawio', drawn())
    await written('words.dio', 'some words')
    expect(await refusal({ name: 'No', fromFile: { path: 'empty.drawio' } })).toBe(await refusal({ name: 'No', fromDrawio: { path: 'empty.drawio' } }))
    expect(await refusal({ name: 'No', fromFile: { path: 'words.dio' } })).toBe('“words.dio” is not a draw.io diagram, so nothing was made.')
  })
})

describe('create_diagram with "fromFile": what is refused before a file is looked at', () => {
  it('"layers", "ops" and "fromDrawio" beside the key, each in one sentence', async () => {
    await written('plan.drawio', drawn(box('a', 'Alpha', 0, 0)))
    expect(await refusal({ name: 'No', layers: ['One'], fromFile: { path: 'plan.drawio' } })).toBe(FROM_FILE.alone('layers'))
    expect(await refusal({ name: 'No', ops: [], fromFile: { path: 'plan.drawio' } })).toBe(FROM_FILE.alone('ops'))
    expect(FROM_FILE.alone('ops')).toBe('With "fromFile" the diagram is made from the file alone, and "ops" does not go with it: send "name", and "id" where you want one, and change the diagram afterwards with apply_ops.')
    expect(await refusal({ name: 'No', fromFile: { path: 'plan.drawio' }, fromDrawio: { path: 'plan.drawio' } })).toBe('Send either "fromDrawio" or "fromFile", not both.')
  })

  it('a path that ends otherwise, whether a file stands there or not: .xml and .json among them', async () => {
    await written('plan.xml', drawn(box('a', 'Alpha', 0, 0)))
    for (const wanted of ['plan.xml', 'plan.json', '.env', 'notes.txt', '.drawio', '/etc/passwd', 'plan.drawio/']) expect(await refusal({ name: 'No', fromFile: { path: wanted } })).toBe(FROM_FILE.ending())
  })

  it('a Markdown file with a diagram in a fenced block, under either ending: the tool reads no file that ends as any text does, and names no Markdown', async () => {
    for (const wanted of ['README.md', 'plan.markdown']) {
      await written(wanted, markdownSample.bytes)
      expect(await refusal({ name: 'No', fromFile: { path: wanted } })).toBe(FROM_FILE.ending())
    }
    expect(`${FROM_FILE.key}${FROM_FILE.ending()}${FROM_FILE.tool}`).not.toContain('Markdown')
    expect(FROM_FILE.ending()).not.toMatch(/\.md\b|\.markdown/)
  })

  it('a key beside "path", and a path of no characters or of more than 4,000', async () => {
    for (const fromFile of [{ path: 'plan.drawio', page: 1 }, { path: '' }, { path: `${'a'.repeat(4000)}.drawio` }]) {
      const answer = await call('create_diagram', { name: 'No', fromFile })
      expect(answer.isError, answer.text).toBe(true)
    }
  })

  it('nothing at the path, a folder, and a relative path where the workspace is no folder on this computer: the sentences of every file that a tool reads', async () => {
    await mkdir(path.join(dir, 'folder.drawio'), { recursive: true })
    expect(await refusal({ name: 'No', fromFile: { path: 'missing.drawio' } })).toBe(IMPORT_WORDS.noFile('missing.drawio'))
    expect(await refusal({ name: 'No', fromFile: { path: 'folder.drawio' } })).toBe(IMPORT_WORDS.folder('folder.drawio'))
    await expect(fileSource('https://diagrams.example/workspace', 'plan.drawio')).rejects.toThrow(IMPORT_NEEDS_WHOLE_PATH)
  })
})

describe('"fromFile": a format that is read by a reader of the list, and a file that is never read', () => {
  it('makes one diagram and says what was read, what was left out in the reader\'s words, and that the file was not changed', async () => {
    const made = await fileSource(dir, await written('plan.chart', chartOf('box Alpha', 'box Beta', 'three pages', 'leaves out')), dir, OWN)
    expect(made.lines).toEqual([
      'Read page 1 of 3 of “plan.chart”: 2 shapes, 0 connectors. The other 2 pages were not read.',
      'Left out: 2 pictures, now plain boxes.',
      'Left out: 1 row of a table.',
      '“plan.chart” was not changed.',
    ])
    expect(made.pages.map((one) => [one.number, Object.values(one.doc.nodes).map((node) => node.label)])).toEqual([[1, ['Alpha', 'Beta']]])
  })

  it('"asShapes" goes with a draw.io file: it opens a page that is drawn as a Sankey as shapes, and a file of another format is refused in one sentence', async () => {
    const thick = (width: number): string => `strokeWidth=${width};endArrow=none`
    const works = drawn(box('a', 'Quarry', 0, 0), box('b', 'Mill', 240, 0), box('c', 'Yard', 480, 0), box('d', 'Tip', 480, 120), arrow('e1', 'a', 'b', thick(50)), arrow('e2', 'b', 'c', thick(30)), arrow('e3', 'b', 'd', thick(20)))
    const file = await written('works.drawio', works)
    expect((await fileSource(dir, file, dir, OWN)).lines[1]).toBe('Opened page 1 as a Sankey: 3 bands. Its amounts are the widths as drawn, not figures from a table.')
    expect((await fileSource(dir, file, dir, OWN, { asShapes: true })).lines[1]).toBe('Page 1 is drawn as a Sankey: it was opened as shapes and connectors, as asked.')
    const refused = await fileSource(dir, await written('plain.chart', chartOf('box Alpha')), dir, OWN, { asShapes: true }).then(
      () => 'made',
      (error: Error) => error.message,
    )
    expect(refused).toBe('"asShapes" goes with a draw.io file: this file is none.')
    await expect(fileSource(dir, await written('plain.chart', chartOf('box Alpha')), dir, OWN, { asSankey: true })).rejects.toThrow('"asSankey" goes with a draw.io file: this file is none.')
  })

  it('the head wins over the ending: a chart named .drawio is read as a chart, a draw.io file named .chart as a draw.io file', async () => {
    const asChart = await fileSource(dir, await written('really-chart.drawio', chartOf('box Alpha')), dir, OWN)
    expect(asChart.lines[0]).toBe('Read “really-chart.drawio”: 1 page, 1 shape, 0 connectors.')
    expect(chartRead).toHaveBeenCalledTimes(1)
    const asDrawio = await fileSource(dir, await written('really-drawio.chart', drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0))), dir, OWN)
    expect(asDrawio.lines[0]).toBe('Read “really-drawio.chart”: 1 page, 2 shapes, 0 connectors.')
    expect(chartRead).toHaveBeenCalledTimes(1)
  })

  it.each(Object.keys(CHART_REFUSALS))('a file that the reader refuses (%s) is said in one sentence that ends "so nothing was made"', async (word) => {
    const refused = await refusedBy(`refused-${word}.chart`, chartOf(`refuse ${word}`))
    expect(refused).toMatch(/^“refused-\w+\.chart” .+, so nothing was made(: .+)?\.$/)
    expect(refused).not.toContain('\n')
  })

  it('a file that is told and never read says its sentence, and a file that nothing tells that it is none of its format; neither is handed to a reader', async () => {
    expect(await refusedBy('plan.cht', 'anything')).toBe('“plan.cht” is a chart of the old kind, which is not read, so nothing was made: save it as a .chart file and open that.')
    expect(await refusedBy('empty.chart', '')).toBe('“empty.chart” is not a Chart diagram, so nothing was made.')
    expect(await refusedBy('diagram.drawio', '{"layers":[]}')).toBe('“diagram.drawio” is not a draw.io diagram, so nothing was made.')
    expect(chartRead).not.toHaveBeenCalled()
  })
})

describe('"fromFile": a file that means harm, in figures', () => {
  it('a file one byte over the bound of its format is refused before its reader is asked, and at the bound it is read', async () => {
    const atBound = chartOf('box Alpha').padEnd(CHART_BYTES, ' ')
    expect(await refusedBy('at-bound.chart', atBound)).toBe('made')
    chartRead.mockClear()
    expect(await refusedBy('over.chart', `${atBound} `)).toBe('“over.chart” is too large to open as a diagram (over 0.002 MB), so nothing was made.')
    expect(chartRead).not.toHaveBeenCalled()
  })

  it('a file over the largest bound of the list is refused by its size alone, through the tool: 32 MB and a byte of nothing', async () => {
    const file = await written('huge.drawio', '')
    await truncate(file, FORMATS[0].fileBytes + 1)
    expect(await refusal({ name: 'No', fromFile: { path: 'huge.drawio' } })).toBe('“huge.drawio” is too large to open as a diagram (over 32 MB), so nothing was made.')
  })

  it('a file that grows after its size was asked is read no further than the bound of its format, and refused', async () => {
    const file = await written('grows.chart', chartOf('box Alpha'))
    const lists: Lists = {
      neverRead: [],
      // The row is asked for its head after the size was asked and before the file is read: the file grows there.
      formats: [{ ...chart, head: (text) => text.startsWith('chart\n') && grownNow(file) }],
    }
    const grown = await fileSource(dir, file, dir, lists).then(
      () => 'made',
      (error: Error) => error.message,
    )
    expect(grown).toBe('“grows.chart” is too large to open as a diagram (over 0.002 MB), so nothing was made.')
    expect(chartRead).not.toHaveBeenCalled()
  })

  it('a path that climbs out of the workspace is read where it leads only if it ends as the list says; a link is read where it leads', async () => {
    await written('inside/plan.drawio', drawn(box('a', 'Alpha', 0, 0)))
    await symlink(path.join(dir, 'inside/plan.drawio'), path.join(dir, 'link.drawio'))
    expect((await fileSource(dir, 'inside/../link.drawio', dir)).lines[0]).toBe('Read “link.drawio”: 1 page, 1 shape, 0 connectors.')
    await expect(fileSource(dir, '../../../../etc/hostname', dir)).rejects.toThrow(FROM_FILE.ending())
  })

  it('a name of a megabyte is said in a sentence of a few hundred characters', async () => {
    const refused = await fileSource(dir, `${'a'.repeat(1024 * 1024)}.drawio`, dir).then(
      () => 'made',
      (error: Error) => error.message,
    )
    expect(refused.length).toBeLessThan(1000)
  })
})

/** Makes a file larger than a chart may be, at once, and says yes: the door that asked reads the file afterwards. */
function grownNow(file: string): boolean {
  writeFileSync(file, ' '.repeat(CHART_BYTES + 64), { flag: 'a' })
  return true
}
