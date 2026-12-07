# Yayına alma: Oracle Cloud Always Free

Uygulama tek bir sanal makinede (VM) Docker ile çalışır; veritabanı Oracle Autonomous Database'tir. İkisi de Oracle Cloud'un **Always Free** (süresiz ücretsiz) katmanındadır.

```
Telefon / tarayıcı ──HTTPS──► Caddy (otomatik sertifika)        ┐
                                ├─ /       → Angular build       │ VM (Ampere A1, Docker)
                                └─ /api/*  → Spring Boot         ┘
                                                 │ TLS
                                      Autonomous Database (Always Free)
```

Kurulum dosyaları: `docker-compose.prod.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/Caddyfile`, `.env.prod.example`.

Toplam süre: ilk seferde ~1 saat (çoğu Oracle Cloud ekranlarında bekleme).

---

## 1. Oracle Cloud hesabı

1. <https://www.oracle.com/cloud/free/> → **Start for free**. Kimlik doğrulaması için kredi kartı istenir; Always Free kaynaklar için ücret alınmaz.
2. **Home region** seçimi kalıcıdır ve Always Free kaynaklar yalnız orada açılır. Sana en yakın bölgeyi seç (örn. **Germany Central (Frankfurt)**).
3. İsteğe bağlı ama önerilir: hesabı **Pay As You Go**'ya yükselt. Always Free limitleri içinde kaldıkça yine ücret ödemezsin; ama ücretsiz hesaplarda uzun süre boşta kalan VM'lerin geri alınması ve "kapasite yok" sorunları azalır.

## 2. Veritabanı: Autonomous Database

1. Menü → **Oracle Database → Autonomous Database → Create Autonomous Database**.
2. Ayarlar:
   - **Always Free** anahtarını aç.
   - Workload: **Transaction Processing**, sürüm: en yeni (23ai).
   - **ADMIN şifresi** belirle (12–30 karakter; büyük harf, küçük harf ve rakam içermeli; `"` olmasın). Bir yere not et.
   - Network access: **Secure access from allowed IPs and VCNs only**. IP listesine şimdilik kendi IP'ni ekle ("Add my IP address"); VM'in IP'sini 3. adımdan sonra ekleyeceğiz.
   - **Require mutual TLS (mTLS) authentication** kutusunu **kapat**. (Böylece wallet dosyası gerekmez; bağlantı yine TLS ile şifrelidir.)
3. Veritabanı **Available** olunca: **Database connection** → TLS authentication: **TLS** → listedeki **`…_tp`** satırının bağlantı dizesini kopyala. `.env.prod`'daki `DB_URL` bu olacak (başına `jdbc:oracle:thin:@` ekleyerek).
4. Uygulama kullanıcısını oluştur: **Database actions → SQL** ve şunu çalıştır (şifreyi değiştir, aynı kurallar):

   ```sql
   CREATE USER FINANS IDENTIFIED BY "Buraya-Guclu-Sifre1";
   GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW, CREATE PROCEDURE TO FINANS;
   ALTER USER FINANS QUOTA UNLIMITED ON DATA;
   ```

   Tabloları uygulama ilk açılışta kendisi oluşturur (Flyway); elle tablo açma.

## 3. Sunucu: Ampere A1 VM

1. Menü → **Compute → Instances → Create instance**.
   - Image: **Canonical Ubuntu 24.04**.
   - Shape: **Ampere → VM.Standard.A1.Flex**, **2 OCPU, 12 GB** (Always Free limiti toplam 4 OCPU / 24 GB).
   - Networking: yeni VCN, **public IPv4 atanmış** olsun.
   - SSH keys: **Generate a key pair** → özel anahtarı (`.key`) indir ve sakla.
   - "Out of capacity" hatası alırsan birkaç saat sonra tekrar dene ya da farklı bir *availability domain* seç.
2. Oluşunca **Public IP address**'i not et.
3. Portları aç: instance → **Subnet → Security List → Add Ingress Rules**:
   - Source CIDR `0.0.0.0/0`, TCP, port **80**
   - Source CIDR `0.0.0.0/0`, TCP, port **443**
4. Veritabanının IP listesine (2. adım) bu **VM public IP**'sini ekle: Autonomous Database → **Network → Access control list → Edit**.

## 4. Alan adı (ücretsiz)

HTTPS sertifikası için bir alan adı gerekir.

1. <https://www.duckdns.org> → giriş yap → bir alt alan adı oluştur (örn. `finanstakip` → `finanstakip.duckdns.org`).
2. **current ip** alanına VM'in public IP'sini yaz → **update ip**.

Kendi alan adın varsa: bir **A kaydı** ile VM IP'sine yönlendir, DuckDNS'e gerek yok.

## 5. Sunucuyu hazırla

Kendi bilgisayarından bağlan (Windows'ta PowerShell):

```bash
ssh -i C:\yol\ssh-key.key ubuntu@VM_PUBLIC_IP
```

Sunucuda:

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker ubuntu
```

Oracle'ın Ubuntu imajında güvenlik duvarı (iptables) 80/443'ü kapatır; aç ve kalıcı yap:

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

Çıkıp tekrar bağlan (docker grubunun geçerli olması için): `exit`, sonra yine `ssh …`.

## 6. Uygulamayı kur

```bash
git clone https://github.com/tunahanakdogan/expenseAndInvestmentTracker.git finans-takip
cd finans-takip
cp .env.prod.example .env.prod
nano .env.prod
```

Repo private ise `git clone` GitHub kullanıcı adı ve bir **personal access token** (şifre yerine) ister: GitHub → Settings → Developer settings → Personal access tokens → yalnız bu repo için *Contents: Read* yetkili bir token.

`.env.prod`'u doldur:

| Anahtar | Değer |
|---|---|
| `DOMAIN` | `finanstakip.duckdns.org` |
| `DB_URL` | `jdbc:oracle:thin:@` + 2. adımda kopyaladığın `_tp` bağlantı dizesi (tek satır) |
| `DB_USERNAME` / `DB_PASSWORD` | `FINANS` / 2. adımdaki şifre |
| `JWT_SECRET` | `openssl rand -hex 32` çıktısı |
| `APP_USERNAME` / `APP_PASSWORD` | Uygulamaya giriş bilgilerin |
| `US_STOCK_API_KEY` | Finnhub anahtarı (yoksa boş) |

Başlat (ilk derleme ARM sunucuda 5–10 dakika sürebilir):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f backend
```

Logda `Started FinansApplication` ve `İlk kullanıcı oluşturuldu` görünce `Ctrl+C` ile log izlemeden çık (uygulama çalışmaya devam eder).

## 7. Dene

- Tarayıcıda `https://finanstakip.duckdns.org` → giriş yap → Yatırımlar → **Fiyatları güncelle**.
- Telefona uygulama olarak ekle: Android Chrome'da menü → **Uygulamayı yükle** / iPhone Safari'de Paylaş → **Ana Ekrana Ekle**.

## Günlük işler

| İş | Komut (sunucuda, `finans-takip` klasöründe) |
|---|---|
| Yeni sürümü yayınla | `git pull && docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build` |
| Logları izle | `docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f backend` |
| Durum | `docker compose -f docker-compose.prod.yml --env-file .env.prod ps` |
| Yeniden başlat | `docker compose -f docker-compose.prod.yml --env-file .env.prod restart` |
| Eski imajları temizle | `docker image prune -f` |

## Bilmen gerekenler

- **Boşta kalma:** Oracle, ücretsiz hesaplarda uzun süre neredeyse hiç işlem yapmayan VM'leri geri alabilir; Always Free veritabanı 7 gün hiç bağlantı almazsa durdurulur. Uygulamanın zamanlanmış fiyat çekimi her gün çalıştığı için bu genelde olmaz; Pay As You Go hesapta VM geri alınmaz.
- **Yedek:** Always Free veritabanının yedekleme seçenekleri ücretli sürüme göre kısıtlıdır. Verini kaybetmemek için ayda bir dışa aktarma al: Database actions → **Data Pump** ya da SQL ile tabloları CSV olarak dışa aktar. (İleride otomatik yedek görevi eklenebilir.)
- **Sırlar:** `.env.prod` yalnız sunucuda durur, repoya girmez (`.gitignore`). Şifreleri değiştirirsen `docker compose … up -d` ile yeniden başlat.
- **Veritabanı kullanıcısı şifresi:** `.env.prod`'daki `APP_PASSWORD` yalnız ilk açılışta kullanıcı oluşturulurken okunur; sonradan değiştirmek mevcut kullanıcının şifresini değiştirmez.
- **Yerelde deneme:** Aynı kurulumu kendi bilgisayarında `DOMAIN=localhost` ve yerel Oracle ile çalıştırabilirsin; tarayıcı kendinden imzalı sertifika uyarısı verir.
