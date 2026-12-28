/**
 * Which signs of a stranger's line draw nothing, and where such a sign stays because the signs beside it are
 * drawn otherwise without it. The one place of both lists: whatever reads or shows a text of a pack asks it, so
 * a name reads alike wherever it is said.
 */

/**
 * The signs that draw nothing, as the inside of a character class: each is one that Unicode says is ignored where
 * it stands (the signs that join signs, the fillers of Hangul, the selectors of variation, the tags), the Braille
 * pattern with no dot (U+2800), which is a sign and no blank and draws nothing, or one of the three signs of an
 * annotation between lines (U+FFF9 to U+FFFB), which only say where such a note begins, turns and ends.
 */
const DRAWS_NOTHING = String.raw`\p{Default_Ignorable_Code_Point}\u2800\ufff9-\ufffb`

/** A text of which nothing shows: each of its signs draws nothing or is a blank. */
const SHOWS_NOTHING = new RegExp(String.raw`^[${DRAWS_NOTHING}\p{White_Space}]*$`, 'u')

/** A text as it is, or none where nothing of it shows. */
export const shown = (text: string): string => (SHOWS_NOTHING.test(text) ? '' : text)

/** What is said of an extension whose name shows nothing, wherever it is checked, planned or added: it is taken, and its id is what a person reads. */
export const NAME_SHOWS_NOTHING = 'Its name shows nothing: it goes by its id.'

/** A name as a sentence says it (`said`), with the id after it in round marks where the name shows nothing: the id is what it goes by. */
export const saidWithId = (name: string, said: string, id: string): string => (shown(name) === '' ? `${said} (${id})` : said)

/** A letter that shows, an accent that shows, and a picture mark. */
const LETTER = String.raw`(?![${DRAWS_NOTHING}])\p{L}`
const LETTER_OR_ACCENT = String.raw`(?![${DRAWS_NOTHING}])[\p{L}\p{M}]`
const PICTURE = String.raw`\p{Extended_Pictographic}`

/**
 * Where a sign that draws nothing changes how the signs beside it are drawn, and so stays: what an honest pack
 * writes draws as it is written. Each line is one such sign, by what stands before it and after it.
 */
const STAYS = [
  // A joiner between two letters (Persian and Hindi write one) and between the pictures of one emoji.
  String.raw`(?<=${LETTER_OR_ACCENT})[\u200c\u200d](?=${LETTER})`,
  String.raw`(?<=[${PICTURE}\p{Emoji_Modifier}]\ufe0f?)\u200d(?=${PICTURE})`,
  // The selector that draws a mark as a picture or as a letter, after a picture mark and in a key cap.
  String.raw`(?<=${PICTURE})[\ufe0e\ufe0f]`,
  String.raw`(?<=[0-9#*])\ufe0f(?=\u20e3)`,
  // A selector of a variant after an ideograph; one after a Mongolian letter, and the vowel separator there.
  String.raw`(?<=\p{Ideographic})\p{Variation_Selector}`,
  String.raw`(?<=(?=\p{L})\p{Script=Mongolian})[\p{Variation_Selector}\u180e]`,
  // The tag letters of a flag, after its black flag: a line keeps those of the three flags alone.
  String.raw`(?<=\u{1f3f4}[\u{e0020}-\u{e007e}]{0,5})[\u{e0020}-\u{e007f}]`,
  // The Braille pattern with no dot between two signs of braille: the blank between two words.
  String.raw`(?<=[\u2801-\u28ff])\u2800(?=[\u2801-\u28ff])`,
].join('|')

const GOES = String.raw`(?!${STAYS})[${DRAWS_NOTHING}]`
const BLANK = /\p{White_Space}/u

/** A run of signs that go, with the blanks between them and after them. */
const RUN_THAT_GOES = new RegExp(String.raw`(?:${GOES})+(?:\p{White_Space}*(?:${GOES})+)*\p{White_Space}*`, 'gu')

/**
 * A line without the signs that draw nothing, wherever they stand. Where blanks stood in a run of them one blank
 * is left, and none after a blank or at an end of the line.
 */
function withoutWhatDrawsNothing(line: string): string {
  return line.replace(RUN_THAT_GOES, (run, at: number) => (BLANK.test(line[at - 1] ?? ' ') ? '' : (BLANK.exec(run)?.[0] ?? ''))).trim()
}

/** How a line that is longer than `most` characters is cut: with the mark of a cut as its last character (`boundedTo`), or with none (`cutTo`). */
export type Cut = (line: string, most: number) => string

/**
 * A line without the signs that draw nothing, `most` characters at the most: they are out before it is measured.
 * A longer one is cut by `cut`; a sign that stayed for the sake of what was cut after it goes too.
 */
export function drawnWithin(line: string, most: number, cut: Cut): string {
  const drawn = withoutWhatDrawsNothing(line)
  const within = cut(drawn, most)
  return within === drawn ? drawn : withoutWhatDrawsNothing(within)
}

const EACH_THAT_DRAWS_NOTHING = new RegExp(`[${DRAWS_NOTHING}]`, 'gu')

/** A text without any sign that draws nothing, also those that stay in a line as it is shown: what two names are held against each other by. */
export const withoutEachThatDrawsNothing = (text: string): string => text.replace(EACH_THAT_DRAWS_NOTHING, '')
