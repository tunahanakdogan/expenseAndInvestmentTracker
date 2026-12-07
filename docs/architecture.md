# Mimari

```
[ Angular (responsive + PWA) ]   ← tarayıcı / telefon
            │  REST (JSON) + JWT
[ TypeScript API (Hono) — Vercel Function, modüler ]
   auth · account · category · expense · investment · pricing
            │
[ Neon PostgreSQL ]   [ Dış kaynaklar: TCMB, Yahoo Finance, TEFAS, Finnhub ]

GitHub Actions (hafta içi saat başı) ──► POST /api/pricing/scheduled-refresh
```

## Bileşenler
| Katman | Seçim | Neden |
|---|---|---|
| Frontend | Angular + Angular Material, PWA | Tek kod tabanı hem web hem mobil |
| Backend | TypeScript, Hono, Drizzle ORM (Vercel Functions) | Vercel'de ücretsiz, sunucusuz çalışır (D-009) |
| Veritabanı | PostgreSQL (Neon, Frankfurt) | Ücretsiz katman, kart gerekmez |
| Migration | drizzle-kit (`backend/drizzle/*.sql`) | Şema sürüm kontrolünde; Vercel derlemesinde uygulanır |
| Barındırma | Vercel Hobby (Angular + API tek projede) | Ücretsiz, tek adres, CORS yok |
| Zamanlanmış iş | GitHub Actions (`fiyat-yenile.yml`) | Vercel Hobby'de cron günde bir kez |
| CI | GitHub Actions | Repo GitHub'da |

## Fiyat kaynakları
| Varlık | Kaynak | Sıklık |
|---|---|---|
| Döviz | TCMB günlük kurları | Günde 1 |
| BIST hisseleri | Yahoo Finance (`THYAO.IS`) — resmi değil, gecikmeli | Gün içinde birkaç kez |
| ABD hisseleri | Finnhub / Twelve Data / Alpha Vantage (biri seçilecek) | Gün içinde birkaç kez |
| Altın | Ons × USD/TRY ÷ 31,1035 → gram altın | Gün içinde birkaç kez |
| Yatırım fonları | TEFAS — resmi API yok | Günde 1 |

Her kaynak ayrı bir sağlayıcı modülüdür (`backend/src/pricing/`); kaynak değişirse yalnızca o dosya değişir.

## Lokal geliştirme
`cd backend && npm run dev` API'yi 8080'de açar; veritabanı `DATABASE_URL` yoksa `backend/.pglite` klasöründeki yerel PostgreSQL'dir (PGlite, Docker gerekmez). `cd frontend && npm start` arayüzü açar ve `/api`'yi 8080'e yönlendirir.
