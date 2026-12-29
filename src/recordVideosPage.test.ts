import { describe, expect, it } from 'vitest'
import { GLOBAL_OPTIONS } from '../cli/command'
import { COMMANDS } from '../cli/run'
import { BOUNDS } from '../server/recordings'
import { STAGE_SIZE } from '../server/render'
import { SCRIPT_BOUNDS } from './api/takeScript'
import { RECORDING, whatName } from './export/dialog/formats'
import { HOVER_TICK, labelsTickSays, POINTER_SHOWS, POINTER_TICK, SIZE_NAMES, toolsTickSays } from './export/dialog/recordingEntry'
import { FORMAT_NAME, STORY_LIMITS } from './export/filmLimits'
import { TAKE_FILM, TAKE_FILM_FIRST, TAKE_KINDS } from './export/recording'
import { BASIC } from './factory/words/leanLines'
import { MORE } from './factory/words/leanNamed'
import { FULL_UI, SIMPLE_UI } from './factory/words/uiNames'
import { NAME } from './name.mjs'
import { RECORDINGS_FOLDER } from './record/keptTakeBounds'
import { TAKE_MOST_MS } from './record/take'
import { TAKE_MOST_BYTES } from './record/takeWritten'
import { bulletsOf, deadLinksOf, isThere, onOneLine, partUnder, read, tableRowsOf } from './testing/pages'
import { MODES, RECORDINGS_COMMAND } from './ui/modes/words'
import { CLOSE, DISCARD, PLAY, PLAYS_ON_ITS_DRAWING, RECORD, SAVE, STOP, TAKE_LIST, VIDEO_SHOWS } from './ui/record/recordWords'

/** The page for people on Record, from the root of the repository. */
const PAGE = 'docs/record-videos.md'
/** The page as the index of docs/ links it. */
const FROM_DOCS = PAGE.replace('docs/', '')
/** The page before it, in the table of the index. */
const PAGE_BEFORE = 'layers.md'
/** The pages of the command line and of the MCP server, as this page links them. */
const FOR_THE_REST = ['cli.md', 'mcp.md']

/** The most lines the page has, the most letters of one line, and the most lines of the README. */
const MOST_LINES = 76
const MOST_LETTERS = 110
const README_MOST_LINES = 130

const MB = 1024 * 1024

/** The lines to type of the page: the command of each, and the options that it names. */
function linesToType(): { command: string; rest: string; options: string[] }[] {
  return [...read(PAGE).matchAll(new RegExp(`\`${NAME.command} ([a-z-]+)([^\`]*)\``, 'g'))].map(([, command, rest]) => ({
    command,
    rest,
    options: [...rest.matchAll(/--([a-z-]+)/g)].map(([, option]) => option),
  }))
}

describe('the page on Record', () => {
  it('docs/record-videos.md is there, short, and has no dead link', () => {
    expect(isThere(PAGE)).toBe(true)
    const lines = read(PAGE).trimEnd().split('\n')
    expect(lines.length).toBeLessThanOrEqual(MOST_LINES)
    expect(lines.filter((line) => line.length > MOST_LETTERS)).toEqual([])
    expect(read(PAGE)).toMatch(/\]\([^)]+\)/)
    expect(deadLinksOf(PAGE)).toEqual([])
  })

  it('docs/README.md has one row for it, right after the row of the layers, in the table for people who draw, and the row names no address', () => {
    const rows = tableRowsOf(partUnder(read('docs/README.md'), 'For people who draw'))
    const at = rows.findIndex(([page]) => page === `[${FROM_DOCS}](${FROM_DOCS})`)
    expect(at).toBeGreaterThan(0)
    expect(rows[at - 1][0]).toBe(`[${PAGE_BEFORE}](${PAGE_BEFORE})`)
    expect(read('docs/README.md').split(`(${FROM_DOCS})`)).toHaveLength(2)
    expect(rows[at].join(' ')).not.toMatch(/https?:|www\.|\.com\b/)
  })

  it('names the tab, the two interfaces and the words of the one button as the app names them', () => {
    const page = onOneLine(read(PAGE))
    expect(MODES.record.title).toBe(RECORD)
    expect(page).toContain(`In the ${SIMPLE_UI}, click the tab "${MODES.record.title}" after "${BASIC}".`)
    expect(page).toContain(`In the ${FULL_UI}, click the third part of the switch in the top bar.`)
    expect(page).toContain(`at the top right of the canvas: "${RECORD}". Press it, and it changes to "${STOP}" while it records.`)
    expect(page).toContain(`it changes to "${PLAY}", with "${SAVE}" and "${DISCARD}" beside it, and "${CLOSE}" if the recording is kept.`)
    expect(page).toContain(`"${DISCARD}" also deletes the kept copy. "${CLOSE}" leaves it kept, and so does leaving ${RECORD}.`)
    expect(page).toContain(`has no "${DISCARD}".`)
  })

  it('names the command of the list, where it stands, and the three buttons of a row as the app names them', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`the command "${RECORDINGS_COMMAND.title}" opens their list. Find it under "${MORE}" in the ${SIMPLE_UI}, or in the list of commands.`)
    expect(page).toContain(`three buttons: "${TAKE_LIST.play}", "${TAKE_LIST.saveAgain}" and "${TAKE_LIST.forget}". "${TAKE_LIST.forget}" asks you to confirm first.`)
    expect(page).toContain(`A kept recording plays and saves ${PLAYS_ON_ITS_DRAWING.replace(/^Plays /, '')}.`)
  })

  it('names the kinds in the order they are offered, the one chosen first and the two sizes as the window names them', () => {
    const page = onOneLine(read(PAGE))
    const [first, second, third] = TAKE_KINDS.map((kind) => FORMAT_NAME[kind])
    expect(page).toContain(`Press "${SAVE}" to open the Export window with "${whatName(RECORDING)}" selected.`)
    expect(page).toContain(`You can save as ${first}, ${second} or ${third}, and ${FORMAT_NAME[TAKE_FILM_FIRST.kind]} is selected first.`)
    expect(Object.keys(SIZE_NAMES)).toHaveLength(2)
    expect(page).toContain(`There are two sizes. "${SIZE_NAMES.recorded}" keeps `)
    expect(page).toContain(`side. "${SIZE_NAMES.fullHd}" is `)
    expect(page).toContain(`the window points you to ${FORMAT_NAME[TAKE_FILM_FIRST.kind]} instead.`)
  })

  it('names every word that a tick can bear, Hover first and on, what the tick Pointer draws and the sentence under the ticks as the window says them', () => {
    const page = onOneLine(read(PAGE))
    const tools = [toolsTickSays(true, false), toolsTickSays(false, true), toolsTickSays(true, true), toolsTickSays(false, false, false, true), toolsTickSays(false, false, false, true, true)].map((says) => says?.word)
    const labels = [labelsTickSays(true, false), labelsTickSays(false, true), labelsTickSays(true, true)].map((says) => says?.word)
    expect(page).toContain(`"${HOVER_TICK}" is on and the others are off until you change them.`)
    expect(bulletsOf(partUnder(read(PAGE), 'Choose what the video shows')).map((bullet) => /"([^"]+)"/.exec(bullet)?.[1])).toEqual([HOVER_TICK, POINTER_TICK, tools[0], labels[0]])
    expect(page).toContain(`- "${POINTER_TICK}" d${POINTER_SHOWS.slice(1)}`)
    expect(page).toContain(`- "${tools[0]}", "${tools[1]}", "${tools[2]}", "${tools[3]}" or "${tools[4]}" `)
    expect(page).toContain(`- "${labels[0]}", "${labels[1]}" or "${labels[2]}" `)
    expect(page).toContain(`The app calls them ticks, and says under them: "${VIDEO_SHOWS}"`)
  })

  it('says what no video shows: the box that selects several shapes, a pulled connector, a typed name, and the bars and menus of the app', () => {
    const said = 'No video shows the box that you drag to select several shapes, a connector while you pull it, a name while you type it, or the bars and menus of the app.'
    expect(onOneLine(read(PAGE))).toContain(said)
  })

  it('says each figure as the code holds it, and no other number of megabytes', () => {
    const page = onOneLine(read(PAGE))
    const { fps, gifFps, side, fullHd } = TAKE_FILM
    expect(page).toContain(`for up to ${TAKE_MOST_MS / 60_000} minutes.`)
    expect(page).toContain(`up to ${side} pixels on its longest side.`)
    expect(page).toContain(`${fullHd.width} by ${fullHd.height} pixels, with the whole canvas inside.`)
    expect(page).toContain(`A video has ${fps} frames per second, and a ${FORMAT_NAME.gif} has ${gifFps}.`)
    expect(page).toContain(`A ${FORMAT_NAME.gif} can be up to ${STORY_LIMITS.gifSeconds / 60} minute long.`)
    expect(page).toContain(`in the folder \`${RECORDINGS_FOLDER}\` of the workspace.`)
    expect(BOUNDS.takeBytes).toBe(TAKE_MOST_BYTES)
    const kept = [`${BOUNDS.takes} recordings and ${BOUNDS.folderBytes / MB} MB`, `${TAKE_MOST_BYTES / MB} MB`]
    expect(page).toContain(`The folder holds up to ${kept[0]}, and one recording can be up to ${kept[1]}.`)
    const script = `${SCRIPT_BOUNDS.bytes / MB} MB`
    expect(page).toContain(`The video can be up to ${SCRIPT_BOUNDS.seconds} seconds long, or ${SCRIPT_BOUNDS.gifSeconds} as a ${FORMAT_NAME.gif}. The script can be up to ${script}.`)
    expect(page).toContain(`The size is ${STAGE_SIZE.width} by ${STAGE_SIZE.height} pixels unless the command asks for another:`)
    expect(page.match(/\d+ MB/g)).toEqual([`${BOUNDS.folderBytes / MB} MB`, kept[1], script])
  })

  it('writes lines to type that name commands and options of the command line, and links the pages of the command line and of the MCP server', () => {
    const typed = linesToType()
    expect(typed.map(({ command }) => command)).toEqual(['view', 'export', 'export', 'export'])
    for (const { command, rest, options } of typed) {
      const known = COMMANDS.find((one) => one.name === command)
      expect(Object.keys({ ...GLOBAL_OPTIONS, ...known?.options }), rest).toEqual(expect.arrayContaining(options))
    }
    const [, verb] = typed[0].rest.trim().split(' ')
    expect(verb).toBe('record')
    expect(COMMANDS.find((one) => one.name === 'view')?.verbs?.names).toContain(verb)
    expect(typed.slice(1).map(({ rest }) => rest.includes(`--what ${RECORDING}`))).toEqual([true, true, true])
    for (const file of FOR_THE_REST) expect(read(PAGE), file).toContain(`[${file}](${file})`)
  })

  it('README.md links the page once, in a bullet of its part Features, and keeps its length', () => {
    const link = `(${PAGE})`
    expect(read('README.md').split(link)).toHaveLength(2)
    expect(bulletsOf(partUnder(read('README.md'), 'Features')).filter((bullet) => bullet.includes(link))).toHaveLength(1)
    expect(read('README.md').trimEnd().split('\n').length).toBeLessThanOrEqual(README_MOST_LINES)
  })
})
