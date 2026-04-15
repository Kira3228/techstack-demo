// ============================================================
// Redis клиент — ioredis с автоматическим переподключением
// Redis используется для 4 разных паттернов:
//   1. Streams  — очередь заказов с гарантией доставки
//   2. Pub/Sub  — уведомления в реальном времени
//   3. ZSET     — лидерборд (отсортированное множество)
//   4. Geo      — поиск ближайших магазинов
// ============================================================
import Redis from 'ioredis';
import 'dotenv/config';

let redisClient = null;
let pubClient = null;   // отдельный клиент для Pub/Sub (нельзя совмещать)
let subClient = null;

/**
 * Основной Redis клиент для команд (GET, SET, ZADD, XADD, GEOADD и т.д.)
 */
export function getRedis() {
  if (!redisClient) {
    redisClient = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        // Экспоненциальный backoff: 50ms, 100ms, 200ms... до 2сек
        return Math.min(times * 50, 2000);
      },
      lazyConnect: true,
    });

    redisClient.on('error', (err) => {
      console.error('[Redis] Ошибка:', err.message);
    });

    redisClient.on('connect', () => {
      console.log('[Redis] Подключено');
    });
  }
  return redisClient;
}

/**
 * Клиент для PUBLISH (нельзя переиспользовать subscribe-клиент)
 */
export function getPubClient() {
  if (!pubClient) {
    pubClient = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
  }
  return pubClient;
}

/**
 * Клиент для SUBSCRIBE (блокирующий режим)
 */
export function getSubClient() {
  if (!subClient) {
    subClient = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: null, // бесконечные попытки для subscriber
      lazyConnect: true,
    });
  }
  return subClient;
}

/**
 * Проверка доступности Redis.
 */
export async function checkRedis() {
  const redis = getRedis();
  const pong = await redis.ping();
  const info = await redis.info('server');
  const versionMatch = info.match(/redis_version:(.+)/);
  return {
    ok: pong === 'PONG',
    version: versionMatch ? versionMatch[1].trim() : 'unknown',
  };
}

// Константы ключей Redis
export const KEYS = {
  ORDERS_STREAM: 'orders:stream',          // Redis Stream для заказов
  LEADERBOARD: 'leaderboard:spend',        // ZSET: user_id → total_spend
  STORES_GEO: 'stores:geo',               // GEO: координаты магазинов
  NOTIFICATIONS_CHANNEL: 'notifications',  // Pub/Sub канал уведомлений
  STREAM_GROUP: 'order-processors',        // Группа консьюмеров стрима
  STREAM_CONSUMER: 'worker-1',             // Имя консьюмера
};

export default getRedis;
