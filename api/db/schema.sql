-- FoodExer Neon PostgreSQL Schema
-- Safe, idempotent DDL (no destructive drops).

CREATE TABLE IF NOT EXISTS exercises (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  body_part TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  equipment TEXT NOT NULL DEFAULT '',
  secondary_muscles JSONB NOT NULL DEFAULT '[]'::jsonb,
  instructions JSONB NOT NULL DEFAULT '[]'::jsonb,
  media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  level TEXT,
  mechanic TEXT,
  category TEXT,
  met_value NUMERIC(5, 2),
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exercises_body_part ON exercises (LOWER(body_part));
CREATE INDEX IF NOT EXISTS idx_exercises_target ON exercises (LOWER(target));
CREATE INDEX IF NOT EXISTS idx_exercises_equipment ON exercises (LOWER(equipment));
CREATE INDEX IF NOT EXISTS idx_exercises_name ON exercises (LOWER(name));

CREATE TABLE IF NOT EXISTS foods (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT,
  calories INTEGER,
  protein INTEGER,
  carbs INTEGER,
  fat INTEGER,
  serving_size TEXT,
  ready_in_minutes INTEGER,
  image_url TEXT,
  ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  instructions JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_url TEXT,
  source TEXT NOT NULL DEFAULT 'seed',
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_foods_title ON foods (LOWER(title));
CREATE INDEX IF NOT EXISTS idx_foods_category ON foods (LOWER(category));
CREATE INDEX IF NOT EXISTS idx_foods_source ON foods (source);

-- Per-user authentication & private daily logs (preserves shared catalogs & neon_auth)
CREATE TABLE IF NOT EXISTS public.users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email_lower ON public.users (LOWER(email));

CREATE TABLE IF NOT EXISTS public.user_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL
    REFERENCES public.users(id)
    ON DELETE CASCADE,
  log_date DATE NOT NULL,
  entry_type TEXT NOT NULL
    CHECK (entry_type IN ('food', 'exercise')),
  item_name TEXT NOT NULL,
  calories NUMERIC,
  protein NUMERIC,
  carbs NUMERIC,
  fat NUMERIC,
  duration_minutes NUMERIC,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_logs_user_id ON public.user_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_user_logs_log_date ON public.user_logs (log_date);
CREATE INDEX IF NOT EXISTS idx_user_logs_user_date ON public.user_logs (user_id, log_date);
CREATE INDEX IF NOT EXISTS idx_user_logs_client_key ON public.user_logs (user_id, (metadata->>'client_import_key')) WHERE metadata ? 'client_import_key';
