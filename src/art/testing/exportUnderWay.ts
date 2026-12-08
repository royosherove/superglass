import { hearingWhatIsLeftOut } from '../drawn'

/**
 * An export that is in the making from this call until `made` is called. It draws nothing itself, so the sentence
 * that `made` answers, of what is left out of its file, holds only what other asks of the page told it meanwhile:
 * '' where none told it anything.
 */
export function anExportUnderWay(): { made: () => Promise<string> } {
  let ends = (): void => {}
  const hearing = hearingWhatIsLeftOut(() => new Promise<void>((end) => (ends = end)))
  return {
    made: async () => {
      ends()
      return (await hearing).leftOut
    },
  }
}
