export function boundedQuantity(requested: number, available: number): number {
  if (!Number.isFinite(requested) || !Number.isFinite(available) || available < 1) return 0;
  return Math.min(Math.max(1, Math.floor(requested)), Math.floor(available));
}

export function subtotalCents(items: Array<{ quantity: number; priceCents: number | null }>): number {
  return items.reduce((total, item) => total + (item.priceCents == null ? 0 : Math.max(0, Math.floor(item.priceCents))) * Math.max(0, Math.floor(item.quantity)), 0);
}
