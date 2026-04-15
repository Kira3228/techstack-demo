// ============================================================
// PostgreSQL клиент — пул соединений через node-postgres (pg)
// Пул автоматически управляет соединениями и переиспользует их
// ============================================================
import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

let pool = null;

/**
 * Возвращает пул соединений с PostgreSQL.
 * Ленивая инициализация — создаётся при первом обращении.
 */
export function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.POSTGRES_URL,
      max: 20,                // максимум параллельных соединений
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on('error', (err) => {
      console.error('[PostgreSQL] Ошибка пула:', err.message);
    });
  }
  return pool;
}

/**
 * Проверка доступности PostgreSQL.
 * Возвращает объект с версией и статусом.
 */
export async function checkPostgres() {
  const client = await getPool().connect();
  try {
    const { rows } = await client.query('SELECT version(), NOW() as server_time');
    return {
      ok: true,
      version: rows[0].version.split(' ').slice(0, 2).join(' '),
      server_time: rows[0].server_time,
    };
  } finally {
    client.release();
  }
}

/**
 * Выполнить запрос с автоматическим возвратом соединения в пул.
 */
export async function query(sql, params = []) {
  return getPool().query(sql, params);
}

/**
 * Create rolling quarterly partitions for orders so INSERT ... NOW() keeps working.
 * The bootstrap SQL only runs for a fresh database, while this also fixes an
 * already-running demo after the calendar moves into a new quarter.
 */
export async function ensureOrderPartitions(yearsAhead = 2) {
  const client = await getPool().connect();
  try {
    const currentYear = new Date().getUTCFullYear();
    const startYear = 2024;
    const endYear = currentYear + yearsAhead;

    for (let year = startYear; year <= endYear; year++) {
      for (let quarter = 1; quarter <= 4; quarter++) {
        const startMonth = (quarter - 1) * 3 + 1;
        const endMonth = quarter * 3 + 1;
        const endYearForPartition = endMonth === 13 ? year + 1 : year;
        const normalizedEndMonth = endMonth === 13 ? 1 : endMonth;
        const partitionName = `orders_${year}_q${quarter}`;
        const from = `${year}-${String(startMonth).padStart(2, '0')}-01`;
        const to = `${endYearForPartition}-${String(normalizedEndMonth).padStart(2, '0')}-01`;

        await client.query(`
          CREATE TABLE IF NOT EXISTS ${partitionName} PARTITION OF orders
          FOR VALUES FROM ('${from}') TO ('${to}')
        `);
      }
    }

    await client.query('CREATE TABLE IF NOT EXISTS orders_default PARTITION OF orders DEFAULT');
    console.log(`[PostgreSQL] Orders partitions ensured through ${endYear}`);
  } finally {
    client.release();
  }
}

/**
 * Транзакция — получить клиента для ручного управления транзакцией.
 */
export async function getClient() {
  return getPool().connect();
}

export default getPool;
