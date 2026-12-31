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
| Support | https://famlytechnologies.com/support |
| Account deletion (Google requires a web link) | https://famlytechnologies.com/privacy#padam-akaun |

These are drafts written from how the app works. They are not legal advice, so
have them reviewed before launch.

The app itself also links to both pages. See "In-app links" below.

## App Store text

Bundle ID `com.famlytechnologies.hubna`, SKU `hubna-ios`, category Finance (secondary: Lifestyle).
The text describes the iOS app; remove the App Store wording before reusing it on Google Play.

### English (U.K.)

| Field | Text |
|---|---|
| Name | Hubna |
| Subtitle | Your family, one space |
| Promotional text | Track shared expenses, bills, shopping and family plans together, in one simple app for the whole family. |
| Keywords | expenses,bills,shopping,list,calendar,household,split,savings,shared,planner,parents,home,organiser |

Description:

```text
Hubna helps families run a home together. Everyone sees the same expenses, bills, shopping list and calendar, so nothing gets forgotten.

WHAT YOU CAN DO
• Split shared expenses and see who owes whom
• Keep track of monthly bills and get reminders before they are due
• Record family income and spending in the Family Wallet
• Build one shopping list and tick items off together
• Plan events on a shared family calendar
• Use the app in English or Bahasa Melayu, with amounts in RM

HUBNA PLUS (OPTIONAL)
• Up to 15 family members
• Savings Goals
• Full history and 12-month trends
• More lists, budgets and reminders

One Plus subscription covers one whole family. It costs RM12.90 per month or RM99.90 per year, renews automatically and can be cancelled at any time in your App Store account settings, at least 24 hours before the current period ends.

Hubna is a record-keeping app. It does not hold, transfer or store money, and it does not connect to your bank.

Terms: https://famlytechnologies.com/terms
Privacy: https://famlytechnologies.com/privacy
```

### Malay

| Field | Text |
|---|---|
| Name | Hubna |
| Subtitle | Satu ruang untuk keluarga |
| Promotional text | Rekod perbelanjaan, bil, barang dapur dan rancangan keluarga bersama-sama, dalam satu app yang mudah. |
| Keywords | belanja,bil,barang,dapur,senarai,kalendar,rumah,kongsi,tabung,simpanan,ibu,bapa,duit,rekod |

Description:

```text
Hubna membantu keluarga mengurus rumah bersama-sama. Semua ahli nampak perbelanjaan, bil, senarai beli-belah dan kalendar yang sama, jadi tiada yang terlupa.

APA YANG ANDA BOLEH BUAT
• Bahagi perbelanjaan kongsi dan lihat siapa berhutang kepada siapa
• Jejak bil bulanan dan terima peringatan sebelum tarikh akhir
• Rekod pendapatan dan perbelanjaan dalam Dompet Keluarga
• Bina satu senarai beli-belah dan tandakan bersama
• Rancang acara dalam kalendar keluarga
• Guna dalam Bahasa Melayu atau Inggeris, dengan jumlah dalam RM

HUBNA PLUS (PILIHAN)
• Sehingga 15 ahli keluarga
• Tabung Matlamat
• Sejarah penuh dan trend 12 bulan
• Lebih banyak senarai, bajet dan peringatan

Satu langganan Plus meliputi satu keluarga. Harganya RM12.90 sebulan atau RM99.90 setahun, diperbaharui secara automatik, dan boleh dibatalkan pada bila-bila masa dalam tetapan akaun App Store, sekurang-kurangnya 24 jam sebelum tempoh semasa tamat.

Hubna ialah app untuk merekod. Ia tidak memegang, memindah atau menyimpan wang, dan tidak menyambung ke akaun bank anda.

Terma: https://famlytechnologies.com/terms
Privasi: https://famlytechnologies.com/privacy
```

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
| User Content | Photos or Videos, Customer Support (the feedback form), Other User Content |
| Identifiers | User ID, Device ID (the push notification token) |

## Other form answers

- **Age rating:**
  - Apple: answer "None" for all content questions, which gives 4+.
  - Google (IARC): no violence or gambling. Users can share content, but only within their own family.
- **Financial features (Google declaration):** Hubna does not provide banking,
  loans, payments, crypto or investment services. Use the description wording
  "Hubna hanya merekod; ia tidak memegang atau memindah wang".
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
8. Hubna Plus screen

| Store | Required size | Count |
|---|---|---|
| App Store | iPhone 6.9" **1320 × 2868** (or 6.7" 1290 × 2796). No iPad sizes, because `supportsTablet: false` | 3–10 |
| Google Play | Phone, 9:16, at least 1080 px on the short side (1080 × 1920 works) | 2–8 |
| Google Play | Feature graphic **1024 × 500**, plus app icon **512 × 512** | 1 each |

Marketing frames (a caption above the phone) can be produced with the Remotion
project in `../famly-video`, which already renders 1080 × 1920 frames.

## In-app links (done)

- **Sign-up** and the **Plus screen** link to the Terms and the Privacy Policy
  (Apple guideline 3.1.2).
- **Settings** has Terms and Privacy rows.
