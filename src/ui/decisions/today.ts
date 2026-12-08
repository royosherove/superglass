/** Today as a decision keeps a day, `YYYY-MM-DD`, by the clock of the person's own window. */
export function todayIs(): string {
  const now = new Date()
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}
