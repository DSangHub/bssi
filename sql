-- extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS cube;
CREATE EXTENSION IF NOT EXISTS earthdistance;CREATE OR REPLACE FUNCTION haversine_km(lat1 double precision, lon1 double precision,
                                        lat2 double precision, lon2 double precision)
RETURNS double precision AS $$
  SELECT 6371 * 2 * asin(sqrt(
    power(sin(radians(lat2-lat1)/2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) *
    power(sin(radians(lon2-lon1)/2), 2)
  ));
$$ LANGUAGE sql IMMUTABLE;CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text UNIQUE,
  email text UNIQUE,
  display_name text,
  preferred_language text NOT NULL DEFAULT 'en',
  language_set_once boolean NOT NULL DEFAULT false,
  language_source text NOT NULL DEFAULT 'device',  -- geo | device | manual
  country_code char(2),
  region text,
  city text,
  last_lat double precision,
  last_lng double precision,
  last_location_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);CREATE TABLE businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('goods','clinic','food','phones','other')),
  description text,
  phone text,
  email text,
  country_code char(2) NOT NULL,
  city text,
  address text,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  stripe_customer_id text,
  razorpay_customer_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);CREATE TABLE ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  target_radius_km integer NOT NULL DEFAULT 25,
  target_countries char(2)[] NOT NULL DEFAULT '{}',
  target_languages text[] NOT NULL DEFAULT '{}',
  budget_cents integer NOT NULL DEFAULT 0,  -- funded amount in USD cents
  spend_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_payment','active','paused','ended')),
  cpc_cents integer NOT NULL DEFAULT 25,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  business_id uuid REFERENCES businesses(id) ON DELETE SET NULL,
  campaign_id uuid REFERENCES ad_campaigns(id) ON DELETE SET NULL,
  provider text NOT NULL CHECK (provider IN ('stripe','razorpay')),
  provider_ref text,          -- session id / order id
  provider_payment_id text,   -- pi / pay id
  amount_minor integer NOT NULL,
  currency char(3) NOT NULL,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','pending','succeeded','failed','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);CREATE TABLE ad_events (
  id bigserial PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('impression','click')),
  lat double precision,
  lng double precision,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON ad_events (campaign_id, created_at);
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text UNIQUE,
  email text UNIQUE,
  display_name text,
  preferred_language text NOT NULL DEFAULT 'en',
  language_set_once boolean NOT NULL DEFAULT false,
  language_source text NOT NULL DEFAULT 'device',
  country_code char(2),
  region text,
  city text,
  last_lat double precision,
  last_lng double precision,
  last_location_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('goods','clinic','food','phones','other')),
  description text,
  phone text,
  email text,
  country_code char(2) NOT NULL,
  city text,
  address text,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','suspended')),
  stripe_customer_id text,
  razorpay_customer_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_businesses_owner ON businesses(owner_user_id);

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  target_radius_km integer NOT NULL DEFAULT 25,
  target_countries char(2)[] NOT NULL DEFAULT '{}',
  target_languages text[] NOT NULL DEFAULT '{}',
  budget_minor integer NOT NULL DEFAULT 0,
  spend_minor integer NOT NULL DEFAULT 0,
  cpc_minor integer NOT NULL DEFAULT 25,
  currency char(3) NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_payment','active','paused','ended')),
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_campaigns_active ON ad_campaigns(status, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  business_id uuid REFERENCES businesses(id) ON DELETE SET NULL,
  campaign_id uuid REFERENCES ad_campaigns(id) ON DELETE SET NULL,
  provider text NOT NULL CHECK (provider IN ('stripe','razorpay')),
  provider_ref text,
  provider_payment_id text,
  amount_minor integer NOT NULL,
  currency char(3) NOT NULL,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','pending','succeeded','failed','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_provider_ref ON payments(provider, provider_ref);

CREATE TABLE IF NOT EXISTS ad_events (
  id bigserial PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('impression','click')),
  lat double precision,
  lng double precision,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ad_events_campaign ON ad_events(campaign_id, created_at);
