import { LONGEST_SHOWN, showWhole } from '../src/api/fields'
import { commandName } from './host/installed'
import { LONGEST_PATH } from './pathSaid'

/**
 * A text that someone else wrote, in a line that the command line prints for a person to paste into a shell. A
 * shell reads such a line before the command does: `$` and a backquote run something, `!` is the shell's
 * history, `%` names a variable in the shell of Windows, and the command itself reads a first hyphen as an
 * option. Where the command is a file that the shell of Windows runs, that shell reads the line once more,
 * without its double marks: there `&` and `|` end a command and `<` and `>` name a file. So the rule is a list
 * of what is let through, not of what is kept out.
 */

/** A letter of any script with the marks that are written on it, a digit, the blank, or one of twenty-one marks that no shell reads between double marks. */
const PLAIN = /^[\p{L}\p{M}\p{N} #'()*+,./:;=?@[\]_{}~-]$/u

/**
 * A text as it stands in a line to copy: between double marks where a shell hands it on to the letter, else
 * `place`, which says what belongs there. It is let through only where it names something (an empty text
 * names nothing), is no longer than `longest` (what a message says whole, unless the caller knows the text for
 * a path and hands a path's bound), holds no control and no mark that no person sees, does not begin with a
 * hyphen, and where every character of it is on the list. The length is bound before a character is looked at.
 */
export function toCopy(text: string, place: string, longest = LONGEST_SHOWN): string {
  const between = `"${text}"`
  const whole = text !== '' && text.length <= longest && showWhole(text) === between
  return whole && !text.startsWith('-') && Array.from(text).every((character) => PLAIN.test(character)) ? between : place
}

/** A command over a diagram, for a person to copy: it names the diagram as it was typed, only where a shell hands it on as it is. `place`: the place that was typed (`placeTyped` in ./many.ts), behind it. */
export const commandOver = (command: string, diagram: string, place = ''): string => `${commandName()} ${command} ${toCopy(diagram, '<the diagram>', LONGEST_PATH)}${place}`
