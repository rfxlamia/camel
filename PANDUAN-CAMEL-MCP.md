# Panduan Camel MCP untuk pengguna Codex di Windows

Dengan Camel MCP, kamu bisa meminta Codex membaca board, membuat task, dan memperbarui status memakai akun Camel milikmu. Mulai dengan izin baca dan uji di workspace yang sesuai.

## 1. Siapkan komputer

- Pastikan admin sudah mengaktifkan **Settings → AI Integrations** di server Camel yang kamu gunakan. Jika menu belum muncul, tanyakan ke admin sebelum melanjutkan.
- Gunakan Windows, PowerShell 7, Node.js 22 atau lebih baru, serta Codex CLI. Buka PowerShell 7 dan jalankan `node -v`, `pwsh -v`, dan `codex --version`. Ketiganya harus menampilkan versi.
- Minta file `scripts/camel-mcp.mjs` dari rilis resmi tim. Jika kamu punya akses ke repositori, buka [file MCP](scripts/camel-mcp.mjs) lalu pilih **Download raw file**. Simpan sebagai `camel-mcp.mjs` di folder Downloads. File ini berjalan di komputermu dan menerima token, jadi gunakan sumber yang disetujui admin.
- Cek `codex mcp list`. Jika sudah ada server bernama `camel`, periksa dulu dengan `codex mcp get camel` agar konfigurasi yang sedang dipakai tetap aman.

## 2. Buat token pribadi

1. Masuk ke Camel dengan akunmu, pilih workspace yang dituju, lalu buka **Settings → AI Integrations**.
2. Catat angka **Workspace ID** di bawah judul. Angka ini berbeda dari kode task.
3. Isi **Token name**, misalnya `Codex laptop kantor`. Pilih masa berlaku 7, 30, atau 90 hari.
4. Pilih izin sesuai pekerjaan. Pertahankan **Read board** agar Codex bisa menemukan kartu dan membaca versi terbaru.

| Izin | Yang dapat dilakukan Codex |
| --- | --- |
| Read board | Melihat kartu, anggota, komentar, dan checklist |
| Create tasks | Membuat kartu, termasuk deskripsi dan checklist awal |
| Edit tasks and checklists | Mengubah isi kartu, penanggung jawab, tenggat, dan checklist |
| Move tasks | Memindahkan kartu antar kolom |
| Post comments | Mengirim komentar atas namamu |
| Delete tasks | Menghapus kartu. Biarkan nonaktif untuk penggunaan biasa |

5. Klik **Generate token**. Biarkan halaman ini terbuka sampai langkah 3 selesai. Token hanya ditampilkan sekali.

**Jangan kirim token lewat chat, tangkapan layar, atau Git.** AI dapat melakukan tindakan sesuai izin token. Aktifkan persetujuan tindakan di klien AI dan perhatikan data workspace yang kamu bagikan.

## 3. Hubungkan ke Codex

Jalankan blok berikut di PowerShell 7. Masukkan alamat server yang diberikan admin, misalnya `https://camel.ggfsystem.com` jika fitur sudah dirilis di sana. Untuk pengujian dengan server lokal yang berjalan di komputer sendiri, gunakan `http://localhost:3001`. Jika API memakai port lain, isi origin port itu. Jangan tambahkan `/board` atau `/api`.

Blok ini menyimpan token ke disk hanya setelah Codex mencatat alamat dan Workspace ID. `codex mcp add` mengganti pendaftaran `camel` yang sudah ada. Jika blok berhenti sebelum baris token, file token yang lama tidak berubah.

Ketika muncul permintaan **Token Camel**, klik **Copy token** di Camel lalu tempel di PowerShell. Jika salin otomatis ditolak browser, tekan **Ctrl+C** pada teks yang dipilih. Input token di terminal disamarkan.

```powershell
$dir = Join-Path $env:LOCALAPPDATA 'CamelMCP'
$source = Join-Path $HOME 'Downloads\camel-mcp.mjs'
if (!(Test-Path -LiteralPath $source)) { throw 'Periksa lokasi file camel-mcp.mjs di Downloads.' }
$origin = (Read-Host 'Alamat server Camel').Trim().TrimEnd('/')
$id = (Read-Host 'Workspace ID').Trim()
if ($origin -notmatch '^https://[a-zA-Z0-9.-]+(:[0-9]+)?$|^http://(localhost|127\.0\.0\.1)(:[0-9]+)?$' -or $id -notmatch '^[1-9][0-9]*$') { throw 'Periksa alamat server dan Workspace ID.' }
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item -LiteralPath $source -Destination $dir
$runner = Join-Path $dir 'start.ps1'
@'
$ErrorActionPreference = 'Stop'
$key = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'token.dpapi') | ConvertTo-SecureString
$env:CAMEL_TOKEN = [Net.NetworkCredential]::new('', $key).Password
& node (Join-Path $PSScriptRoot 'camel-mcp.mjs')
'@ | Set-Content -LiteralPath $runner
$secret = Read-Host 'Token Camel' -AsSecureString
codex mcp add camel --env "CAMEL_URL=$origin" --env "CAMEL_WORKSPACE=$id" -- pwsh -NoProfile -NonInteractive -File $runner
if ($LASTEXITCODE -ne 0) { throw 'Pendaftaran Codex gagal. Token yang tersimpan tidak diubah.' }
$secret | ConvertFrom-SecureString | Set-Content -LiteralPath (Join-Path $dir 'token.dpapi')
codex mcp get camel
```

Periksa alamat dan ID yang terdaftar. Token disimpan terenkripsi dengan Windows DPAPI untuk akun Windows ini. Klik **I saved it** di Camel, bersihkan token dari clipboard dan riwayat clipboard, lalu tutup dan buka kembali Codex. Tidak perlu menjalankan file MCP secara manual.

## 4. Uji koneksi dan gunakan

Buka percakapan baru dan coba permintaan baca berikut.

> Gunakan MCP camel. Tampilkan nama kolom dan jumlah task per kolom. Jangan ubah apa pun.

Cocokkan hasil dengan board di browser. Jika cocok dan izin tulis sudah dipilih, coba salah satu permintaan berikut. Ganti kode kartu dan nama kolom sesuai workspace.

- **Buat task** — “Cek apakah task Integrasi SAP sudah ada. Kalau belum, siapkan deskripsi dan tiga checklist di To Do. Tunjukkan dulu dan tunggu persetujuan saya sebelum menyimpan.”
- **Pindahkan** — “Baca IT-42, tunjukkan judul dan statusnya. Setelah saya setuju, pindahkan ke In Progress.”
- **Komentar** — “Tulis draf komentar di IT-42 berdasarkan hasil tes yang baru dijalankan. Tunggu persetujuan saya sebelum mengirim.”

MCP hanya bekerja saat dipanggil. Skill `camel-ai` bersifat opsional. Jika beberapa tindakan diminta sekaligus, cek hasil setiap tindakan sebelum mengulangnya.

## 5. Ganti atau cabut token

Mengganti password Camel tidak mencabut token. Jika token bocor, segera klik **Revoke** pada token terkait di **Your active tokens**. Untuk mengganti izin atau memperpanjang akses, buat token baru pada akun dan workspace yang sama. Blok di bawah hanya mengganti token untuk server dan workspace yang sedang terdaftar. Untuk akun, server, atau workspace lain, ulangi bagian 3 agar alamat dan token diganti bersama-sama. Jalankan blok ini di PowerShell 7, tempel token baru saat diminta, lalu mulai ulang Codex.

```powershell
$file = Join-Path $env:LOCALAPPDATA 'CamelMCP\token.dpapi'
Read-Host 'Token Camel baru' -AsSecureString | ConvertFrom-SecureString | Set-Content -LiteralPath $file
```

Uji kembali, lalu cabut token lama jika masih aktif. Untuk berhenti menggunakan integrasi, cabut token di Camel dan jalankan `codex mcp remove camel`. Hapus folder `%LOCALAPPDATA%\CamelMCP` jika sudah tidak digunakan.

## Jika ada kendala

| Gejala | Langkah berikutnya |
| --- | --- |
| Server MCP gagal dimulai | Cek versi Node, lokasi file, dan `codex mcp get camel`. Jalankan Codex dengan akun Windows yang menyimpan token. |
| HTTP 401 | Cek server, ID workspace, keanggotaan, dan masa berlaku token. Buat ulang token jika perlu. |
| HTTP 403 atau alat tidak muncul | Periksa izin token. Sambungkan ulang setelah mengganti token. |
| HTTP 409 | Minta Codex membaca ulang kartu dan menampilkan perubahan terbaru sebelum mencoba lagi. |
| Koneksi terputus saat menyimpan | Periksa board terlebih dahulu agar task tidak dibuat dua kali. |

Saat meminta bantuan, cukup sertakan kode error, langkah terakhir, dan nama alat yang dipanggil. Rahasiakan token.

Rujukan teknis tersedia di [panduan MCP Codex](https://developers.openai.com/codex/mcp/) dan [dokumentasi enkripsi PowerShell](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.security/convertfrom-securestring).
