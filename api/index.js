// Vercel fonksiyonu: tüm /api/* istekleri (vercel.json rewrite) buraya gelir ve Hono uygulamasına gider.
// Kod backend/'de; derleme sırasında backend/dist'e çevrilir (npm run build --prefix backend).
import { handler } from '../backend/dist/vercel.js';

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
export const PATCH = handler;
