import { SANKEY_LIMITS } from '../../model/sankey'
import { readSankeyTable } from '../../model/sankeyTable'
import { laySankey, readSystemClipboard } from '../clipboard'
import type { SankeyLaid } from '../clipboard'
import { toast } from '../context'
import type { CommandDef } from '../meta'
import { keyWord } from '../registry'
import { SANKEY_ADD } from './sankeyAddId'
import { madeFromRows, noRoomForSankey, SANKEY_STARTER, starterSaid } from './sankeyWords'

/** A full drawing is said; of every other Sankey that was not laid the store has said why. */
function saidWhere(laid: SankeyLaid, made: string): void {
  if (laid === 'laid') toast(made)
  else if (laid === 'full') toast(noRoomForSankey(SANKEY_LIMITS.sankeys))
}

/**
 * Lays a Sankey: of the table of from, to and amount on the clipboard where it holds one, else the starter of
 * the words file. A clipboard that the browser does not let the page read, that is empty or that holds anything
 * else is no fault: the starter stands, and its sentence says how a person makes one of their own.
 */
export async function addSankey(): Promise<void> {
  const read = readSankeyTable((await readSystemClipboard())?.text ?? '')
  if (read.ok) {
    const made = madeFromRows(read.lines, read.leftOut.map((row) => row.line))
    saidWhere(laySankey(read.rows, read.unit), made)
    return
  }
  const { from, to } = SANKEY_STARTER
  saidWhere(laySankey(to.map(([name, value]) => ({ from, to: name, value }))), starterSaid(keyWord('Enter')))
}

export function sankeyAddCommands(): CommandDef[] {
  return [
    {
      id: SANKEY_ADD,
      title: 'Add a Sankey',
      group: 'Insert',
      keywords: 'flow diagram amounts',
      run: () => void addSankey(),
      meta: { hint: 'From a table you copied, or a small one to begin with' },
    },
  ]
}
