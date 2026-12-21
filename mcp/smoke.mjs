#!/usr/bin/env node
// End-to-end check of the Superglass MCP server, as an MCP client would use it (`npm run test:mcp`).
//
// Spawns `superglass mcp` on a throwaway workspace, performs the MCP handshake with the SDK's own client over
// stdio, lists the tools, then goes through a whole drawing session: catalogue, create, add shapes, connect,
// lay out, apply operations (one batch that works and one that must be refused), read it back, take
// screenshots, export, resources, prompts, delete. Every answer is checked.
//
//   node mcp/smoke.mjs            needs `npm run build` (the bundle, and the web app for the screenshots)
//   node mcp/smoke.mjs --keep     keep the workspace folder afterwards
//
// The pictures are saved next to the workspace so a person (or an agent) can look at them. Exits 1 when any
// check fails. The screenshot step is skipped, loudly, where the web app is not built or Chromium is missing.
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { variableValue } from '../src/api/variables.mjs'
import { isHealthName } from '../src/api/wire.mjs'
import { TECH } from '../src/name.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const named = variableValue(process.env, 'SMOKE_BUNDLE')
// The built command line. SUPERGLASS_SMOKE_BUNDLE names another build of it (a cli.js made with
// `vite build --config server/vite.config.ts --outDir <folder>`), to try a change without rebuilding dist-server/.
const bundle = named ? path.resolve(named) : null
const bin = bundle ?? path.join(root, 'cli', 'bin.js')
const keep = process.argv.includes('--keep')

const TOOLS = [
  'list_diagrams',
  'create_diagram',
  'get_diagram',
  'get_catalogue',
  'apply_ops',
  'add_shapes',
  'connect_shapes',
  'layout_diagram',
  'export_diagram',
  'screenshot_diagram',
  'delete_diagram',
  'open_in_browser',
  'get_factory',
  'set_scenario',
  'remove_scenario',
  'run_scenario',
  'show_scenario',
]

let passed = 0
const failures = []
const skipped = []

function check(what, ok, detail = '') {
  if (ok) {
    passed++
    console.log(`  ok    ${what}`)
  } else {
    failures.push(what)
    console.log(`  FAIL  ${what}${detail ? `\n        ${String(detail).split('\n').join('\n        ')}` : ''}`)
  }
}

/** All the text of a tool answer, joined. */
function textOf(result) {
  return (result.content ?? [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
}

async function main() {
  if (!existsSync(bundle ?? path.join(root, 'dist-server', 'cli.js'))) {
    console.error('The command has not been built: run "npm run build" (or "npm run build:server") first.')
    process.exit(1)
  }
  const workspace = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-smoke-'))
  const pictures = path.join(workspace, 'pictures')
  await mkdir(pictures, { recursive: true })
  console.log(`Superglass MCP smoke test\n  workspace ${workspace}\n`)

  const transport = new StdioClientTransport({
    command: process.execPath,
    // Its own workspace and a free port: the test never touches a server someone has running.
    args: [bin, 'mcp', '--dir', workspace, '--port', '0'],
    env: { ...getDefaultEnvironment(), SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_NO_UPDATE_CHECK: '1' },
    stderr: 'pipe',
  })
  let serverLog = ''
  transport.stderr?.on('data', (chunk) => {
    serverLog += chunk.toString()
  })
  const client = new Client({ name: 'arch3d-smoke', version: '1.0.0' })
  const call = (name, args = {}) => client.callTool({ name, arguments: args }, undefined, { timeout: 180_000 })

  try {
    console.log('Handshake')
    await client.connect(transport)
    const info = client.getServerVersion()
    check(`the server introduces itself as ${TECH.mcpKey.written}`, info?.name === TECH.mcpKey.written, JSON.stringify(info))
    check('it sends instructions for the model', (client.getInstructions() ?? '').includes('create_diagram'))

    console.log('Tools')
    const { tools } = await client.listTools()
    const names = tools.map((tool) => tool.name)
    check(`all ${TOOLS.length} tools are listed`, TOOLS.every((name) => names.includes(name)), `listed: ${names.join(', ')}`)
    check('every tool has a description and an object schema', tools.every((tool) => (tool.description ?? '').length > 40 && tool.inputSchema?.type === 'object'))
    const applyTool = tools.find((tool) => tool.name === 'apply_ops')
    check('apply_ops describes the operation vocabulary', /addShape/.test(applyTool?.description ?? '') && /linkSubDiagram/.test(applyTool?.description ?? ''))
    check('apply_ops lists the operation names in its schema', JSON.stringify(applyTool?.inputSchema ?? {}).includes('"createSubDiagram"'))

    console.log('Catalogue')
    const overview = await call('get_catalogue')
    check('the overview names kinds, concepts and colours', /roundedBox/.test(textOf(overview)) && /claude-code/.test(textOf(overview)) && /violet/.test(textOf(overview)))
    const search = await call('get_catalogue', { search: 'vector store' })
    check('a search finds the concept that fits', /rag-db/.test(textOf(search)), textOf(search))

    console.log('Drawing')
    const empty = await call('list_diagrams')
    check('the workspace starts empty', /no diagrams yet/i.test(textOf(empty)), textOf(empty))
    const created = await call('create_diagram', { name: 'Smoke test', layers: ['Clients', 'Services', 'Data'] })
    check('create_diagram returns the id and the address', /"smoke-test"/.test(textOf(created)) && /\?doc=smoke-test/.test(textOf(created)), textOf(created))

    const shapes = await call('add_shapes', {
      id: 'smoke-test',
      shapes: [
        { concept: 'user', label: 'Shopper', layer: 'Clients' },
        { concept: 'client', label: 'Web shop', layer: 'Clients' },
        { concept: 'gateway', label: 'API gateway', layer: 'Services' },
        { concept: 'service', label: 'Orders', layer: 'Services' },
        { concept: 'queue', label: 'Order events', layer: 'Services' },
        { concept: 'database', label: 'Orders DB' },
      ],
    })
    check('add_shapes returns an id for each shape', !shapes.isError && ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].every((id) => textOf(shapes).includes(`shape ${id}`)), textOf(shapes))

    const connected = await call('connect_shapes', {
      id: 'Smoke test',
      connections: [
        { from: 'Shopper', to: 'Web shop' },
        { from: 'Web shop', to: 'API gateway', label: 'HTTPS' },
        { from: 'API gateway', to: 'Orders', label: 'place order' },
        { from: 'Orders', to: 'Order events', label: 'publish', style: { dash: 'dashed' } },
        { from: 'n4', to: 'Orders DB', label: 'SQL' },
      ],
      layout: true,
    })
    check('connect_shapes takes labels, ids and the diagram by name, and lays out', !connected.isError && /connector e5/.test(textOf(connected)) && /arranged 3 layers/.test(textOf(connected)), textOf(connected))

    const applied = await call('apply_ops', {
      id: 'smoke-test',
      ops: [
        { op: 'updateShape', shape: 'Orders', style: { fill: 'violet' } },
        { op: 'addShape', concept: 'cache', label: 'Sessions', layer: 'Data' },
        { op: 'connect', from: 'API gateway', to: 'Sessions', style: { dash: 'dashed' } },
        { op: 'layout' },
        { op: 'saveView', name: 'Overview', look: 'iso' },
      ],
    })
    check('apply_ops reports new ids and the revision', !applied.isError && /shape n7/.test(textOf(applied)) && /saved view v1/.test(textOf(applied)) && /revision \d+/.test(textOf(applied)), textOf(applied))

    const refused = await call('apply_ops', { id: 'smoke-test', ops: [{ op: 'connect', from: 'Orders', to: 'Paymnts' }] })
    check('a batch that cannot be applied is refused with a message that helps', refused.isError === true && /Paymnts/.test(textOf(refused)) && /Shapes there/.test(textOf(refused)), textOf(refused))
    const unknown = await call('get_diagram', { id: 'no-such-diagram' })
    check('a diagram that does not exist is an error, not a crash', unknown.isError === true && /no-such-diagram/.test(textOf(unknown)), textOf(unknown))

    console.log('Reading')
    const outline = textOf(await call('get_diagram', { id: 'smoke-test' }))
    const order = ['Layer "Clients"', 'Layer "Services"', 'Layer "Data"'].map((layer) => outline.indexOf(layer))
    check('the outline lists the layers from the top down', order.every((at) => at >= 0) && order[0] < order[1] && order[1] < order[2], outline)
    check('the outline has the shapes, the connectors and the saved view', /n4 "Orders" \[service, \w+\]/.test(outline) && /-> n6 "Orders DB" on "Data" \(e5 "SQL"\)/.test(outline) && /Saved views: "Overview"/.test(outline), outline)
    check('a shape with no layer went to the ground layer, the bottom one', /Layer "Data" \(l1\) ground, 2 shapes/.test(outline), outline)
    const json = await call('get_diagram', { id: 'smoke-test', format: 'json' })
    const document = JSON.parse(json.content.at(-1).text)
    check('the document comes back as JSON on request', document.format === TECH.fileMark.written && Object.keys(document.nodes).length === 7)
    const listed = textOf(await call('list_diagrams'))
    check('list_diagrams shows it with its counts', /smoke-test: "Smoke test", 3 layers, 7 shapes, 6 connectors/.test(listed), listed)

    console.log('Looking')
    for (const view of ['3d', '2d']) {
      const shot = await call('screenshot_diagram', { id: 'smoke-test', view })
      if (shot.isError && /has not been built|headless Chromium/.test(textOf(shot))) {
        skipped.push(`screenshot (${view}): ${textOf(shot)}`)
        console.log(`  SKIP  screenshot_diagram ${view}: ${textOf(shot)}`)
        continue
      }
      const image = (shot.content ?? []).find((block) => block.type === 'image')
      const bytes = image ? Buffer.from(image.data, 'base64') : Buffer.alloc(0)
      const isPng = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      const size = isPng ? `${bytes.readUInt32BE(16)} x ${bytes.readUInt32BE(20)}` : 'not a PNG'
      check(`screenshot_diagram ${view} returns a 1600 x 1000 PNG image block`, !shot.isError && image?.mimeType === 'image/png' && size === '1600 x 1000' && bytes.length > 10_000, `${size}, ${bytes.length} bytes; ${textOf(shot)}`)
      if (isPng) {
        const file = path.join(pictures, `smoke-test-${view}.png`)
        await writeFile(file, bytes)
        console.log(`        saved ${file}`)
      }
    }

    console.log('Exporting')
    const svg = await call('export_diagram', { id: 'smoke-test', format: 'svg', options: { embedFont: false } })
    const svgPath = /Wrote (.+\.svg) \(/.exec(textOf(svg))?.[1]
    check('export_diagram writes the file into the exports folder of the workspace', !svg.isError && svgPath === path.join(workspace, 'exports', 'smoke-test.svg') && existsSync(svgPath), textOf(svg))
    check('a small SVG is returned as text too, and matches the file', svgPath !== undefined && svg.content.length === 2 && svg.content[1].text.startsWith('<svg') && svg.content[1].text === (await readFile(svgPath, 'utf8')))
    const deck = await call('export_diagram', { id: 'smoke-test', format: 'pptx', path: 'decks/smoke' })
    const deckPath = path.join(workspace, 'decks', 'smoke.pptx')
    check('a path is taken from the workspace and given the right extension', !deck.isError && textOf(deck).includes(deckPath) && existsSync(deckPath), textOf(deck))
    check('the deck is a zip file (pptx)', existsSync(deckPath) && (await readFile(deckPath)).subarray(0, 2).toString() === 'PK')

    console.log('Factories and scenarios')
    const lineOps = JSON.parse(await readFile(path.join(root, 'skills', TECH.skill.written, 'examples', 'ticket-line.ops.json'), 'utf8'))
    const story = JSON.parse(await readFile(path.join(root, 'skills', TECH.skill.written, 'examples', 'ticket-line.scenario.json'), 'utf8'))
    const line = await call('create_diagram', { name: 'Ticket line', ops: lineOps })
    check('create_diagram takes "factory" on shapes and connectors', !line.isError && /"ticket-line"/.test(textOf(line)), textOf(line))
    const factory = textOf(await call('get_factory', { id: 'ticket-line' }))
    check('get_factory says how the diagram will run: the parts with their numbers', /n2 "Coding agent" \[claude-code\]: an agent · 2 at once, 10 min/.test(factory), factory)
    check('get_factory gives the connectors that are not plain hand-offs their role and what they ask for', /e4 "red": n3 "CI" -> n2 "Coding agent": hand-off, on failed/.test(factory), factory)
    check('get_factory says what is left to fix, numbered, each with its fixes by name', /To fix \([^)]+\):\n {2}1\. [^\n]+\n {5}Fixes: "/.test(factory), factory)
    const scenario = await call('set_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', ...story })
    check('set_scenario answers with the scenario, its steps numbered', !scenario.isError && /Made scenario s1/.test(textOf(scenario)) && /3\. n3 "CI" -> n2 "Coding agent" \(e4\): CI is red/.test(textOf(scenario)), textOf(scenario))
    const wrongHop = await call('set_scenario', { id: 'ticket-line', scenario: 'Wrong', steps: ['Ticket -> CI'] })
    check('a step on a connector that is not there is refused, with what is there', wrongHop.isError === true && /no connector goes from "Ticket" \(n1\) to "CI" \(n3\)/.test(textOf(wrongHop)) && /Connectors that leave/.test(textOf(wrongHop)), textOf(wrongHop))
    const jump = await call('set_scenario', { id: 'ticket-line', scenario: 'Jump', steps: ['Ticket -> Coding agent', 'approved'] })
    check('a step that cannot happen is accepted and reported in words', !jump.isError && /Cannot happen on the drawing as it is:\n\s+- Step 2 /.test(textOf(jump)), textOf(jump))
    const withScenarios = textOf(await call('get_diagram', { id: 'ticket-line' }))
    check('get_diagram lists the scenarios in its outline', /Scenarios:\n {2}"Ticket to merged pull request" \(s1\): one piece of work, 1 expectation\n {4}1\. n1 "Ticket" -> n2 "Coding agent" \(e1\)/.test(withScenarios), withScenarios)
    const removed = await call('remove_scenario', { id: 'ticket-line', scenario: 'Jump' })
    check('remove_scenario removes one by name', !removed.isError && /removed scenario s2/.test(textOf(removed)), textOf(removed))
    const ran = textOf(await call('run_scenario', { id: 'ticket-line' }))
    check('run_scenario works the first scenario out: the headline the strip shows first, and that it is simulated last', /^Done in 1\.2 h, \$1\.80\n/.test(ran) && /\nSimulated in Superglass, run 1\.[^\n]*\n\(id "ticket-line"\)$/.test(ran), ran)
    const day = await call('run_scenario', { id: 'ticket-line', scenario: 'A working day', keep: 'baseline', trace: 'first' })
    check('run_scenario runs a stream, traces the lead ("first" is still read) and keeps the run', !day.isError && /^\d+ of \d+ done/.test(textOf(day)) && /Kept as "baseline"/.test(textOf(day)), textOf(day))
    const compared = textOf(await call('run_scenario', { id: 'ticket-line', scenario: 'A working day', seed: 7, compare: 'baseline' }))
    check('a later run is compared with the kept one', /Compared with the kept run "baseline"/.test(compared), compared)

    const busy = await call('set_scenario', { id: 'ticket-line', scenario: 'A busy day', load: 'stream', clock: { lasts: 28800 }, whatIfs: [{ name: 'Two reviewers', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }] })
    check('set_scenario takes what-ifs', !busy.isError && /Two reviewers/.test(textOf(busy)), textOf(busy))
    const lead = textOf(await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', part: 'lead' }))
    const load = textOf(await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', part: 'load' }))
    check('run_scenario runs the lead alone or the load, and the two say different things', /^(Done|Failed|Dropped|Still) /.test(lead) && /^\d+ of \d+ done/.test(load), `${lead}\n---\n${load}`)
    const tried = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', part: 'load', whatIf: 'Two reviewers', compare: 'noWhatIf', trace: 'slowest' })
    check('run_scenario runs a what-if, named before the headline, beside the run without it', !tried.isError && /^What if: Two reviewers · \d+ of \d+ done/.test(textOf(tried)), textOf(tried))
    const noWhatIf = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', whatIf: 'Three reviewers' })
    check('a what-if that is not there is refused, with the names that are', noWhatIf.isError === true && /"Two reviewers"/.test(textOf(noWhatIf)), textOf(noWhatIf))
    const asText = await call('export_diagram', { id: 'ticket-line', format: 'md', what: 'factory' })
    const factoryNow = textOf(await call('get_factory', { id: 'ticket-line' })).replace(/\n\(id "ticket-line"\)$/, '')
    const fence = '`'.repeat(3)
    check('export_diagram writes the factory as text, in Node, and returns what get_factory says in one fenced block of plain text', !asText.isError && /ticket-line-factory\.md \(md, .*rendered in Node\)/.test(textOf(asText)) && asText.content[1]?.text.trimEnd() === `${fence}text\n${factoryNow}\n${fence}`, textOf(asText))
    const results = await call('export_diagram', { id: 'ticket-line', format: 'md', what: 'results', options: { scenario: 'A busy day', whatIf: 'Two reviewers' } })
    check('export_diagram writes the results of a run with a what-if as Markdown', !results.isError && /ticket-line-results\.md/.test(textOf(results)), textOf(results))
    const notMd = await call('export_diagram', { id: 'ticket-line', format: 'md' })
    check('Markdown of the diagram itself is refused, with what Markdown is of', notMd.isError === true && /one of story, results, trace, factory, bottleneck or document/.test(textOf(notMd)), textOf(notMd))

    const shown = await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', view: 'story', play: true })
    check('show_scenario says whether anyone saw it', !shown.isError && /Showing the scenario "Ticket to merged pull request" in the Story view, playing\./.test(textOf(shown)) && /Nobody has this diagram open/.test(textOf(shown)), textOf(shown))
    const pointed = await call('show_scenario', { id: 'ticket-line', scenario: 'A busy day', view: 'observe', part: 'load', whatIf: 'Two reviewers', lens: 'people', work: 'slowest', pick: 'Reviewer' })
    check('show_scenario takes a part, a what-if, a lens, a piece of work and a shape', !pointed.isError && /Showing the scenario "A busy day" in the Observe view, its load, with the what-if "Two reviewers", lens people, asked to follow the slowest piece of work, pointing at "Reviewer"\./.test(textOf(pointed)), textOf(pointed))
    const pastStep = await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', beat: 7 })
    check('show_scenario refuses a step that is not there, in its own numbering', pastStep.isError === true && /"beat" 7 is not a step of "Ticket to merged pull request": its run has 6 steps, and "beat" numbers them from 1 to 6\./.test(textOf(pastStep)), textOf(pastStep))
    const pastHops = await call('show_scenario', { id: 'ticket-line', scenario: 'A busy day', view: 'observe', part: 'load', work: 2, beat: 99 })
    check('show_scenario counts the steps on the piece of work that is followed', pastHops.isError === true && /"beat" 99 is not a step of "A busy day": ".+" is followed, and the steps are then its own hops: \d+ of them, and "beat" numbers them from 1 to \d+\./.test(textOf(pastHops)), textOf(pastHops))
    const noWork = await call('show_scenario', { id: 'ticket-line', scenario: 'A busy day', view: 'observe', part: 'load', work: 100000 })
    check('show_scenario refuses a piece of work the run does not have, with how they are numbered', noWork.isError === true && /^"work" 100000 names no piece of work of this run to follow\. There is no piece of work number 100000 in this run: they are numbered 1 to \d+/.test(textOf(noWork)), textOf(noWork))
    // The SDK answers a validation error as a tool error, or throws it: the sentence is the same.
    const noWord = await call('run_scenario', { id: 'ticket-line', trace: 'quickest' }).catch((error) => ({ isError: true, content: [{ type: 'text', text: String(error?.message ?? error) }] }))
    check('a "trace" that is not one is refused with what is accepted', noWord.isError === true && /Expected "lead", "slowest", "costliest", "failed" or the number of a piece of work \(1 is the first that entered\), not "quickest" at trace/.test(textOf(noWord)), textOf(noWord))
    const step = await call('screenshot_diagram', { id: 'ticket-line', view: '2d', scenario: 'Ticket to merged pull request', beat: 3, part: 'lead', lens: 'by' })
    // An app built before the part and the lens were there says so, in a sentence: that is a build to make again, not a failure of this server.
    if (step.isError && /has not been built|headless Chromium|no AI factory interface|This build of the web app cannot/.test(textOf(step))) {
      skipped.push(`screenshot of a scenario: ${textOf(step)}`)
      console.log(`  SKIP  screenshot_diagram with a scenario: ${textOf(step)}`)
    } else {
      const picture = (step.content ?? []).find((block) => block.type === 'image')
      check('screenshot_diagram shows the work of a scenario at a step', !step.isError && picture?.mimeType === 'image/png' && /with the work of "Ticket to merged pull request" at step 3 \(its lead, lens by\)/.test(textOf(step)), textOf(step))
      if (picture) await writeFile(path.join(pictures, 'ticket-line-step-3.png'), Buffer.from(picture.data, 'base64'))
    }
    await call('delete_diagram', { id: 'ticket-line' })

    console.log('Resources and prompts')
    const { resources } = await client.listResources()
    check('each diagram is a resource', resources.some((resource) => resource.uri === 'superglass://diagram/smoke-test'), JSON.stringify(resources))
    const read = await client.readResource({ uri: 'superglass://diagram/smoke-test' })
    check('reading it gives the outline', read.contents[0]?.text === outline.replace(/\n\(id "smoke-test", revision \d+\)$/, ''), read.contents[0]?.text)
    const { prompts } = await client.listPrompts()
    check('the prompts are listed', ['draw_architecture', 'review_diagram'].every((name) => prompts.some((prompt) => prompt.name === name)))
    const prompt = await client.getPrompt({ name: 'draw_architecture', arguments: { description: 'A shop with a queue' } })
    check('draw_architecture turns a description into a plan', /A shop with a queue/.test(prompt.messages[0]?.content?.text ?? '') && /screenshot_diagram/.test(prompt.messages[0]?.content?.text ?? ''))

    console.log('Opening and deleting')
    const opened = await call('open_in_browser', { id: 'smoke-test', launch: false })
    check('open_in_browser returns the address of the app', /^http:\/\/127\.0\.0\.1:\d+\/\?doc=smoke-test$/m.test(textOf(opened)), textOf(opened))
    const address = /^(http:\/\/127\.0\.0\.1:\d+)\//m.exec(textOf(opened))?.[1]
    const health = address ? await fetch(`${address}/api/health`).then((response) => response.json()) : null
    check('the server it started is a real Superglass server on this workspace', isHealthName(health?.name) && path.basename(health.workspace) === path.basename(workspace), JSON.stringify(health))
    const deleted = await call('delete_diagram', { id: 'smoke-test' })
    check('delete_diagram removes it', !deleted.isError && /no diagrams yet/i.test(textOf(await call('list_diagrams'))), textOf(deleted))
    check('its file is gone from the workspace', !existsSync(path.join(workspace, 'smoke-test.superglass.json')))
  } catch (error) {
    failures.push('the session ran to the end')
    console.log(`  FAIL  the session stopped: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
  } finally {
    await client.close().catch(() => undefined)
  }

  console.log(`\n${passed} passed, ${failures.length} failed${skipped.length ? `, ${skipped.length} skipped` : ''}`)
  if (failures.length > 0 && serverLog.trim()) console.log(`\nWhat the server wrote to standard error:\n${serverLog.trim()}`)
  if (keep || failures.length > 0) console.log(`The workspace was kept: ${workspace}`)
  else if (existsSync(path.join(pictures, 'smoke-test-3d.png'))) {
    // The pictures are worth a look; everything else goes.
    const kept = path.join(tmpdir(), 'arch3d-mcp-smoke-pictures')
    await rm(kept, { recursive: true, force: true })
    await mkdir(kept, { recursive: true })
    for (const view of ['3d', '2d']) {
      const from = path.join(pictures, `smoke-test-${view}.png`)
      if (existsSync(from)) await writeFile(path.join(kept, `smoke-test-${view}.png`), await readFile(from))
    }
    await rm(workspace, { recursive: true, force: true })
    console.log(`The screenshots are in ${kept}`)
  } else {
    await rm(workspace, { recursive: true, force: true })
  }
  process.exit(failures.length > 0 ? 1 : 0)
}

await main()
