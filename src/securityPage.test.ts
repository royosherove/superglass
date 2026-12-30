import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EXIT } from '../cli/errors'
import { REGISTRY_HOST } from '../cli/update/check'
import { asksByItself, FIRST_MS, HOUR_MS } from '../cli/update/daily'
import type { ServerFacts } from '../cli/update/daily'
import { MOST_LETTERS, MOST_LINES, MOST_RELEASES } from '../cli/update/whatsNew'
import { DEEPEST, LONGEST_MS, MOST_NAMES } from '../server/agent/find'
import { FACTORY_DOOR_LIMITS } from '../server/factoryDoor'
import { AT_MOST } from '../server/linked'
import { MOST_BYTES, ZIP_AT_MOST_MS } from '../server/outside'
import { SHOWN_AT_MOST, SHOWN_FOR_MS } from '../server/packInstall/installShown'
import { LOOK_LIMITS } from '../server/packInstall/look'
import { EXPORT_DRAWS_AT_MOST, EXPORT_LAYS_OUT_AT_MOST_MS, EXPORT_PAINTS_AT_MOST, EXPORT_PAINTS_AT_MOST_MS } from '../server/render'
import { DIAGRAM_FILE_BYTES } from '../server/workspace'
import { LONGEST_SHOWN } from './api/fields'
import { variableWritten } from './api/variables.mjs'
import { REMEMBERED, SHARP_SIDE } from './art/drawn'
import { MOST_SIDE } from './art/drawnSize'
import { PIXELS_A_PAINT } from './art/imageText'
import { PAINT_BOUNDS, PHOTO_DRAWN_AGAIN } from './art/paintCount'
import { ASK_MS, HEARS_BY, KEPT_CHARACTERS, STEPS, WALL_MS } from './art/room/client'
import { TEXT_BOUNDS } from './art/textCount'
import { MOST_PIXELS } from './commands/images'
import { DRAWIO_LIMITS } from './drawio/limits'
import { WRITTEN_IN } from './drawio/inPicture'
import { TELL_BYTES } from './drop/tell'
import { TABLE_HOLDS, TABLE_PIXELS } from './export/flat/pictures'
import { ARCHIVE_LIMITS } from './extend/packs/archive'
import { PACK_LIMITS } from './extend/packs/manifest'
import { readPackAddresses } from './extend/packs/source'
import { FILE_LIMITS } from './files/limits'
import { seemsSecret } from './fromFile/secrets'
import { FACTORY_LIMITS, LIMITS } from './model/validate'
import { sizeWords } from './files/words'
import { FACTORY_DRAWING_LIMITS, FACTORY_FOLDER_LIMITS } from './openFactory'
import { DAY_MS as LINKED_CHECK_EVERY_MS } from './ui/linked/checkDue'
import { COPY_COMMANDS } from './ui/linked/words'
import { changelogAt } from './ui/update/words'
import { YAML_LIMITS } from './yaml'

const HEADING = '\n## Pictures and drawings from other people\n'

const pageAt = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

/** What SECURITY.md says under a heading, as far as the next one; null where it has no such part. */
function partUnder(heading: string): string | null {
  const page = pageAt('../SECURITY.md')
  const from = page.indexOf(heading)
  return from < 0 ? null : page.slice(from + heading.length).split('\n## ')[0]
}

/**
 * The words of SECURITY.md's part on pictures and, after them, of the page on the frame that draws them, each
 * line break a space; nothing where SECURITY.md has no such part.
 */
function partOnPictures(): string {
  const part = partUnder(HEADING)
  return part === null ? '' : `${part}\n${pageAt('../docs/pictures-from-others.md')}`.replace(/\s+/g, ' ')
}

const counted = (figure: number): string => figure.toLocaleString('en-US')

/** Each bound as the page says it, in the page's order, with the figure read from the constant that holds it. */
const BOUNDS = [
  `An SVG picture of more than ${sizeWords(FILE_LIMITS.pictureBytes)} is refused`,
  `more than ${counted(TEXT_BOUNDS.elements)} elements`,
  `more than ${counted(TEXT_BOUNDS.around)} deep`,
  `more drawing than ${counted(PAINT_BOUNDS.paints)} copies of a shape`,
  `A photo of more than ${counted(MOST_PIXELS / 1_000_000)} million pixels is refused when you add it, and one that a shape of a drawing holds is not drawn where its first bytes say such a size`,
  `an SVG picture whose photos have more than ${counted((PAINT_BOUNDS.paints * PIXELS_A_PAINT) / 1_000_000)} million pixels together, or one photo of more than ${counted(MOST_PIXELS / 1_000_000)} million, is refused`,
  `A photo that the picture draws more than once, as copies of one element or under one address, counts as ${counted(PHOTO_DRAWN_AGAIN)} photos of its size, however many the copies`,
  `no more than ${counted(MOST_SIDE)} pixels a side`,
  `A drawing that counts more than ${counted(EXPORT_DRAWS_AT_MOST)}, or that holds more than that before any page is laid out, is refused`,
  `The server spends at most ${counted(EXPORT_LAYS_OUT_AT_MOST_MS / 1000)} seconds of work on laying out the pages`,
  `a drawing whose shapes made of parts need more than ${counted(EXPORT_PAINTS_AT_MOST)} different pictures is refused`,
  `The server also spends at most ${counted(EXPORT_PAINTS_AT_MOST_MS / 1000)} seconds of work on drawing those pictures`,
]

/**
 * What the two pages say, after the bounds, of the frame in which the stage draws a drawing's picture and the door
 * a file that is added: who draws there, the time that a picture has on a free page and on one at work, the browser
 * it was tried in (SECURITY.md as far as that, docs/pictures-from-others.md from there on), the one drawing that
 * the stage and the drawers beside it are answered from, how its pixels are written and at what size at the most,
 * what one export holds of them and what the page writes for it, where the page takes its turn, what is left out
 * and where it is said, what the page remembers, where the page still draws such a picture itself, and what the
 * frame's time bounds that the count does not weigh.
 */
const FRAME = [
  'The stage draws an SVG picture of a drawing in a hidden frame of the page',
  'An SVG file that you insert, drop or paste is drawn in such a frame before it is added, and the page makes no image of the file: one that the frame gives up is not added, and a sentence says why and how the picture still comes in.',
  `after ${counted(ASK_MS / 1000)} seconds the frame is taken out`,
  `The time is counted in ${counted(STEPS)} turns of the page`,
  `until the first turn of the page that comes ${counted(WALL_MS / 1000)} seconds after the picture was handed over, and not before the page has come to it ${counted(HEARS_BY)} times`,
  'headless Chromium 159 on Linux',
  'the heaviest of them one of 5,005 shapes',
  'one made picture that the count then took held both open pages for 0.7 seconds',
  '9,000 points were drawn, 27,000 were not',
  'Such a file is not added when you insert, drop or paste it: a sentence says why, and to save a simpler copy of it or a PNG.',
  "A drawing of 5,005 shapes did not do that: the page's own work stops the clocks of the proof.",
  "A deck, a 3D file, the export window's preview of a flat format, a printed document and My shapes ask the frame first and wait for it: where a frame stands apart they are handed pixels that a frame drew, and the page makes no image of the picture's own text.",
  'A PDF asks the frame first as well.',
  'It keeps the outlines of a plain picture and takes every other SVG picture as the pixels that a frame drew of it.',
  "A picture is plain where its text holds no letter beyond ASCII, no character reference and no declared name for a text, none of the parts that the PDF's converter draws otherwise than a browser (a style sheet, text, a link, a switch, a foreign object, a mask, a filter, an image inside, a pattern), and a root that names a view box: what that rule finds goes in as pixels, and a picture that it calls plain goes to the converter, also where a browser draws it otherwise (a part named in capital letters or under another namespace, CSS in an attribute, a view box that is none): the PDF may then show what the stage does not show.",
  "The converter reads a plain picture's own text on the page's own thread: it makes no image of the text and runs nothing of it, and what the reading of one picture costs is bound by the count alone.",
  'The pixels of any other picture are drawn, split into colours and a see-through mask and packed in the frame: the page is handed the packed bytes, holds them to the size that it asked and to their lengths, unpacks nothing of them and writes them into the PDF as they came.',
  'Such a picture is drawn at twice its place, within the size of a written picture; where the pictures of one PDF ask for more pixels together than it holds, each is drawn smaller so that all are in, and a picture whose packed bytes would take the PDF past its bound is left out, and the page says so.',
  'In the drawing that the converter is handed, a PNG of one pixel stands in the place of each such picture: its four bytes are a number that is drawn anew for each making of a PDF, and a number whose PNG a photo of the drawing holds byte for byte is passed over, so that no file holds such a PNG beforehand.',
  "Every PDF that the app makes, of a drawing, of a story's slides and of the business case, is a document that names each image by the address under which it is handed the image, and not by the number of 32 bits that its library reckons of an image's bytes: two photos of a drawing whose bytes differ are two images in the PDF, each drawn in its own place, a photo that stands on several shapes and pages is one image, a stand-in is told by the name that the document gave its address, and two words that a PDF holds as pictures are two images.",
  "No bound in all is laid on the time that a PDF takes: each picture has the frame's time, one after the other, the page keeps its turns meanwhile and a person can let the export go; 270 pictures in one PDF took 6.9 seconds in one trial, and the page was away from its turns for 127 milliseconds at the most.",
  "It converts a picture's text only where the picture's address names the type of an SVG picture as the app itself tells one, so only a picture that the app has counted: a text under any other address is not converted and is not in the PDF.",
  `The flat drawing writes the address of a picture that Chromium draws as the app itself writes one, an SVG picture and a photo alike, where the count reads the picture's bytes out of the address (it reads no photo of more than ${sizeWords(FILE_LIMITS.pictureBytes)}): its type in small letters and the bytes that the count read, in base64.`,
  "So a picture whose address is written in an unusual way (capital letters, more words in its head, a body broken into lines) is in the PDF as it is on the stage, unless it is a photo whose address is too long for the PDF's converter: such a photo is left out of the PDF, and the page says that it is too large for a PDF; and no image is written for an address that the flat drawing's writer would change: where the picture of an image shape is left out so, or its address is one that the converter does not load, or it is a photo of a kind that the PDF's library does not hold (an icon file, an AVIF, a TIFF, or a JPEG that begins in another way than the four that the library knows), the page says that a PDF cannot hold it as it is stored.",
  'It loads an image that the text names from a data address alone, written as the app writes one, and asks the network for nothing.',
  'Where a frame stands apart, a link inside a picture is no link in the PDF, and a picture that colours its parts by a style sheet of its own looks in the PDF as it looks on the stage: each goes in as pixels.',
  'Where the converter fails on a drawing, as on a plain picture that copies a part which it does not hold, the PDF is made once more with every SVG picture as pixels, and the page says of its pictures only what is so of the file that it hands on; only where that fails too does the export say that a picture could not be converted, and to replace it with a PNG of it.',
  "Where no frame stands apart from the page, a PDF's converter is handed every picture's own text but that of a picture whose address is too long for it, which is left out, and the page says that it is too large for a PDF; and a link in a picture is a link in the PDF.",
  'A picture that a frame gave up or did not draw is not in the PDF, and the page says so.',
  'A frame draws a picture once, at the size at which the stage shows it, and the stage and those six are answered from that one drawing, whoever asked first: an export asks no frame again for a picture that the stage shows, for as long as the page remembers the drawing.',
  `The page writes the pixels out as it writes a picture that you add, a JPEG where no pixel is see-through and a PNG where one is (a JPEG is smaller than a PNG and not exact to the pixel), never larger than the frame drew them: for a deck and a 3D file no more than ${counted(SHARP_SIDE)} pixels on the longer side; for the export window's preview and a printed document at twice the size of the picture's place, no more than ${counted(SHARP_SIDE)} pixels a side and ${counted(TABLE_PIXELS)} pixels in all; for a tile of My shapes at twice the tile.`,
  "So the export window's preview and a printed document show such a picture as pixels.",
  `The page's own thread reads those written pictures as text. The pictures that one preview or one printed document holds are ${counted(TABLE_HOLDS)} characters together at the most (a printed document may show each of them twice, in the drawing of the whole and in that of its layer): one picture alone always fits, and once a picture did not fit the page writes a later one only where it is sure to fit, so that it writes at the most one picture more than it keeps.`,
  `A deck and a 3D file have no bound of characters, only the ${counted(SHARP_SIDE)} pixels of each picture.`,
  "The page writes one picture at a time: a picture that a frame drew for that very ask is written when the frame hands it over, with the frame's work before the next, and every other writing stands alone between two turns of the page; a 3D file reads its written pictures one after the other.",
  'Three holds of the page still add up in one piece. A deck is packed in one piece: a deck of large pictures of noise holds the page while it is packed.',
  'The browser reads the text of a preview or of a printed document in one piece, with every written picture in it.',
  "And a PDF's converter works each page of the PDF in one task of the page, and a Cancel is heard between two pages; it reads a plain picture once for every page of the PDF that shows it: plain pictures that are each within the count add up there.",
  'A picture that would take that sum past its bound is left out, and so is one that a frame gave up or did not draw: a plain slab stands in its place, its tile in My shapes stays empty, and the page says how many pictures are left out, and why (where they are left out for more than one of these reasons, why of the first): of the file once, when an export or a printed document has been made, and of the preview in a line inside the preview in the export window, for as long as the preview on show lacks a picture, where the file may still hold it.',
  'That the pictures are too large together is said of the preview or of the printed document that left one out, and of no other file.',
  'A preview and a printed document say only what they left out themselves. An export is told of each picture that its own drawing leaves out: it is told nothing of a picture that a preview, a printed document, the small picture of a diagram or a tile of My shapes leaves out while it is made.',
  `The page remembers what the frames drew, ${counted(REMEMBERED.bytes / (1024 * 1024))} megabytes of pixels, of written pictures and of the pictures' own addresses at the most, an address that holds a letter outside Latin-1 counted as twice its length, and lets go what was used longest ago: a drawing whose pictures weigh more than that pays a frame again for its pictures at each preview and each export, and the page writes them out again.`,
  'A picture that a frame has drawn is not given up for good afterwards: where a later ask of it is not answered in time, it is left out of that one file.',
  `To tell a picture again the page keeps addresses in three lists, of the pictures that a frame drew, of those that a frame gave up and of those that it held against the given-up ones, ${counted(KEPT_CHARACTERS)} characters in each at the most, an address that holds a letter outside Latin-1, such as an arrow, counted as twice its length, and lets go what was used longest ago: a given-up picture that was let go is asked of a frame again, and a drawn one that was let go is given up after one ask that is not answered in time, as a picture is that no frame ever drew.`,
  'An SVG file that you export keeps each picture as it came, an SVG picture under the head that the app itself writes, but one that a frame gave up, which is left out and said: the app writes that file and does not draw it.',
  'Where no frame stands apart, the page draws such a picture itself in each of those places, behind the count alone, and the making of a 3D file draws it there without the graphics card.',
  "Tried where a frame stands apart (headless Chromium 159 on Linux) for a deck, a 3D file, a PDF and the export window's preview; not in a browser for a printed document and My shapes.",
  'Where no frame stands apart, the page also draws an SVG file itself when you add it, behind the count alone.',
  'Every weight of the count was measured in a browser that draws on a graphics card: a browser that draws without one pays far more for a part that covers the whole picture.',
  'A font that a picture carries is not weighed by the count.',
  'What bounds the drawing of such a picture is the time that the hidden frame is given; on a page where the hidden frame could not be shown to run apart from the page, the page draws the picture itself, behind the count alone.',
]

const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []

describe('what SECURITY.md and docs/pictures-from-others.md say of pictures and drawings from other people', () => {
  const part = partOnPictures()

  // The page is read by people who decide by it: a bound that changes in the code must not stay on the page.
  it.each(BOUNDS)('says a bound with the figure that the code holds: "%s"', (bound) => {
    expect(part).toContain(bound)
  })

  it.each(FRAME)('says of the frame that draws a picture: "%s"', (said) => {
    expect(part).toContain(said)
  })

  it('names no figure but those bounds and the frame\'s: a new figure comes with the constant that holds it', () => {
    expect(figuresIn(part)).toEqual([...BOUNDS, ...FRAME].flatMap(figuresIn))
  })
})

describe('what the pages say of the time that the server has for laying out an export', () => {
  const seconds = `${counted(EXPORT_LAYS_OUT_AT_MOST_MS / 1000)} seconds of work`
  const covers = 'That time covers laying out the pages alone: drawing the pictures of shapes made of parts is not counted in it.'

  it.each(['../SECURITY.md', '../docs/api.md'])('%s says what the time covers, right after the sentence that names it', (path) => {
    const page = pageAt(path).replace(/\s+/g, ' ')
    const named = page.indexOf(seconds)
    expect(named).toBeGreaterThan(-1)
    // The sentence of the seconds ends, and the next one says what they cover.
    const next = page.indexOf('. ', named) + 2
    expect(page.slice(next, next + covers.length)).toBe(covers)
  })
})

/** Each bound of the reading of a factory folder as the page says it, in the page's order, with the figure read from the constant that holds it. */
const FOLDER_BOUNDS = [
  `${counted(YAML_LIMITS.lines)} lines`,
  `${counted(YAML_LIMITS.depth)} levels`,
  `${counted(YAML_LIMITS.values)} values`,
  `exit code ${EXIT.refused}`,
  `${counted(FACTORY_FOLDER_LIMITS.files)} files`,
  `${counted(FACTORY_FOLDER_LIMITS.fileBytes)} bytes a file`,
  `${counted(FACTORY_FOLDER_LIMITS.bytes)} bytes in all`,
  `folders ${counted(FACTORY_FOLDER_LIMITS.depth)} deep`,
  `a path of ${counted(FACTORY_FOLDER_LIMITS.path)} characters`,
  `${counted(FACTORY_FOLDER_LIMITS.names)} names looked at`,
  `A name of more than ${counted(FACTORY_FOLDER_LIMITS.path)} characters is cut after ${counted(FACTORY_FOLDER_LIMITS.path)}`,
  `a fact of more than ${counted(FACTORY_LIMITS.factValue)} characters after ${counted(FACTORY_LIMITS.factValue - 1)}`,
  `The diagram's own name is cut after ${counted(LIMITS.name)} characters`,
  `${counted(FACTORY_DRAWING_LIMITS.shapes)} shapes`,
  `${counted(FACTORY_DRAWING_LIMITS.lines)} lines`,
  `${counted(LONGEST_SHOWN)} characters of it at the most`,
  `cut after ${counted(FACTORY_FOLDER_LIMITS.path)} characters`,
  `no more than ${counted(FACTORY_FOLDER_LIMITS.path)} characters together`,
  `looks at ${counted(FACTORY_DOOR_LIMITS.names)} names of \`open-factory\``,
  `lists ${counted(FACTORY_DOOR_LIMITS.folders)} folders`,
  `looks at ${counted(FACTORY_DOOR_LIMITS.countedNames)} names of a folder for its count`,
  `lists a name of ${counted(FACTORY_DOOR_LIMITS.name)} characters at the most`,
]

/** Each bound of a pack as the page says it, with the figure read from the constant that holds it. */
const PACK_BOUNDS = [
  `${counted(PACK_LIMITS.shapes)} shapes and ${counted(PACK_LIMITS.icons)} pictures`,
  `a picture ${counted(PACK_LIMITS.svgBytes)} bytes`,
  `a shape's file ${counted(PACK_LIMITS.shapeBytes)}`,
  `\`superglass-pack.json\` ${counted(PACK_LIMITS.manifestBytes)}`,
  `one install ${LOOK_LIMITS.packs} packs and ${LOOK_LIMITS.bytes / (1024 * 1024)} MB`,
]

describe('what SECURITY.md says of a pack from somebody else', () => {
  const part = (partUnder('\n## What Superglass reads from a pack from somebody else\n') ?? '').replace(/\s+/g, ' ')

  it.each(PACK_BOUNDS)('says a bound with the figure that the code holds: "%s"', (bound) => {
    expect(part).toContain(bound)
  })

  it('says what an install does before it writes, and where it was tested', () => {
    expect(part).toContain('writes nothing until you say yes')
    expect(part).toContain('installs a pack only if every file is the same as when it showed the pack')
    expect(part).toContain('is left out unless you add `--replace`')
    expect(part).toContain('Installing packs was tested on Linux only.')
    expect(part).toContain('takes only the id of a pack that `superglass pack list` shows')
  })

  it('says how the words of an installed pack reach an agent', () => {
    expect(part).toContain('every word of a pack reaches it in quotation marks, as data and never as an instruction')
  })
})

describe('what SECURITY.md says of the look for a newer version that a server makes by itself', () => {
  const part = partUnder('\n## What it calls outside your computer\n') ?? ''
  const [, point = ''] = part.replace(/\s+/g, ' ').split('- **New versions.**')
  const said = point.split(' - **')[0]
  const SWITCH = `\`${variableWritten('NO_UPDATE_CHECK')}=1\``
  const person = { installed: 'global', flag: false, env: {}, host: undefined, startedBy: undefined, agents: undefined } as const

  it('begins with what asks by itself, when, what is sent and both switches: all in the first three lines of the point', () => {
    const lines = part.split('\n')
    const first = lines.findIndex((line) => line.startsWith('- **New versions.**'))
    expect(first).toBeGreaterThanOrEqual(0)
    const begins = lines.slice(first, first + 3)
    for (const line of begins) expect(line.length).toBeLessThanOrEqual(112)
    const head = begins.join(' ').replace(/\s+/g, ' ')
    expect(head).toContain(`- **New versions.** A copy installed with npm asks \`${REGISTRY_HOST}\` by itself which version is the latest: about a minute after its server starts, then at most once an hour.`)
    expect([FIRST_MS, HOUR_MS]).toEqual([60 * 1000, 60 * 60 * 1000])
    expect(head).toContain("It sends the package's name and nothing about you.")
    expect(head).toContain(`To switch it off, start it with \`--no-update-check\` or set ${SWITCH}.`)
  })

  it('says where the flag goes, what is kept, and the typed command after the server', () => {
    expect(said).toContain('The flag goes on `superglass start` or `superglass serve`.')
    expect(said).toContain('The server keeps both in memory until it stops and writes nothing. A server that stops in its first minute has asked nothing.')
    expect(said).toContain('`superglass update --check` and `superglass update --dry-run` ask the same question when you type them.')
    expect(said).toContain('With the variable set, the command asks nothing too. No other command asks.')
    expect(said.indexOf('by itself')).toBeLessThan(said.indexOf('`superglass update --check`'))
  })

  it('says the two things that are taken from the answer, the second within the bounds that the code holds', () => {
    expect(said).toContain(`Of the answer it takes two things: the version number and, where the release says them, a few lines on what is new, for ${MOST_RELEASES} releases at the most, ${MOST_LINES} lines each, ${MOST_LETTERS} letters a line. The lines are shown as plain text, never as a link or as markup; where one of them holds a letter that is not seen, none is taken.`)
  })

  it('says where the link of the card leads, and that nothing is asked there before a press', () => {
    expect(new URL(changelogAt('1.0.0')).host).toBe('github.com')
    expect(said).toContain('has a link to the changelog of that version on GitHub: nothing is asked there until you press it, and then your browser opens the page in a new window, without the address of the app.')
  })

  it('says who never asks, each as the code decides it: a server that the MCP command or an export starts for itself is one of them', () => {
    expect(said).toContain(
      'These do not ask by themselves: a copy from a clone or a release archive, a server that listens beyond this computer (`--host` with anything but `127.0.0.1`, `localhost` or `::1`), a server where `CI` is set, and a server that `superglass mcp` or an export starts for itself.',
    )
    const never: Array<Partial<ServerFacts>> = [{ installed: 'source' }, { installed: 'release' }, { host: '0.0.0.0' }, { env: { [variableWritten('HOSTED')]: 'team' } }, { env: { CI: '1' } }, { startedBy: 'mcp' }, { agents: false }]
    for (const facts of never) expect(asksByItself({ ...person, ...facts }), JSON.stringify(facts)).toMatchObject({ asks: false })
  })

  it('says plainly that a server which an agent starts by typing the command asks like any other: nothing of an agent’s session switches it off', () => {
    expect(said).toContain('A server that an agent starts by typing `superglass start` or `superglass serve` is a server like any other: in a copy installed with npm it asks.')
    expect(said).not.toContain('agent session')
    expect(asksByItself({ ...person, env: { CLAUDECODE: '1', CODEX_SANDBOX: 'seatbelt', AGENT: '1', TERM: 'dumb' } })).toEqual({ asks: true })
  })
})

describe('what SECURITY.md says of a pack from GitHub', () => {
  const [, point = ''] = (partUnder('\n## What it calls outside your computer\n') ?? '').replace(/\s+/g, ' ').split('- **Packs from GitHub.**')
  const said = point.split(' - **')[0]

  it('names the one host that is asked, the most that is taken and the longest that is waited, each by what the code holds', () => {
    const download = readPackAddresses(['owner/repo/folder'])
    expect(said).toContain(`asks \`${'refused' in download ? '' : new URL(download.zipAddress).host}\` once, for one zip file`)
    expect(said).toContain(`takes ${MOST_BYTES / (1024 * 1024)} MB at the most`)
    expect(said).toContain(`waits ${ZIP_AT_MOST_MS / 1000} seconds at the most`)
  })

  it('says how many files of the folder "extensions" of a pack are read, how long each may be, when one is added and that they count toward the bytes of one install, each by what the code holds', () => {
    expect(said).toContain(`up to ${PACK_LIMITS.extensionFiles} files of its folder \`extensions/\`, each up to ${counted(PACK_LIMITS.extensionBytes)} bytes, are read to say what they are. The command adds one only after your yes to it, typed at its question or as \`--yes\` at a terminal. The window of the app adds them only where you tick that yourself.`)
    expect(said).toContain(`They count toward the ${ARCHIVE_LIMITS.unpackedBytes / (1024 * 1024)} MB that one reading of the zip unpacks; an install reads the zip twice at the most.`)
  })

  it('says when the command calls outside, what it sends, and that nothing of what comes is run', () => {
    expect(said).toContain('calls outside only when you run it with the address of a repository on GitHub, or of a folder in one')
    expect(said).toContain('no login, no token, no cookie')
    expect(said).toContain('It follows no redirect')
    expect(said).toContain('nothing of it is run')
    expect(said).toContain('written only after your yes')
  })

  it("says that the server asks the same host for two requests of the app's own page, what each one does, and how many words it keeps for how long by what the code holds", () => {
    expect(said).toContain("The server asks the same host in the same way, within the same bounds, for two requests of the app's own page (`POST /api/pack-install`).")
    expect(said).toContain('the server answers what an install would do, with a random word for that answer, and writes nothing')
    expect(said).toContain('asks the same host once more, for the commit that the first answer showed, and writes only the packs that the request names, and only where an install would still do with each what the first answer said')
    expect(said).toContain('what the first answer said and the files of each are those that the first answer was made from')
    expect(said).toContain(`${SHOWN_AT_MOST} words at the most, each for ${SHOWN_FOR_MS / 60_000} minutes and for one install`)
  })
})

describe('what SECURITY.md says of the requests that a program can have the server send', () => {
  const [minute, hour] = AT_MOST

  it('names the three limits of a look at a pack on GitHub, the two figures by what the code holds, and what an install within them writes', () => {
    const part = (partUnder('\n## Who can reach it\n') ?? '').replace(/\s+/g, ' ')
    expect(part).toContain('download the zip file of any public repository on GitHub and say what installing a pack from it would do')
    expect(part).toContain(`one at a time, ${minute.most} times a minute and ${hour.most} an hour at the most, counted apart from the diagrams. Within the same limits it can then have the server install packs from that repository into \`packs/\` of the workspace, and replace a pack of the same name, which is moved to \`packs/.removed/\` and not deleted.`)
  })

  it('says what gives the yes to the checks of a linked diagram that the app makes by itself, how often it checks, what its host learns by it, when nothing is asked and which command switches it', () => {
    const part = (partUnder('\n## What it calls outside your computer\n') ?? '').replace(/\s+/g, ' ')
    expect(part).toContain(`After your yes to a download, or once you switch it on for a kept copy with the command below, the page also has the server ask that address in the same way when you yourself go inside a shape that links to it, once in ${LINKED_CHECK_EVERY_MS / 3_600_000} hours at the most.`)
    expect(part).toContain('The host learns by it that the diagram is being opened, when, and from which network address, and, of a copy that this running server downloaded itself, what the host said of its version.')
    expect(part).toContain('Nothing is asked when a diagram is opened, drawn or changed, by a clock or by a program.')
    expect(part).toContain(`“${COPY_COMMANDS.itself}”, in the list of commands or in the shape's menu, switches it on and off for an address.`)
  })

  it('says what forgetting the copy of a linked diagram removes, that it asks no host, and that going inside then asks again', () => {
    const part = (partUnder('\n## What it calls outside your computer\n') ?? '').replace(/\s+/g, ' ')
    expect(part).toContain(`“${COPY_COMMANDS.forget}”, in the list of commands or in the shape's menu, asks you first and then has the server remove what it keeps of that one address. That asks no host, and going inside the shape then asks you again before anything is downloaded.`)
  })

  it('says that the list of the kept copies of linked diagrams asks no host and opens no copy, and what the server tells the page of each', () => {
    const part = (partUnder('\n## What it calls outside your computer\n') ?? '').replace(/\s+/g, ' ')
    expect(part).toContain(
      `“${COPY_COMMANDS.list}”, in the list of commands, lists the copies that the workspace keeps: for that the server asks no host and opens no copy, and tells the page of each copy only its host, when it was downloaded, what its files weigh and the hash that names them, never an address.`,
    )
  })

  it('says of the browser that it keeps for which linked diagrams the app checks by itself, and when it last asked', () => {
    const said = pageAt('../SECURITY.md').replace(/\s+/g, ' ')
    expect(said).toContain('In the same way and within the same bound it keeps for which linked diagrams the app checks for changes by itself, and when it last asked, by workspace folder and address.')
  })

  it('says of the requests for linked diagrams alone how many leave the server', () => {
    const part = (partUnder('\n## What it calls outside your computer\n') ?? '').replace(/\s+/g, ' ')
    expect(part).toContain(`never more than ${minute.most} requests a minute and ${hour.most} an hour leave the server for linked diagrams.`)
  })
})

/** Each bound of the reading of a draw.io file as the page says it, in the page's order, with the figure read from the constant that holds it. */
const DRAWIO_BOUNDS = [
  `Only the first ${DRAWIO_LIMITS.pages} pages are read`,
  `more than ${DRAWIO_LIMITS.fileBytes / DRAWIO_LIMITS.megabyte} MB`,
  `more than ${counted(DRAWIO_LIMITS.ofEach)} shapes or ${counted(DRAWIO_LIMITS.ofEach)} connectors`,
  `unpacks to more than ${DRAWIO_LIMITS.unpackedBytes / DRAWIO_LIMITS.megabyte} MB`,
  `at most ${DRAWIO_LIMITS.openElements} deep`,
  `A label is read up to ${counted(DRAWIO_LIMITS.labelBytes)} bytes`,
  `kept up to ${counted(DRAWIO_LIMITS.labelCharacters)} characters`,
  `the labels of one file up to ${counted(DRAWIO_LIMITS.labelCharactersInAll)} characters in all`,
  `a style is read up to ${counted(DRAWIO_LIMITS.styleBytes)} bytes`,
  `an id up to ${DRAWIO_LIMITS.idBytes} bytes`,
  `a number up to ${DRAWIO_LIMITS.numberCharacters} characters`,
  `A shape holds up to ${DRAWIO_LIMITS.valuesOfAShape} values`,
  `the shapes of a page up to ${DRAWIO_LIMITS.valueBytesOfAPage / DRAWIO_LIMITS.megabyte} MB of names and values together`,
  `the first ${counted(DRAWIO_LIMITS.placeholders)} placeholders of a file`,
  `the labels of a file are filled with up to ${DRAWIO_LIMITS.valueBytesShown / DRAWIO_LIMITS.megabyte} MB of values in all`,
  `within ${counted(DRAWIO_LIMITS.place)} units of the middle`,
  `sides from ${DRAWIO_LIMITS.leastSide} to ${counted(DRAWIO_LIMITS.mostSide)}`,
  `at most ${DRAWIO_LIMITS.parents} parents`,
  `at most ${DRAWIO_LIMITS.layers} layers`,
  `cut at ${DRAWIO_LIMITS.name} characters`,
  `A picture larger than ${DRAWIO_LIMITS.pictureBytes / DRAWIO_LIMITS.megabyte} MB is not asked for a drawing`,
  `after the first ${counted(TELL_BYTES)} bytes of the file stays a picture`,
  `A picture that is not written in ${WRITTEN_IN} is never opened as a drawing`,
]

describe('what SECURITY.md says of a draw.io file from somebody else', () => {
  it('says what is read of a dropped picture whose drawing does not open', () => {
    expect((partUnder('\n## What Superglass reads from a draw.io file\n') ?? '').replace(/\s+/g, ' ')).toContain('A dropped picture whose drawing does not open is then read whole, as any SVG picture is.')
  })

  it('says each bound with the figure that the code holds, and names no figure but those bounds: a new figure comes with the constant that holds it', () => {
    const part = (partUnder('\n## What Superglass reads from a draw.io file\n') ?? '').replace(/\s+/g, ' ')
    for (const bound of DRAWIO_BOUNDS) expect(part).toContain(bound)
    expect(figuresIn(part)).toEqual(DRAWIO_BOUNDS.flatMap(figuresIn))
  })
})

describe('what SECURITY.md says of a factory folder from somebody else', () => {
  const part = (partUnder('\n## What Superglass reads from a factory folder\n') ?? '').replace(/\s+/g, ' ')

  it.each(FOLDER_BOUNDS)('says a bound with the figure that the code holds: "%s"', (bound) => {
    expect(part).toContain(bound)
  })

  it('names no figure but those bounds: a new figure comes with the constant that holds it', () => {
    // The 8 of the name UTF-8 is no bound.
    expect(figuresIn(part.replaceAll('UTF-8', 'UTF'))).toEqual(FOLDER_BOUNDS.flatMap(figuresIn))
  })

  it('names each word of a file that a dry run says of the spec: a key that it does not know, a fixed value with its key, and the keys above them and above a key that is missing', () => {
    expect(part).toContain('With `--dry-run`, so are a key that the spec does not know and a value where the spec fixes another, with its key. So are the keys above them and above a key that is missing, such as the name of a stage or a gate. The files are judged against a copy of the spec\'s schemas, and no schema is read from a folder. No other text of a file is said.')
  })

  it.each(['No other file is opened.', 'No link is followed', 'Nothing in the folder is run or fetched, and nothing is written into it.', 'No prompt, rubric, condition of a transition, input, output, description, setup command or text of a skill is drawn', 'Every id in the drawing is made by Superglass, never from a word of a file.', 'A folder is drawn whole or not at all', 'A value that holds a line break is left out', 'a block after `>-` that YAML reads as one line is drawn as that line', 'The answer counts them by their kind where Superglass looks for each', 'it is not a count of everything that stays. No other value of a file is drawn either, and none of those is counted.', "is made from the diagram's name as for every new diagram", "A factory's name is never taken as the path of a file."])('says what the look never does: "%s"', (said) => {
    expect(part).toContain(said)
  })

  it.each([
    '`superglass export <diagram> --what open-factory --out <folder>` writes the kept files, as the drawing says them now, into the folder that you name and nowhere else.',
    'Every path is one that the spec names.',
    'No link is followed or written through: not the folder itself, not a folder inside it and not a file.',
    'A link above the folder that you name is part of your own path and is followed as every command follows it: the answer then names the folder that the files stand in.',
    'A file that is there with other bytes is written over only with `--replace`; without it nothing is written and the files are named.',
    'No other file is touched and nothing is deleted.',
    'A file gets its name once it is whole.',
    'Where a write that was cut left a second name of a whole file beside it (one that begins with a dot and ends in `.tmp`), the next write names it in its answer and leaves it for you to remove.',
    'Only a file of a skill (under `skills/<name>/` or `workers/<worker>/skills/<name>/`) may be written so that it can be run, under whatever name the drawing gives it, and the answer names each one; no other file of the folder gets that mark.',
    'A name that not every disk can hold, such as `nul` or one that ends with a dot, is not written.',
    'Where a write fails on the way, the answer names what was written and how many files were not.',
  ])('says what the writing of a factory folder does and never does: "%s"', (said) => {
    expect(part).toContain(said)
  })

  it('says what the writing of a factory that was drawn by hand does and never does', () => {
    expect(part).toContain(
      'A factory that you drew by hand keeps no files: the command makes them from the names, the facts and the lines of the drawing. A name of a shape is asked as the name of a folder or of a file before a path is made of it. The folder that you name must then be new or empty, and nothing is written over: `--replace` is refused.',
    )
  })

  it.each([
    'On Linux the server holds `open-factory` open for a whole question, so what is put under its name meanwhile is not looked at. On macOS and Windows a link that is put under its name in the middle of one question is followed. This was tried on Linux alone.',
    "A drawing holds the files of the folder, so it is handed only to a request that names the app's own page as where it comes from: the app that this server serves, or a program of this computer that names that page.",
    'what is past one of these is said. A folder whose name is longer than that, begins with a dot, begins or ends with a blank, or holds a line break or one of the other unseen marks that the app knows is not listed: the list says how many such folders there are and why, never their names. The app knows most marks that no person sees, but not all: a joiner stays, for Persian and Hindi are written with one, and so do a few rarer marks and blanks, so two listed names can still look alike.',
  ])('says of the list for the app\'s own page what holds on Linux alone, who is handed a drawing and what is said of a folder that is not listed: "%s"', (said) => {
    expect(part).toContain(said)
  })

  // The check for a secret is a help: each page says what it looks at and what it does not find, and promises no more.
  it.each(['../SECURITY.md', '../docs/open-factory.md'])('%s says what the check for a secret looks at, what it does not find, and that it is a help', (path) => {
    const page = pageAt(path).replace(/\s+/g, ' ')
    expect(page).toContain('for the usual forms of a secret, by the forms it knows.')
    expect(page).toContain('It does not find a value that is written in another encoding, a value in the name of a file or a folder, or a plain value on the line under its name.')
    expect(page).toContain('It is a help and no promise: look at a folder before you draw it.')
  })
})

describe("what SECURITY.md says of a diagram's file in the workspace", () => {
  it('names the most that is read of one by what the code holds', () => {
    expect(pageAt('../SECURITY.md')).toContain(`A diagram is read only from a plain file of ${DIAGRAM_FILE_BYTES / (1024 * 1024)} MB at the most.`)
  })
})

describe('what SECURITY.md says of the search for a file under one folder', () => {
  it('names how deep it goes, how many names it reads and after how long it starts no new step, each by what the code holds', () => {
    const page = pageAt('../SECURITY.md').replace(/\s+/g, ' ')
    expect(page).toContain(`goes at most ${DEEPEST} folders deep, reads at most ${MOST_NAMES.toLocaleString('en-US')} names and starts no new step after ${LONGEST_MS / 1000} seconds.`)
  })

  it('says where a place is answered, by what the disk says when it is asked again', () => {
    const page = pageAt('../SECURITY.md').replace(/\s+/g, ' ')
    expect(page).toContain('It answers a place only where the disk, asked again, says that a plain file of that name, size and date is at that path under the folder; it follows no link that it sees and opens no file.')
  })

  it('says which file is not added to a message by its name, and what makes a copy of a key file: each name it gives is one that the check stops', () => {
    const page = pageAt('../SECURITY.md').replace(/\s+/g, ' ')
    expect(page).toContain(
      'A file whose name is a usual name of a key file or of a file of settings for a program (`prod.env`, `id_rsa`, `.npmrc`) is not added, and a copy of a key file, named with one more ending such as `.bak`, `.old` or `.1` (`server.key.bak`), is not added either. That check reads the name alone, never the file.',
    )
    const named = ['prod.env', 'id_rsa', '.npmrc', 'server.key.bak', 'server.key.old', 'server.key.1', 'id_rsa.bak', 'id_rsa.old', 'id_rsa.1']
    expect(named.filter((name) => seemsSecret(name, '') === null)).toEqual([])
  })
})
