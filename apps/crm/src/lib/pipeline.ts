/** Fractional position for inserting a card at `index` in a column sorted by position. */
export function positionBetween(sortedPositions: number[], index: number): number {
  const before = sortedPositions[index - 1];
  const after = sortedPositions[index];
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}

/** Total contract value used for pipeline value: one-time + 12 months of recurring. */
export function dealContractValue(d: { value_cents: number; mrr_cents: number }): number {
  return d.value_cents + d.mrr_cents * 12;
}

export function weightedValue(d: { value_cents: number; mrr_cents: number; probability: number | null }, stageProbability: number): number {
  return Math.round((dealContractValue(d) * (d.probability ?? stageProbability)) / 100);
}
