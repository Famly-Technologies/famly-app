# Store listing checklist

Answers for the App Store and Google Play forms, based on what the code actually
collects (Supabase tables, `avatars` / `family-images` storage, RevenueCat,
Expo push tokens). No analytics, crash-reporting or advertising SDK is
installed. If one is added later, these answers must change.

## Legal URLs

Hosted on the website (`../famly-website`):

| Purpose | URL |
|---|---|
| Privacy Policy | https://famlytechnologies.com/privacy |
| Terms of Service / EULA | https://famlytechnologies.com/terms |
| Account deletion (Google requires a web link) | https://famlytechnologies.com/privacy#padam-akaun |

Before publishing, fill every yellow `[...]` placeholder on both pages:

- registered company name and SSM number
- contact email
- Supabase region
- launch date

These are drafts written from how the app works. They are not legal advice, so
have them reviewed before launch.

The app itself must also link to both pages. See "In-app links" below.

## Google Play: Data safety

- **Does your app collect or share any of the required user data types?** Yes
- **Is all of the user data collected by your app encrypted in transit?** Yes
- **Do you provide a way for users to request that their data is deleted?** Yes.
  Deletion is available in the app and at the web link above.
- **Data shared with third parties:** none. Supabase, RevenueCat and Expo act as
  service providers, which Google does not count as sharing.

| Category | Data type | Collected | Optional? | Purposes |
|---|---|---|---|---|
| Personal info | Name | Yes | Required | App functionality, Account management |
| Personal info | Email address | Yes | Required | App functionality, Account management |
| Personal info | User IDs | Yes | Required | App functionality, Account management |
| Financial info | Purchase history | Yes | Required for Plus | App functionality |
| Financial info | Other financial info (user-entered expenses, bills, wallet records) | Yes | Required | App functionality |
| Photos and videos | Photos | Yes | Optional | App functionality |
| App activity | Other user-generated content (shopping lists, events, goals) | Yes | Required | App functionality |
| Device or other IDs | Device or other IDs (push token) | Yes | Optional | App functionality |

For every row:

- Processed ephemerally: **No**
- Used for advertising or marketing: **No**
- Not collected: location, contacts, messages, audio, health, web history, payment card details.

## Apple: App Privacy

- **Do you or your third-party partners collect data from this app?** Yes
- **Tracking:** No, for every data type. There is no IDFA and no ad SDK, so no
  App Tracking Transparency prompt is needed.

Every type below is **linked to the user**, with purpose **App Functionality** only:

| Apple category | Type |
|---|---|
| Contact Info | Name, Email Address |
| Financial Info | Other Financial Info |
| Purchases | Purchase History |
| User Content | Photos or Videos, Other User Content |
| Identifiers | User ID |

## Other form answers

- **Age rating:**
  - Apple: answer "None" for all content questions, which gives 4+.
  - Google (IARC): no violence or gambling. Users can share content, but only within their own family.
- **Financial features (Google declaration):** Famly does not provide banking,
  loans, payments, crypto or investment services. Use the description wording
  "Famly hanya merekod; ia tidak memegang atau memindah wang".
- **Sign-in for review:** both stores need a demo account. Create a dedicated
  reviewer account with sample family data. Put its credentials only in the
  store review notes, never in this repo.
- **Export compliance:** `ITSAppUsesNonExemptEncryption: false` is already set
  in `app.json`. The app uses only standard HTTPS.

## Screenshots

Capture these from the real app on a device or emulator, using the demo family:

1. Utama (Home) with the hero balance
2. Bil Kongsi with the balances card
3. Bil Bulanan with reminders
4. Dompet Keluarga
5. Beli-belah with items in the cart
6. Kalendar month view
7. Tabung Matlamat
8. Famly Plus screen

| Store | Required size | Count |
|---|---|---|
| App Store | iPhone 6.9" **1320 × 2868** (or 6.7" 1290 × 2796). No iPad sizes, because `supportsTablet: false` | 3–10 |
| Google Play | Phone, 9:16, at least 1080 px on the short side (1080 × 1920 works) | 2–8 |
| Google Play | Feature graphic **1024 × 500**, plus app icon **512 × 512** | 1 each |

Marketing frames (a caption above the phone) can be produced with the Remotion
project in `../famly-video`, which already renders 1080 × 1920 frames.

## In-app links (required before submission)

- **Sign-up:** the "Saya bersetuju dengan Terma…" text must open `/terms` and `/privacy`.
- **Plus paywall** (`settings/subscription.tsx`): show links to the Terms (EULA)
  and the Privacy Policy, as Apple guideline 3.1.2 requires.
- **Settings:** add a "Privasi & Terma" row.
