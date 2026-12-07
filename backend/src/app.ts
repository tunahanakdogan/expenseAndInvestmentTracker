import { Hono } from 'hono';
import type { AppEnv, Deps } from './app-env.js';
import { authRoutes, requireAuth } from './auth/auth.js';
import { accountRoutes } from './account/routes.js';
import { categoryRoutes } from './category/routes.js';
import { ApiError, problem } from './common/errors.js';
import { expenseRoutes } from './expense/routes.js';
import { assetRoutes, portfolioRoutes, transactionRoutes } from './investment/routes.js';
import { pricingRoutes } from './pricing/routes.js';

/**
 * Tüm /api uçları. Modüller kendi Hono alt uygulamalarını buraya bağlar; sözleşme (yollar, JSON alanları,
 * hata kodları) Java sürümüyle birebir aynıdır, Angular uygulaması değişmeden çalışır.
 */
export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    c.set('deps', deps);
    await next();
  });
  app.use('/api/*', requireAuth);

  app.route('/api/auth', authRoutes);
  app.route('/api/accounts', accountRoutes);
  app.route('/api/categories', categoryRoutes);
  app.route('/api/expenses', expenseRoutes);
  app.route('/api/assets', assetRoutes);
  app.route('/api/investments/transactions', transactionRoutes);
  app.route('/api/portfolio', portfolioRoutes);
  app.route('/api/pricing', pricingRoutes);

  app.notFound((c) => problem(c, 404, 'No static resource ' + c.req.path.replace(/^\//, '') + '.'));
  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return problem(c, err.status, err.message);
    }
    console.error(err);
    return problem(c, 500, 'Beklenmeyen bir hata oluştu');
  });
  return app;
}

export type App = ReturnType<typeof createApp>;
