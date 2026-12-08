/**
 * `raycast` for helpers that must never be picked: sheets, grid, borders and name tabs sit under and around the
 * diagram and would otherwise swallow every click meant for empty space.
 */
export function noRaycast(): void {}
