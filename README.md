# Rentee — car rental marketplace

Monorepo (pnpm workspaces):

| Path | What |
|---|---|
| `packages/shared` | Price engine (day/week/month cheapest combination, discounts, tax, platform fee), geofence math, zod schemas, status machine. Used by API **and** client. |
| `apps/api` | NestJS + Prisma (PostgreSQL). Auth, stores, cars, discounts, bookings, contracts, payments, chat/offers, photos, tracking, admin. |
| `apps/client` | React + Vite + Tailwind + TanStack Query + Zustand. PWA, EN/AR (RTL), dark mode. Capacitor wraps it for Android/iOS. |

Roles: `CUSTOMER`, `RENTAL_OWNER`, `PLATFORM_ADMIN`. Money is stored as `Decimal(12,3)` JOD and computed in integer fils; **the server is the source of truth for every price**.

## 1. Local setup

Requirements: Node ≥ 20, pnpm 9, PostgreSQL 16 (local, or `pnpm db:up` for Docker).

```bash
pnpm install
cp .env.example .env            # then edit DATABASE_URL and secrets (JWT_*, FIELD_ENCRYPTION_KEY)
pnpm --filter @rentgo/shared build
pnpm --filter @rentgo/api exec prisma migrate deploy
pnpm db:seed                    # admin + 4 cities + demo store, 4 cars, 1 discount
pnpm dev:api                    # http://localhost:3000/api
pnpm dev:client                 # http://localhost:5173 (proxies /api and /socket.io)
```

URL-encode special characters in the DB password inside `DATABASE_URL` (`!` → `%21`). `.env` is git-ignored — never commit it.
Generate every secret with `openssl rand -hex 32` (`FIELD_ENCRYPTION_KEY` must be exactly 64 hex characters).

Demo logins (local only — change/remove before any real deployment):

| Role | Login | Password |
|---|---|---|
| Admin | `admin@rentgo.local` | `Admin12345!` |
| Owner | `owner@rentgo.local` | `Demo12345!` |
| Customer | `customer@rentgo.local` | `Demo12345!` |

## 2. Tests

```bash
pnpm --filter @rentgo/shared test        # price engine + geofence (27)
pnpm --filter @rentgo/api exec jest --runInBand   # unit + e2e against the real PostgreSQL in .env
pnpm lint                                 # tsc --noEmit in every package
```

The API e2e suites create and delete their own rows (unique suffix per run) in the configured database — use a dev database, not production. They force `PAYMENT_PROVIDER=mock`.

## 3. Feature map → where to look

- **Auth**: JWT access + rotating refresh tokens (reuse revokes all sessions), email/phone + OTP. `apps/api/src/modules/auth`
- **Pricing**: `packages/shared/src/pricing`, quote endpoint `POST /api/pricing/quote`. Discounts: best single non-stackable + stackables, capped at subtotal; tax on discounted subtotal; fee never on tax/deposit.
- **Bookings**: `SELECT … FOR UPDATE` on the car row prevents double booking; 30-minute payment hold; status machine in `packages/shared/src/constants.ts`.
- **Contracts**: default EN/AR template (admin-editable, versioned), store template or store PDF; customer signs (typed + drawn, IP/UA/device/time, content hash), owner counter-signs on accept; PDF via pdf-lib.
- **Payments**: provider adapters `mock`, `hyperpay`, `paytabs`, `stripe`; CliQ (manual proof + admin confirm); cash on pickup (platform fee accrues as store debt). Webhooks are signature-verified and idempotent. Deposit is charged with the total and refunded/captured on completion. Ledger + payouts in admin.
- **Chat & offers**: Socket.IO (`auth.token`), image messages, store→customer offers (custom price/discount, expiry), customer offer requests.
- **Photos**: live camera only (capture token + freshness check), server stamps reference/angle/time/GPS and stores SHA-256. 5 angles × both parties × handover/return.
- **Tracking**: consent required at booking; batch ingest; geofence exit/re-entry notifications; “tracking lost” cron; retention purge; hardware-tracker endpoint (`x-tracker-key`).
- **Admin**: KPIs/charts, store approval, users, orders, payments, ledger, payouts, disputes, contract template versions, areas, audit log.

## 4. Docker

```bash
docker compose up -d db minio            # infrastructure only
docker compose --profile full up -d --build   # + api (:3000) and web (:8080, nginx proxies /api)
```

The compose DB credentials (`rentgo/rentgo`) are local defaults; set real secrets via `.env` for any shared environment. The API container runs `prisma migrate deploy` on start. Seed once with `docker compose exec api pnpm --filter @rentgo/api exec prisma db seed`.

## 5. Production deployment checklist

1. `NODE_ENV=production`, strong unique `JWT_SECRET`, `JWT_REFRESH_SECRET`, `FIELD_ENCRYPTION_KEY` (losing the last one makes stored IDs/licences unreadable — back it up).
2. Payments are **off** by default: customers pay the store directly, and each accepted booking adds the platform fee to what the store owes. A store's cars are hidden while `STORE_FEE_LIMIT` (5 JOD) or more has been unpaid for `STORE_FEE_GRACE_DAYS` (3 days); an admin records the payment under Admin → Stores → *Record fee payment*. Set `CLIQ_ALIAS` so stores know where to pay. To take payments in the app instead, set `ONLINE_PAYMENTS=true` (the web client currently has no card/CliQ checkout screen) and `PAYMENT_PROVIDER` ≠ `mock` (the API refuses `mock` in production). Configure the gateway keys and register `https://<api>/api/webhooks/<provider>` with the provider.
3. `STORAGE_DRIVER=backblaze` with `B2_ENDPOINT`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET` (optional `B2_PREFIX`): use a **private** bucket and an application key with read + write access to it. Files are served via expiring presigned URLs. Alternatively `STORAGE_DRIVER=cloudinary` with `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (optional `CLOUDINARY_FOLDER`). Files are uploaded as private `authenticated` assets and served via expiring signed URLs; the free plan is enough (10 MB per file, matching the upload limit). The local driver is for development/single-node only and does not work on Vercel (read-only filesystem).
4. HTTPS in front of the API and web (needed for camera, geolocation and PWA install). Set `CLIENT_URL` for CORS and `API_PUBLIC_URL`.
5. Replace the approximate city bounding boxes from the seed with official boundaries (Admin → Settings → areas, GeoJSON).
6. **Have the default rental contract reviewed by a licensed lawyer in your jurisdiction** (Admin → Contract template shows this notice; also commented in `default-templates.ts`).
7. Rotate/remove the seeded demo accounts. Back up PostgreSQL; run `prisma migrate deploy` on each release.
8. Review your privacy policy for location tracking, ID/licence storage and retention (`LOCATION_RETENTION_DAYS`).

## 6. Mobile apps (Capacitor)

```bash
cd apps/client
VITE_API_URL=https://api.example.com/api pnpm build   # the app needs an absolute API URL
pnpm exec cap sync
pnpm exec cap open android     # Android Studio
pnpm exec cap open ios         # Xcode (macOS only)
```

`appId` is `com.rentgo.app` in `capacitor.config.ts` — change it to your own reverse-DNS id before publishing.

### Debug APK (testing on a phone)

```bash
cd apps/client
export ANDROID_HOME=$HOME/Android/Sdk
# the phone must reach your API: use your machine's LAN IP, and set API_PUBLIC_URL to the same host in .env
VITE_API_URL=http://<LAN-IP>:3000/api CAP_DEV=1 pnpm exec vite build
CAP_DEV=1 pnpm exec cap sync android
cd android && ./gradlew assembleDebug      # → app/build/outputs/apk/debug/app-debug.apk
```

`CAP_DEV=1` allows plain-http traffic and is for debug builds only — **release builds must use an https API and no `CAP_DEV`**. The API's CORS list already contains the Capacitor origins (`https://localhost`, `capacitor://localhost`).

### OTA (hot) updates

Installed Android/iOS apps can pick up **web-code** changes without a store release (`@capgo/capacitor-updater`, driven by our own API — no third-party service).

1. Change the web code, bump `version` in `apps/client/package.json` (e.g. `1.0.1`).
2. `pnpm --filter @rentgo/client ota:bundle` → `apps/client/ota/rentee-<version>.zip`.
3. Admin → **OTA** (`/admin/app-updates`): upload the zip, choose platform and *min native version*, publish.
4. Apps check on launch and on resume (at most every 15 min), download the zip (sha256-verified) and switch the next time the app is backgrounded/reopened. If a new bundle fails to start, the plugin rolls back automatically. Deactivate a release in the same page to stop it spreading.

Limits: OTA can **not** change native code, plugins, permissions or the Capacitor config — ship those through the stores and raise *min native version* so old apps don't receive bundles that need them. A new store build resets the app to its built-in web code. Store policy: Apple and Google allow OTA of web/JS content as long as the app's purpose doesn't change; don't use it to add features that bypass review. Use https in production — the bundle checksum comes from the same API, so transport security matters (optional bundle encryption/signing is supported by the plugin but not enabled here).

### Permission strings (already added)

Android — `android/app/src/main/AndroidManifest.xml`: `CAMERA`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`.

iOS — `ios/App/App/Info.plist`: `NSCameraUsageDescription`, `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, `NSLocationAlwaysUsageDescription`, `NSPhotoLibraryUsageDescription`, `UIBackgroundModes` = `location`, `remote-notification`. In Xcode also enable the **Push Notifications** and **Background Modes → Location updates** capabilities.

Wording matters for store review: say that tracking happens only while a rental is active and is disclosed at booking.

### Push notifications

Android: add `google-services.json` to `apps/client/android/app/` and set `FCM_*` on the API. iOS: upload an APNs key to Firebase, add `GoogleService-Info.plist`. Web has no push in this version (in-app notifications and Socket.IO only).

### Play Store release

1. Create a keystore: `keytool -genkey -v -keystore rentgo.jks -keyalg RSA -keysize 2048 -validity 10000 -alias rentgo` (keep it out of git).
2. Android Studio → *Build → Generate Signed Bundle* (AAB), bump `versionCode`/`versionName` in `android/app/build.gradle`.
3. Play Console: create the app, upload the AAB to internal testing first. Complete **Data safety** (location, photos, ID documents, financial info) and the **background location** declaration with a demo video of the tracking-consent screen. Provide a privacy-policy URL.

### App Store release

1. Apple Developer account, App ID with Push Notifications, signing certificates/profiles (Xcode automatic signing is fine).
2. Xcode → set version/build → *Product → Archive* → *Distribute App* → App Store Connect → TestFlight first.
3. App Review notes: explain background location (active-rental tracking only) and provide a test customer/owner account. Fill in the App Privacy questionnaire. If real-world car rental is the service, Apple Pay / card payments for it are allowed (not digital goods).

## 7. Known limits — read before launch

- **Payment gateways**: HyperPay/PayTabs/Stripe adapters are covered by unit tests with faked HTTP and real signature algorithms, but have **not** been run against live or sandbox gateway accounts. Apple Pay/Google Pay need merchant setup with your gateway. Test in each gateway’s sandbox first.
- **Backblaze B2** and **Cloudinary storage drivers** and **FCM push** are implemented but untested against real services.
- **Arabic contract PDF**: the built-in pdf-lib renderer is Latin-only. Arabic PDFs need the headless-browser renderer (`PDF_RENDERER=puppeteer`, needs `pnpm add puppeteer`), which is not verified here. The on-screen Arabic contract works.
- **Web tracking** only works while the page is open (browser limit). Background tracking needs the native app (Capacitor background-geolocation plugin; on Android 10+ the user must grant “Allow all the time”).
- The client UI was type-checked and built, and the API it calls is covered by e2e tests, but the **UI itself has no automated tests** and has only been exercised minimally by hand. Expect rough edges (e.g. forms use basic validation, delivery locations are lat/lng inputs with a GPS button rather than a map picker).
- The seeded city areas are rough bounding boxes, not real boundaries.
- **Codes go by email**, not SMS. Set `BREVO_API_KEY` and `MAIL_FROM` (a sender verified in Brevo); without them production refuses to send codes, and in development they are written to the API console. Customers need a verified email and a phone number to book; the phone number itself is not checked. To verify phones, implement `SmsService.send()` for an SMS provider.
