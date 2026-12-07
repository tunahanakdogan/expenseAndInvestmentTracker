import type { Config } from './app-env.js';

/** Ortam değişkenlerinden yapılandırma. Sırlar repoya girmez. */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    jwtSecret: env.JWT_SECRET ?? '',
    initialUsername: env.APP_USERNAME ?? '',
    initialPassword: env.APP_PASSWORD ?? '',
    usStockApiKey: env.US_STOCK_API_KEY ?? '',
    cronSecret: env.CRON_SECRET ?? '',
  };
}
