# Hotfix Loop — #450 Set up Camel MCP with device approval

- Issue: https://github.com/rfxlamia/camel/issues/450
- Branch: feat/mcp-pair
- Baseline SHA: 9de72160f0bb3aa9fa574b6ebe41c07fc3248cdb
- Education: implement-by-agent (no Pocket Education heading)
- Sync: off
- Pacing: batch through C5 authorized by AGENTS.md 2026-12-21
- advisor approval: Matches the user-approved device flow. Verify client binding and grants without read.

## Acceptance Criteria (frozen 2026-12-21)

| AC | Statement | Status | Evidence |
|---|---|---|---|
| AC1 | A workspace member generates a single-use setup code valid for five minutes with selected name, scopes and lifetime. Existing active tokens remain usable and revocable. | PASS | C1 verification @ 98f2c344 |
| AC2 | The local installer claims the code once. Only the issuing member can approve a matching device in Camel. Only that client can redeem once after approval. Test expiry, denial, loss of membership and concurrent requests. | PASS | C2 verification @ cecff269 |
| AC3 | Serve a self-contained MCP script from the deployed Camel origin. Setup instructions use the current origin and workspace, including local development via the web proxy. | PASS | C5 verification @ 567a4cf6 |
| AC4 | Support Windows, macOS and Linux. The installer keeps the long-lived token out of chat, command arguments, Codex configuration and output, uses local OS credential storage, preserves existing registrations and checks read access without mutating tasks. | PASS | C4 and C6 verification @ df03c0e6 |
| AC5 | After generation show one copy action with an auto-detected, changeable OS, manual fallback and matching device confirmation, cancellation and completion states. Preserve revocation and document setup. | PASS | C5 verification @ 567a4cf6 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Issue pending codes | AC1 | AC2 | DONE | 98f2c344 |
| C2 | Device approval and redemption | AC2 | AC4, AC5 | DONE | cecff269 |
| C3 | Download script | — | AC3, AC4 | DONE | 2e6eef37 |
| C4 | Install and verify | — | AC4, AC5 | DONE | 65ba29d5 |
| C5 | Settings and guides | AC3, AC5 | — | DONE | 567a4cf6 |
| C6 | Validate the board response | AC4 | — | DONE | df03c0e6 |

## Amendments

None.

## Log

### 2026-12-21 C1 APPROVED round 1

- Tulis tes integrasi penerbitan kode dan regresi token lama sebelum implementasi.
- Tambahkan tabel setup di `schema.sql` dengan relasi ke keanggotaan, indeks, dan kedaluwarsa lima menit.
- Di router `ai-tokens`, gunakan validasi izin yang ada dan simpan hanya digest kode acak, tanpa membuat token aktif.
- Uji migrasi berulang, masa berlaku, izin, daftar dan pencabutan token lama, lalu jalankan `make check`.

Test the existing bearer and code rejection on an isolated DB.

C1 DONE @ 98f2c344

~~~text
$ make db-migrate && make db-migrate
Schema applied.
$ RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/auth/ai-setup.integration.test.ts
Tests  1 passed (1)
$ make check
Feature module check passed.
> node scripts/check-inline-400.mjs
~~~

### 2026-12-21 C2 APPROVED round 1

- Tulis tes untuk klaim bersamaan, persetujuan pemilik, penolakan, kedaluwarsa, kehilangan keanggotaan, dan penukaran serentak.
- Tambahkan endpoint klaim dan penukaran tanpa cookie di router AI, dengan validasi ketat dan rahasia perangkat acak terpisah dari kode setup.
- Di router token bersesi, tampilkan kode pembanding dan wajibkan pemilik memasukkan kode dari terminal untuk menyetujui, atau membatalkan setup.
- Gunakan satu pernyataan SQL atomik untuk menandai penukaran dan membuat token sesuai izin, lalu jalankan tes integrasi dan `make check`.

Use conditional SQL for all transitions. Return state only to the browser. Test wrong workspace, device and match code.

C2 DONE @ cecff269

~~~text
$ RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/auth/ai-setup.integration.test.ts
Tests  5 passed (5)
$ make check
Feature module check passed.
> node scripts/check-inline-400.mjs
~~~

### 2026-12-21 C3 APPROVED round 1

- Tambahkan tes yang menjalankan file unduhan secara mandiri dan memeriksa kompatibilitas perintah lama.
- Jadikan `client/public/downloads/camel-mcp.mjs` sumber script tunggal dan pertahankan `scripts/camel-mcp.mjs` sebagai pemanggil lokal.
- Bandingkan file dari server lokal dan build produksi dengan sumber, lalu jalankan tes MCP dan `make check`.

Keep named exports and entry guards. Update guide links in C5.

C3 DONE @ 2e6eef37

~~~text
$ node --test scripts/camel-mcp.test.mjs
ℹ pass 6
$ curl -fsS http://localhost:5413/downloads/camel-mcp.mjs | cmp - client/public/downloads/camel-mcp.mjs && npm run build --workspace=client >/private/tmp/450build 2>&1 && cmp client/dist/downloads/camel-mcp.mjs client/public/downloads/camel-mcp.mjs && echo 'Both downloads match'
Both downloads match
$ make check
Feature module check passed.
> node scripts/check-inline-400.mjs
~~~

### 2026-12-21 C4 APPROVED round 1

- Tulis tes instalasi dengan API dan penyimpanan simulasi untuk ketiga OS, termasuk penolakan, kegagalan penyimpanan, dan izin tanpa baca.
- Tambahkan mode `--setup` di script mandiri yang menerima kode lewat stdin, menampilkan kode pembanding, dan menunggu persetujuan dengan batas waktu.
- Gunakan Keychain, Secret Service, atau DPAPI dengan identitas unik per instalasi yang terikat ke origin dan workspace. Jangan tampilkan token atau masukkan ke argumen proses.
- Keluarkan perintah registrasi Codex bernama unik, pertahankan mode lama, dan verifikasi akses baca hanya jika diizinkan.
- Jalankan tes MCP, cek registrasi di konfigurasi Codex sementara, verifikasi unduhan, dan jalankan `make check`.

Preflight native tools. Use stdin, reject redirects, verify storage readback and explain revocation on failure.

C4 DONE @ 65ba29d5

~~~text
$ node --test scripts/camel-mcp*.test.mjs
ℹ pass 13
$ bash /private/tmp/450codex.sh
Added global MCP server 'camel'.
Added global MCP server 'camel-123456789012345678901234'.
  args: original.mjs
$ curl -fsS http://localhost:5413/downloads/camel-mcp.mjs | cmp - client/public/downloads/camel-mcp.mjs && npm run build --workspace=client >/private/tmp/450build 2>&1 && cmp client/dist/downloads/camel-mcp.mjs client/public/downloads/camel-mcp.mjs && echo 'Both downloads match'
Both downloads match
$ make check
Feature module check passed.
> node scripts/check-inline-400.mjs
~~~

### 2026-12-21 C5 APPROVED round 1

- Perbarui tes `AiTokens` lebih dulu untuk alur baru, tiga OS, origin aktif, fallback clipboard, persetujuan, pembatalan, kedaluwarsa, dan pencabutan.
- Ganti tampilan token mentah dengan komponen setup setelah Generate, pilihan OS otomatis yang bisa diubah, dan satu tombol salin berikon.
- Susun instruksi yang memakai origin aktif, URL unduhan, ID workspace, dan kode sementara. Minta agen menunggu konfirmasi perangkat serta menjaga registrasi lama.
- Pantau status dengan polling terbatas, minta kode terminal saat ada klaim, tawarkan pembatalan, dan muat ulang daftar token setelah penukaran.
- Pindahkan dan perbarui kedua panduan serta rujukan skill, lalu cek tes terfokus, `make check`, typecheck, dan Ardia.

Keep leading zeros and retries. Stop polling after terminal states, guard stale responses and distinguish issuance from local success.

C5 DONE @ 567a4cf6

~~~text
$ make test-focused WORKSPACE=client FILE=src/features/settings/AiTokens.test.tsx
Tests  7 passed (7)
$ ardia browse snapshot -i
+ combobox "Operating system" [expanded=false, ref=e360]: macOS
+ button "Copy setup instructions" [ref=e364]
POST http://localhost:5413/api/workspaces/1/ai-tokens/setup → 201
DELETE http://localhost:5413/api/workspaces/1/ai-tokens/setup/17 → 204
Download comparison in C4. Ran pre-commit with forced restaging of already staged ignored documentation.
$ make check
Feature module check passed.
> node scripts/check-inline-400.mjs
~~~

### Final verification on 4984b139

~~~text
$ make test-gate
ℹ pass 171
      Tests  1902 passed | 91 skipped (1993)
      Tests  2864 passed (2864)
ℹ pass 192
$ RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/auth/ai-setup.integration.test.ts
$ make test-focused WORKSPACE=client FILE=src/features/settings/AiTokens.test.tsx
$ node --test scripts/camel-mcp*.test.mjs
$ make check && make build && bash /private/tmp/450codex.sh
$ curl -fsS http://localhost:5413/downloads/camel-mcp.mjs | cmp - client/public/downloads/camel-mcp.mjs && npm run build --workspace=client >/private/tmp/450build 2>&1 && cmp client/dist/downloads/camel-mcp.mjs client/public/downloads/camel-mcp.mjs && echo Both downloads match
      Tests  5 passed (5)
      Tests  7 passed (7)
ℹ pass 13
Feature module check passed.
✓ built in 1.57s
Added global MCP server 'camel'.
Added global MCP server 'camel-123456789012345678901234'.
  args: original.mjs
Both downloads match
~~~

The isolated smoke test used in-memory credential storage. Native credential adapters were checked with simulated process calls.

~~~text
$ node /private/tmp/450-smoke.mjs
POST /auth/login 200
GET /workspaces 200
POST /workspaces/1/ai-tokens/setup 201
POST /workspaces/1/ai-tokens/setup/18 200
Board read verified.
GET /workspaces/1/ai-tokens 200
DELETE /workspaces/1/ai-tokens/8 204
~~~

Audit round 1 PASS at 4984b139. Internal proactive reviewer authorized by user for #450. A Medium finding reproduced after audit reopened AC4. C6 added within the original scope.

~~~text
$ node /private/tmp/450hunt/check.mjs
valid true true
html true true
wrong-json true true
status false false
~~~

### 2026-12-21 C6 APPROVED round 1

- Tambahkan tes regresi di `camel-mcp-setup.test.mjs` untuk HTML, JSON tanpa `columns`, dan board kosong yang valid.
- Di installer, baca JSON dan wajibkan `columns` berupa array sebelum menampilkan sukses atau perintah registrasi.
- Jalankan ulang reproduksi, tes MCP, `make check`, seluruh tes, dan audit independen.

Check non-array columns, no success message and no registration. Retain no-read coverage.

C6 DONE @ df03c0e6

~~~text
$ node --test scripts/camel-mcp*.test.mjs
ℹ pass 16
$ node /private/tmp/450hunt/check.mjs
valid true true
html false false
wrong-json false false
status false false
$ make check
Feature module check passed.
> node scripts/check-inline-400.mjs
~~~

### Final verification on 462c6763

~~~text
$ make test-gate
ℹ pass 174
      Tests  1902 passed | 91 skipped (1993)
      Tests  2864 passed (2864)
ℹ pass 192
$ RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/auth/ai-setup.integration.test.ts
$ make test-focused WORKSPACE=client FILE=src/features/settings/AiTokens.test.tsx
$ node --test scripts/camel-mcp*.test.mjs
$ make check && make build && bash /private/tmp/450codex.sh
$ curl -fsS http://localhost:5413/downloads/camel-mcp.mjs | cmp - client/public/downloads/camel-mcp.mjs && npm run build --workspace=client >/private/tmp/450build 2>&1 && cmp client/dist/downloads/camel-mcp.mjs client/public/downloads/camel-mcp.mjs && echo Both downloads match
      Tests  5 passed (5)
      Tests  7 passed (7)
ℹ pass 16
Feature module check passed.
✓ built in 2.63s
Added global MCP server 'camel'.
Added global MCP server 'camel-123456789012345678901234'.
  args: original.mjs
Both downloads match
~~~

~~~text
$ node /private/tmp/450-smoke.mjs
POST /auth/login 200
GET /workspaces 200
POST /workspaces/1/ai-tokens/setup 201
POST /workspaces/1/ai-tokens/setup/29 200
Board read verified.
GET /workspaces/1/ai-tokens 200
DELETE /workspaces/1/ai-tokens/13 204
$ node /private/tmp/450hunt/check.mjs
valid true true
html false false
wrong-json false false
status false false
~~~

Audit round 2 at 462c6763: PASS. AC1–AC5 MET. No closing keywords. Updated the reopened AC4 row to match the C6 evidence. The last code revision is df03c0e6.
