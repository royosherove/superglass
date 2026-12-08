#!/usr/bin/env node
// The `superglass` command (the "bin" of package.json; `npx superglass …` in this folder runs it).
//
// The command itself is TypeScript (cli/main.ts and friends) and is bundled into dist-server/cli.js by
// `npm run build:server`, which `npm run build` includes. This launcher only finds that bundle, and says what
// to do when it has not been built yet.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const built = path.join(root, 'dist-server', 'cli.js')

if (!existsSync(built)) {
  // The command is named as the package is. This plain file can import no source, and a release carries none: both carry the
  // package.json beside this folder, without which Node would not have read this file as a module.
  const { name } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  process.stderr.write(
    // A release (its folder holds RELEASE.json: `RELEASE_FACTS` of cli/release/plan.ts, which this plain file cannot import) is not built where it runs: it is unpacked again.
    existsSync(path.join(root, 'RELEASE.json'))
      ? `${name}: a file of this release is missing (dist-server/cli.js). Unpack the release again.\n`
      : `${name}: the command has not been built yet.\nRun "npm run build" in ${root} (or "npm run build:server" for the command line alone), then try again.\n`,
  )
  process.exit(5)
}

await import(pathToFileURL(built).href)
