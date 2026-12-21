import { describe, expect, it } from 'vitest'
import { COMMANDS } from '../cli/run'
import { fileCommands } from './commands/defs/file'
import { insertCommands } from './commands/defs/insert'
import { SANKEY, STYLE_NAMES, STYLE_ROW } from './commands/defs/sankeyWords'
import { formatChord, keyWord } from './commands/registry'
import { WRITTEN_IN } from './drawio/inPicture'
import { DRAWIO_LIMITS } from './drawio/limits'
import { sankeysSay } from './drawio/words'
import { SANKEY_USUAL } from './model/sankey'
import { NAME } from './name.mjs'
import { bulletsOf, deadLinksOf, isThere, onOneLine, read } from './testing/pages'

/** The page that says the ways a draw.io file opens, from the root of the repository. */
const PAGE = 'docs/draw-io.md'
/** The page that lists every format that opens: the README links it, and it links the page of draw.io. */
const FORMATS_PAGE = 'docs/import.md'

/** The command that opens a diagram from a file, as the app declares it. */
const open = fileCommands().find((command) => command.id === 'file.open')

/** An option of `new` as it is typed: a name that the command does not take fails here. */
function optionOfNew(name: string): string {
  expect(Object.keys(COMMANDS.find((command) => command.name === 'new')?.options ?? {})).toContain(name)
  return `--${name}`
}

/** A shortcut as a page writes it the first time: the Windows keys, then the Mac's in a bracket. */
const onBoth = (keys: string): string => `${formatChord(keys, 'other')} (${keys.replace('Mod', keyWord('Mod', 'mac'))} on a Mac)`

describe('the pages that say how a draw.io file opens', () => {
  it('README.md says in one bullet the four ways a draw.io file opens, and links the page of every format, which links the page', () => {
    const readme = read('README.md')
    const named = bulletsOf(readme).filter((bullet) => /draw\.?io/i.test(bullet))
    expect(named).toHaveLength(1)
    expect(readme.replace(named[0], '')).not.toMatch(/draw\.?io/i)
    const features = readme.slice(readme.indexOf('\n## Features\n')).split('\n## ')[1]
    expect(features).toContain(named[0])
    const bullet = onOneLine(named[0])
    expect(bullet).toContain(`choose "${open?.title}" in the ${open?.group} menu`)
    expect(bullet).toContain('drop the file on the drawing')
    expect(bullet).toContain(`\`${NAME.command} new ${optionOfNew('from-drawio')}\``)
    expect(bullet).toContain(`(${FORMATS_PAGE})`)
    expect(read(FORMATS_PAGE)).toContain(`(${PAGE.replace('docs/', '')})`)
    expect(isThere(PAGE)).toBe(true)
  })

  it('docs/draw-io.md names each way as the app, the command line and the tool name it', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`- **${open?.group} menu**: choose "${open?.title}"`)
    expect(page).toContain(`or press ${onBoth(open?.keys?.[0] ?? '')}`)
    expect(page).toContain('- **Drop**: drop the file on the drawing.')
    expect(page).toContain(`\`${NAME.command} new ${optionOfNew('from-drawio')} plan.drawio\`. Add \`${optionOfNew('dry-run')}\``)
    expect(page).toMatch(/\]\([^)]+\)/)
    expect(deadLinksOf(PAGE)).toEqual([])
  })

  it('docs/draw-io.md says how the picture itself is added of an SVG picture that carries a drawing: by the key and by the command as the app names them', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`hold ${keyWord('Alt', 'other')} (${keyWord('Alt', 'mac')} on a Mac) while you drop it`)
    expect(page).toContain(`run "${insertCommands().find(({ id }) => id === 'insert.artwork')?.title}" from the list of commands`)
  })

  it('docs/draw-io.md says in which encoding a picture is opened as a drawing, by the name that the code holds, and what is read of a picture whose drawing does not open', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`A picture that is not saved in ${WRITTEN_IN} is never opened as a drawing.`)
    expect(page).toContain('one whose drawing cannot be opened: it is then read whole, like any SVG picture.')
  })

  it('docs/draw-io.md says how many values the labels of a file show with the figure that the code holds', () => {
    expect(onOneLine(read(PAGE))).toContain(`more than ${DRAWIO_LIMITS.valueBytesShown / DRAWIO_LIMITS.megabyte} MB of values in all`)
  })

  it('docs/draw-io.md names the style of a page that opens as a Sankey, and the way to flat bands, as the menu names them', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`is drawn in the usual style, ${STYLE_NAMES[SANKEY_USUAL.style]}.`)
    expect(page).toContain(`right-click a bar or a band and choose ${SANKEY}, ${STYLE_ROW}, ${STYLE_NAMES.paper}.`)
  })

  it('docs/draw-io.md says of a page that draws a Sankey of loose pieces the sentence that the app says', () => {
    expect(onOneLine(read(PAGE))).toContain(`The message says why: "${sankeysSay([{ number: 1, loosePieces: true }]).join(' ')}"`)
  })

  it('a release carries the page that the README links', () => {
    const { files } = JSON.parse(read('package.json')) as { files: string[] }
    expect(files).toContain(PAGE)
  })
})
