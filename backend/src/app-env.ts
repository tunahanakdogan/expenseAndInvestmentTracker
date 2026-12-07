import type { Db } from './db/db.js';

export interface Config {
  /** HS256 anahtarı, en az 32 bayt. */
  jwtSecret: string;
  /** Tabloda kullanıcı yoksa ilk girişte bu bilgilerle oluşturulur (tek kullanıcı). */
  initialUsername: string;
  initialPassword: string;
  /** Finnhub anahtarı; boşsa ABD hisseleri atlanır. */
  usStockApiKey: string;
  /** Zamanlanmış fiyat yenileme ucunun sırrı (GitHub Actions gönderir); boşsa uç her zaman 401. */
  cronSecret: string;
}

/** Uygulamanın dış bağımlılıkları; testlerde sahteleri verilir. */
export interface Deps {
  db: Db;
  config: Config;
  /** Dış HTTP çağrıları (fiyat kaynakları); testlerde dış servise gidilmez. */
  fetch: typeof fetch;
  /** Şimdiki an; testlerde sabitlenebilir. */
  now: () => Date;
}

export interface AppEnv {
  Variables: {
    deps: Deps;
    /** JWT subject'i: giriş yapan kullanıcının id'si. Her sorgu bununla filtrelenir. */
    userId: number;
    username: string;
  };
}
