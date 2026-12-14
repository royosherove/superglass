import { browserKey, readItem, writeItem } from '../../store/browserMemory'

/** The one thing that the card keeps in the browser: the version that its cross closed. It is compared, never drawn. */
const SKIPPED_KEY = browserKey('update.skipped')

export const skippedVersion = (): string | null => readItem(SKIPPED_KEY)

/** A browser that can keep nothing keeps nothing, quietly. */
export function skipVersion(version: string): void {
  writeItem(SKIPPED_KEY, version)
}
