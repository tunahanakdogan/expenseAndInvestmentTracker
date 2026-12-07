# Her şey Vercel'de: backend TypeScript'e, veritabanı PostgreSQL'e — tasarım

## Neden
Oracle Cloud'da ücretsiz kapasite yok; kullanıcı **tamamen ücretsiz, kartsız, bakımsız** barındırma istiyor ve Java'da kalmayı şart koşmuyor. Vercel Java çalıştırmadığı için backend TypeScript'e taşınır. (Önceki taslak `2026-12-07-postgres-cloudrun-design.md` bu tasarımla geçersizdir.)

## Hedefler
- Tüm uygulama tek Vercel projesinde (Hobby, ücretsiz): Angular + API fonksiyonları.
- Veritabanı: Neon PostgreSQL (ücretsiz, Vercel entegrasyonu, Frankfurt).
- **API sözleşmesi birebir aynı:** 22 uç, aynı yollar, aynı JSON alanları, aynı hata kodları ve Türkçe mesajlar (ProblemDetail biçimi: `{type,title,status,detail}`). Böylece Angular uygulaması ve 238 frontend testi değişmez.
- İş kuralları ve test kapsamı korunur: 238 backend testi aynı senaryolarla TypeScript'e taşınır.

## Hedef dışı
Yeni özellik, arayüz değişikliği, eski verinin taşınması (canlıda veri yok; yerel Oracle'daki deneme verisi taşınmaz).

## Yaklaşımlar
- **Hono + Drizzle (seçilen):** Hono, Vercel fonksiyonunda tek giriş noktasından tüm `/api/*` yollarını yöneten küçük bir yönlendirici; Drizzle, tip güvenli SQL ve migration aracı. Mevcut modüler yapı (auth, account, category, expense, investment, pricing) aynen kurulur.
- Her uç için ayrı Vercel fonksiyon dosyası (çerçevesiz) — reddedildi: ortak kimlik doğrulama, hata biçimi ve doğrulama her dosyada tekrar eder.
- Angular'ı Next.js'e çevirmek — reddedildi: arayüzü baştan yazmak gerekir, kazancı yok.

## Mimari
```
Vercel (tek proje, fra1)
 ├─ Statik: Angular build (frontend/dist/finans-takip/browser), bilinmeyen yollar → index.html
 └─ Fonksiyon: api/[[...route]].ts → Hono uygulaması (backend/src)
        └─ Neon PostgreSQL (aws-eu-central-1, sunucusuz sürücü)
GitHub Actions (hafta içi 07–20 UTC saat başı) ── X-Cron-Secret ──► /api/pricing/scheduled-refresh
```
- Aynı adres: tarayıcı yalnız Vercel'i görür; CORS yok.
- Migration'lar Vercel derlemesi sırasında uygulanır (`DATABASE_URL` derlemede tanımlı).
- Fonksiyon süresi 60 sn'ye kadar (fiyat yenileme için); bölge `fra1` (Neon ile aynı şehir).

## Kütüphaneler (CLAUDE.md gereği onay)
| Kütüphane | Ne için |
|---|---|
| `hono` | API yönlendirici, ara katmanlar (JWT, hata), Vercel uyumlu |
| `drizzle-orm`, `drizzle-kit` | Tip güvenli sorgular, SQL migration'ları |
| `@neondatabase/serverless` | Neon'a sunucusuz bağlantı |
| `zod` | İstek doğrulama (`jakarta.validation` karşılığı) |
| `decimal.js` | Para hesapları (`BigDecimal` karşılığı, HALF_EVEN) |
| `jose` | JWT imzalama/doğrulama (HS256, 7 gün) |
| `bcryptjs` | Şifre özeti |
| `fast-xml-parser` | TCMB XML'i |
| `@electric-sql/pglite` (yalnız test) | Testlerde süreç içi PostgreSQL — Docker gerekmez |
| `vitest`, `typescript`, `tsx` (geliştirme) | Test, tip denetimi, yerel çalıştırma |

## Kurallar (CLAUDE.md'ye işlenecek karşılıklar)
- Para: `Decimal` (decimal.js), `ROUND_HALF_EVEN`; DB'de `NUMERIC(19,4)` tutar, `NUMERIC(19,8)` birim fiyat/kur/adet; JS `number` ile para hesabı asla. API'de tutarlar string (bugünkü gibi).
- Tarih: işlem tarihi `YYYY-MM-DD` string, zaman damgası UTC; kullanıcı saat dilimi Europe/Istanbul.
- Her sorgu `user_id` ile filtrelenir; başkasının kaydı 404. İş kuralı 422, Türkçe mesaj.
- Dış servisler testlerde çağrılmaz (fetch mock'lanır; mevcut örnek yanıt dosyaları kullanılır).

## Depo düzeni
```
api/[[...route]].ts        Vercel giriş noktası (ince)
backend/                   TypeScript API (package.json, src/, test/, drizzle/)
  src/{auth,account,category,expense,investment,pricing,common}/
frontend/                  Angular (değişmez)
vercel.json                derleme, yönlendirme, fonksiyon ayarları
```
Java kaynakları, Maven, Oracle ve Docker prod dosyaları kaldırılır. `docker-compose.yml` yerel geliştirme için `postgres:17-alpine` olur.

## Yerel geliştirme
`docker compose up -d` (Postgres) → `npm run dev` (backend, `tsx` ile 8080) → `npm start` (frontend, mevcut proxy 8080'e). Testler Docker'sız (PGlite).

## İş planı
1. **Temel (Claude):** backend iskeleti, Drizzle şeması (bugünkü 8 tablonun birebir Postgres karşılığı) ve migration, ortak katman (Decimal yardımcıları, hata biçimi, JWT ara katmanı, kullanıcı kimliği), auth uçları, test altyapısı (PGlite + test girişi), Vercel giriş noktası.
2. **Paralel (3 ajan):** harcama (hesap, kategori, harcama, taksit), yatırım (varlık, işlem, portföy hesabı), fiyat (sağlayıcılar, yenileme, kur, varlık arama, zamanlanmış yenileme ucu). Her biri ilgili Java testlerini aynı değerlerle taşır.
3. **Birleştirme (Claude):** Java'nın kaldırılması, CI (Node testleri), GitHub Actions fiyat yenileme, `vercel.json`, dokümanlar, `docs/deploy.md` (Vercel + Neon adımları).
4. **Doğrulama:** tüm testler, yerelde frontend + yeni backend uçtan uca (giriş, harcama, portföy, canlı fiyat yenileme), Vercel'e ilk deploy kullanıcıyla.

## Riskler
- Ücretsiz katman sınırları değişebilir (Vercel Hobby: kişisel kullanım; Neon: 1 GB, ayda 100 işlem saati) — tek kullanıcı için çok altında.
- Fiyat kaynakları (Yahoo, TEFAS) Vercel'in IP'lerinden farklı davranabilir — ilk deploy'da canlı yenileme denenecek.
- Büyük yeniden yazım: hatayı azaltmak için Java testlerindeki beklenen değerler birebir korunur; her modül ayrı incelemeden geçer.
