/**
 * The pointer or the keyboard is in "Steps": a row is being moved or deleted where it stands, and the tab does
 * not roll away from under that hand (./Problems.tsx asks before it comes into view). The section is found by
 * the class ./StepList.tsx gives it.
 */
export function handInSteps(): boolean {
  const steps = document.querySelector('.story-steps')
  return steps !== null && (steps.matches(':hover') || steps.contains(document.activeElement))
}
