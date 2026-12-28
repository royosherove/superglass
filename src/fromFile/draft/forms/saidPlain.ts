/** Lines of a form's paragraph that are said another way: how a line begins, and what stands in its place, or nothing. */
export type OtherLines = ReadonlyArray<readonly [begins: string, line: string | undefined]>

/** A form's paragraph for a copy of the app that holds no resource type of AWS: each line that begins as listed says its other words, or is left out where it has none. */
export function saidPlain(paragraph: readonly string[], others: OtherLines): readonly string[] {
  return paragraph.flatMap((line) => {
    const other = others.find(([begins]) => line.startsWith(begins))
    return other === undefined ? [line] : (other[1] ?? [])
  })
}
