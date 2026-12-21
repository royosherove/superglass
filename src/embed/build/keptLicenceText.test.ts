import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { marks } from '../block/blockTestkit'
import { KEPT_TEXTS, type KeptText, keptName, keptOf, keptTextOf, keptTextsHeld, pathOfKept } from './keptLicenceText.ts'
import { keptTextsIn } from './licenceFiles.ts'
import { KEPT_LIST, keptList } from './packagesInside.ts'

describe('the name of a kept licence text', () => {
  it.each([
    ['@panes/frame', '1.0.0', '@panes+frame=1.0.0.txt'],
    ['putty', '0.3.0-rc.1', 'putty=0.3.0-rc.1.txt'],
    ['glass_work.core', '2.0.1+cut', 'glass_work.core=2.0.1%002bcut.txt'],
    ['Putty', '1', '%0050utty=1.txt'],
    [`gla${marks(0xdf)}`, `1@${marks(0x1f9ca)}`, 'gla%00df=1%0040%d83e%ddca.txt'],
    ['', '', '=.txt'],
  ])('of %j at %j is %s, and is read back', (name, version, file) => {
    expect(keptName(name, version)).toBe(file)
    expect(keptOf(file)).toEqual({ name, version })
  })

  it('differs for two packages that differ only in where the slash stands, and for two that differ only in a capital', () => {
    expect(keptName('@panes/frame+glass', '1.0.0')).not.toBe(keptName('@panes+frame/glass', '1.0.0'))
    expect(keptName('@panes/frame', '1.0.0')).not.toBe(keptName('@panes+frame', '1.0.0'))
    expect(keptName('putty=1', '0')).not.toBe(keptName('putty', '1=0'))
    expect(keptName('Putty', '1').toLowerCase()).not.toBe(keptName('putty', '1').toLowerCase())
  })

  it.each([
    ['..', '../../outside'],
    ['../outside', '..'],
    ['@panes/../frame', '1.0.0/..\\..'],
  ])('holds no slash for the package %j at %j: it is the name of one file of the folder', (name, version) => {
    const file = keptName(name, version)
    expect(file).not.toMatch(/[\\/]/)
    expect(basename(file)).toBe(file)
    expect([file, pathOfKept(name, version)]).toEqual([file, `${KEPT_TEXTS}/${file}`])
    expect(keptOf(file)).toEqual({ name, version })
  })

  it.each(['LICENSE', 'putty.txt', 'putty=0.3.0', '@panes+frame.txt', 'putty=0.3.0.TXT', 'Putty=0.3.0.txt', '%0070utty=0.3.0.txt', 'putty=0.3.0%2b.txt', 'putty=0/3.txt', 'putty 0.3.0=1.txt'])('reads no package back from %s', (file) => {
    expect(keptOf(file)).toBeUndefined()
  })
})

describe('the kept texts beside the packages inside', () => {
  const kept = (name: string, version: string): KeptText => ({ file: keptName(name, version), name, version, text: `Made up for ${name} ${version}.\n` })
  const inside = [
    { name: '@panes/frame', version: '1.0.0', texts: [] },
    { name: 'sash', version: '1.0.0', texts: [] },
    { name: 'sash', version: '2.0.0', texts: [] },
    { name: 'putty', version: '0.3.0', texts: [{}] },
  ]

  it('hold where each is of a package inside that brings no licence file, at its version', () => {
    const all = [kept('@panes/frame', '1.0.0'), kept('sash', '2.0.0')]
    expect(() => keptTextsHeld(all, inside)).not.toThrow()
    expect(keptTextOf(all, inside[2])).toBe(all[1])
    expect(keptTextOf(all, inside[1])).toBeUndefined()
    expect(() => keptTextsHeld([], inside)).not.toThrow()
  })

  it('stop at a text of another version than the one inside, with both versions and the name to lay the new text in under', () => {
    expect(() => keptTextsHeld([kept('@panes/frame', '0.9.0')], inside)).toThrow(
      `${KEPT_TEXTS}/@panes+frame=0.9.0.txt keeps the licence text of @panes/frame 0.9.0, and the package inside the file is @panes/frame 1.0.0: read the licence of @panes/frame 1.0.0 and lay it in as ${KEPT_TEXTS}/@panes+frame=1.0.0.txt, then take the text of 0.9.0 out. A text of one version is never laid in for another.`,
    )
    expect(() => keptTextsHeld([kept('sash', '3.0.0')], inside)).toThrow(`the package inside the file is sash 1.0.0 and sash 2.0.0: read the licence of sash 1.0.0 and sash 2.0.0 and lay it in as ${KEPT_TEXTS}/sash=1.0.0.txt and ${KEPT_TEXTS}/sash=2.0.0.txt, then`)
  })

  it('stop at a text of a package that brings a licence file of its own, and at one of a package that is not inside', () => {
    for (const version of ['0.3.0', '0.2.0']) expect(() => keptTextsHeld([kept('putty', version)], inside)).toThrow(`${KEPT_TEXTS}/putty=${version}.txt keeps a licence text of the package putty, which brings a licence file of its own as installed: take the kept text out.`)
    expect(() => keptTextsHeld([kept('glazier', '1.0.0')], inside)).toThrow(`${KEPT_TEXTS}/glazier=1.0.0.txt keeps a licence text of the package glazier, which is not inside the file: take the kept text out.`)
  })

  it('stop with the same sentence from the kept texts in any order', () => {
    const two = [kept('glazier', '1.0.0'), kept('@panes/frame', '0.9.0')]
    const stopOf = (texts: KeptText[]): string => {
      try {
        keptTextsHeld(texts, inside)
      } catch (error) {
        return (error as Error).message
      }
      return ''
    }
    expect(stopOf(two)).toContain('@panes/frame 0.9.0')
    expect(stopOf([...two].reverse())).toBe(stopOf(two))
  })
})

describe('the kept texts of the repository', () => {
  const top = fileURLToPath(new URL('../../../', import.meta.url))
  const lines = keptList(readFileSync(`${top}${KEPT_LIST}`, 'utf8'))

  it('are each of a package of the kept list whose line says that it brings no licence file, at the version that is installed', () => {
    for (const { file, name, version } of keptTextsIn(`${top}${KEPT_TEXTS}`)) {
      expect(lines.find((line) => line.name === name)?.noFile, file).toBe(true)
      expect((JSON.parse(readFileSync(`${top}node_modules/${name}/package.json`, 'utf8')) as { version: string }).version, file).toBe(version)
    }
  })
})
