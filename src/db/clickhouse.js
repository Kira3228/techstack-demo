// ============================================================
// ClickHouse клиент — OLAP база для аналитических запросов
// ClickHouse использует колоночное хранилище и MergeTree движок,
// что даёт скорость агрегаций в 100x по сравнению с PostgreSQL
// на больших объёмах данных (аналитика, отчёты, OLAP)
// ============================================================
import { createClient } from '@clickhouse/client';
import 'dotenv/config';

let chClient = null;

/**
 * Возвращает ClickHouse клиент.
 * Повторное использование одного экземпляра для всех запросов.
 */
export function getClickHouse() {
  if (!chClient) {
    chClient = createClient({
      host: process.env.CLICKHOUSE_URL || 'http://localhost:8123',
      database: 'analytics',
      username: 'default',
      password: '',
      clickhouse_settings: {
        // Позволяет вставлять данные в реальном времени без дедупликации
        async_insert: 1,
        wait_for_async_insert: 0,
      },
    });
  }
  return chClient;
}

/**
 * Создать таблицу аналитики заказов в ClickHouse.
 * MergeTree — базовый движок, партиционирование по месяцам.
 * ORDER BY определяет физический порядок хранения на диске.
 */
export async function initClickHouse() {
  const ch = getClickHouse();

  // Создаём базу данных если не существует
  await ch.exec({
    query: 'CREATE DATABASE IF NOT EXISTS analytics',
  });

  // Основная таблица аналитики — партиционирована по месяцу
  // toYYYYMM(created_at) → 202401, 202402 и т.д.
  await ch.exec({
    query: `
      CREATE TABLE IF NOT EXISTS analytics.orders_analytics (
        order_id   UInt64,
        user_id    UInt32,
        product_id UInt32,
        quantity   UInt16,
        total      Float64,
        status     String,
        created_at DateTime
      )
      ENGINE = MergeTree()
      PARTITION BY toYYYYMM(created_at)
      ORDER BY (created_at, order_id)
      SETTINGS index_granularity = 8192
    `,
  });

  // Таблица для продуктов (денормализованная копия)
  await ch.exec({
    query: `
      CREATE TABLE IF NOT EXISTS analytics.products_dim (
        product_id UInt32,
        name       String,
        category   String,
        price      Float64
      )
      ENGINE = ReplacingMergeTree()
      ORDER BY product_id
    `,
  });

  console.log('[ClickHouse] Таблицы инициализированы');
}

/**
 * Проверка доступности ClickHouse.
 */
export async function checkClickHouse() {
  const ch = getClickHouse();
  const result = await ch.query({
    query: 'SELECT version() as version, now() as server_time',
    format: 'JSONEachRow',
  });
  const rows = await result.json();
  return {
    ok: true,
    version: rows[0]?.version || 'unknown',
    server_time: rows[0]?.server_time,
  };
}

export default getClickHouse;
