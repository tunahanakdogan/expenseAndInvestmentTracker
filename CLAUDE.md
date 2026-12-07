# Finans Takip

Kişisel harcama ve yatırım takip uygulaması. Tek kullanıcı (Tunahan) için, web'de çalışır, mobilde responsive + PWA olarak kullanılır.

## Yığın
- **Backend:** TypeScript, Hono (REST), Drizzle ORM, JWT (jose) → `backend/`; Vercel Function olarak çalışır (`api/index.js`)
- **Frontend:** Angular (standalone components, signals), Angular Material, PWA → `frontend/`
- **Veritabanı:** PostgreSQL (prod'da Neon; yerelde ve testlerde PGlite). Şema değişiklikleri **yalnızca drizzle-kit migration** ile.
- **Barındırma:** Vercel Hobby (tek proje: Angular + API), Neon. Saatlik fiyat yenileme GitHub Actions (D-009).
- **Repo:** GitHub monorepo. CI: GitHub Actions.

Ayrıntılar: `docs/architecture.md`, domain kuralları: `docs/domain.md`, alınmış ve açık kararlar: `docs/decisions.md`.
Alt klasörlerdeki `backend/CLAUDE.md` ve `frontend/CLAUDE.md` o klasöre özel kuralları içerir.

## Çalışma şekli
- Her iş ayrı branch'te: `feature/<kisa-ad>`, `fix/<kisa-ad>`. `main`'e doğrudan commit yok; küçük PR'larla birleştir.
- Commit mesajları Türkçe, kısa ve emir kipinde: `Taksitli harcama girişi ekle`.
- Bir özelliği bitirmeden önce testleri çalıştır ve geçtiğini gör. Geçmeyen testle "bitti" deme.
- `docs/decisions.md`'de **açık** olarak işaretli bir konuya dokunan kod yazmadan önce bana sor.
- Yeni bir kütüphane eklemeden önce sor.

## Ponytail
Bu projede Ponytail plugin'i aktif (`.claude/settings.json`). Varsayılan mod `full`.
- Kod yazarken Ponytail kurallarına uy: ihtiyaç olmayanı yazma, tek kullanımlık soyutlama kurma, spekülatif genelleştirme yapma.
- PR açmadan önce değişikliği `/ponytail-review` ile gözden geçir.
- Bilerek ertelediğin kısayolları `/ponytail-debt` ile kayda geçir.
- **Ponytail'in sadeleştiremeyeceği şeyler** (bunlar "fazlalık" değil, gereklilik):
  - Para hesaplarında `Decimal` (decimal.js) ve açık yuvarlama kuralı
  - Para, taksit ve maliyet hesaplarının birim testleri
  - Kimlik doğrulama ve yetki kontrolleri
  - Drizzle migration'ları
  - `docs/domain.md`'deki kurallar

## Kesin kurallar
- Para: backend'de `Decimal` (`backend/src/common/money.ts`), DB'de tutarlar `NUMERIC(19,4)`, birim fiyat ve kur `NUMERIC(19,8)` (D-007). JS `number` ile para hesabı asla. Yuvarlama HALF_EVEN, gösterimde 2 hane.
- Her tutar yanında para birimi (`TRY`, `USD`, `EUR`…) saklanır.
- Tarihler: işlem tarihi `YYYY-MM-DD` string, zaman damgası UTC (`timestamptz`). Kullanıcı saat dilimi `Europe/Istanbul`.
- Kod (sınıf, tablo, kolon, değişken) **İngilizce**; arayüz metinleri **Türkçe**. Terim karşılıkları `docs/domain.md`'deki sözlükte.
- Sır (API anahtarı, DB şifresi, JWT secret) repoya girmez; ortam değişkeninden okunur.

## Komutlar
```bash
cd backend && npm run dev            # API (http://localhost:8080), yerel DB: PGlite
cd backend && npm test               # backend testleri (Vitest + PGlite, Docker gerekmez)
cd backend && npm run typecheck      # tip denetimi
cd backend && npm run db:generate    # schema.ts değişince yeni migration üret
cd frontend && npm start             # frontend (http://localhost:4200)
cd frontend && npm test -- --watch=false  # frontend testleri (Vitest)
cd frontend && npm run build         # frontend prod build
```
- CI: `.github/workflows/ci.yml` her PR'da `backend` ve `frontend` job'larını çalıştırır; ikisi de `main` ruleset'inde zorunlu kontrol.
- Backend yerelde kök dizindeki `.env`'i okur; frontend `/api` isteklerini `proxy.conf.json` ile 8080'e yönlendirir.
- Yayın: `main`'e birleşince Vercel derler, migration'ları Neon'a uygular ve yayınlar (`vercel.json`, `docs/deploy.md`).
