import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * THIRD-PARTY-NOTICES.md carries other people's licences to the letter. Each is held against the installed
 * package, so that an upgrade that changes a licence's text, its holder or where a source is turns a case red;
 * the font that lies in this repository is held against the licence file beside it.
 */

const read = (file: string): string => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const installed = (file: string): string => read(`node_modules/${file}`).trimEnd()
const notices = read('THIRD-PARTY-NOTICES.md')
const carriesNoLonger = (file: string): string => `THIRD-PARTY-NOTICES.md no longer carries ${file} to the letter: copy that file's text into it again.`
const copyAgain = (file: string): string => carriesNoLonger(`node_modules/${file}`)

describe('the third-party notices', () => {
  it('carry the licence of the Lucide icons to the letter, with its part for the icons that come from Feather', () => {
    const licence = 'lucide-react/LICENSE'
    expect(notices, copyAgain(licence)).toContain(installed(licence))
  })

  it.each(['@fontsource/barlow/LICENSE', '@fontsource/barlow-semi-condensed/LICENSE'])('carry the copyright line and the licence of %s to the letter', (licence) => {
    const [copyright, ...text] = installed(licence).split('\n')
    expect(notices, copyAgain(licence)).toContain(copyright)
    expect(notices, copyAgain(licence)).toContain(text.join('\n').trim())
  })

  it('carry the copyright lines and the licence of the font DejaVu Sans Mono to the letter, as the file beside the font has them', () => {
    const licence = 'src/assets/fonts/dejavu-sans-mono/LICENSE.txt'
    const [, ...text] = read(licence).split('\n\n')
    expect(notices, carriesNoLonger(licence)).toContain(text.join('\n\n').trimEnd())
  })

  it('name the schemas of the Open Factory Spec where they lie and carry their copyright line and licence to the letter, as the file beside the schemas has them', () => {
    const folder = 'src/openFactory/schema/spec-0.1/'
    const [inTheRepository, inABuiltCopy = ''] = notices.split('\n## In a built copy\n')
    expect(inTheRepository).toContain(`The nine schema files under \`${folder}\``)
    expect(inABuiltCopy, carriesNoLonger(`${folder}LICENSE`)).toContain(read(`${folder}LICENSE`).trimEnd())
  })

  it('name the package that starts Chromium with its holder and its licence, and the three files of it that say so are inside it', () => {
    const { license } = JSON.parse(installed('playwright-core/package.json')) as { license?: string }
    expect(license, 'playwright-core has another licence now: say it in THIRD-PARTY-NOTICES.md and in this case.').toBe('Apache-2.0')
    expect(installed('playwright-core/NOTICE')).toContain('Copyright (c) Microsoft Corporation')
    const [, section = ''] = notices.split('\n### The package playwright-core\n')
    for (const file of ['LICENSE', 'NOTICE', 'ThirdPartyNotices.txt']) {
      expect(installed(`playwright-core/${file}`)).not.toBe('')
      expect(section).toContain(`\`${file}\``)
    }
  })

  it("the file beside the font holds both parts of the DejaVu licence: Bitstream's and the Arev fonts'", () => {
    const licence = read('src/assets/fonts/dejavu-sans-mono/LICENSE.txt')
    expect(licence).toContain('Copyright (c) 2003 by Bitstream, Inc. All Rights Reserved.')
    expect(licence, 'The file beside the font has lost the part "Arev Fonts Copyright": the DejaVu licence has two parts, and the package file of a distribution may carry the first alone.').toContain(
      'Copyright (c) 2006 by Tavmjong Bah. All Rights Reserved.',
    )
  })

  it('name the licence of the video library and where its source is, as its own package does', () => {
    const { license, repository } = JSON.parse(read('node_modules/mediabunny/package.json')) as { license: string; repository: { url: string } }
    expect(license, 'mediabunny has another licence now: say it in THIRD-PARTY-NOTICES.md and in this case.').toBe('MPL-2.0')
    expect(notices).toContain('Mozilla Public License, version 2.0')
    expect(notices).toContain(repository.url.replace(/^git\+/, '').replace(/\.git$/, ''))
  })

  describe('under "The other packages"', () => {
    const [said = ''] = (notices.split('### The other packages\n')[1] ?? '').split('\n#')
    const locked = Object.entries((JSON.parse(read('package-lock.json')) as { packages: Record<string, { license?: string }> }).packages)
    /** The names of the lock's packages whose licence answers `is`, the root's own entry apart. */
    const packagesWhoseLicence = (is: (license: string | undefined) => boolean): string[] =>
      locked
        .filter(([folder, { license }]) => folder !== '' && is(license))
        .map(([folder]) => folder.split('node_modules/').at(-1) ?? folder)
        .sort()

    it('say which licence is taken of each package of the lock that offers a choice of licences, and of no other', () => {
      const listed = [...said.matchAll(/^- `([^`]+)` /gm)].map(([, name]) => name).sort()
      expect(listed, 'The packages of package-lock.json that offer a choice of licences are not the ones THIRD-PARTY-NOTICES.md lists: say there which licence is taken of each.').toEqual(
        packagesWhoseLicence((license) => license?.includes(' OR ') === true),
      )
    })

    it('name the one package of the lock that declares no licence, with the copyright line of the MIT licence inside it', () => {
      expect(packagesWhoseLicence((license) => license === undefined), 'Another package of package-lock.json declares no licence: say in THIRD-PARTY-NOTICES.md, and in this case, what the licence file inside it gives.').toEqual([
        'webgl-constants',
      ])
      const [title, , copyright] = installed('webgl-constants/LICENSE').split('\n')
      expect(title).toBe('MIT License')
      expect(said).toContain('`webgl-constants`, declares no licence')
      expect(said, 'The licence file inside webgl-constants has another copyright line now: say it in THIRD-PARTY-NOTICES.md.').toContain(copyright)
    })
  })
})
