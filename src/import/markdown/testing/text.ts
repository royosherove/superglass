/** A run of one mark, made from its number: 96 is a backtick, 126 a tilde. */
export const run = (length = 3, mark = 96): string => String.fromCharCode(mark).repeat(length)

/** A fenced block as a Markdown file writes it: the fence with its tag, the lines, the same fence again. */
export const fenced = (tag: string, body: string, fence = run()): string => `${fence}${tag}\n${body}${body.endsWith('\n') || body === '' ? '' : '\n'}${fence}\n`

/** A Markdown file: a heading, then each part after a line of words. */
export const page = (...parts: readonly string[]): string => ['# Plan\n', ...parts].join('\nSome words.\n\n')

/** The bytes of a text. */
export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
