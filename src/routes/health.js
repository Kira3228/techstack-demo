// ============================================================
// Health check endpoint — статус всех сервисов
// Проверяет доступность PostgreSQL, Redis, Kafka, ClickHouse, Debezium
// Каждый сервис проверяется независимо — если один упал,
// остальные продолжают работать (graceful degradation)
// ============================================================
import { checkPostgres } from '../db/postgres.js';
import { checkRedis } from '../db/redis.js';
import { checkClickHouse } from '../db/clickhouse.js';
import { checkKafka } from '../db/kafka.js';
import { getConnectorStatus } from '../setup/debezium.js';

export default async function healthRoutes(fastify) {
  /**
   * GET /api/health — статус всех сервисов
   */
  fastify.get('/api/health', async (request, reply) => {
    // Проверяем все сервисы параллельно
    const [postgres, redis, clickhouse, kafka, debezium] = await Promise.allSettled([
      checkPostgres(),
      checkRedis(),
      checkClickHouse(),
      checkKafka(),
      getConnectorStatus(),
    ]);

    const resolve = (result) => {
      if (result.status === 'fulfilled') return result.value;
      const reason = result.reason;
      return {
        ok: false,
        error: reason?.message || reason?.code || String(reason),
      };
    };

    const services = {
      postgres:   resolve(postgres),
      redis:      resolve(redis),
      clickhouse: resolve(clickhouse),
      kafka:      resolve(kafka),
      debezium:   resolve(debezium),
      app:        { ok: true, version: '1.0.0', uptime_sec: Math.floor(process.uptime()) },
    };

    const allOk = Object.values(services).every(s => s.ok);

    return reply.code(allOk ? 200 : 207).send({
      status: allOk ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      services,
    });
  });
}
