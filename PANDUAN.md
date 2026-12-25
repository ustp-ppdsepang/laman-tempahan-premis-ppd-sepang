# RuangKita@PPDSepang — Panduan Pemasangan

Sistem Tempahan Premis PPD Sepang (laman, borang tempahan, kalendar, dashboard, senarai).
Sistem ini membaca dan menulis terus ke Google Sheet **Tempahan Premis PPD Sepang 2026**, tab `Sheet1` (jika nama tab berubah, tab pertama digunakan). Semua data lama dipaparkan secara automatik.

## Langkah pemasangan (±10 minit)
1. Buka Google Sheet tempahan → **Extensions → Apps Script**.
2. Padam kod asal dalam `Code.gs`, tampal kandungan fail **Code.gs**. `SPREADSHEET_ID` boleh dibiarkan `'[UNTUK DIISI]'` kerana skrip akan menggunakan sheet tempat ia dipasang. Jika skrip dibina sebagai projek berasingan, isi ID sheet (bahagian pautan antara `/d/` dan `/edit`). **Jangan commit ID sebenar ke repo awam.**
3. Klik **＋ → HTML**, namakan fail `Index` (tanpa .html), tampal kandungan **Index.html**.
4. **Project Settings** (ikon gear) → tandakan *Show "appsscript.json"* → tampal kandungan **appsscript.json** (zon waktu Asia/Kuala_Lumpur).
5. Pilih fungsi `ujiBacaData` → **Run** → benarkan akses (Authorize). Semak **Execution log**: jumlah rekod dibaca dan senarai tarikh PKG Salak yang melebihi 35 dalam data lama.
6. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone within Kementerian Pendidikan Malaysia** (akaun @moe-dl.edu.my). Pilihan *Anyone* biasanya disekat oleh pentadbir domain DELIMa.
7. Salin URL web app (bentuk `https://script.google.com/a/macros/moe-dl.edu.my/s/…/exec`) → kongsi kepada pegawai/sekolah.
   Pengguna mesti log masuk dengan akaun DELIMa. Jika pelayar ada beberapa akaun Google, buka URL dalam tetingkap Incognito dan log masuk dengan akaun @moe-dl.edu.my sahaja (elak ralat "Sorry, unable to open the file").

## Selepas dipasang
- **Tutup Google Form lama** (Responses → matikan *Accepting responses*). Jika borang lama masih dibuka, tempahan melaluinya tidak disemak untuk pertindihan dan had 35 peserta.
- Untuk batalkan tempahan: padam baris berkenaan dalam sheet. Laman akan dikemas kini apabila dimuat semula.
- Setiap kali kod dipinda: **Deploy → Manage deployments → Edit → Version: New version**.

## Peraturan yang dikuatkuasakan
| Peraturan | Cara semakan |
|---|---|
| Tiada tempahan bertindan | Bilik sama + tarikh sama → ditolak walaupun masa berbeza (pengecualian: 12 Mac 2025). Semakan di pelayar (serta-merta) dan di pelayan (dengan LockService, elak dua tempahan serentak). |
| Had 35 peserta PKG Salak | Jumlah peserta **semua** tempahan di PKG Salak pada setiap tarikh + tempahan baharu ≤ 35. Tempahan beberapa hari disemak setiap hari. |

Tetapan dalam `CONFIG` (Code.gs):
- `HAD_PESERTA_PKG_SALAK: 35`
- `SEMAK_MASA: false` → satu bilik, satu tempahan bagi setiap tarikh.
- `TARIKH_PENGECUALIAN: ['2025-03-12']` → tarikh yang membenarkan bilik sama digunakan dua sesi (masa tidak bertindan).

Penyeragaman data lama (paparan sahaja, sheet tidak diubah):
- PKG Salak › Bilik Seminar (50 orang) → Bilik Seminar (30 orang)
- Bilik Mesyuarat Masdor → Bilik Perbincangan Masdor
- Bilik Mesyuarat Gemilang Puri → Bilik Seminar Gemilang Puri (bilik yang sama)
- Bilik Seminar Kayangan Budi → Bilik Mesyuarat Kayangan Budi (bilik yang sama)
- PKG Sg Pelek › semua bilik (15/30/50 orang) → Bilik Seminar (50 orang), satu-satunya bilik di PKG Sg Pelek
- Tempat PKG Salak + bilik "Bilik Seminar PKG Sg Pelek (50 orang)" → dikira di PKG Sg Pelek (jika digabung dengan bilik PKG Salak lain, tempahan kekal di PKG Salak tetapi turut menyekat Bilik Seminar PKG Sg Pelek pada tarikh itu)

## Surat permohonan (pilihan)
- Pemohon boleh memuat naik surat semasa membuat tempahan, atau **kemudian**:
  - terus dari tetingkap "Tempahan berjaya" (butang **Muat naik surat**), atau
  - melalui menu **Senarai** → butang **📄 Muat naik** pada tempahan berkenaan.
- Untuk muat naik kemudian, pemohon mesti memasukkan **e-mel rasmi yang sama** seperti semasa tempahan dibuat.
- Fail disimpan dalam folder Drive `Surat Permohonan - RuangKita@PPDSepang` (milik akaun yang deploy), dan pautannya ditulis dalam lajur **SURAT PERMOHONAN** sheet.
- Laman hanya memaparkan status **✓ Ada** atau butang muat naik; pautan surat tidak dipaparkan kepada umum.

## Log masuk (Pemohon & Admin)
- Laman dibuka dengan paparan **Log Masuk**. Pengguna diminta log masuk dengan **e-mel DELIMa (@moe-dl.edu.my)**, kemudian memilih peranan **Pemohon** atau **Admin**.
- Akaun Google pengguna dikesan secara automatik (`Session.getActiveUser()`). Akaun bukan DELIMa tidak dibenarkan masuk sebagai pemohon.
- **Admin (disyorkan)**: dalam editor Apps Script, buka **Project Settings (⚙️) → Script Properties → Add script property**. Property: `ADMIN_EMEL`, Value: e-mel DELIMa admin (beberapa e-mel dipisahkan koma). E-mel ini tidak disimpan dalam kod atau repo awam, dan tidak hilang apabila `Code.gs` ditampal semula.
- **Admin (cara alternatif)**: senaraikan e-mel DELIMa admin dalam `CONFIG.ADMIN_EMEL` (huruf kecil), contohnya:
  ```js
  ADMIN_EMEL: [
    'nama.pegawai@moe-dl.edu.my',
  ]
  ```
  Akses admin disemak di pelayan. Butang Admin dimatikan untuk e-mel yang tiada dalam senarai.
- Panel Admin memaparkan semua tempahan beserta e-mel, telefon, pautan surat dan catatan; boleh ditapis, dimuat turun (CSV) dan **dibatalkan** dengan sebab.
- Pembatalan direkodkan dalam lajur **T (STATUS)** sheet: `BATAL | sebab | e-mel admin | tarikh masa`. Tempahan yang dibatalkan tidak lagi menghalang tempahan baharu. Untuk memulihkan, kosongkan sel STATUS tersebut.
- Peranan disimpan untuk sesi pelayar semasa. Menu akaun (penjuru kanan atas) mempunyai **Tukar peranan** dan **Log keluar**.

## Rbot (chatbot soalan lazim)
- Butang **Tanya Rbot** di penjuru kanan bawah laman membuka chatbot.
- Rbot berasaskan peraturan (tiada AI luar, tiada kunci API) dan menggunakan data tempahan yang sama dengan laman.
- Boleh menjawab: semak kekosongan mengikut tarikh/premis (cth. "Kayangan Budi kosong 5 Januari?", "PKG Salak esok", "12/1"), cara tempah, had PKG Salak, pertindanan, tempahan beberapa hari, surat permohonan, e-mel tidak sepadan, senarai premis, PKG Sg Pelek, log masuk DELIMa, batal/pinda dan hubungan USTP.
- Untuk menambah atau meminda jawapan, sunting `ANS` dan `INTENTS` dalam bahagian *RBOT* di `Index.html`.
- Maklumat hubungan dipaparkan dari `CONFIG.KONTAK_UNIT`, `KONTAK_TELEFON` dan `KONTAK_EMEL` dalam `Code.gs`.

## Privasi
Nombor telefon dan e-mel pemohon disimpan dalam sheet sahaja dan **tidak dipaparkan** di laman awam. Laman memaparkan nama pegawai, unit, program, premis, tarikh, masa dan bilangan peserta.
