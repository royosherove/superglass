import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readWhatsNew } from './whatsNew'

/**
 * The step of the release workflow that lays the lines of docs/whats-new.md into the package.json that is packed.
 * The script is cut out of the workflow and run by this Node in a made-up folder: nothing is packed or published.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const WORKFLOW = readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8')
/** The shell of the step Pack. */
const [, PACK = ''] = WORKFLOW.split('      - name: Pack\n        run: |\n')
const STEP = PACK.split('\n      - name: ')[0]
/** What that shell hands to Node, between the two quotes. */
const [, SCRIPT = ''] = STEP.match(/node --input-type=module -e '\n([^']*)'/) ?? []

const PAGE = "# What's new\n\n## 0.6.0\n\n- Boats have sails.\n- Oars float.\n\n## 0.5.0\n\n- Boats float.\n"
let folder: string

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'whats-new-packed-'))
  mkdirSync(path.join(folder, 'docs'))
  symlinkSync(path.join(ROOT, 'cli'), path.join(folder, 'cli'), 'junction')
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

/** Runs the script for a release and a page: what it printed, and the package.json after it. */
function packed(version: string, page: string | null): { said: string; pack: Record<string, unknown> } {
  const file = path.join(folder, 'package.json')
  writeFileSync(file, JSON.stringify({ name: 'an-app', version, bin: { app: 'cli/bin.js' } }))
  if (page !== null) writeFileSync(path.join(folder, 'docs', 'whats-new.md'), page)
  const said = execFileSync(process.execPath, ['--input-type=module', '-e', SCRIPT], { cwd: folder, encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'ignore'] })
  return { said, pack: JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown> }
}

describe('what is new, as the release workflow packs it', () => {
  it('is laid into package.json before npm packs it', () => {
    expect(SCRIPT).toContain('whatsNewField')
    expect(STEP.indexOf(SCRIPT)).toBeLessThan(STEP.indexOf('npm pack '))
  })

  it('is the field that the app reads, beside every key that was there', () => {
    const { said, pack } = packed('0.6.0', PAGE)
    expect(said).toBe('')
    expect(pack).toEqual({ name: 'an-app', version: '0.6.0', bin: { app: 'cli/bin.js' }, whatsNew: [{ version: '0.6.0', lines: ['Boats have sails.', 'Oars float.'] }, { version: '0.5.0', lines: ['Boats float.'] }] })
    expect(readWhatsNew(pack.whatsNew)).toEqual(pack.whatsNew)
  })

  it('warns of a release with no lines and goes on: the lines of the releases before it are packed', () => {
    const { said, pack } = packed('0.7.0', PAGE)
    expect(said).toBe('::warning file=docs/whats-new.md::There is no heading for 0.7.0: nobody is told what is new in it.\n')
    expect(pack.whatsNew).toHaveLength(2)
  })

  it('warns of a page of another form and goes on: package.json stays as it was', () => {
    const { said, pack } = packed('0.6.0', 'Hello\n')
    expect(said).toMatch(/^::warning file=docs\/whats-new\.md::Line 1: /)
    expect(pack).not.toHaveProperty('whatsNew')
  })

  it('warns where the page is not there and goes on: package.json stays as it was', () => {
    const { said, pack } = packed('0.6.0', null)
    expect(said).toBe('::warning file=docs/whats-new.md::The page is not there: nobody is told what is new in this release.\n')
    expect(pack).not.toHaveProperty('whatsNew')
  })

  it('writes the version in letters alone: a line break in it begins no line of its own', () => {
    const { said } = packed('0.7.0\n::error::made up', PAGE)
    expect(said.trimEnd().split('\n')).toEqual(['::warning file=docs/whats-new.md::There is no heading for "0.7.0\\n::error::made up": nobody is told what is new in it.'])
  })
})
