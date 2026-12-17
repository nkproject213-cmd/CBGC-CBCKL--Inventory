"use client";
import type { Organization } from "@/lib/types";
import PhotoArchiveButtonCore from "./PhotoArchiveButtonCore";
import AssetCardButton from "./AssetCardButton";

/** Export toolbar; the existing photo backup implementation is kept unchanged. */
export default function PhotoArchiveButton({ org, selectedItemIds, disabled }: { org: Organization; selectedItemIds?: readonly string[]; disabled?: boolean }) {
  return <><PhotoArchiveButtonCore org={org}/><AssetCardButton key={org} org={org} selectedItemIds={selectedItemIds} disabled={disabled}/></>;
}
