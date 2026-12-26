import pg from 'pg';
import 'dotenv/config';

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

export const query = (text, params) => pool.query(text, params);import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from './index.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const sql = readFileSync(path.join(dir, 'schema.sql'), 'utf8');

await pool.query(sql);
console.log('schema applied');
await pool.end();// country -> default language (ISO 639-1/2 code)
export const COUNTRY_DEFAULT_LANGUAGE = {
  // Africa
  NG: 'ha', KE: 'sw', TZ: 'sw', UG: 'sw', GH: 'en', ZA: 'zu', ET: 'am',
  SO: 'so', RW: 'rw', SN: 'fr', CI: 'fr', CM: 'fr', EG: 'ar', MA: 'ar',
  DZ: 'ar', TN: 'ar', LY: 'ar', SD: 'ar', AO: 'pt', MZ: 'pt', ZW: 'en',
  // Middle East
  SA: 'ar', AE: 'ar', QA: 'ar', KW: 'ar', BH: 'ar', OM: 'ar', JO: 'ar',
  LB: 'ar', IQ: 'ar', SY: 'ar', YE: 'ar', IL: 'he', TR: 'tr', IR: 'fa',
  // Asia-Pacific
  CN: 'zh', JP: 'ja', KR: 'ko', ID: 'id', MY: 'ms', TH: 'th', VN: 'vi',
  PH: 'tl', MM: 'my', KH: 'km', LA: 'lo', BD: 'bn', LK: 'si', NP: 'ne',
  // India / Pakistan
  IN: 'hi', PK: 'ur', AF: 'ps',
  // default
  US: 'en', GB: 'en', CA: 'en', AU: 'en', FR: 'fr', DE: 'de', ES: 'es',
  PT: 'pt', BR: 'pt', RU: 'ru',
};

export function pickLanguage({ countryCode, deviceLocale }) {
  if (countryCode && COUNTRY_DEFAULT_LANGUAGE[countryCode.toUpperCase()]) {
    return COUNTRY_DEFAULT_LANGUAGE[countryCode.toUpperCase()];
  }
  if (deviceLocale) {
    const base = deviceLocale.split(/[-_]/)[0].toLowerCase();
    if (base) return base;
  }
  return 'en';
} // Optional reverse-geocode. Uses BigDataCloud free endpoint as an example.
export async function reverseGeocode(lat, lng) {
  if (!process.env.GEOCODE_ENABLED) return {};
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`;
    const r = await fetch(url);
    if (!r.ok) return {};
    const j = await r.json();
    return {
      countryCode: j.countryCode2 || j.countryCode || null,
      region: j.principalSubdivision || null,
      city: j.city || j.locality || null,
    };
  } catch {
    return {};import jwt from 'jsonwebtoken';

export function signToken(user) {
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });
}

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'missing_token' });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: 'invalid_token' });
  }
}

export function optionalAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (token) {
    try {
      req.userId = jwt.verify(token, process.env.JWT_SECRET).sub;
    } catch {}
  }
  next();
} router.post('/bootstrap', async (req, res) => {
  const { phone, email, lat, lng, deviceLocale } = req.body;
  // find or create
  ...import { Router } from 'express';
import { query } from '../db/index.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { pickLanguage } from '../utils/language.js';
import { reverseGeocode } from '../services/geolocation.js';

const router = Router();

router.post('/bootstrap', async (req, res) => {
  const { phone, email, lat, lng, deviceLocale } = req.body || {};
  if (!phone && !email) return res.status(400).json({ error: 'phone_or_email_required' });

  const geo = (typeof lat === 'number' && typeof lng === 'number')
    ? await reverseGeocode(lat, lng)
    : {};

  const existing = await query(
    `SELECT * FROM users WHERE (phone = $1 AND $1 IS NOT NULL) OR (email = $2 AND $2 IS NOT NULL) LIMIT 1`,
    [phone || null, email || null]
  );

  let user;
  if (existing.rows[0]) {
    user = existing.rows[0];
    // update location always; only set language if never set
    const sets = [];
    const params = [];
    let i = 1;
    if (typeof lat === 'number' && typeof lng === 'number') {
      sets.push(`last_lat = $${i++}`, `last_lng = $${i++}`, `last_location_at = now()`);
      params.push(lat, lng);
    }
    if (geo.countryCode && !user.country_code) {
      sets.push(`country_code = $${i++}`);
      params.push(geo.countryCode);
    }
    if (geo.city && !user.city) {
      sets.push(`city = $${i++}`);
      params.push(geo.city);
    }
    if (!user.language_set_once) {
      const lang = pickLanguage({ countryCode: geo.countryCode || user.country_code, deviceLocale });
      sets.push(`preferred_language = $${i++}`, `language_set_once = true`, `language_source = 'geo'`);
      params.push(lang);
    }
    if (sets.length) {
      params.push(user.id);
      const upd = await query(
        `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${i} RETURNING *`,
        params
      );
      user = upd.rows[0];
    }
  } else {
    const lang = pickLanguage({ countryCode: geo.countryCode, deviceLocale });
    const ins = await query(
      `INSERT INTO users (phone, email, preferred_language, language_set_once, language_source,
                          country_code, region, city, last_lat, last_lng, last_location_at)
       VALUES ($1,$2,$3,true,'geo',$4,$5,$6,$7,$8, now())
       RETURNING *`,
      [phone || null, email || null, lang, geo.countryCode || null,
       geo.region || null, geo.city || null, lat ?? null, lng ?? null]
    );
    user = ins.rows[0];
  }

  res.json({ user, token: signToken(user) });
});

router.get('/me', requireAuth, async (req, res) => {
  const r = await query('SELECT * FROM users WHERE id = $1', [req.userId]);
  if (!r.rows[0]) return res.status(404).json({ error: 'not_found' });
  res.json({ user: r.rows[0] });
});

router.patch('/me', requireAuth, async (req, res) => {
  const { displayName, language } = req.body || {};
  const sets = []; const params = []; let i = 1;
  if (displayName) { sets.push(`display_name = $${i++}`); params.push(displayName); }
  if (language) {
    sets.push(`preferred_language = $${i++}`, `language_source = 'manual'`, `language_set_once = true`);
    params.push(language);
  }
  if (!sets.length) return res.status(400).json({ error: 'nothing_to_update' });
  params.push(req.userId);
  const r = await query(
    `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${i} RETURNING *`,
    params
  );
  res.json({ user: r.rows[0] });
});
router.post('/', requireAuth, async (req, res) => {
  const { name, category, description, phone, email, countryCode, city, address, lat, lng } = req.body || {};
  if (!name || !category || typeof lat !== 'number' || typeof lng !== 'number' || !countryCode)
    return res.status(400).json({ error: 'missing_fields' });
  const r = await query(
    `INSERT INTO businesses (owner_user_id, name, category, description, phone, email,
                             country_code, city, address, lat, lng)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [req.userId, name, category, description || null, phone || null, email || null,
     countryCode.toUpperCase(), city || null, address || null, lat, lng]
  );
  res.status(201).json({ business: r.rows[0] });
});

router.get('/me', requireAuth, async (req, res) => {
  const r = await query('SELECT * FROM businesses WHERE owner_user_id = $1 ORDER BY created_at DESC', [req.userId]);
  res.json({ businesses: r.rows });
});
export default router;
}); 
  }
} router.post('/campaigns', requireAuth, async (req, res) => {
  const { businessId, title, body, targetRadiusKm = 25,
          targetCountries = [], targetLanguages = [],
          budgetMinor, currency = 'USD', cpcMinor = 25 } = req.body || {};
  if (!businessId || !title || !body || !budgetMinor)
    return res.status(400).json({ error: 'missing_fields' });

  const biz = await query('SELECT * FROM businesses WHERE id = $1 AND owner_user_id = $2', [businessId, req.userId]);
  if (!biz.rows[0]) return res.status(403).json({ error: 'business_not_owned' });

  const r = await query(
    `INSERT INTO ad_campaigns
       (business_id, title, body, target_radius_km, target_countries, target_languages,
        budget_minor, currency, cpc_minor, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending_payment') RETURNING *`,
    [businessId, title, body, targetRadiusKm,
     targetCountries.map(c => c.toUpperCase()), targetLanguages, budgetMinor, currency.toUpperCase(), cpcMinor]
  );
  res.status(201).json({ campaign: r.rows[0] });
});router.get('/serve', optionalAuth, async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const limit = Math.min(Number(req.query.limit) || 3, 10);
  if (!Number.isFinite(lat) || !Number.isFinite(lng))
    return res.status(400).json({ error: 'lat_lng_required' });

  let language = req.query.language;
  let countryCode = req.query.countryCode;

  if (req.userId) {
    const u = await query('SELECT preferred_language, country_code FROM users WHERE id = $1', [req.userId]);
    if (u.rows[0]) {
      language = language || u.rows[0].preferred_language;
      countryCode = countryCode || u.rows[0].country_code;
    }
  }

  const r = await query(
    `SELECT c.*, b.name AS business_name, b.category, b.phone, b.lat AS business_lat, b.lng AS business_lng,
            haversine_km($1::float8, $2::float8, b.lat, b.lng) AS distance_km
       FROM ad_campaigns c
       JOIN businesses b ON b.id = c.business_id
      WHERE c.status = 'active'
        AND (c.starts_at IS NULL OR c.starts_at <= now())
        AND (c.ends_at IS NULL OR c.ends_at >= now())
        AND c.spend_minor < c.budget_minor
        AND haversine_km($1::float8, $2::float8, b.lat, b.lng) <= c.target_radius_km
        AND (cardinality(c.target_countries) = 0 OR $3::char(2) = ANY(c.target_countries))
        AND (cardinality(c.target_languages) = 0 OR $4 = ANY(c.target_languages))
      ORDER BY (c.target_radius_km - haversine_km($1::float8, $2::float8, b.lat, b.lng)) ASC,
               c.cpc_minor DESC
      LIMIT $5`,
    [lat, lng, countryCode || null, language || null, limit]
  );

  // record impressions
  const rows = r.rows;
  if (rows.length) {
    const values = rows.map((_, i) => `($1, $2, 'impression', $3, $4)`).join(',');
    // simpler: loop
    for (const c of rows) {
      await query(
        `INSERT INTO ad_events (campaign_id, user_id, event_type, lat, lng)
         VALUES ($1,$2,'impression',$3,$4)`,
        [c.id, req.userId || null, lat, lng]
      );
      await query(`UPDATE ad_campaigns SET spend_minor = spend_minor + cpc_minor WHERE id = $1`, [c.id]);
    }
  }

  res.json({ ads: rows, language, countryCode });
});router.post('/events', optionalAuth, async (req, res) => {
  const { campaignId, eventType, lat, lng } = req.body || {};
  if (!campaignId || !['impression','click'].includes(eventType))
    return res.status(400).json({ error: 'bad_request' });
  await query(
    `INSERT INTO ad_events (campaign_id, user_id, event_type, lat, lng) VALUES ($1,$2,$3,$4,$5)`,
    [campaignId, req.userId || null, eventType, lat ?? null, lng ?? null]
  );
  res.json({ ok: true });
});import Stripe from 'stripe';
export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' });import Razorpay from 'razorpay';
export const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});const RAZORPAY_COUNTRIES = new Set(['IN']);

router.post('/campaigns/:id/fund', requireAuth, async (req, res) => {
  const campaign = await query(
    `SELECT c.*, b.owner_user_id, b.country_code
       FROM ad_campaigns c JOIN businesses b ON b.id = c.business_id
      WHERE c.id = $1 AND b.owner_user_id = $2`,
    [req.params.id, req.userId]
  );
  const c = campaign.rows[0];
  if (!c) return res.status(404).json({ error: 'campaign_not_found' });
  if (c.status === 'active') return res.status(409).json({ error: 'already_funded' });

  const provider = RAZORPAY_COUNTRIES.has(c.country_code) ? 'razorpay' : 'stripe';

  // record pending payment
  const pay = await query(
    `INSERT INTO payments (user_id, business_id, campaign_id, provider, amount_minor, currency, status)
     VALUES ($1,$2,$3,$4,$5,$6,'created') RETURNING *`,
    [req.userId, c.business_id, c.id, provider, c.budget_minor, c.currency]
  );
  const payment = pay.rows[0];

  if (provider === 'stripe') {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: c.currency.toLowerCase(),
          product_data: { name: `Ad budget — ${c.title}` },
          unit_amount: c.budget_minor,
        },
        quantity: 1,
      }],
      success_url: `${process.env.APP_URL}/billing/success?campaign=${c.id}`,
      cancel_url: `${process.env.APP_URL}/billing/cancel?campaign=${c.id}`,
      metadata: { campaignId: c.id, paymentId: payment.id },
    });
    await query(`UPDATE payments SET provider_ref = $1, status = 'pending' WHERE id = $2`,
      [session.id, payment.id]);
    return res.json({ provider, checkoutUrl: session.url, sessionId: session.id });
  }

  // razorpay
  const order = await razorpay.orders.create({
    amount: c.budget_minor,           // already minor units (paise for INR)
    currency: c.currency,
    receipt: `camp_${c.id}`,
    notes: { campaignId: c.id, paymentId: payment.id },
  });
  await query(`UPDATE payments SET provider_ref = $1, status = 'pending' WHERE id = $2`,
    [order.id, payment.id]);
  res.json({
    provider,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: process.env.RAZORPAY_KEY_ID,
  });
});router.post('/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const s = event.data.object;
    const campaignId = s.metadata?.campaignId;
    const paymentId = s.metadata?.paymentId;
    if (campaignId) {
      await query(`UPDATE ad_campaigns SET status = 'active',
                     starts_at = COALESCE(starts_at, now()),
                     ends_at = COALESCE(ends_at, now() + interval '30 days')
                   WHERE id = $1 AND status = 'pending_payment'`, [campaignId]);
      await query(`UPDATE payments SET status = 'succeeded',
                     provider_payment_id = $1, updated_at = now() WHERE id = $2`,
        [s.payment_intent, paymentId]);
    }
  }

  res.json({ received: true });
});router.post('/razorpay', async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(JSON.stringify(req.body))
    .digest('hex');
  if (signature !== expected) return res.status(400).json({ error: 'bad_signature' });

  const event = req.body;
  if (event.event === 'payment.captured') {
    const p = event.payload.payment.entity;
    const campaignId = p.notes?.campaignId;
    const paymentId = p.notes?.paymentId;
    if (campaignId) {
      await query(`UPDATE ad_campaigns SET status='active',
                     starts_at = COALESCE(starts_at, now()),
                     ends_at = COALESCE(ends_at, now() + interval '30 days')
                   WHERE id=$1 AND status='pending_payment'`, [campaignId]);
      await query(`UPDATE payments SET status='succeeded', provider_payment_id=$1, updated_at=now() WHERE id=$2`,
        [p.id, paymentId]);
    }
  }
  res.json({ received: true });import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import 'dotenv/config';
import profiles from './routes/profiles.js';
import businesses from './routes/businesses.js';
import ads from './routes/ads.js';
import payments from './routes/payments.js';
import webhooks from './routes/webhooks.js';

const app = express();
app.use(helmet());
app.use(cors());
app.use('/v1/webhooks', webhooks);   // raw body for stripe
app.use(express.json());

app.get('/health', (_, res) => res.json({ ok: true }));
app.use('/v1/profiles', profiles);
app.use('/v1/businesses', businesses);
app.use('/v1/ads', ads);
app.use('/v1/payments', payments);

const port = Number(process.env.PORT) || 8080;
app.listen(port, () => console.log(`Bssi API on :${port}`));// webhooks.js
import express from 'express';
import crypto from 'node:crypto';
import { Router } from 'express';
import { query } from '../db/index.js';
import { stripe } from '../services/stripe.js';

const router = Router();

router.post('/stripe', express.raw({ type: 'application/json' }), async (req, res) => { ... });

// razorpay: need JSON body. Since global express.json isn't applied before this router,
// add express.json() here.
router.post('/razorpay', express.json(), async (req, res) => { ... });

export default router;
});
