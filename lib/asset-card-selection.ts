import type { InventoryItem, Organization } from "./types";

/** null selects the organization; an empty ID list deliberately selects nothing. */
export function selectAssetCardItems(
  items: readonly InventoryItem[],
  org: Organization,
  selectedIds: readonly string[] | null,
): InventoryItem[] {
  const selected = selectedIds === null ? null : new Set(selectedIds);
  const seen = new Set<string>();
  return items.filter(item => {
    if (item.organization !== org || seen.has(item.id) || (selected !== null && !selected.has(item.id))) return false;
    seen.add(item.id);
    return true;
  });
}
