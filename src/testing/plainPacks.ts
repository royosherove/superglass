import { PACKS_OFF_THE_BAR } from './makerPacks.ts'

/**
 * The packs whose small file says that they stay off the left bar until a person ticks them, and says no notice: they are no pack of a
 * cloud maker. In the order in which they join the bar: each by its folder, with its name. One more pack joins by one line.
 */
export const PLAIN_PACKS_OFF_THE_BAR: readonly { folder: string; name: string }[] = [
  { folder: 'network', name: 'Network' },
  { folder: 'programs', name: 'Files and programs' },
  { folder: 'data-platforms', name: 'Data platforms' },
  { folder: 'threat', name: 'Threat modelling' },
  { folder: 'incident', name: 'Incident response' },
  { folder: 'data-parts', name: 'Data parts' },
  { folder: 'identity-parts', name: 'Identity parts' },
  { folder: 'text-blocks', name: 'Text blocks' },
  { folder: 'everyday', name: 'Everyday things' },
  { folder: 'business-apps', name: 'Business apps' },
]

/** Every pack whose small file says that it stays off the left bar, in the order in which they join it: the makers' first, then the plain ones. */
export const PACKS_SAID_OFF_THE_BAR: readonly { folder: string; name: string }[] = [...PACKS_OFF_THE_BAR, ...PLAIN_PACKS_OFF_THE_BAR]
