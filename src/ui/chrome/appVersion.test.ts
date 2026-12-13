import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../../testing/imports'
import { APP_VERSION } from './appVersion'

/*
 * The version that the page says beside the app's name: where it comes from and who may read it. How it is
 * drawn is held with the app's mark (./AppMark.test.tsx) and the sheets' steps (./chromeGivesWay.css.test.ts).
 */

const MODULE = 'src/ui/chrome/appVersion.ts'
const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')

describe('the version of the app in the page', () => {
  it('is the version of package.json as it is written there, handed to the page by the one `define` of vite.config.ts', () => {
    const { version } = JSON.parse(read('package.json')) as { version: string }
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(APP_VERSION).toBe(version)
    expect(read('vite.config.ts').match(/\bdefine:/g)?.length).toBe(1)
  })

  it('has nothing to fall back on: the module types no figure and no second value, so a page without a version fails', () => {
    const code = read(MODULE).replace(/\/\*[^]*?\*\//g, '')
    expect(code.trim().split('\n').filter((line) => line.trim() !== '')).toEqual(['declare const __APP_VERSION__: string', 'export const APP_VERSION: string = __APP_VERSION__'])
  })

  it('is read by the app’s mark alone: by no other file of the app and by nothing that runs in Node', () => {
    const readers = ['src', 'server', 'cli', 'mcp'].flatMap(sourcesOf).filter((file) => importsOf(file).some(({ from }) => fileOf(from, file) === MODULE))
    expect(readers).toEqual(['src/ui/chrome/AppMark.tsx'])
  })
})
