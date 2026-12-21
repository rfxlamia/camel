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
| AC3 | Serve a self-contained MCP script from the deployed Camel origin. Setup instructions use the current origin and workspace, including local development via the web proxy. | FAILING | — |
| AC4 | Support Windows, macOS and Linux. The installer keeps the long-lived token out of chat, command arguments, Codex configuration and output, uses local OS credential storage, preserves existing registrations and checks read access without mutating tasks. | FAILING | — |
| AC5 | After generation show one copy action with an auto-detected, changeable OS, manual fallback and matching device confirmation, cancellation and completion states. Preserve revocation and document setup. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Issue pending codes | AC1 | AC2 | DONE | 98f2c344 |
| C2 | Device approval and redemption | AC2 | AC4, AC5 | DONE | cecff269 |
| C3 | Download script | — | AC3, AC4 | DONE | 2e6eef37 |
| C4 | Install and verify | AC4 | AC5 | TODO | — |
| C5 | Settings and guides | AC3, AC5 | — | TODO | — |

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
