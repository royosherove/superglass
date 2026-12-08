#!/usr/bin/env node
// Takes a screenshot of the running app. Examples:
//
//   node scripts/shot.mjs --out /tmp/a.png
//   node scripts/shot.mjs --out /tmp/b.png --query "sample=tiny&mode=3d" --size 1600x1000
//   node scripts/shot.mjs --out /tmp/c.png --eval "window.__arch3d.runCommand('view.iso')" --wait 900
//   node scripts/shot.mjs --out /tmp/d.png --stage          (only the 3D stage, no chrome)
//
// Options
//   --out <file.png>     where to save (required)
//   --query <qs>         URL query string (see src/app/boot.ts for the options)
//   --size <WxH>         viewport size, default 1600x1000
//   --dpr <n>            device pixel ratio, default 1
//   --eval <js>          JavaScript to run in the page before the shot (repeatable, run in order)
//   --wait <ms>          extra settle time after the evals, default 500
//   --stage              capture only the stage element
// Prints any page errors it saw; exits 1 when there were errors.
import { withApp } from './lib/harness.mjs'

const args = process.argv.slice(2)
const opt = { evals: [], wait: 500, size: '1600x1000', dpr: 1, query: '', stage: false }
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (a === '--out') opt.out = args[++i]
  else if (a === '--query') opt.query = args[++i]
  else if (a === '--size') opt.size = args[++i]
  else if (a === '--dpr') opt.dpr = Number(args[++i])
  else if (a === '--eval') opt.evals.push(args[++i])
  else if (a === '--wait') opt.wait = Number(args[++i])
  else if (a === '--stage') opt.stage = true
  else {
    console.error(`Unknown option: ${a}`)
    process.exit(2)
  }
}
if (!opt.out) {
  console.error('Usage: node scripts/shot.mjs --out <file.png> [--query qs] [--size WxH] [--eval js] [--wait ms] [--stage]')
  process.exit(2)
}
const [width, height] = opt.size.split('x').map(Number)

const errors = await withApp(
  async ({ page, errors }) => {
    for (const js of opt.evals) {
      await page.evaluate(js)
      await page.waitForTimeout(150)
    }
    await page.waitForTimeout(opt.wait)
    if (opt.stage) await page.locator('[data-testid="stage"]').screenshot({ path: opt.out })
    else await page.screenshot({ path: opt.out })
    return errors
  },
  { query: opt.query, width, height, dpr: opt.dpr },
)
console.log(`saved ${opt.out}`)
if (errors.length) {
  console.log(`PAGE ERRORS (${errors.length}):`)
  for (const e of errors.slice(0, 20)) console.log('  ' + e.split('\n')[0])
  process.exit(1)
}
