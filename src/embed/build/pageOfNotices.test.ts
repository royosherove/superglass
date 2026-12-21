import { describe, expect, it } from 'vitest'
import { marks } from '../block/blockTestkit'
import { bulletOf, bulletsInTheRepository, IN_THE_REPOSITORY, lineOfAChoice, offersAChoice, THE_OTHER_PACKAGES } from './pageOfNotices.ts'

describe('the bullets of the page of notices', () => {
  const NAMES = `**Cloud${marks(0xae)} names.** The pack in \`builtin/cloud/\` names things in words: see \`NOTICE.md\` and [the cloud](https://cloud.example/names/all).`
  const DRAWINGS = '**Drawings.** Copied into `src/drawn/data.ts`, and into the signs of two sets: `builtin/first/iconSet/` and `builtin/second/iconSet/`.'
  const page = `# Notices\n\nThe app is free: see \`docs/free.md\`.\n\n## ${IN_THE_REPOSITORY}\n\n- ${DRAWINGS}\n- ${NAMES}\r\n-not a bullet: \`src/none/\`\n\n### A licence\n\n- A bullet of another part: \`builtin/other/\`.\n\n## In a built copy\n\n- \`dist/v1/\`\n`
  const bullets = bulletsInTheRepository(page)

  it('are the lines of that part that begin with a hyphen and a space, each as it stands after them', () => {
    expect(bullets.map(({ line }) => line)).toEqual([DRAWINGS, NAMES])
    expect(Buffer.from(bullets[1].line, 'utf8').equals(Buffer.from(NAMES, 'utf8'))).toBe(true)
  })

  it('name as places their words between backquotes that hold a slash, in their order: no name of a file alone and no address between round brackets', () => {
    expect(bullets.map(({ places }) => places)).toEqual([['src/drawn/data.ts', 'builtin/first/iconSet/', 'builtin/second/iconSet/'], ['builtin/cloud/']])
  })

  it('are none on a page without that part, and end where the next heading of any depth begins', () => {
    expect(bulletsInTheRepository('# Notices\n\n- `src/none/`\n')).toEqual([])
    expect(bulletsInTheRepository(`## ${IN_THE_REPOSITORY} and elsewhere\n\n- \`src/none/\`\n`)).toEqual([])
    expect(bulletsInTheRepository(`## ${IN_THE_REPOSITORY}\n- \`src/one/\`\n#### Deeper\n- \`src/two/\`\n`).map(({ places }) => places)).toEqual([['src/one/']])
  })

  it('are found by their places, in the order of the bullet, where one bullet alone names them', () => {
    expect(bulletOf(bullets, ['builtin/cloud/'])?.line).toBe(NAMES)
    expect(bulletOf(bullets, ['src/drawn/data.ts', 'builtin/first/iconSet/', 'builtin/second/iconSet/'])?.line).toBe(DRAWINGS)
    expect(bulletOf(bullets, ['builtin/first/iconSet/', 'src/drawn/data.ts', 'builtin/second/iconSet/'])).toBeUndefined()
    expect(bulletOf(bullets, ['builtin/first/iconSet/'])).toBeUndefined()
    expect(bulletOf(bullets, ['builtin/other/'])).toBeUndefined()
    expect(bulletOf([...bullets, bullets[1]], ['builtin/cloud/'])).toBeUndefined()
  })
})

describe('a package that offers a choice of licences', () => {
  const PUTTY = '`putty` (the Glass licence, or the Putty licence): under the Glass licence.'
  const page = `# Notices\n\n## ${IN_THE_REPOSITORY}\n\n- \`putty\` is no line of this part: \`src/putty/\`.\n\n### ${THE_OTHER_PACKAGES}\n\nWhere a package offers a choice:\n\n- ${PUTTY}\n- \`putty-knife\` (two licences): under the first.\n- \`sash\` (two licences): under one.\n- \`sash\` (two licences): under the other.\n\n## After\n\n- \`glazier\` (two licences): under one.\n`

  it('offers it where the licence that it declares holds the word OR between two spaces', () => {
    expect(['Glass-2.0 OR Putty-1.0', '(MIT OR GPL-3.0-or-later)'].map(offersAChoice)).toEqual([true, true])
    expect(['Glass-2.0', 'Glass-2.0 AND Putty-1.0', 'FOR-ALL', 'MIT OR', 'none declared'].map(offersAChoice)).toEqual([false, false, false, false, false])
  })

  it('has its line in the part on the other packages: the one that begins with its name between backquotes, as it stands after its hyphen', () => {
    expect(lineOfAChoice(page, 'putty')).toBe(PUTTY)
    expect(lineOfAChoice(page, 'putty-knife')).toBe('`putty-knife` (two licences): under the first.')
  })

  it('has none where that part names it in no line or in two, and none by a part of a name', () => {
    expect([lineOfAChoice(page, 'glazier'), lineOfAChoice(page, 'sash'), lineOfAChoice(page, 'putt'), lineOfAChoice(page, ''), lineOfAChoice('', 'putty')]).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
})
