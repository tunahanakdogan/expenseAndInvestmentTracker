# Finans Takip

Kişisel harcama (taksitli dahil) ve yatırım (BIST, ABD hisseleri, döviz, altın, fonlar) takip uygulaması.
Angular + TypeScript API (Hono) + PostgreSQL. Web'de ve telefonda (PWA) çalışır; Vercel + Neon üzerinde ücretsiz barındırılır.

## Gereksinimler
- Node.js 22+ (Docker gerekmez)

## Başlangıç
```bash
cp .env.example .env                       # değerleri doldur (JWT_SECRET en az 32 karakter)
cd backend && npm install && npm run dev   # http://localhost:8080 — .env'i kök dizinden okur
cd frontend && npm install && npm start    # http://localhost:4200 — /api isteklerini 8080'e yönlendirir
```
`DATABASE_URL` boşsa API, `backend/.pglite` klasöründe yerel bir PostgreSQL (PGlite) açar ve migration'ları uygular.
Veritabanında kullanıcı yoksa ilk girişte `.env`'deki `APP_USERNAME` / `APP_PASSWORD` ile kullanıcı oluşturulur.

## Testler
```bash
cd backend && npm test       # bellek içi PostgreSQL (PGlite)
cd frontend && npm test
```

## Yayına alma
Vercel (uygulama + API) ve Neon (veritabanı), ikisi de ücretsiz: adım adım rehber `docs/deploy.md`.

## Dokümanlar
- `docs/deploy.md` — Vercel + Neon kurulumu ve güncelleme
- `docs/architecture.md` — mimari ve fiyat kaynakları
- `docs/domain.md` — taksit, portföy ve para kuralları
- `docs/decisions.md` — alınmış ve açık kararlar
