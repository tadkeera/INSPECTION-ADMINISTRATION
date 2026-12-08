export function calculateRecommendedSampleCount(itemCount: number): number {
  const safeCount = Number.isFinite(itemCount) && itemCount > 0 ? itemCount : 1;
  return Math.max(2, Math.round(Math.sqrt(safeCount) + 1));
}

export function calculateTotalQuantity(paid: number, bonus: number): number {
  return Number(paid) + Number(bonus);
}

export function getQuantityDiscrepancy(registered: number, received: number): number {
  return Number(received) - Number(registered);
}
