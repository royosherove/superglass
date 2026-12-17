import { useDoc } from '../docStore'

/**
 * Runs `act` on a store that does no change, as the store does none that would leave a drawing with more of a
 * thing than its file may hold: for a row of a caller that must stop where nothing was made. Answers how many
 * changes were asked of the store meanwhile.
 */
export function whileTheStoreRefuses(act: () => void): number {
  const { apply } = useDoc.getState()
  let asked = 0
  useDoc.setState({ apply: () => void asked++ })
  try {
    act()
  } finally {
    useDoc.setState({ apply })
  }
  return asked
}
