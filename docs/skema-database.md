# Dokumentasi Skema Database SakuKos

Dokumen ini menjelaskan skema basis data aplikasi pencatatan keuangan kos pada `backend/database.sql`. Database menggunakan PostgreSQL melalui Supabase. Empat entitas bisnis utamanya adalah **Kamar**, **Penghuni**, **Operasional/Kategori**, dan **Transaksi**.

## Tujuan Skema

Skema dirancang untuk mencatat pemasukan sewa serta pengeluaran rutin dan insidental kos. Setiap transaksi dapat ditautkan ke kategori, kamar, dan penghuni. Data transaksi menyimpan jumlah dan tanggal saat transaksi terjadi, sehingga perubahan harga kamar pada masa mendatang tidak mengubah catatan keuangan lama.

## ERD

```mermaid
erDiagram
    ROOMS ||--o{ TENANTS : "ditempati"
    ROOMS ||--o{ TRANSACTIONS : "sumber_sewa_atau_biaya"
    TENANTS ||--o{ TRANSACTIONS : "terkait_dengan"
    CATEGORIES ||--o{ TRANSACTIONS : "mengelompokkan"

    ROOMS {
        uuid id PK
        uuid owner_id FK
        text name UK
        numeric monthly_price
        text description
        timestamptz created_at
    }
    TENANTS {
        uuid id PK
        uuid owner_id FK
        text name
        text phone
        uuid room_id FK
        date start_date
        date end_date
        timestamptz created_at
    }
    CATEGORIES {
        uuid id PK
        uuid owner_id FK
        text name UK
        text type
        text color
        timestamptz created_at
    }
    TRANSACTIONS {
        uuid id PK
        uuid owner_id FK
        text type
        uuid category_id FK
        uuid room_id FK
        uuid tenant_id FK
        numeric amount
        date transaction_date
        text description
        timestamptz created_at
    }
```

`owner_id` pada keempat tabel menunjuk ke `auth.users.id` milik Supabase. `auth.users` adalah sumber identitas autentikasi di luar empat entitas bisnis yang ditampilkan pada ERD.

## Cara Membaca Relasi

- **Kamar ke Penghuni: satu ke banyak.** Satu kamar dapat memiliki riwayat beberapa penghuni. `tenants.room_id` boleh kosong agar data penghuni tetap dapat disimpan sebelum penempatan kamar. Database tidak memberlakukan batas satu penghuni aktif per kamar.
- **Kamar ke Transaksi: satu ke banyak.** Satu kamar dapat dirujuk banyak transaksi, khususnya pembayaran sewa. `transactions.room_id` juga dapat dipakai untuk menautkan biaya ke kamar tertentu.
- **Penghuni ke Transaksi: satu ke banyak.** Satu penghuni dapat memiliki banyak transaksi, seperti pembayaran sewa atau tagihan yang dibebankan kepadanya. Transaksi umum tidak wajib ditautkan ke penghuni.
- **Kategori ke Transaksi: satu ke banyak.** Kategori seperti Sewa kamar, Listrik, Air, Kebersihan, Keamanan, Perbaikan, dan Lain-lain dapat mengelompokkan banyak transaksi. Referensi kategori boleh kosong untuk menjaga transaksi tetap ada jika kategori dihapus.
- **Pemilik ke data: satu ke banyak.** Setiap akun Supabase memiliki data kamar, penghuni, kategori pribadi, dan transaksi sendiri melalui kolom `owner_id`. Kategori awal yang ditanam oleh SQL memiliki `owner_id` kosong sehingga dapat dibaca semua akun yang sudah login.

## Entitas dan Kolom

### `public.rooms` — Kamar

| Kolom | Tipe | Aturan | Keterangan |
| --- | --- | --- | --- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` | Identitas kamar. |
| `owner_id` | `uuid` | Wajib untuk kamar pengguna, default `auth.uid()`, FK ke `auth.users`, hapus akun menghapus kamar | Pemilik data untuk RLS. |
| `name` | `text` | Wajib, unik | Nama atau nomor kamar. Keunikan saat ini berlaku global pada tabel. |
| `monthly_price` | `numeric(14,2)` | Wajib, minimal 0 | Harga sewa bulanan yang dipakai sebagai nilai awal pemasukan sewa. |
| `description` | `text` | Opsional | Catatan kondisi atau fasilitas kamar. |
| `created_at` | `timestamptz` | Wajib, default `now()` | Waktu pembuatan data. |

### `public.tenants` — Penghuni

| Kolom | Tipe | Aturan | Keterangan |
| --- | --- | --- | --- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` | Identitas penghuni. |
| `owner_id` | `uuid` | Wajib, default `auth.uid()`, FK ke `auth.users`, hapus akun menghapus penghuni | Pemilik data untuk RLS. |
| `name` | `text` | Wajib | Nama lengkap penghuni. |
| `phone` | `text` | Opsional | Nomor telepon. Disimpan sebagai teks agar awalan nol dan tanda `+` tetap terjaga. |
| `room_id` | `uuid` | Opsional, FK ke `rooms`, `ON DELETE SET NULL` | Kamar yang ditempati. Referensi dilepas jika kamar dihapus. |
| `start_date` | `date` | Wajib, default tanggal saat ini | Tanggal awal masa sewa. |
| `end_date` | `date` | Opsional, tidak boleh lebih awal dari `start_date` | Akhir masa sewa. Kosong berarti belum ada tanggal akhir. |
| `created_at` | `timestamptz` | Wajib, default `now()` | Waktu pembuatan data. |

Antarmuka menentukan penghuni aktif berdasarkan `start_date <= tanggal hari ini` dan `end_date` kosong atau tidak lebih awal daripada hari ini. Status aktif tersebut dihitung saat layar ditampilkan, bukan disimpan sebagai kolom tersendiri.

### `public.categories` — Kategori Operasional

| Kolom | Tipe | Aturan | Keterangan |
| --- | --- | --- | --- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` | Identitas kategori. |
| `owner_id` | `uuid` | Opsional, default `auth.uid()`, FK ke `auth.users`, hapus akun menghapus kategori pribadi | Nilai `NULL` menandai kategori bawaan bersama. |
| `name` | `text` | Wajib, unik | Nama kategori, misalnya Listrik atau Sewa kamar. Keunikan saat ini berlaku global. |
| `type` | `text` | Wajib, hanya `income` atau `expense` | Menentukan kategori pemasukan atau pengeluaran. |
| `color` | `text` | Wajib, default `#aacd47`, format `#RRGGBB` | Warna kategori pada antarmuka. |
| `created_at` | `timestamptz` | Wajib, default `now()` | Waktu pembuatan data. |

SQL menanam kategori awal Sewa kamar, Listrik, Air, Kebersihan, Keamanan, Perbaikan, dan Lain-lain. Kategori bawaan dapat dibaca oleh pengguna terautentikasi, tetapi kebijakan tulis hanya mengizinkan pemilik mengubah kategori miliknya.

### `public.transactions` — Transaksi

| Kolom | Tipe | Aturan | Keterangan |
| --- | --- | --- | --- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` | Identitas transaksi. |
| `owner_id` | `uuid` | Wajib, default `auth.uid()`, FK ke `auth.users`, hapus akun menghapus transaksi | Pemilik data untuk RLS. |
| `type` | `text` | Wajib, hanya `income` atau `expense` | Arah arus kas. |
| `category_id` | `uuid` | Opsional, FK ke `categories`, `ON DELETE SET NULL` | Kategori transaksi. Trigger memastikan jenis kategori sesuai dengan jenis transaksi. |
| `room_id` | `uuid` | Opsional, FK ke `rooms`, `ON DELETE SET NULL` | Kamar terkait. Untuk pemasukan sewa, antarmuka memilih kamar dan mengisi `amount` dari `rooms.monthly_price`. |
| `tenant_id` | `uuid` | Opsional, FK ke `tenants`, `ON DELETE SET NULL` | Penghuni terkait. Saat kamar dipilih untuk pemasukan, penghuni aktif pertama pada kamar itu dipilih otomatis bila tersedia. |
| `amount` | `numeric(14,2)` | Wajib, harus lebih besar dari 0 | Nilai transaksi pada saat dicatat. Harga sewa disalin menjadi nilai transaksi, tidak ditautkan secara dinamis. |
| `transaction_date` | `date` | Wajib, default tanggal saat ini | Tanggal transaksi untuk rekap periode. |
| `description` | `text` | Wajib | Keterangan transaksi. |
| `created_at` | `timestamptz` | Wajib, default `now()` | Waktu pembuatan data. |

## Aturan Integritas

1. `monthly_price` tidak boleh negatif dan `amount` harus positif.
2. Masa sewa penghuni tidak boleh berakhir sebelum tanggal mulai.
3. Jenis transaksi hanya dapat berupa `income` atau `expense`.
4. Kategori pada transaksi harus bertipe sama dengan transaksi. Jenis kategori juga tidak dapat diubah jika perubahan tersebut membuat transaksi yang sudah ada menjadi tidak konsisten.
5. Kamar dan penghuni yang ditautkan ke transaksi harus dimiliki akun yang sedang login. Jika keduanya dipilih, penghuni harus tercatat pada kamar yang sama.
6. Penghuni hanya dapat dikaitkan ke kamar yang dimiliki akun yang sama.
7. Penghapusan kamar, penghuni, atau kategori tidak menghapus transaksi historis; FK yang terkait berubah menjadi `NULL` melalui `ON DELETE SET NULL`.
8. Penghapusan akun Supabase menghapus data milik akun melalui FK `owner_id ... ON DELETE CASCADE`.

Aturan nomor 4 sampai 6 diterapkan dengan trigger PostgreSQL pada `backend/database.sql`, selain constraint dan foreign key standar.

## Keamanan dan Akses Data

Row Level Security (RLS) diaktifkan pada keempat tabel bisnis.

| Tabel | Aturan akses |
| --- | --- |
| `rooms` | Pengguna terautentikasi dapat melakukan operasi CRUD hanya pada baris dengan `owner_id = auth.uid()`. |
| `tenants` | Pengguna terautentikasi dapat melakukan operasi CRUD hanya pada baris dengan `owner_id = auth.uid()`. |
| `categories` | Pengguna dapat membaca kategori bawaan (`owner_id IS NULL`) dan kategori miliknya. Operasi tulis hanya diizinkan untuk kategori miliknya. |
| `transactions` | Pengguna terautentikasi dapat melakukan operasi CRUD hanya pada baris dengan `owner_id = auth.uid()`. |

Browser menggunakan Supabase Auth dan publishable key. Publishable key bukan rahasia; pembatasan akses data dilakukan oleh token sesi pengguna dan RLS. Jangan menaruh `service_role` key di frontend.

## Indeks

SQL menyediakan indeks untuk:

- `tenants.room_id` untuk mencari penghuni per kamar.
- `transactions.transaction_date` untuk pengurutan dan filter periode.
- `transactions.category_id`, `transactions.room_id`, dan `transactions.tenant_id` untuk pencarian relasi.
- `owner_id` di setiap tabel untuk cakupan akses RLS per akun.

## Siklus Pencatatan Pembayaran Sewa

1. Admin menambahkan kamar beserta `monthly_price`.
2. Admin mencatat penghuni dan mengaitkannya dengan kamar serta periode tinggal.
3. Pada form transaksi, admin memilih jenis **Pemasukan**, lalu memilih kamar. Pilihan kamar menampilkan harga bulanan.
4. Frontend mengisi jumlah transaksi dari `monthly_price` kamar dan, jika ditemukan, memilih penghuni aktif kamar tersebut.
5. Saat disimpan, `room_id`, `tenant_id`, `category_id`, `amount`, tanggal, dan deskripsi masuk ke satu baris `transactions`.
6. Nilai transaksi menjadi snapshot pembayaran. Perubahan harga kamar setelahnya tidak mengubah jumlah transaksi yang telah dicatat.

## Migrasi dan Pemasangan

Jalankan seluruh `backend/database.sql` melalui Supabase SQL Editor. Skrip membuat tabel, menambahkan kolom yang dibutuhkan pada tabel yang telah ada, membuat indeks, fungsi validasi, trigger, kebijakan RLS, dan kategori bawaan.

Jika database sudah berisi data dari versi sebelum `owner_id` ditambahkan, kolom pemilik pada data lama mungkin masih `NULL`. Setelah akun admin tersedia, isi `owner_id` data lama dengan UUID akun tersebut sebelum mengandalkan policy RLS. Setelah perubahan relasi kamar transaksi, kolom `transactions.room_id` untuk transaksi lama tetap `NULL`; relasi dapat diisi satu per satu dengan mengedit transaksi dari aplikasi.

## Berkas Sumber

- Definisi tabel, FK, constraint, indeks, trigger, dan RLS: [`backend/database.sql`](../backend/database.sql)
- Gambaran fitur dan petunjuk menjalankan aplikasi: [`README.md`](../README.md)
