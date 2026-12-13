#!/usr/bin/env node
// The built Node side, as a process that outlives a build of its own folder.
//
//   node mcp/built.mjs [folder]     the folder defaults to dist-server/ (needs `npm run build:server`)
//
// `npm run build` empties dist-server/ and writes its parts under new names while the app and an agent's session
// may still be running from it. So: (1) no file of the folder is missing, and none is asked for late (read from
// the files); (2) a copy of the folder is started as an MCP server, every part the build names with a hash is
// renamed under it, and what loaded late before is asked for. Exits 1 when a check fails.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { variableNames, variableValue } from '../src/api/variables.mjs'
import { builtImports } from './builtFiles.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const built = path.resolve(process.argv[2] ?? path.join(root, 'dist-server'))
/** A part the build names itself: `app-DSQWV_QX.js`. An entry keeps its own name (`server.js`, `mcp.js`). */
const HASHED = /-[\w-]{8}\.js$/
/** An AWS picture of each set that is not the first: its text is in the part of that name. */
const LATE_PICTURES = { rest: 'aws-app-runner', resources: 'aws-res-api-gateway-endpoint' }

let failed = 0
function check(what, ok, said = '') {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || !said ? '' : `: ${said}`}`)
}
const textOf = (result) => (result.content ?? []).map((block) => block.text ?? '').join('\n')

function readFiles() {
  const { imports, missing, late } = builtImports(built)
  check(`every one of the ${imports.length} relative imports of ${path.basename(built)} is a file of it`, missing.length === 0, missing.join(', '))
  check(`no file of ${path.basename(built)} loads a file of its own late`, late.length === 0, `${late.length}, the first: ${late.slice(0, 3).join(', ')}`)
}

/** An exported SVG shows a picture's sign: a picture whose part did not come is its square alone, which has no path. */
function showsSign(file) {
  return existsSync(file) && readFileSync(file, 'utf8').includes('<path')
}

/** What a build does to the folder under a running process: every part it names is gone under that name. */
function buildAnew(folder) {
  for (const name of readdirSync(folder)) if (HASHED.test(name)) renameSync(path.join(folder, name), path.join(folder, `${name}.gone`))
}

async function askAfterBuild(scratch) {
  const copy = path.join(scratch, 'dist-server')
  const workspace = path.join(scratch, 'diagrams')
  cpSync(built, copy, { recursive: true })
  const named = variableValue(process.env, 'AGENT_CONFIG')
  // The caller's own agent config goes with it, so that the server this starts offers the agents the caller allows,
  // under every name of its variable: a build of any day reads one of them.
  const agents = named ? Object.fromEntries(variableNames('AGENT_CONFIG').map((name) => [name, named])) : {}
  const client = new Client({ name: 'arch3d-built', version: '1.0.0' })
  const call = (name, args) => client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 })
  const answers = async (what, name, args) => {
    const got = await call(name, args)
    check(`${what} answers after the folder was built anew`, !got.isError, textOf(got))
  }
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [path.join(copy, 'mcp.js'), '--dir', workspace, '--port', '0'],
        env: { ...getDefaultEnvironment(), ...agents, SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_NO_UPDATE_CHECK: '1' },
        stderr: 'ignore',
      }),
    )
    await client.listTools()
    buildAnew(copy)
    for (const kind of ['icons', 'view', 'rule']) await answers(`get_extensions { "kind": "${kind}" }`, 'get_extensions', { kind })
    await call('create_diagram', { name: 'Built', ops: [{ op: 'addShape', label: 'A' }] })
    for (const format of ['svg', 'pptx']) await answers(`export_diagram ${format}`, 'export_diagram', { id: 'built', format })
    for (const [part, concept] of Object.entries(LATE_PICTURES)) {
      const what = `export_diagram svg of a drawing with an AWS picture of the part "${part}"`
      await call('create_diagram', { name: `Built ${part}`, ops: [{ op: 'addShape', concept }] })
      await answers(what, 'export_diagram', { id: `built-${part}`, format: 'svg' })
      // An export answers all the same when a picture's part did not come: it draws the square without its sign.
      check(`${what} shows the picture's sign`, showsSign(path.join(workspace, 'exports', `built-${part}.svg`)))
    }
  } finally {
    await client.close()
  }
}

if (!existsSync(path.join(built, 'mcp.js'))) {
  console.error(`${built} holds no built Node side: run "npm run build:server" first, or name a folder that does.`)
  process.exit(1)
}
readFiles()
// Under the repository, so that the copy finds the packages its imports name (node_modules) as the folder does.
mkdirSync(path.join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(path.join(root, 'tmp', 'built-'))
// On every way out, a closed pipe and a thrown error included: the copy goes (the MCP process ends with this one).
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }))
await askAfterBuild(scratch)
process.exit(failed ? 1 : 0)
