# QR layout editor

## Scope
The QR management route now uses QRManagement. Dashboard, item CRUD, photos, public pages and standalone PNG/ZIP QR downloads retain their existing behavior. The legacy AdminConsole QR markup and qr-print renderer are kept for rollback but no longer used by the QR route or label printing.

The editable label has three blocks: QR (square), image (common upload or each item's photo), information. All eight information fields always appear across seven rows: item_name, management_no, specification, acquired_date, storage_location, manager_main, manager_sub, survey_date. The managers share one row labeled 관리책임(정) and 관리책임(부), with equal widths for the two label/name pairs. 조사 일자 is a separate row immediately below them by default. The order editor shows the paired managers and survey date as separate entries with independent up/down controls. Only the two managers move together; the other six fields move individually. Users can adjust font size and key-column width and toggle table borders. Unit, quantity, status are not printed; their stored item values are untouched.

The survey date comes from the item's survey_date value. An unset date prints as a dash, with no automatic date fallback. Inventory management provides the date entry and bulk application controls. Both manager names stay on one line; fitting reduces text to a minimum of 4.5 pt and preserves the existing overflow warning and print block when text still cannot fit.

Physical label dimensions stay at 62.7 x 30.1 mm, A4 3 x 9, left 8 mm, top 11 mm, horizontal gap 2.5 mm. Print at 100%, no margins, headers/footers off. Editor and print share markup, CSS, coordinates and text fitting. A QR keeps its quiet zone and aspect ratio. Overlaps prevent saving. Unresolved text overflow or broken images block the print button. Absent images are left blank. Test on plain paper and verify physical QR scanning before a large label run.

## Persistence and rollback
- Pre-change commit: 0b75de33572a6fd9cc457e3ffa6b3a2bcd137303
- Backup branch: backup/before-qr-layout-editor-0b75de3
- Pre-change production deployment: dpl_2WsTJhdDZJvAumECsFJ6K8qDCJSn
- Existing database and image backups remain unchanged.

The additive table inventory_qr_layouts stores one JSON layout, revision and timestamp per organization. Saving layout settings does not alter inventory_items or inventory_settings. An old common image is reused as the initial image without changing the old record. Revision-based compare-and-set returns 409 rather than overwriting another browser tab. Authentication is required for settings and printing. Input is validated before HTML/CSS interpolation. Image uploads use the existing authenticated upload API and only accept JPG/PNG/WebP up to 4 MB.

Layout JSON remains version 1. Existing seven-field info.order arrays are accepted and normalized to eight fields when read: the first manager position anchors manager_main, manager_sub and the newly inserted survey_date in that order. Eight-field layouts preserve the survey date's saved position and only join the two managers at the first manager position. Other fields retain their relative order. Geometry, font settings, borders and image settings are preserved. Normalization is idempotent and does not mutate the saved input. Missing, duplicate or unknown keys are rejected before normalization.

Re-deploy the backup commit to restore the old UI. Do not reset item data. New layout settings can remain in the additive table during rollback.

## Checks
Run npm run test:qr-layout, npm run test:qr-print and npm run build. The layout tests cover legacy settings migration, eight-field validation, paired manager and survey rows, grouped reordering, dates, escaping and 1,500-item pagination. Browser checks cover rendered print layout, overflow detection and A4 pagination; physical printer calibration is separate.
