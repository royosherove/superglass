/** The lines of a text: a line ends at a line feed, at a carriage return, or at the two together. */
export const linesOf = (text: string): string[] => text.split(/\r\n|\r|\n/)

/** Whether a line is a comment of one line: it begins with `'`. */
export const isComment = (line: string): boolean => line.startsWith("'")

/** Whether a line begins a comment that runs on to a later line: it begins with `/'` and holds no `'/` after it. */
export const opensComment = (line: string): boolean => line.startsWith("/'") && !line.includes("'/", 2)

/** Whether a line ends a comment that an earlier line began: it holds `'/`. */
export const closesComment = (line: string): boolean => line.includes("'/")
