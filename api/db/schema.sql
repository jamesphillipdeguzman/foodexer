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
