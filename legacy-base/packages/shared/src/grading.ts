export function computeFinalExamFloor(
  targetTotal: number,
  earnedCA: number,
  pendingCA = 0,
  finalWeight = 40
) {
  const lockedNeeded = Number((targetTotal - earnedCA).toFixed(2));
  const projectedNeeded = Number((targetTotal - (earnedCA + pendingCA)).toFixed(2));
  const statusOf = (n: number) => (n <= 0 ? "secured" : n <= finalWeight ? "reachable" : "unreachable");

  return {
    lockedNeeded: Math.max(0, lockedNeeded),
    lockedStatus: statusOf(lockedNeeded),
    projectedNeeded: Math.max(0, projectedNeeded),
    projectedStatus: statusOf(projectedNeeded),
  };
}

export function formatCountdown(minutes: number): string {
  if (minutes <= 0) return "Starting now";
  if (minutes < 60) return `In ${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h < 24) return `In ${h}h ${m}m`;
  const d = Math.floor(h / 24);
  return `In ${d}d ${h % 24}h`;
}
