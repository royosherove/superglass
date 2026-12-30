import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TECH } from '../src/name.mjs'
import { holdsPrints, printsOf } from './skillFiles'
import { keptFolder, notedSkill, noteSkill, skillNoteFile } from './skillNote'

/** The note of what the app wrote of the skill, in homes of the rows' own. */

let folder: string
let source: string
beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'skill-note-')))
  source = path.join(folder, 'source')
  mkdirSync(path.join(source, 'more'), { recursive: true })
  writeFileSync(path.join(source, 'SKILL.md'), `---\nname: ${TECH.skill.written}\n---\n`)
  writeFileSync(path.join(source, 'more', 'page.md'), 'a page')
})
afterAll(() => rm(folder, { recursive: true, force: true }))

const home = (name: string): string => {
  const at = path.join(folder, name)
  mkdirSync(at)
  return keptFolder(at)
}

describe('the note of what the app wrote of the skill', () => {
  it('keeps a digest of every file for each folder, in a file that this person alone reads, and keeps the notes of the other folders', async () => {
    const kept = home('two')
    await noteSkill(kept, '/srv/one', source)
    await noteSkill(kept, '/srv/two', source)
    const prints = await printsOf(source)
    expect(Object.keys(prints ?? {})).toEqual([path.join('more', 'page.md'), 'SKILL.md'])
    expect(await notedSkill(kept, '/srv/one')).toEqual(prints)
    expect(await notedSkill(kept, '/srv/two')).toEqual(prints)
    expect(await notedSkill(kept, '/srv/three')).toBeNull()
    expect(readdirSync(kept)).toEqual(['skills.json'])
    expect(statSync(skillNoteFile(kept)).mode & 0o777).toBe(0o600)
  })

  it('writes through no link, and into no home that is not known', async () => {
    const kept = home('linked')
    mkdirSync(kept)
    writeFileSync(path.join(folder, 'elsewhere'), 'mine')
    symlinkSync(path.join(folder, 'elsewhere'), skillNoteFile(kept))
    await noteSkill(kept, '/srv/one', source)
    expect(readFileSync(path.join(folder, 'elsewhere'), 'utf8')).toBe('mine')
    const other = home('folder linked')
    mkdirSync(path.join(folder, 'a folder of mine'))
    symlinkSync(path.join(folder, 'a folder of mine'), other)
    await noteSkill(other, '/srv/one', source)
    expect(readdirSync(path.join(folder, 'a folder of mine'))).toEqual([])
    await noteSkill(keptFolder(''), '/srv/one', source)
  })

  it('reads nothing of a file in another shape, and no name that leads out of the folder of the skill', async () => {
    const kept = home('shapes')
    mkdirSync(kept)
    for (const text of ['', 'null', '[]', '{"written":[]}', '{"written":{"/srv/one":{}}}', '{"written":{"/srv/one":{"SKILL.md":1}}}', '{"written":{"/srv/one":{"/etc/hosts":"a"}}}', '{"written":{"/srv/one":{"../x":"a"}}}']) {
      writeFileSync(skillNoteFile(kept), text)
      expect(await notedSkill(kept, '/srv/one'), text).toBeNull()
    }
  })

  it('holds a folder against the digests: files beside them say nothing, a changed or a missing one and a link do', async () => {
    const copy = path.join(folder, 'copy')
    mkdirSync(path.join(copy, 'more'), { recursive: true })
    const prints = (await printsOf(source))!
    expect(await holdsPrints(copy, prints)).toBe(false)
    writeFileSync(path.join(copy, 'SKILL.md'), readFileSync(path.join(source, 'SKILL.md')))
    writeFileSync(path.join(copy, 'more', 'page.md'), 'a page')
    writeFileSync(path.join(copy, 'mine.md'), 'mine')
    expect(await holdsPrints(copy, prints)).toBe(true)
    writeFileSync(path.join(copy, 'more', 'page.md'), 'a Page')
    expect(await holdsPrints(copy, prints)).toBe(false)
    const linked = path.join(folder, 'linked copy')
    mkdirSync(linked)
    writeFileSync(path.join(linked, 'SKILL.md'), readFileSync(path.join(source, 'SKILL.md')))
    symlinkSync(path.join(source, 'more'), path.join(linked, 'more'))
    expect(await holdsPrints(linked, prints)).toBe(false)
  })
})
