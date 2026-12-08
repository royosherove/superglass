/**
 * A floor grid receding into the distance: perspective (lucide has no icon for it).
 * Drawn on lucide's 24px grid with the same round caps and joins, so the kit's `Icon` slot sizes and strokes
 * it like any other icon.
 */
export function PerspectiveIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 5h8l5 14H3z" />
      <path d="M12 5v14" />
      <path d="M5.5 12h13" />
    </svg>
  )
}
