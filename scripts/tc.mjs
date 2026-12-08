#!/usr/bin/env node
// Type-checks the app and shows only the errors under the given path prefixes.
//
//   node scripts/tc.mjs                 all errors
//   node scripts/tc.mjs src/sim src/ui  only errors in those folders/files (plus a count of the rest)
//
// Exits 1 when there are errors in the selected paths.
import { spawnSync } from 'node:child_process'

const prefixes = process.argv.slice(2)
const res = spawnSync('npx', ['tsc', '-p', 'tsconfig.app.json', '--noEmit', '--pretty', 'false'], { encoding: 'utf8' })
const lines = (res.stdout + res.stderr).split('\n').filter((l) => /\(\d+,\d+\): error TS\d+/.test(l) || /^error TS/.test(l))
const mine = prefixes.length ? lines.filter((l) => prefixes.some((p) => l.startsWith(p))) : lines
const others = lines.length - mine.length
for (const l of mine) console.log(l)
console.log(`\n${mine.length} error(s)${prefixes.length ? ` in ${prefixes.join(', ')}` : ''}${others ? `; ${others} elsewhere (not yours)` : ''}`)
process.exit(mine.length ? 1 : 0)
