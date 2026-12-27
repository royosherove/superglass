#!/usr/bin/env node
// Runs the tests that read the source files of the whole repository as text (which folder may import which,
// who may read a key of the file, where a word may stand, what is loaded with a file), those that hold a
// file made from other files (the page of a pack, a kept list, the examples as they were) and those that hold
// a text that grows with every new operation or shape under a bound (the list of the operations, the guide
// handed with a file). No import leads from a new file to such a test, so `npm test -- src/<path>` passes it by.
//
//   npm run guards               runs the unit tests among them
//   npm run guards -- --server   runs those of cli, server and mcp instead, with the configuration of their tests
//   npm run guards -- --list     prints the paths of both and runs nothing
//
// Anything else after `--` goes to vitest (`npm run guards -- --maxWorkers=4`).
//
// A test is one of them where its text names a walker of WALKERS. A test that reads the tree, holds a made
// file or bounds a growing text another way is not found: add its walker there.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The two runs of tests: what each is called, its folders, and what its run hands to vitest. */
const RUNS = {
  unit: { says: 'unit tests', folders: ['src'], args: [] },
  server: { says: 'tests of cli, server and mcp', folders: ['cli', 'server', 'mcp'], args: ['--config', 'server/vitest.config.ts'] },
}

/** How a test reads the tree, holds a made file or bounds a growing text: in plain words, and the pattern that finds it in the text of a test. */
const WALKERS = [
  { says: 'the list of the source files of a folder', pattern: /\bsourcesOf\b/ },
  { says: 'everything that is loaded with a file', pattern: /\bloadedWith\b/ },
  { says: 'the list of the files that git tracks', pattern: /\bls-files\b/ },
  {
    says: 'a top folder read from the root',
    pattern: /\breaddirSync\(\s*(?:'(?:src|cli|server|mcp|e2e)'|`\$\{ROOT\}|(?:path\.)?(?:join|resolve)\(\s*(?:ROOT|root|SRC)\b|(?:ROOT|SRC|HOST)\b)/,
  },
  { says: 'a file made from other files, held to what makes it', pattern: /\btoMatchFileSnapshot\b/ },
  { says: 'a text that every new operation or shape makes longer, held under a bound', pattern: /\bGROWS_WITH\b/ },
]

/**
 * The tests that every new command enters a table of. They walk the commands, not the files, so no walker
 * finds them: the tests of their folder run them.
 */
export const NOT_FOUND_HERE = {
  folder: 'src/commands',
  files: ['src/commands/defs/reasons.test.ts', 'src/commands/agentWays.test.ts'],
}

/** Whether the text of a test names a walker of the tree. */
function walksTheTree(text) {
  return WALKERS.some((walker) => walker.pattern.test(text))
}

function testsUnder(root, folders) {
  return folders
    .flatMap((folder) => readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' }).map((name) => `${folder}/${name.replaceAll('\\', '/')}`))
    .filter((file) => /\.test\.tsx?$/.test(file))
    .sort()
}

/** Every test file of a checkout (this one, where no folder is named), by its run, as paths from the root. */
export function testFiles(root = ROOT) {
  return { unit: testsUnder(root, RUNS.unit.folders), server: testsUnder(root, RUNS.server.folders) }
}

/** Those of them that read the whole tree, hold a file made from it or hold a growing text under a bound. */
export function guardRows(root = ROOT) {
  const reads = (file) => walksTheTree(readFileSync(join(root, file), 'utf8'))
  const all = testFiles(root)
  return { unit: all.unit.filter(reads), server: all.server.filter(reads) }
}

const NOT_FOUND_SAID = `Not found by this command: the tables that every new command enters (${NOT_FOUND_HERE.files.join(', ')}). A change that adds a command also runs: npm test -- ${NOT_FOUND_HERE.folder}`

/** Starts vitest with the files of one run; the exit code of vitest. */
function run(which, files, passedOn) {
  // Vitest runs every test when it is handed no file.
  if (files.length === 0) return 0
  const done = spawnSync(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', ...RUNS[which].args, ...files, ...passedOn], { cwd: ROOT, stdio: 'inherit' })
  return done.status ?? 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const asked = process.argv.slice(2)
  const found = guardRows()
  if (asked.includes('--list')) {
    console.log([`The ${RUNS.unit.says} (npm run guards):`, ...found.unit, '', `The ${RUNS.server.says} (npm run guards -- --server):`, ...found.server, '', NOT_FOUND_SAID].join('\n'))
  } else {
    const which = asked.includes('--server') ? 'server' : 'unit'
    const other = which === 'server' ? 'unit' : 'server'
    console.log(`${found[which].length} files of ${RUNS[which].says} read the whole tree, hold a file made from it or hold a growing text under a bound.`)
    const status = run(which, found[which], asked.filter((word) => word !== '--server'))
    console.log(`Not run: the ${found[other].length} files of ${RUNS[other].says} that do (npm run guards${other === 'server' ? ' -- --server' : ''}).`)
    console.log(NOT_FOUND_SAID)
    process.exit(status)
  }
}
