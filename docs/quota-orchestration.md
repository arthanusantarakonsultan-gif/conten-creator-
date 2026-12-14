# Quota-Aware Orchestrator v3: Multi-Tenant LLM Gateway Architecture & Runbook

Dokumentasi ini menguraikan arsitektur pengelolaan kuota pool API Key Google Gemini (Google AI Studio) secara terdistribusi, cerdas, dan tangguh untuk aplikasi SaaS multi-tenant agar terhindar dari `429 RESOURCE_EXHAUSTED`.

---

## 1. Prinsip Utama Google AI Studio Quota
1. **Rate Limit Diterapkan per Google Cloud Project**:
   - Menambahkan banyak key dari project yang sama tetap berbagi kuota (RPM, RPD, TPM) yang sama.
   - Untuk scale kapasitas pool, admin harus membuat beberapa Google Cloud / AI Studio project independen, masing-masing dengan 1 atau beberapa API key.
2. **Dimensi Kuota**:
   - **RPM (Requests Per Minute)**: Dihitung secara rolling window 60 detik.
   - **RPD (Requests Per Day)**: Dihitung per hari dan di-reset tepat pukul **00:00 Pacific Time (`America/Los_Angeles`)**.
   - **TPM (Tokens Per Minute)**: Estimasi token input + output (1 token ≈ 4 karakter).
3. **Hard Error Handling**:
   - HTTP 429 (`RESOURCE_EXHAUSTED`) ➔ Masuk cooldown eksponensial (5m ➔ 10m ➔ 15m) per `key::model` dan otomatis trigger fallback cascade.
   - HTTP 503 (`UNAVAILABLE / High Demand`) ➔ Trigger circuit breaker per model untuk mengalihkan beban ke model alternatif.
   - HTTP 401 / 403 (`INVALID / REVOKED`) ➔ Langsung masuk karantina permanen (`revoked`).

---

## 2. Alur Eksekusi Terintegrasi (`LLMGateway` + `QuotaRouter`)

```text
[ Workflow AI Request ]
         │
         ▼
[ 1. Exact-Match / Semantic Cache Check ] ──(Cache Hit)──> [ Return Cached Result (0 Quota Impact) ]
         │ (Cache Miss)
         ▼
[ 2. Single-Flight Deduplication ] ──(Concurrent Identical)──> [ Share In-Flight Promise ]
         │ (Unique Request)
         ▼
[ 3. Quota-Aware Slot Acquisition (`acquireSlot`) ]
   ├─ Evaluasi Kunci Aktif:
   │    • Status aktif / ready & valid real key (bukan masked / placeholder)
   │    • RPM window < limit & tidak sedang dalam cooldown 429
   │    • RPD used < 80% limit (50% untuk background/cron) ➔ Cadangan 20% Pool Reserve
   ├─ Formula Scoring Matematis:
   │    score = (remainingRPD / limitRPD * 0.55)
   │          + (healthScore / 100 * 0.25)
   │          + (idleSecondsNormalized * 0.10)
   │          + ((1 - currentLoad) * 0.10)
   │          + [Priority Boost: +0.15 Verified Admin Key | +0.10 Pool Key | +0.05 User Key]
   └─ Fallback Chain Model: Otomatis mencari model berikutnya jika model prioritas utama saturated
         │
         ▼
[ 4. Execution via GoogleGenAI SDK with Timeout Guard ]
   ├─ Success ➔ Record usage ke Quota Ledger, reset consecutive error, commit response ke cache
   ├─ HTTP 429 ➔ Exponential Cooldown pada key::model & Fast-Hop ke Key / Model berikutnya
   └─ HTTP 503 ➔ Global Model Cooldown & Cascade ke Model berikutnya
```

---

## 3. Fitur Utama Admin Key Management (`ApiKeyManagementPanel`)

1. **Tambah Massal (Bulk Add) Cerdas**:
   - Mode default panel admin untuk kemudahan input massal.
   - Normalisasi teks, pembersihan spasi/kutip/simbol markdown.
   - Deteksi dan skip duplikat eksak terhadap database Firestore maupun duplikat internal dalam teks paste.
   - Validasi ketat format key (`AIzaSy...` atau minimal 35 karakter) tanpa karakter mask/bullet `•`.
   - Ringkasan hasil penambahan massal dengan rincian: jumlah sukses, daftar kunci duplikat yang diskip (termaskir), dan baris tidak valid.
2. **Pelindung Keamanan Masking Kunci**:
   - String API key asli tidak pernah diekspos mentah ke client browser (selalu menggunakan format mask `AIzaSy••••xxxx`).
   - Saat update atau sync, server secara otomatis memulihkan (*restore*) string key asli dari database Firestore.
3. **Single Source of Truth**:
   - Koleksi Firestore `apiKeys` via `dbService` adalah satu-satunya sumber data resmi pool kunci.

---

## 4. Quota Ledger & Persistence (`server/services/quotaLedger.ts`)
- **Rolling Window RPM**: Menyimpan array timestamp milidetik per request selama 60 detik terakhir.
- **Pacific Midnight Reset**: Mengecek `lastResetPT` setiap request dan via background cron job untuk me-reset hitungan RPD tepat pukul 00:00 waktu Pasifik.
- **Snapshot Persistence**: Menyimpan snapshot status kuota ke Firestore `system_state/quota_ledger_snapshot` secara berkala dan saat server reboot.
