/**
 * A sign that draws nothing: every sign of the format class, every sign that a page is told to ignore, and every
 * control sign but the line feed, the carriage return and the tab. Told by its class, never by a list.
 */
const DRAWS_NOTHING = /(?![\n\r\t])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu

/** A copy of a text without the signs that draw nothing. Its lines are the lines of the text. */
export const withoutUnseen = (text: string): string => text.replace(DRAWS_NOTHING, '')

/**
 * What a check for secrets reads of a text: its letters in their compatibility form (a letter of full width, of
 * a mathematical set or in a circle is the plain letter), then without the signs that draw nothing, so that
 * neither another form of a letter nor such a sign between two letters hides anything from the check. No sign
 * becomes a line feed so: its lines are the lines of the text.
 */
export const madePlain = (text: string): string => withoutUnseen(text.normalize('NFKC'))
