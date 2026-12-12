import '../flags/flags.css'

/** The most a plate says in digits. */
const MOST = 99

/**
 * How many changes by others are still flagged in the diagram of a tab that is not in front: a small plate in
 * the red and the white of the count on the stage (../flags/flags.css declares both), after the tab's name.
 * Drawn and not read out: the tab's description says the sentence. It is no control: a press on it is a press
 * on its tab.
 */
export function FlagPlate({ count }: { count: number }) {
  return (
    <span className="doc-tabs__flags" aria-hidden="true">
      {count > MOST ? `${MOST}+` : count}
    </span>
  )
}
