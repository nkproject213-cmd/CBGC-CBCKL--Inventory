export type Organization = "CBGC" | "CBCKL";
export type InventoryItem = {
  id: string;
  public_id: string;
  organization: Organization;
  manager_main: string | null;
  manager_sub: string | null;
  management_no: string;
  item_type: string;
  acquired_date: string | null;
  survey_date?: string | null;
  item_name: string;
  model_name: string | null;
  purchase_price: number | string | null;
  useful_life_years: number | string | null;
  storage_location: string | null;
  accessories: string | null;
  specification: string | null;
  classification_no: string | null;
  identification_no: string | null;
  photo_url: string | null;
  photo_url_text?: string | null;
  unit: string | null;
  quantity: number | string | null;
  item_status: string | null;
  life_expiry_auto?: boolean;
  status_before_life_expiry?: string | null;
  created_at: string;
  updated_at: string;
};
// Public reads remain an explicit allowlist, not all internal status/price fields.
export type PublicInventoryItem = Pick<InventoryItem,
  "public_id" | "organization" | "manager_main" | "manager_sub" | "management_no" |
  "acquired_date" | "item_name" | "model_name" | "storage_location" | "specification" | "photo_url"
>;
