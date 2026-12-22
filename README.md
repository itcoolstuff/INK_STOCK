# Printer Ink Stock Manager

Offline-first, Android-compatible inventory application for tracking printer ink bottles and toner cartridges. All records are stored locally in **IndexedDB** via **Dexie.js**, with validated **JSON backup/restore** and native **Android APK** packaging through **Capacitor 8** and **GitHub Actions**.

## Features

- **Offline-first storage:** IndexedDB managed by Dexie.js. No Firebase, Supabase, external API, or internet connection required.
- **Dashboard:** Shows registered ink products, total available stock, low-stock and out-of-stock counts, monthly received/issued totals, reorder attention list, recent movements, and quick access to Receive/Issue stock.
- **Inventory management:** Add, edit, and deactivate/reactivate products (name, code/reference, ink type, color, compatible printer model, unit, quantity, minimum threshold, optional description). Products with history are never permanently deleted.
- **Stock reception:** Transaction-safe incoming stock entry recording previous and new balances, supplier/requisition department, reference number, and remarks.
- **Stock issuance:** Validates available stock atomically inside the database transaction, rejects insufficient stock requests, deducts units, and records recipient, department, printer model, and remarks.
- **Movement history:** Permanent audit ledger with transaction ID, date, product, type, quantity, previous/new balance, supplier/recipient, reference/printer, and remarks. Includes product, transaction-type, date-range, and search filters.
- **JSON backup and restoration:** Full export/import with schema validation, confirmation preview, and **Replace** or **Merge** modes executed inside atomic IndexedDB transactions. On Android, export uses Capacitor Filesystem + native Share sheet (with fallback to `Documents/`).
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

The application uses **Dexie.js** with IndexedDB (`PrinterInkStockManagerDB`, schema version `1`). No primary inventory data is stored in `localStorage`.

Tables:
- **`products`** (`id`, `&code`, `name`, `inkType`, `color`, `compatiblePrinter`, `active`, `currentQuantity`, `minStockThreshold`, `updatedAt`)
  - Stable UUID primary key (`id`) and unique cartridge reference index (`&code`).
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
- Future schema changes should add a new `this.version(2).stores(...).upgrade(...)` block in `src/db/database.ts` without modifying version `1` so existing data migrates safely.

---

## Backup and Restoration

Open **Backup & Settings** in the app:

### Export
- Generates a formatted, readable JSON file named `printer-ink-stock-manager-backup-YYYY-MM-DD.json`.
- Contains `appName`, `appId`, `appVersion`, `schemaVersion`, `exportedAt`, `products`, `movements`, and `settings`.
- **Android:** Writes via `@capacitor/filesystem` to cache and opens the native `@capacitor/share` sheet so you can save to Downloads, Drive, Files, email, etc. (falls back to `Directory.Documents` if sharing is unavailable).
- **Web browser:** Downloads the JSON file directly.

### Import
1. Select a previously exported `.json` backup file using the system file picker.
2. The file is strictly validated before any write occurs: JSON syntax, `schemaVersion` compatibility, required fields, unique IDs/codes/transaction IDs, valid product references, non-negative quantities, and balance math (`previousBalance ± quantity === newBalance`).
3. A **confirmation screen** displays record counts, timestamp, warnings, and restoration mode options:
   - **Replace existing data:** Replaces current products, movements, and settings inside one atomic IndexedDB transaction.
   - **Merge data:** Combines records using stable IDs/codes/transaction IDs, skips duplicates, preserves existing history, and reconciles stock balances from combined movement history (aborting if negative stock would result).
4. If validation or the database transaction fails, IndexedDB rolls back automatically and existing data remains untouched.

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
