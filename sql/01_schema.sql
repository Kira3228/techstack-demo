-- ============================================================
-- PostgreSQL 16 — Declarative Partitioning Demo Schema
-- Партиционирование позволяет разбить большие таблицы на части
-- для ускорения запросов (partition pruning) и управления данными
-- ============================================================

-- Включаем расширение для статистики запросов
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- ──────────────────────────────────────────────────────────────
-- ТАБЛИЦА ПОЛЬЗОВАТЕЛЕЙ
-- Обычная таблица (без партиционирования)
-- Содержит геопространственные данные (lat/lon) для Redis Geo
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(100) NOT NULL,
  email      VARCHAR(255) UNIQUE NOT NULL,
  lat        DECIMAL(9,6),   -- широта
  lon        DECIMAL(9,6),   -- долгота
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ──────────────────────────────────────────────────────────────
-- ТАБЛИЦА МАГАЗИНОВ
-- Для демонстрации Redis GEO RADIUS (ближайшие магазины)
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stores (
  id       SERIAL PRIMARY KEY,
  name     VARCHAR(100) NOT NULL,
  city     VARCHAR(100),
  lat      DECIMAL(9,6) NOT NULL,
  lon      DECIMAL(9,6) NOT NULL
);

-- ──────────────────────────────────────────────────────────────
-- ТАБЛИЦА ПРОДУКТОВ — HASH PARTITIONING по id
-- Hash партиционирование равномерно распределяет данные
-- по N секциям (buckets), идеально для данных без явного ключа диапазона
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS products (
  id       INTEGER NOT NULL,
  name     VARCHAR(255) NOT NULL,
  category VARCHAR(100),
  price    DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (id)
) PARTITION BY HASH (id);

-- 4 hash-секции для равномерного распределения
CREATE TABLE IF NOT EXISTS products_0 PARTITION OF products
  FOR VALUES WITH (MODULUS 4, REMAINDER 0);
CREATE TABLE IF NOT EXISTS products_1 PARTITION OF products
  FOR VALUES WITH (MODULUS 4, REMAINDER 1);
CREATE TABLE IF NOT EXISTS products_2 PARTITION OF products
  FOR VALUES WITH (MODULUS 4, REMAINDER 2);
CREATE TABLE IF NOT EXISTS products_3 PARTITION OF products
  FOR VALUES WITH (MODULUS 4, REMAINDER 3);

-- ──────────────────────────────────────────────────────────────
-- ТАБЛИЦА ЗАКАЗОВ — RANGE PARTITIONING по created_at
-- Range партиционирование по дате позволяет:
--   1. Partition pruning — PostgreSQL читает только нужные секции
--   2. Быстрое удаление старых данных (DROP PARTITION вместо DELETE)
--   3. Параллельное сканирование разных временных периодов
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS orders (
  id         BIGSERIAL,
  user_id    INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity   INTEGER NOT NULL DEFAULT 1,
  total      DECIMAL(10,2) NOT NULL,
  status     VARCHAR(20) DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)   -- partition key должен быть частью PK
) PARTITION BY RANGE (created_at);

-- Квартальные секции 2024 года
CREATE TABLE IF NOT EXISTS orders_2024_q1 PARTITION OF orders
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
CREATE TABLE IF NOT EXISTS orders_2024_q2 PARTITION OF orders
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
CREATE TABLE IF NOT EXISTS orders_2024_q3 PARTITION OF orders
  FOR VALUES FROM ('2024-07-01') TO ('2024-10-01');
CREATE TABLE IF NOT EXISTS orders_2024_q4 PARTITION OF orders
  FOR VALUES FROM ('2024-10-01') TO ('2025-01-01');

-- Квартальные секции 2025 года
CREATE TABLE IF NOT EXISTS orders_2025_q1 PARTITION OF orders
  FOR VALUES FROM ('2025-01-01') TO ('2025-04-01');
CREATE TABLE IF NOT EXISTS orders_2025_q2 PARTITION OF orders
  FOR VALUES FROM ('2025-04-01') TO ('2025-07-01');
CREATE TABLE IF NOT EXISTS orders_2025_q3 PARTITION OF orders
  FOR VALUES FROM ('2025-07-01') TO ('2025-10-01');
CREATE TABLE IF NOT EXISTS orders_2025_q4 PARTITION OF orders
  FOR VALUES FROM ('2025-10-01') TO ('2026-01-01');

-- Секция для новых данных 2026 года
CREATE TABLE IF NOT EXISTS orders_2026_q1 PARTITION OF orders
  FOR VALUES FROM ('2026-01-01') TO ('2026-04-01');
CREATE TABLE IF NOT EXISTS orders_2026_q2 PARTITION OF orders
  FOR VALUES FROM ('2026-04-01') TO ('2026-07-01');
CREATE TABLE IF NOT EXISTS orders_2026_q3 PARTITION OF orders
  FOR VALUES FROM ('2026-07-01') TO ('2026-10-01');
CREATE TABLE IF NOT EXISTS orders_2026_q4 PARTITION OF orders
  FOR VALUES FROM ('2026-10-01') TO ('2027-01-01');

-- Секции с запасом для новых заказов
CREATE TABLE IF NOT EXISTS orders_2027_q1 PARTITION OF orders
  FOR VALUES FROM ('2027-01-01') TO ('2027-04-01');
CREATE TABLE IF NOT EXISTS orders_2027_q2 PARTITION OF orders
  FOR VALUES FROM ('2027-04-01') TO ('2027-07-01');
CREATE TABLE IF NOT EXISTS orders_2027_q3 PARTITION OF orders
  FOR VALUES FROM ('2027-07-01') TO ('2027-10-01');
CREATE TABLE IF NOT EXISTS orders_2027_q4 PARTITION OF orders
  FOR VALUES FROM ('2027-10-01') TO ('2028-01-01');

-- Страховочная секция: заказ не упадёт, даже если дата вышла за подготовленный диапазон.
CREATE TABLE IF NOT EXISTS orders_default PARTITION OF orders DEFAULT;

-- Индексы создаются автоматически для каждой секции
-- но можно создать и явно на родительской таблице
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);

-- ──────────────────────────────────────────────────────────────
-- ПРЕДСТАВЛЕНИЕ ДЛЯ СТАТИСТИКИ СЕКЦИЙ
-- pg_inherits + pg_class дают информацию о размерах партиций
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW partition_stats AS
SELECT
  parent.relname AS parent_table,
  child.relname  AS partition_name,
  pg_size_pretty(pg_relation_size(child.oid)) AS size,
  pg_relation_size(child.oid) AS size_bytes
FROM pg_inherits
JOIN pg_class parent ON pg_inherits.inhparent = parent.oid
JOIN pg_class child  ON pg_inherits.inhrelid  = child.oid
ORDER BY parent.relname, child.relname;
