export const DEFAULT_CATEGORIES = [
  'rent',
  'groceries',
  'utilities',
  'maintenance',
  'internet',
  'other',
];

/**
 * Deduplicate category names case-insensitively while preserving order.
 */
export function dedupeCategories(list = DEFAULT_CATEGORIES) {
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const norm = String(raw || '').trim().toLowerCase();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
  }
  return out.length > 0 ? out : [...DEFAULT_CATEGORIES];
}
