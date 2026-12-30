import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_BASE, VIEWER_FILE, VIEWER_IS_PUBLISHED } from './blockAddress.mjs'

const ROOT = resolve(__dirname, '../../..')
const read = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')

/** The files of code under a folder, its subfolders' too: TypeScript and JavaScript that is no test. */
function codeOf(folder: string): string[] {
  return readdirSync(resolve(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : codeOf(path)
    return /\.(?:tsx?|mts|mjs|js)$/.test(path) && !/\.test\.tsx?$/.test(path) ? [path] : []
  })
}

describe('the address of the viewer of an embedded diagram', () => {
  it('is the pages of the repository that package.json names: whoever renames the repository turns the base', () => {
    const { repository } = JSON.parse(read('package.json')) as { repository: { url: string } }
    const [, owner, name] = /github\.com\/([\w-]+)\/([\w.-]+?)(?:\.git)?$/.exec(repository.url) ?? []
    expect(VIEWER_BASE).toBe(`https://${owner}.github.io/${name}`)
  })

  it('is the base, the contract and the file, each once: a page that was pasted asks for this path for good', () => {
    expect(BLOCK_CONTRACT).toBe('v1')
    expect(VIEWER_FILE).toBe('viewer.min.js')
    expect(VIEWER_ADDRESS).toBe(`${VIEWER_BASE}/${BLOCK_CONTRACT}/${VIEWER_FILE}`)
  })

  it('holds nothing that a quoted attribute of HTML reads as more than a letter', () => {
    expect(VIEWER_ADDRESS).toMatch(/^https:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9._-]+)+$/)
  })

  it('is typed in one file of code: whatever shows it reads it from there, and the name guard names it in its own row', () => {
    const host = new URL(VIEWER_BASE).host
    const typed = ['src', 'cli', 'server', 'mcp', 'scripts'].flatMap(codeOf).filter((file) => read(file).includes(host))
    expect(typed.sort()).toEqual(['scripts/name-guard.mjs', 'src/embed/block/blockAddress.mjs'])
  })

  it.each(['docs/cli.md', 'docs/mcp.md', 'skills/superglass/run-and-commands.md', 'skills/superglass/mcp-tools.md'])('is said not to answer yet by %s for as long as the viewer is not published: whoever turns the fact takes the sentence out', (page) => {
    expect(read(page).replace(/\s+/g, ' ').includes('The viewer is not published yet')).toBe(!VIEWER_IS_PUBLISHED)
  })
})
