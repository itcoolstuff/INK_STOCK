# Printer Ink Stock Manager

Offline-first, Android-compatible inventory application for tracking printer ink bottles and toner cartridges. All records are stored locally in **IndexedDB** via **Dexie.js**, with validated **JSON backup/restore** and native **Android APK** packaging through **Capacitor 8** and **GitHub Actions**.

## Features

- **Offline-first storage:** IndexedDB managed by Dexie.js. No Firebase, Supabase, external API, or internet connection required.
- **Welcome screen:** Clean blue-and-white entry screen with centered `IT-PHIFA` profile bubble transitioning smoothly to the Dashboard (can be reopened anytime from the menu/settings without losing data).
- **Dashboard:** Compact mobile KPI cards (with clickable **Low stock** and **Out of stock** cards opening a full requisition modal with Excel/PDF export), weekly (Mon–Sun) & monthly supply monitoring with period comparisons, most issued products, recent movements, and quick access to Receive/Issue stock.
- **Inventory management:** Add, edit, and deactivate/reactivate products (name, code/reference, ink type, color, optional group, compatible printer model, unit, quantity, minimum threshold, optional description). Manage optional custom groups/categories and filter via overlay sheets. Products with history are never permanently deleted.
- **Stock reception:** Transaction-safe incoming stock entry recording previous and new balances, supplier/requisition department, reference number, and remarks.
- **Stock issuance:** Validates available stock atomically inside the database transaction, rejects insufficient stock requests, deducts units, and records recipient, department, printer model, and remarks.
- **Movement history:** Permanent audit ledger with clickable rows opening a complete transaction detail modal, overlay filters (type, product, group, date range, department, supplier/recipient, reference number, search), and offline **Excel (`.xlsx`)** / **PDF (`.pdf`)** exports honoring active filters.
- **JSON backup and restoration (v1 & v2):** Full export/import with schema validation, duplicate preview, file size info, verified post-restore counts, and **Replace** or **Merge** modes executed inside atomic IndexedDB transactions. Accepts legacy v1 backups without `groups`. On Android, exports use Capacitor Filesystem + native Share sheet (with fallback to `Documents/`).
- **Android UX:** Responsive layout, touch-friendly controls (44px+ hit targets), safe-area insets, status bar integration, keyboard resize handling, and native hardware back button navigation.

---

## Local Development

Requirements:
- Node.js **22.x** or newer
- npm

```bash
npm install
npm run dev
```

Useful scripts:

```bash
npm run lint       # TypeScript type check (tsc --noEmit)
npm run build      # Build production web bundle into dist/
npm run cap:sync   # Build web app and sync assets/plugins into android/
npm run cap:open   # Open the native Android project in Android Studio
```

---

## Database Architecture

The application uses **Dexie.js** with IndexedDB (`PrinterInkStockManagerDB`, schema version `2`). No primary inventory data is stored in `localStorage`.

Tables:
- **`groups`** (`id`, `&name`, `sortOrder`, `updatedAt`) *(added in schema v2)*
  - Optional user-defined categories/groups for organizing cartridges. Existing products are never forced into groups during migration.
- **`products`** (`id`, `&code`, `name`, `inkType`, `color`, `compatiblePrinter`, `groupId`, `active`, `currentQuantity`, `minStockThreshold`, `updatedAt`)
  - Stable UUID primary key (`id`), unique cartridge reference index (`&code`), and optional indexed `groupId`.
- **`movements`** (`id`, `&txId`, `&clientRequestId`, `productId`, `type`, `date`, `createdAt`, `referenceNumber`, `party`)
  - Immutable historical record for every reception and issuance.
  - Unique `txId` (e.g., `RCV-20261222-A4F9C2`) and unique `clientRequestId` prevent duplicate submissions from accidental double-taps.
- **`settings`** (`key`)
  - Stores organization/department name, default unit, default minimum threshold, and preferred date format.
- **`meta`** (`key`)
  - Stores initialization state, schema version, app version, and backup/restore timestamps.

### Consistency & Versioning
- All stock updates run inside atomic Dexie `rw` transactions spanning `products` and `movements`.
- Opening quantities entered when creating a product generate a corresponding `OPENING` reception movement so on-hand stock always matches transaction history.
- Stock cannot go negative: issuance verifies available stock inside the transaction right before deducting.
- Schema version `1` is preserved verbatim and upgraded non-destructively to version `2`. Future schema changes should add a new `this.version(3).stores(...).upgrade(...)` block in `src/db/database.ts`.

---

## Backup and Restoration

Open **Backup & Settings** in the app:

### Export
- Generates a formatted, readable JSON file named `printer-ink-stock-manager-backup-YYYY-MM-DD.json`.
- Contains `appName`, `appId`, `appVersion`, `schemaVersion` (`2`), `exportedAt`, `groups`, `products`, `movements`, and `settings`.
- **Android:** Writes via `@capacitor/filesystem` to cache and opens the native `@capacitor/share` sheet so you can save to Downloads, Drive, Files, email, etc. (falls back to `Directory.Documents` if sharing is unavailable).
- **Web browser:** Downloads the JSON file directly.

### Import
1. Select a previously exported `.json` backup file using the system file picker (both **schema v1** and **schema v2** backups are accepted).
2. The file is strictly validated before any write occurs: JSON syntax, `schemaVersion` compatibility, required fields, unique IDs/codes/transaction IDs/group names, valid product references, non-negative quantities, and balance math (`previousBalance ± quantity === newBalance`). Missing `groupId` targets warn and clear cleanly instead of aborting.
3. A **confirmation screen** displays record counts, file size, duplicate comparison preview, timestamp, warnings, and restoration mode options:
   - **Merge data (default, safer):** Combines records using stable IDs/codes/transaction IDs and group names, skips duplicates, preserves existing history, and reconciles stock balances from combined movement history (aborting if negative stock would result).
   - **Replace existing data:** Replaces current groups, products, movements, and settings inside one atomic IndexedDB transaction.
4. After restore, actual IndexedDB counts are read back and displayed. If validation or the database transaction fails, IndexedDB rolls back automatically and existing data remains untouched.

---

## Android Setup

The native Capacitor 8 Android project lives in `/android`.

### SDK Targets
- **Target SDK / Compile SDK:** API **36** (Android 16)
- **Minimum SDK:** API **26** (Android 8.0 Oreo) — selected for modern WebView/IndexedDB reliability, Scoped Storage compatibility, and broad Android device coverage.
- **Java version:** JDK **21**

### Permissions
Only `android.permission.INTERNET` (standard Capacitor bridge default) is listed in `AndroidManifest.xml`.
- No camera, location, contacts, or broad external storage permissions are requested.
- File import uses Android's built-in system document picker; backup export uses Scoped Storage and `FileProvider`.

### Building Locally in Android Studio
```bash
npm install
npm run cap:sync
npm run cap:open
```
Then build or run on an Android emulator or physical device (Android 8.0 through Android 16+).

---

## GitHub Actions APK Generation

The workflow file `.github/workflows/android-build.yml` automates reproducible Android builds from a fresh checkout.

### What It Does
1. Checks out the repository.
2. Installs Node.js 22 and runs `npm ci`.
3. Runs `npm run lint` and `npm run build`.
4. Synchronizes the Capacitor Android project (`npx cap sync android`).
5. Installs Java 21 (Temurin) and Android SDK API 36.
6. Builds the debug APK (`./gradlew assembleDebug`).
7. Uploads **`printer-ink-stock-manager-debug-apk`** as a downloadable artifact.
8. When signing secrets are configured and triggered via a `v*` tag push or manual dispatch with `build_release: true`, decodes the keystore temporarily, builds a signed release APK (`./gradlew assembleRelease`), uploads **`printer-ink-stock-manager-release-apk`**, and deletes the temporary keystore file.

### How to Trigger and Download an APK
1. Push your repository to GitHub (`main` or `master` branch).
2. Open the **Actions** tab in your GitHub repository.
3. Select **Build Android APK** (it runs automatically on pushes/PRs, or click **Run workflow** manually).
4. Wait for the job to complete, open the workflow run summary, and download **`printer-ink-stock-manager-debug-apk`** (or **`printer-ink-stock-manager-release-apk`**) under **Artifacts**.
5. Unzip the downloaded artifact and install the `.apk` on your Android device.

---

## Release Signing Procedure

Never commit `.jks`, `.keystore`, or password files to Git. Configure these **Repository Secrets** in GitHub (**Settings → Secrets and variables → Actions**):

1. Generate a release keystore locally (one time, store it securely offline):
   ```bash
   keytool -genkeypair -v \
     -keystore inkstock-release.jks \
     -keyalg RSA -keysize 2048 -validity 10000 \
     -alias inkstock
   ```
2. Base64-encode the keystore:
   ```bash
   base64 -w 0 inkstock-release.jks > keystore.b64
   # On macOS: base64 -i inkstock-release.jks | tr -d '\n' > keystore.b64
   ```
3. Add these four GitHub Actions secrets:
   - `ANDROID_KEYSTORE_BASE64`: Contents of `keystore.b64`
   - `ANDROID_KEYSTORE_PASSWORD`: Your keystore password
   - `ANDROID_KEY_ALIAS`: `inkstock` (or the alias you chose)
   - `ANDROID_KEY_PASSWORD`: Your key password
4. Delete the temporary `keystore.b64` file after adding the secret.
5. Push a version tag (e.g., `git tag v1.0.0 && git push origin v1.0.0`) or manually run **Build Android APK** with **Build signed release APK** checked to generate and download the signed release APK.

---

## Verification Checklist

1. Create a new product in **Inventory**.
2. Open **Receive Stock** and receive `10` units.
3. Open **Issue Stock** and issue `3` units.
4. Confirm remaining stock is `7` on Dashboard and Inventory.
5. Attempt to issue `8` units and confirm rejection with an insufficient-stock error.
6. Refresh the page and verify stock remains `7`.
7. Go to **Backup & Settings** and click **Export JSON backup**.
8. Click **Clear inventory data** and confirm data is cleared.
9. Import the exported `.json` backup, review the confirmation preview, choose **Replace existing data**, and confirm restore.
10. Verify all products and movement history are restored accurately.
11. Push to GitHub and verify **Actions → Build Android APK** produces a downloadable APK.
12. Install the APK on an Android device (API 26–36) and test offline usage plus JSON export/import.
