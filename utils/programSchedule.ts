// utils/programSchedule.ts
//
// A program's length and days in words, as a picker's row and a chat's
// program card say them. Pure.

/** "8 weeks · 6 days a week", or "8 weeks · 5 days in a 9-day cycle" for a
 *  cycle that isn't a week. */
export function scheduleLine(p: { totalWeeks: number; trainingDays: number; cycleDays: number }): string {
  const weeks = `${p.totalWeeks} week${p.totalWeeks === 1 ? "" : "s"}`;
  const days = `${p.trainingDays} day${p.trainingDays === 1 ? "" : "s"}`;
  return p.cycleDays === 7 ? `${weeks} · ${days} a week` : `${weeks} · ${days} in a ${p.cycleDays}-day cycle`;
}
