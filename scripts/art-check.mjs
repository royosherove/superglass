#!/usr/bin/env node
// Checks theme artwork against the contract of an icon set, with the app's own check (src/art/check.ts): the
// one check that a set a person or an agent adds passes at the door and that the seven built-in sets pass.
//
//   node scripts/art-check.mjs <theme folder> [--all-concepts] [--added]
//
// Every <concept id>.svg in the folder must parse with no problems at all, have a body element, stay within the
// pack's size and complexity rules, be named after a real concept and be unlike every other picture of the
// folder. With --all-concepts it also lists the factory concepts (every group except Flow and Architecture,
// minus the two zones) that have no file yet.
//
// A concept that has an official picture (AWS's own icon for an AWS service: src/art/official) is drawn with
// that picture in every theme, so a theme has no file for it: one is refused, and none is called missing. The
// four the themes had drawn before the official pictures came (bedrock, codepipeline, sagemaker-endpoint and
// aws-context) keep their files in a built-in folder, which are never shown. With --added the folder is held as a
// set from outside the build is: those four are refused too.
// Exit code 1 when anything is wrong.
import fs from 'node:fs'
import path from 'node:path'
import { loadArt } from './lib/art.mjs'

const args = process.argv.slice(2)
const folder = args.find((a) => !a.startsWith('--'))
if (!folder) {
  console.error('Usage: node scripts/art-check.mjs <theme folder> [--all-concepts] [--added]')
  process.exit(2)
}
const { check, close } = await loadArt()
const wanted = check
  .builtInFolderConcepts()
  .filter((c) => c.group !== 'Flow' && c.group !== 'Architecture')
  .map((c) => c.id)

const files = fs.readdirSync(folder).filter((f) => f.endsWith('.svg')).sort()
const pictures = Object.fromEntries(files.map((file) => [file.slice(0, -4), fs.readFileSync(path.join(folder, file), 'utf8')]))
const problems = files.length > 0 ? check.checkIconSet({ pictures }, { builtIn: !args.includes('--added') }) : []
for (const problem of problems) console.log(problem)
let failures = problems.length
const have = new Set(files.map((f) => f.slice(0, -4)))
const missing = wanted.filter((id) => !have.has(id))
if (args.includes('--all-concepts')) {
  for (const id of missing) {
    failures++
    console.log(`(missing): no artwork for concept "${id}"`)
  }
}
console.log(`\n${files.length} files checked, ${failures} problem(s); ${wanted.length - missing.length} of ${wanted.length} factory concepts covered`)
await close()
process.exit(failures ? 1 : 0)
