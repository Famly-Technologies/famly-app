# Pelan Test Manual — Famly MVP

Dokumen ini untuk menguji app secara manual di Expo Go (atau development build).
Tandakan lajur **Keputusan** dengan ✅ (lulus) / ❌ (gagal) dan catat nota jika gagal
(langkah, skrin, mesej ralat, Android/iPhone).

**Penguji:** ____________ **Tarikh:** ____________ **Peranti:** ____________ **Versi app:** 1.0.0

---

## 0. Persediaan

| # | Perkara |
|---|---|
| P1 | Migration Supabase sudah dipasang (0100 → 0800) dan `.env` diisi (URL + publishable key). |
| P2 | Sediakan **3 alamat emel sebenar** yang boleh terima emel: **A** (Owner), **B** (Member), **C** (tambahan). |
| P3 | Sebaik-baiknya 2 peranti (atau 1 telefon + 1 emulator) untuk test realtime. Jika satu peranti sahaja, sign out dan sign in silih berganti. |
| P4 | Dalam Expo Go, link emel pengesahan berbentuk `exp://…` dan hanya berfungsi pada telefon yang menjalankan Expo Go dalam rangkaian yang sama. Jika link tidak membuka app, sahkan akaun terus di Supabase (*Authentication → Users*) untuk teruskan test. |
| P5 | Untuk test tarikh, ingat app guna waktu Malaysia (Asia/Kuala_Lumpur). |

Singkatan: **A** = akaun Owner, **B** = akaun Member, **Hasil** = hasil dijangka.

---

## 1. Pendaftaran & Log Masuk (AUTH)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| AUTH-01 | Buka app kali pertama | Skrin Welcome 3 slaid; butang "Get started" dan "I already have an account" | |
| AUTH-02 | Tekan togol bahasa EN · BM di Welcome | Semua teks bertukar ke Bahasa Melayu dan sebaliknya | |
| AUTH-03 | Daftar dengan kata laluan `abc` | Ralat: sekurang-kurangnya 8 aksara | |
| AUTH-04 | Daftar dengan `abcdefgh` (tiada nombor) | Ralat: perlu huruf dan nombor | |
| AUTH-05 | Kata laluan & pengesahan tidak sama | Ralat "Passwords do not match" | |
| AUTH-06 | Tidak tanda kotak terma, tekan daftar | Ralat "Please accept to continue" | |
| AUTH-07 | Daftar akaun A dengan maklumat sah | Ke skrin "Check your email" dengan emel A dipaparkan | |
| AUTH-08 | Tekan "Resend email" | Toast "Verification email sent again" (atau ralat had kadar jika terlalu kerap) | |
| AUTH-09 | Daftar semula dengan emel A | Ralat akaun sudah wujud **atau** skrin check-email (Supabase tidak dedahkan) — tiada crash | |
| AUTH-10 | Log masuk sebelum sahkan emel | Ralat "Please verify your email address first" | |
| AUTH-11 | Buka link pengesahan dari emel | App buka, "Verifying your link…", kemudian ke Profile setup | |
| AUTH-12 | Log masuk dengan kata laluan salah | Ralat "Incorrect email or password" | |
| AUTH-13 | Forgot password → masukkan emel yang **tidak wujud** | Mesej sama seperti emel wujud (tidak dedahkan akaun) | |
| AUTH-14 | Forgot password emel A → buka link reset | Skrin "Set a new password" → tukar → berjaya, boleh log masuk dengan kata laluan baru | |
| AUTH-15 | Tutup app sepenuhnya dan buka semula | Masih log masuk (sesi kekal) | |

## 2. Profil & Persediaan Keluarga (SETUP)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| SETUP-01 | Profile setup: kosongkan nama, tekan Continue | Ralat "This field is required" | |
| SETUP-02 | Tambah foto profil (benarkan akses galeri) | Foto dipaparkan dalam bulatan | |
| SETUP-03 | Mata wang & zon masa | Dipapar MYR & Asia/Kuala_Lumpur, tidak boleh diubah | |
| SETUP-04 | Pilih bahasa BM, Continue | Ke skrin Family setup, teks dalam BM | |
| SETUP-05 | A: Create a family "Keluarga Test" + foto | Masuk ke tab Home, nama keluarga dipapar | |
| SETUP-06 | B: Join a family dengan kod salah `AAAA-AAAA-AA` | Ralat kod tidak sah/tamat/telah digunakan | |
| SETUP-07 | B: masukkan kod sah (dari INV-01) → Find family | Pratonton "Join Keluarga Test?" dengan bilangan ahli & tarikh luput | |
| SETUP-08 | B: Join family | Masuk ke Home keluarga yang sama | |
| SETUP-09 | Buka link jemputan `famly://invite/KOD` / `exp://…/--/invite/KOD` semasa belum log masuk, kemudian daftar | Kod jemputan diisi automatik di Join family | |

## 3. Home (HOME)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| HOME-01 | Keluarga baru tanpa data | Kad kosong yang jelas (tiada bil, tiada acara, tiada aktiviti), tiada data palsu | |
| HOME-02 | Ucapan | "Good morning/afternoon/evening" ikut waktu Malaysia | |
| HOME-03 | Tekan 4 butang Quick actions (Expense, Bill, Item, Event) | Setiap satu buka skrin tambah yang betul (Item buka helaian tambah barang di Shopping) | |
| HOME-04 | Selepas tambah data (modul lain) | Kad Wallet, Split bills, bil akan datang, Shopping, acara 14 hari & aktiviti dikemas kini | |
| HOME-05 | Tarik ke bawah (pull to refresh) | Data dimuat semula tanpa ralat | |
| HOME-06 | Tekan avatar keluarga / ikon Settings | Ke skrin Family / Settings | |

## 4. Split Expenses (EXP)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| EXP-01 | A: Add expense "Barang dapur" RM10.00, dibayar A, bahagi sama rata A, B, C* | Pratonton: RM3.34 / RM3.33 / RM3.33 (jumlah tepat RM10.00) | |
| EXP-02 | Simpan EXP-01 | Skrin butiran; A bertanda "Paid the bill"; B & C "Unpaid" | |
| EXP-03 | Masukkan jumlah `abc` atau `0` | Ralat jumlah tidak sah / mesti lebih dari sifar | |
| EXP-04 | Split Custom: RM10.00, A=5.00, B=4.00 | Tunjuk "RM1.00 left to assign"; simpan ditolak "Shares must add up to the total" | |
| EXP-05 | Custom A=5.00, B=5.00 | "Fully allocated"; boleh disimpan | |
| EXP-06 | Tiada ahli dipilih dalam "Split between" | Ralat "Choose at least one person" | |
| EXP-07 | Pilih tarikh masa depan | Tidak dibenarkan (tarikh maksimum hari ini) | |
| EXP-08 | B: buka EXP-01 → Record payment RM1.00 | Toast "Payment recorded"; status B "Partly paid", baki RM2.33 | |
| EXP-09 | B: Record payment lebih dari baki (RM5.00) | Ralat jumlah melebihi hutang | |
| EXP-10 | B: "Full amount" → simpan | B "Settled"; bar kemajuan bertambah | |
| EXP-11 | A: Edit EXP-01 selepas ada bayaran | Jumlah tidak boleh diubah; mesej "Payments exist, so amount, payer and split are locked"; tajuk/nota boleh diubah | |
| EXP-12 | Buang satu rekod bayaran (ikon ×) | Pengesahan → bayaran hilang, baki kembali | |
| EXP-13 | Tab Expenses: tukar bulan, status Pending/Settled, Filters kategori & pembayar | Senarai ditapis dengan betul; mesej kosong jika tiada padanan | |
| EXP-14 | Tekan pantas butang simpan 2–3 kali | Hanya **satu** perbelanjaan dicipta | |
| EXP-15 | Tanda "Also record in Family Wallet" (admin) | Entri muncul di Wallet dengan ikon pautan | |
| EXP-16 | A: padam perbelanjaan | Pengesahan → hilang dari senarai, toast "Expense deleted" | |

\*Jika hanya 2 akaun, guna A & B (RM10.00 → RM5.00 / RM5.00).

## 5. Balances & Settle Up (BAL)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| BAL-01 | A bayar RM30 dibahagi A,B; B bayar RM10 dibahagi A,B | Balances: "B owes A RM10.00" (bersih 15 − 5) | |
| BAL-02 | Kad atas tab Expenses / Home | "You owe" & "Owed to you" betul untuk A dan B | |
| BAL-03 | B: Settle up → Confirm | Toast "Balances settled"; kedua-dua perbelanjaan jadi Settled; "Everyone is settled up" | |
| BAL-04 | C (bukan pihak terlibat, bukan admin) lihat Balances | Tiada butang Settle up untuk pasangan orang lain | |

## 6. Family Wallet (WAL)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| WAL-01 | Home → kad Wallet / Settings → Family Wallet | Skrin Wallet dengan nota "Famly does not hold, transfer or store money" | |
| WAL-02 | Add entry Income RM3,000 Salary | Baki & Income bertambah | |
| WAL-03 | Add entry Expense RM150 Groceries | Baki berkurang; muncul dalam senarai bulan ini | |
| WAL-04 | Tapis Income / Expense / bulan / All | Senarai betul | |
| WAL-05 | Buka entri yang dipautkan dari expense/bil | Paparan baca sahaja + "This entry is linked…"; tiada butang padam | |
| WAL-06 | Edit & padam entri sendiri | Berjaya; jumlah dikemas kini | |
| WAL-07 | Budgets (admin): tambah budget Groceries RM100, amaran 80% | Bar kemajuan; "Near limit" bila ≥80%, merah "over budget" bila lebih | |
| WAL-08 | Kategori yang sudah ada budget | Tidak muncul semula dalam pilihan kategori | |
| WAL-09 | B (Member) buka Budgets | "Only admins can manage budgets"; tiada butang tambah/edit | |
| WAL-10 | Insights | Carta 3 bulan (Free) + nota Plus; pecahan kategori ikut bulan | |
| WAL-11 | A: Family → Wallet visibility = Owner and admins only | B buka Wallet: "Wallet is private"; kad Home tunjuk mesej admin sahaja | |
| WAL-12 | Tukar semula ke All family members | B boleh lihat Wallet semula | |

## 6b. Tabung Matlamat — Plus (GOAL)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| GOAL-01 | Pelan Free: Wallet → kad "Tabung Matlamat" (ada label Plus) | Skrin pratonton dengan contoh berlabel "Contoh" + butang "Lihat pelan Plus"; tiada butang cipta | |
| GOAL-02 | Aktifkan Plus (mod ujian dev) → Wallet → Tabung Matlamat | Skrin kosong "Belum ada tabung" + butang + | |
| GOAL-03 | Tabung baru: idea "Tabung Raya", sasaran RM2,000, tarikh 6 bulan lagi | Tabung dicipta; skrin butiran dibuka; aktiviti "mencipta tabung" | |
| GOAL-04 | Tambah simpanan RM500 oleh A, RM300 oleh B | Jumlah RM800, 40%; "Sumbangan ikut ahli" tunjuk A & B | |
| GOAL-05 | Keluarkan RM900 | Ralat "Melebihi jumlah yang direkod"; tiada rekod disimpan | |
| GOAL-06 | Keluarkan RM100 | Jumlah RM700; rekod merah "−RM100.00" dalam sejarah | |
| GOAL-07 | Semak "Diperlukan sebulan" & "Unjuran tercapai" | Nilai munasabah ikut baki & kadar 3 bulan | |
| GOAL-08 | Tambah simpanan sehingga ≥ sasaran | Status "Tercapai"; aktiviti 🎉 "telah mencapai sasaran" | |
| GOAL-09 | Tandakan selesai → buka semula | Pindah ke bahagian "Selesai" dan kembali ke "Aktif" | |
| GOAL-10 | B (Member) cuba padam rekod A | Tiada butang padam pada rekod A | |
| GOAL-11 | Batalkan Plus (mod ujian dev) | Tabung masih kelihatan, label "baca sahaja"; tiada butang tambah/edit; padam masih boleh | |
| GOAL-12 | Visibility Wallet = admin sahaja → B buka Tabung | "Wallet is private" | |

## 6c. Tips Dalam App (TIP)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| TIP-01 | Akaun baru → Home | Kad 💡 "Papan pemuka keluarga anda" di atas kad dompet | |
| TIP-02 | Tekan **Faham** | Tip hilang dan tidak muncul semula selepas tutup/buka app | |
| TIP-03 | Buka Split Bills, Balances, Bil, Shopping | Setiap skrin tunjuk tip sendiri sekali sahaja | |
| TIP-04 | Family sebagai admin vs ahli biasa | Tip "Jemput keluarga anda" hanya untuk admin/owner | |
| TIP-05 | Tekan **Langkau semua tips** | Semua tip di semua skrin hilang | |
| TIP-06 | Log masuk akaun sama di peranti lain | Tip yang ditutup kekal tertutup | |
| TIP-07 | Settings → **Tunjuk semula tips** | Toast "Tips akan dipaparkan semula"; tip muncul semula | |

## 7. Bil Bulanan (BILL)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| BILL-01 | Add bill → Quick add "TNB" | Nama, provider, kategori Electricity diisi automatik | |
| BILL-02 | Simpan bil RM120, Monthly, due 5 hari lagi, reminder 3 hari | Lencana "Due in 5 day(s)"; muncul dalam Active bills | |
| BILL-03 | Cipta bil sama (nama + provider + ulangan sama) sekali lagi | Ralat "A bill with this name and provider already exists" | |
| BILL-04 | Bil due semalam | Lencana merah "Overdue by 1 day(s)" | |
| BILL-05 | Bil due hari ini / 2 hari lagi | "Due today" / "Due in 2 day(s)" (amaran) | |
| BILL-06 | Tekan butang ✓ Paid pada kad → Mark as paid | Toast "Bill marked as paid"; next due maju 1 bulan; Paid this month bertambah | |
| BILL-07 | Bil Monthly due **31 Jan** → bayar | Next due **28 Feb** (atau 29 tahun lompat); bayar lagi → **31 Mac** | |
| BILL-08 | Bil One-time → bayar | Status Completed, pindah ke "Not tracked" | |
| BILL-09 | Butiran bil → "Mark as unpaid" (bayaran terkini) | Pengesahan → bayaran dibuang, tarikh due kembali | |
| BILL-10 | Custom: setiap 0 hari / 400 hari | Ralat "between 1 and 365" | |
| BILL-11 | Stop tracking → Resume tracking | Bil berpindah antara senarai | |
| BILL-12 | B edit bil yang dicipta A (tidak ditugaskan kepada B) | Tiada ikon edit (atau ralat tiada kebenaran) | |
| BILL-13 | Padam bil (pencipta/admin) | Pengesahan → hilang bersama sejarah | |

## 8. Shopping (SHOP)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| SHOP-01 | Tab Shopping tanpa senarai | Keadaan kosong + butang "New list" | |
| SHOP-02 | Manage lists → New list "Mingguan" | Senarai dicipta; tab menunjukkan senarai itu | |
| SHOP-03 | Quick add "Susu" → Enter | Item muncul dalam "To buy" (qty 1) | |
| SHOP-04 | Butang + → Add item: Beras, qty 2, unit kg, harga RM15 | "Estimated total" RM30.00 | |
| SHOP-05 | Tanda item dibeli | Pindah ke "In the cart", dicoret, "Bought by …" | |
| SHOP-06 | Remove purchased | Pengesahan → item dibeli dibuang | |
| SHOP-07 | Edit item → Delete | Item dibuang | |
| SHOP-08 | Free: cipta senarai **kedua** semasa satu aktif | Butang New list tidak aktif + mesej Famly Plus | |
| SHOP-09 | Archive senarai → cipta senarai baru | Dibenarkan; senarai lama di "Archived lists" | |
| SHOP-10 | Restore senarai arkib semasa ada senarai aktif (Free) | Tiada butang Restore, lencana Famly Plus | |
| SHOP-11 | Home → Quick action "Item" | Helaian Add item terbuka di Shopping | |

## 9. Kalendar (CAL)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| CAL-01 | Tab Calendar: Month / Week / Agenda | Ketiga-tiga paparan berfungsi; anak panah tukar bulan/minggu | |
| CAL-02 | Tekan tarikh → butang + | Borang acara dengan tarikh itu | |
| CAL-03 | Acara "Makan malam" 19:00–20:00, 2 peserta, warna hijau | Titik hijau di tarikh; muncul dalam senarai hari itu | |
| CAL-04 | Tamat sebelum mula | Ralat "End must be after the start" | |
| CAL-05 | All day | Medan masa disembunyikan; label "All day" | |
| CAL-06 | Repeat Weekly, tiada tarikh tamat | Muncul setiap minggu pada masa yang sama | |
| CAL-07 | Repeat until tarikh sebelum mula | Ralat "Must be on or after the start date" | |
| CAL-08 | Free: pilih 2 reminder | Hanya 1 kekal dipilih + nota "Free plan includes one reminder per event" | |
| CAL-09 | Edit acara oleh pencipta | Perubahan disimpan | |
| CAL-10 | Padam acara berulang | Amaran semua kejadian dipadam → hilang dari semua minggu | |

## 10. Pengurusan Keluarga (FAM / INV)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| INV-01 | A: Family → Invite → Create invitation code | Kod XXXX-XXXX-XX; helaian Share terbuka | |
| INV-02 | Copy kod | Toast "Copied" | |
| INV-03 | Revoke kod → B cuba guna | Ralat kod tidak sah | |
| INV-04 | B (Member) buka Invite | "Only owners and admins can invite members" | |
| FAM-01 | Senarai ahli | Peranan Owner / Admin / Member betul; "(You)" pada diri sendiri | |
| FAM-02 | A: tekan B → Make admin → Make member | Peranan bertukar | |
| FAM-03 | A: Edit family (nama/foto) | Dikemas kini di Home | |
| FAM-04 | A cuba Leave family semasa ada ahli lain | Tidak dibenarkan: "Transfer ownership to another member before leaving" | |
| FAM-05 | B ada hutang belum selesai → Leave family | Ralat "Settle your outstanding split bills before leaving" | |
| FAM-06 | A: B → Transfer ownership | A: "Waiting for B to accept…"; B: "A wants to make you the family owner" | |
| FAM-07 | B: Accept | B jadi Owner, A jadi Admin | |
| FAM-08 | A: Cancel request (ulang FAM-06) | Permintaan dibatalkan | |
| FAM-09 | Owner: remove ahli | Pengesahan → ahli dibuang; rekod lama kekal | |
| FAM-10 | Member B: tiada pilihan urus ahli | Tekan ahli lain tiada tindakan | |
| FAM-11 | Ahli ke-6 cuba join (Free) | Ralat had ahli + cadangan Famly Plus | |
| FAM-12 | Owner: Delete family → taip nama salah | Butang tidak aktif | |
| FAM-13 | Taip nama tepat → Delete | Keluarga dipadam; kembali ke Family setup | |

## 11. Tetapan (SET)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| SET-01 | Appearance System / Light / Dark | Tema bertukar serta-merta; kekal selepas buka semula app | |
| SET-02 | Language English ↔ Bahasa Melayu | Teks bertukar; kekal selepas buka semula & di peranti lain | |
| SET-03 | Edit profile (nama, foto) | Dikemas kini di Settings & senarai ahli | |
| SET-04 | Notifications: togol setiap jenis + hari peringatan bil | Pilihan disimpan (kekal selepas keluar & masuk skrin) | |
| SET-05 | Notifikasi ditolak di telefon | Kad "turned off" + butang Enable / Open settings | |
| SET-06 | Change password (tidak sama / lemah / sah) | Ralat yang betul; berjaya untuk kata laluan sah | |
| SET-07 | Sign out → Confirm | Kembali ke Welcome; data tidak kelihatan | |
| SET-08 | Sign out → Cancel | Kekal log masuk | |
| SET-09 | Subscription | Jadual Free vs Plus, harga RM12.90 / RM99.90 (jimat 35%); Subscribe tidak aktif dengan nota "not configured" | |
| SET-10 | Member buka Subscription | "Only family owners and admins can manage the subscription" | |
| SET-11 | Delete account: Owner dengan ahli lain | Mesej perlu pindah pemilikan; butang tidak aktif | |
| SET-12 | Delete account (akaun C): taip DELETE | Akaun dipadam, kembali ke Welcome; tidak boleh log masuk lagi | |
| SET-13 | Family activity | Senarai aktiviti dengan nama & masa | |

## 12. Realtime (2 peranti) (RT)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| RT-01 | A tambah item Shopping | Muncul di B dalam beberapa saat tanpa refresh | |
| RT-02 | B tanda item dibeli | Dikemas kini di A | |
| RT-03 | A tambah expense / bil / acara | Muncul di B (tab berkaitan & Home) | |
| RT-04 | A tukar peranan B | B nampak perubahan kebenaran (cth. butang Invite) selepas refresh | |

## 13. Notifikasi Tempatan (NOTIF)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| NOTIF-01 | Benarkan notifikasi; cipta acara mula ~10 minit lagi, reminder "5 min before" | Notifikasi muncul ~5 minit sebelum acara | |
| NOTIF-02 | Tekan notifikasi | App buka butiran acara | |
| NOTIF-03 | Padam acara sebelum masa reminder | Notifikasi **tidak** muncul | |
| NOTIF-04 | Tutup "Event reminders" dalam Settings, ulang NOTIF-01 | Tiada notifikasi | |
| NOTIF-05 | Edit acara yang sama beberapa kali | Hanya **satu** notifikasi (tiada pendua) | |

## 14. Keselamatan & Kes Tepi (SEC)

| ID | Langkah | Hasil dijangka | Keputusan |
|---|---|---|---|
| SEC-01 | Akaun keluarga lain (C dalam keluarga sendiri) | Tidak nampak sebarang data keluarga A | |
| SEC-02 | B cuba edit/padam expense yang dicipta & dibayar A | Tiada butang edit/padam | |
| SEC-03 | Mod kapal terbang → tambah expense | Ralat "No connection…"; tiada crash; data tidak hilang selepas online | |
| SEC-04 | Sign out A → sign in B pada peranti sama | Tiada data A tertinggal pada skrin | |
| SEC-05 | Putar skrin / saiz teks besar (aksesibiliti) | Susun atur masih boleh digunakan, teks tidak terpotong teruk | |
| SEC-06 | Mod gelap pada semua skrin utama | Teks boleh dibaca, tiada latar putih janggal | |

---

## Ringkasan Keputusan

| Modul | Jumlah | Lulus | Gagal | Catatan |
|---|---|---|---|---|
| AUTH | 15 | | | |
| SETUP | 9 | | | |
| HOME | 6 | | | |
| EXP | 16 | | | |
| BAL | 4 | | | |
| WAL | 12 | | | |
| GOAL | 12 | | | |
| TIP | 7 | | | |
| BILL | 13 | | | |
| SHOP | 11 | | | |
| CAL | 10 | | | |
| FAM / INV | 17 | | | |
| SET | 13 | | | |
| RT | 4 | | | |
| NOTIF | 5 | | | |
| SEC | 6 | | | |
| **Jumlah** | **160** | | | |

## Format Laporan Pepijat

```
ID test   : (cth. BILL-07)
Peranti   : (Android 14 / iPhone 15, Expo Go)
Langkah   : 1. … 2. … 3. …
Dijangka  : …
Sebenar   : …
Mesej ralat / tangkapan skrin: …
```
