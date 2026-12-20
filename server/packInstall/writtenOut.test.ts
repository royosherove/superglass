import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lookAt } from './look'
import type { LookedPack } from './look'
import { holdsMoreThanADrawing, hostilePictures, notAsWrittenOut } from './testing/hostilePictures'
import { planInstall, startInstall, writePack } from './write'

/** What an install writes of the pictures of a pack: the form that the app writes out, or a drawing and nothing else. */

const SLATE = path.resolve(__dirname, '../../builtin/slate/iconSet')
const AGENT = fs.readFileSync(path.join(SLATE, 'agent.svg'), 'utf8')
const QUEUE = fs.readFileSync(path.join(SLATE, 'queue.svg'), 'utf8')
const SMALL = JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Mine', brings: { iconSet: { contract: 1 }, icons: { contract: 1 } } })
const CRATE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#2f6fde"/></svg>'
const HOSTILE = hostilePictures(AGENT)

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-written-out-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A pack "mine" in a new folder, with these files of `icons/` and of `iconSet/`, beside a new empty workspace. */
function laid(icons: Record<string, string>, set: Record<string, string>): { source: string; workspace: string } {
  made += 1
  const source = path.join(root, `source-${made}`, 'mine')
  const workspace = path.join(root, `workspace-${made}`)
  fs.mkdirSync(path.join(source, 'icons'), { recursive: true })
  fs.mkdirSync(path.join(source, 'iconSet'))
  fs.mkdirSync(workspace)
  fs.writeFileSync(path.join(source, 'superglass-pack.json'), SMALL)
  for (const [name, text] of Object.entries(icons)) fs.writeFileSync(path.join(source, 'icons', name), text)
  for (const [name, text] of Object.entries(set)) fs.writeFileSync(path.join(source, 'iconSet', name), text)
  return { source, workspace }
}

/** The one pack of a folder, installed into the workspace: the pack as the look showed it. */
async function installed(source: string, workspace: string): Promise<LookedPack> {
  const look = lookAt(source)
  if ('refused' in look) throw new Error(`the look refused the folder: ${look.refused}`)
  const [pack] = look.packs
  const plan = planInstall(workspace, [pack])
  expect(plan).toEqual([{ does: 'install' }])
  expect(await writePack(startInstall(workspace), pack, null)).toEqual({ ok: true, moved: null })
  return pack
}

/** The pictures that stand in a folder of the installed pack, each with its text. */
function written(workspace: string, folder: string): { name: string; text: string }[] {
  const lies = path.join(workspace, 'packs', 'mine', folder)
  if (!fs.existsSync(lies)) return []
  return fs.readdirSync(lies).filter((name) => name.endsWith('.svg')).map((name) => ({ name, text: fs.readFileSync(path.join(lies, name), 'utf8') }))
}

describe('what an install writes of a picture', () => {
  it('writes each picture of an icon set as the app writes it out, whatever stood in its file', async () => {
    const faults: string[] = []
    let sets = 0
    for (const { how, svg } of HOSTILE) {
      const { source, workspace } = laid({ 'crate.svg': CRATE }, { 'agent.svg': svg, 'queue.svg': QUEUE })
      await installed(source, workspace)
      const pictures = written(workspace, 'iconSet')
      if (pictures.length > 0) sets += 1
      for (const { name, text } of pictures) {
        const fault = notAsWrittenOut(text) ?? holdsMoreThanADrawing(text)
        if (fault !== null) faults.push(`${how}: iconSet/${name}: ${fault}`)
      }
    }
    expect(faults).toEqual([])
    // Some of the two hundred pass the check of an icon set: of those the row holds what is written.
    expect(sets).toBeGreaterThan(20)
    expect(sets).toBeLessThan(HOSTILE.length)
  })

  it('writes a picture of a pack as the app writes it out or as a drawing alone, and leaves the others with a sentence each', async () => {
    const icons = Object.fromEntries(HOSTILE.map(({ svg }, at) => [`m${at}.svg`, svg]))
    const { source, workspace } = laid(icons, { 'agent.svg': AGENT })
    const pack = await installed(source, workspace)
    const pictures = written(workspace, 'icons')
    expect(pictures.flatMap(({ name, text }) => { const fault = holdsMoreThanADrawing(text); return fault === null ? [] : [`${HOSTILE[Number(name.slice(1, -4))].how}: icons/${name}: ${fault}`] })).toEqual([])
    expect(pictures.length).toBeGreaterThan(20)
    expect(pictures.length).toBeLessThan(HOSTILE.length)
    expect(pack.row.icons).toEqual(pictures.map(({ name }) => name.slice(0, -4)).sort())
    const left = pack.row.left.filter((sentence) => sentence.includes('An install writes a picture'))
    expect(left).toHaveLength(1)
    expect(left[0].startsWith(`${HOSTILE.length - pictures.length} pictures were left: "icons/m`)).toBe(true)
    expect(left[0].endsWith('Save a picture that was left as plain SVG in a drawing program, or copy the folder of the pack into the folder "packs" of the workspace by hand.')).toBe(true)
  })

  it('writes the grammar of an icon set as the app writes it out', async () => {
    const grammar = `{\n  "paper": "#101820",\n  "ink": "#f0f4f8"\n}\n`
    const { source, workspace } = laid({ 'crate.svg': CRATE }, { 'agent.svg': AGENT, 'grammar.json': grammar })
    const pack = await installed(source, workspace)
    const stands = fs.readFileSync(path.join(workspace, 'packs', 'mine', 'iconSet', 'grammar.json'), 'utf8')
    expect(pack.row.iconSet).toBeDefined()
    expect(stands).not.toBe(grammar)
    expect(stands).toBe(JSON.stringify(JSON.parse(stands)))
    expect(JSON.parse(stands)).toMatchObject({ paper: '#101820', ink: '#f0f4f8' })
  })
})
