# Backend kuralları

## Yapı (modüler, özelliğe göre)
```
backend/src
├── app.ts          # createApp(deps): tüm /api router'ları, JWT ara katmanı, hata biçimi
├── app-env.ts      # Deps (db, config, fetch, now) ve Hono env tipi
├── auth/           # giriş, JWT
├── account/        # hesaplar (nakit, banka, kredi kartı)
├── category/       # harcama kategorileri
├── expense/        # harcamalar ve taksit ödemeleri
├── investment/     # varlıklar, yatırım işlemleri, portföy hesabı
├── pricing/        # fiyat ve kur sağlayıcıları, yenileme, varlık arama
├── common/         # Money/Decimal, hatalar, doğrulama, zaman
├── db/             # Drizzle şeması, Neon ve PGlite bağlantıları, migrate
├── vercel.ts       # Vercel işleyicisi (api/index.js bunu kullanır)
└── dev-server.ts   # yerel geliştirme sunucusu
```
Bir modül başka modülün tablolarına doğrudan yazmaz; onun dışa açtığı fonksiyonu kullanır
(ör. yatırım fiyatı `pricing/query.ts` ile okur, fiyat modülü izlenecek varlıkları `investment/tracked-assets.ts`'ten alır).

## Katmanlar
- Router ince: doğrulama (zod, `common/http.ts`) + servis çağrısı + yanıt. İş mantığı serviste.
- DB satırları olduğu gibi dışarı çıkmaz; yanıt nesnesi açıkça kurulur.
- Hatalar `common/errors.ts`: `NotFoundError` (404; başka kullanıcının kaydı da), `BusinessRuleError` (422, Türkçe mesaj), `BadRequestError` (400). Hepsi ProblemDetail olarak döner.
- **API sözleşmesi Angular ile ortak:** yol, alan adı veya hata kodu değişikliği frontend'i de değiştirmeyi gerektirir.

## Veritabanı
- Şema `src/db/schema.ts`; değişince `npm run db:generate` ile `drizzle/` altına yeni migration üretilir. Uygulanmış migration değiştirilmez.
- Tutar kolonları `NUMERIC(19,4)`; birim fiyat, kur ve adet `NUMERIC(19,8)`. Drizzle bunları string döndürür; hesap `Decimal` ile yapılır, API'ye string çıkar.
- Kullanıcıya ait tablolarda `user_id`; her sorgu `userId` ile filtrelenir (`c.get('userId')`).

## Fiyat sağlayıcılar
- Her kaynak bir sağlayıcı (TCMB, Yahoo, TEFAS, Finnhub, altın). Dış çağrılar `deps.fetch` ile ve zaman aşımlı; hata olursa iş durmaz, loglanır, son bilinen fiyat kullanılır.
- Saatlik yenileme: GitHub Actions → `POST /api/pricing/scheduled-refresh` (`X-Cron-Secret`).

## Test
- Vitest; entegrasyon testleri `test/support.ts` → `createTestContext()` (bellek içi PGlite + migration'lar).
- Her test `newUser(db)` ile kendi kullanıcısını açar; veri çakışmaz.
- Para, taksit bölme ve ortalama maliyet hesapları için birim testi zorunlu.
- Testlerde dış servis çağrılmaz; `createTestContext({ fetch })` ile sahte fetch verilir.
- Komut: `npm test`; tip denetimi `npm run typecheck`.
