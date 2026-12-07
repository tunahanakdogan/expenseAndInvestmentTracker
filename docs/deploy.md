# Yayına alma: Vercel + Neon (ücretsiz)

Uygulama (Angular) ve API tek bir Vercel projesinde, veritabanı Neon PostgreSQL'de çalışır. İkisinin de ücretsiz
planı kredi kartı istemez. Saatlik fiyat yenilemesini GitHub Actions tetikler (Vercel Hobby'de cron günde bir kez).

```
Tarayıcı / telefon ──► https://<proje>.vercel.app
                         ├─ Angular (statik)
                         └─ /api/* ──► Vercel Function (fra1) ──► Neon PostgreSQL (Frankfurt)
GitHub Actions (hafta içi 10:00–23:00 TR, saat başı) ──► POST /api/pricing/scheduled-refresh
```

## 1. Vercel projesi
1. https://vercel.com → **Sign Up** → **Continue with GitHub** (Hobby planı).
2. **Add New… → Project** → `expenseAndInvestmentTracker` deposunu **Import** et.
3. Ayarlar `vercel.json`'dan gelir; **Framework Preset: Other**, Root Directory boş (depo kökü) kalsın.
4. Henüz **Deploy**'a basma; önce veritabanı ve ortam değişkenleri (aşağıda). Basarsan derleme `DATABASE_URL` yok diye hata verir, sorun değil.

## 2. Neon veritabanı (Vercel içinden)
1. Vercel projesinde **Storage → Create Database → Neon** (Marketplace) → ücretsiz plan, bölge **Frankfurt (aws-eu-central-1)**.
2. Projeye bağla (**Connect Project**), ortam olarak **Production**'ı seç. Vercel `DATABASE_URL`'i kendisi ekler.

## 3. Ortam değişkenleri
**Settings → Environment Variables** (Production):

| Ad | Değer |
|---|---|
| `JWT_SECRET` | En az 32 karakter rastgele değer (aşağıdaki komutla üret) |
| `APP_USERNAME` | Giriş kullanıcı adın |
| `APP_PASSWORD` | Giriş şifren |
| `CRON_SECRET` | Rastgele değer (GitHub'a da aynısı girilecek) |
| `US_STOCK_API_KEY` | Finnhub anahtarı (boşsa ABD hisseleri yenilenmez) |

Rastgele değer üretmek için (PowerShell):
```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

## 4. İlk yayın
**Deployments → Redeploy** (ya da `main`'e bir commit). Derleme sırasında:
backend derlenir → migration'lar Neon'a uygulanır → Angular derlenir. Yalnız `main` dalı yayınlanır
(`vercel.json` → `ignoreCommand`), PR'lar canlı veritabanına migration uygulamaz.

Açılan adreste `APP_USERNAME` / `APP_PASSWORD` ile giriş yap: kullanıcı ilk girişte oluşturulur.
Telefonda tarayıcı menüsünden **Ana ekrana ekle** ile uygulama gibi kullanılır.

## 5. Saatlik fiyat yenileme (GitHub Actions)
GitHub deposu → **Settings → Secrets and variables → Actions → New repository secret**:
- `APP_URL` = Vercel adresi (ör. `https://finans-takip.vercel.app`, sonda `/` yok)
- `CRON_SECRET` = Vercel'deki ile aynı değer

Denemek için: **Actions → Fiyat yenile → Run workflow**. Sonra hafta içi saat başı kendiliğinden çalışır.

## Güncelleme
`main`'e birleşen her PR otomatik yayınlanır; yeni migration'lar derlemede uygulanır.

## Sınırlar (ücretsiz plan)
- Neon: proje başına 1 GB depolama, ayda 100 işlem saati; 5 dk boşta kalınca uyur (ilk istek ~1 sn gecikebilir).
- Vercel Hobby: kişisel kullanım içindir; fonksiyon en fazla 60 sn sürer (fiyat yenileme buna göre paralel çalışır).
