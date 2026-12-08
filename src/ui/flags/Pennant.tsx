import './flags.css'

/**
 * A pennant on a pole: the flag's own form wherever the page shows one (the chip at the top of the stage, the
 * row of a step), told by it from a stop sign, a warning and the round dot of a step's outcome. Its two colours
 * are the place's (`--pennant-pole`, `--pennant-cloth`).
 */
export function Pennant() {
  return (
    <svg className="flag-pennant" viewBox="0 0 20 24" aria-hidden="true">
      <path className="flag-pennant__pole" d="M4 2v20" />
      <path className="flag-pennant__cloth" d="M5 3l13 5-13 5z" />
    </svg>
  )
}
