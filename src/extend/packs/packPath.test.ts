import { describe, expect, it } from 'vitest'
import { drawableConcepts } from '../../art/grammar'
import { unitsAsked } from '../../fromFile/testing/asked'
import { PACK_FILES_READ, PACK_LIMITS } from './manifest'
import { onADisk, readPackPath } from './packPath'

describe('a file of a pack, by its path', () => {
  it.each([
    ['superglass-pack.json', { kind: 'manifest', name: '', as: 'superglass-pack.json' }],
    ['icons/crate.svg', { kind: 'icon', name: 'crate', as: 'icons/crate.svg' }],
    ['shapes/router.json', { kind: 'shape', name: 'router', as: 'shapes/router.json' }],
    ['shapes/router.svg', { kind: 'shapePicture', name: 'router', as: 'shapes/router.svg' }],
    ['iconSet/agent.svg', { kind: 'setPicture', name: 'agent', as: 'iconSet/agent.svg' }],
    ['iconSet/grammar.json', { kind: 'setGrammar', name: 'grammar', as: 'iconSet/grammar.json' }],
    ['crate.svg', { kind: 'loosePicture', name: 'crate', as: 'crate.svg' }],
  ])('takes %s as one of the seven forms', (path, file) => {
    expect(readPackPath(path)).toEqual(file)
  })

  it('takes every file that an icon set can hold, each under the name it has and under a name of its own on every disk', () => {
    const paths = [...drawableConcepts().map((concept) => `iconSet/${concept.id}.svg`), 'iconSet/grammar.json']
    expect(paths.map((path) => readPackPath(path))).toEqual(paths.map((path) => expect.objectContaining({ as: path })))
    expect(new Set(paths.map(onADisk)).size).toBe(paths.length)
  })

  it.each(['iconSet/notes.txt', 'iconSet/Grammar.json', 'iconSet/agent.json', 'iconSet/deeper/agent.svg', 'iconset/agent.svg'])('takes %s for no file of an icon set', (path) => {
    expect(readPackPath(path)).toEqual({ left: path.split('/').length > 2 ? 'deeper' : 'elsewhere' })
  })

  it('takes the small file under every name that it is read under, each to be written under the name that it has', () => {
    expect(PACK_FILES_READ.map((name) => readPackPath(name))).toEqual(PACK_FILES_READ.map((name) => ({ kind: 'manifest', name: '', as: name })))
  })

  it('writes an ending in lower case and keeps the name as it is, of 80 characters at the most', () => {
    expect(readPackPath('icons/My Crate.SVG')).toEqual({ kind: 'icon', name: 'My Crate', as: 'icons/My Crate.svg' })
    const longest = 'a'.repeat(PACK_LIMITS.fileName)
    expect(readPackPath(`shapes/${longest}.JSON`)).toEqual({ kind: 'shape', name: longest, as: `shapes/${longest}.json` })
  })

  it.each([
    ['a file in another folder', 'src/index.ts', 'elsewhere'],
    ['a file of another ending', 'icons/readme.md', 'elsewhere'],
    ['the small file in other capitals', 'Superglass-Pack.json', 'elsewhere'],
    ['a shape beside the small file', 'router.json', 'elsewhere'],
    ['a folder in other capitals', 'Icons/crate.svg', 'elsewhere'],
    ['a kind\'s folder alone', 'icons/', 'elsewhere'],
    ['a file three folders deep', 'icons/a/b/crate.svg', 'deeper'],
    ['a name with a dot in front', 'icons/.hidden.svg', 'hidden'],
    ['an ending alone', 'icons/.svg', 'hidden'],
    ['a name of 81 characters', `icons/${'a'.repeat(PACK_LIMITS.fileName + 1)}.svg`, 'long'],
    ['a mark no person sees', 'icons/a\u200bb.svg', 'unseen'],
    ['a line break', 'icons/a\nb.svg', 'unseen'],
    ['a name that is a path of Windows', 'icons/a\\..\\agent.svg', 'signs'],
    ['a drive', 'C:agent.svg', 'signs'],
    ['a sign that Windows refuses', 'icons/what?.svg', 'signs'],
    ['a dot at its end', 'icons/crate..svg', 'ending'],
    ['a blank at its end', 'icons/crate .svg', 'ending'],
    ['a device of Windows', 'icons/NUL.svg', 'device'],
    ['a device with more after a dot', 'icons/com1.old.svg', 'device'],
    ['a shape named as a device', 'shapes/aux.json', 'device'],
    ['a shape\'s id with a capital', 'shapes/Router.json', 'shape-id'],
    ['a shape\'s id with a dot', 'shapes/my.router.json', 'shape-id'],
  ])('leaves %s', (_, path, left) => {
    expect(readPackPath(path)).toEqual({ left })
  })

  it('asks a pattern of no name that is longer than a name may be, and twice at the most of one that is not', () => {
    expect(unitsAsked(() => readPackPath(`shapes/${'\u200b'.repeat(1_000_000)}.json`))).toBe(0)
    expect(unitsAsked(() => readPackPath(`shapes/${'a'.repeat(PACK_LIMITS.fileName)}.json`))).toBeLessThanOrEqual(2 * PACK_LIMITS.fileName)
  })

  it('knows two paths that a disk holds as one file: by their capitals, and by how a letter with a mark is written', () => {
    expect(onADisk('icons/Crate.svg')).toBe(onADisk('icons/crate.svg'))
    expect(onADisk('icons/caf\u00e9.svg')).toBe(onADisk('icons/cafe\u0301.svg'))
    expect(onADisk('icons/crate.svg')).not.toBe(onADisk('icons/crates.svg'))
  })

  it('knows two paths as one file where only their capitals are one letter: s and the long s, i and the dotless i', () => {
    const [longS, dotlessI] = [0x17f, 0x131].map((code) => String.fromCodePoint(code))
    expect(onADisk(`icons/${longS}.svg`)).toBe(onADisk('icons/s.svg'))
    expect(onADisk(`icons/${dotlessI}.svg`)).toBe(onADisk('icons/I.svg'))
  })
})
