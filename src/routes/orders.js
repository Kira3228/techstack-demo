// ============================================================
// Orders API — работа с заказами
// Демонстрирует:
//   - PostgreSQL RANGE партиционирование (partition pruning)
//   - Redis Streams — публикация событий
//   - EXPLAIN ANALYZE для демонстрации partition pruning
// ============================================================
import { query, getClient } from '../db/postgres.js';
import { getRedis, getPubClient, KEYS } from '../db/redis.js';
import { getClickHouse } from '../db/clickhouse.js';

export default async function ordersRoutes(fastify) {

  /**
   * POST /api/orders — создать новый заказ
   *
   * Процесс:
   *   1. Вставляем в PostgreSQL (автоматически попадёт в нужную партицию)
   *   2. Публикуем в Redis Stream для асинхронной обработки
   *   3. Публикуем в Redis Pub/Sub для уведомлений в реальном времени
   *   4. Вставляем в ClickHouse для аналитики
   */
  fastify.post('/api/orders', {
    schema: {
      body: {
        type: 'object',
        required: ['user_id', 'product_id', 'quantity'],
        properties: {
          user_id:    { type: 'integer', minimum: 1 },
          product_id: { type: 'integer', minimum: 1 },
          quantity:   { type: 'integer', minimum: 1, maximum: 100 },
        },
      },
    },
  }, async (request, reply) => {
    const { user_id, product_id, quantity } = request.body;

    // Получаем цену продукта
    const { rows: [product] } = await query(
      'SELECT id, name, price FROM products WHERE id = $1',
      [product_id]
    );
    if (!product) {
      return reply.code(404).send({ error: 'Продукт не найден' });
    }

    const total = parseFloat((product.price * quantity).toFixed(2));

    // 1. Вставка в PostgreSQL — автоматическое партиционирование по дате
    const { rows: [order] } = await query(
      `INSERT INTO orders (user_id, product_id, quantity, total, status, created_at)
       VALUES ($1, $2, $3, $4, 'completed', NOW())
       RETURNING id, user_id, product_id, quantity, total, status, created_at`,
      [user_id, product_id, quantity, total]
    );

    // Определяем в какую партицию попал заказ
    const { rows: [partInfo] } = await query(
      `SELECT tableoid::regclass::text as partition_name
       FROM orders WHERE id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [order.id]
    );

    const redis = getRedis();
    const pub = getPubClient();

    // 2. Публикуем в Redis Stream
    // XADD orders:stream * field1 value1 ... — добавляем запись в стрим
    const streamId = await redis.xadd(
      KEYS.ORDERS_STREAM,
      '*',  // автоматический ID = timestamp-sequence
      'order_id',  String(order.id),
      'user_id',   String(user_id),
      'product_id', String(product_id),
      'total',     String(total),
      'status',    'completed',
      'created_at', order.created_at.toISOString()
    );

    // 3. Pub/Sub уведомление для фронтенда (если кто-то подписан)
    await pub.publish(KEYS.NOTIFICATIONS_CHANNEL, JSON.stringify({
      type: 'new_order',
      order_id: order.id,
      user_id,
      total,
      stream_id: streamId,
    }));

    // 4. Синхронная вставка в ClickHouse для аналитики
    try {
      const ch = getClickHouse();
      await ch.insert({
        table: 'analytics.orders_analytics',
        values: [{
          order_id: Number(order.id),
          user_id: Number(user_id),
          product_id: Number(product_id),
          quantity: Number(quantity),
          total,
          status: 'completed',
          created_at: new Date(order.created_at).toISOString().replace('T', ' ').substring(0, 19),
        }],
        format: 'JSONEachRow',
      });
    } catch (err) {
      // ClickHouse не критичен для создания заказа
      fastify.log.warn(`ClickHouse insert failed: ${err.message}`);
    }

    return {
      source: 'postgresql_range_partition',
      order: {
        ...order,
        product_name: product.name,
        partition: partInfo?.partition_name || 'unknown',
      },
      redis_stream_id: streamId,
      message: `Заказ создан в партиции ${partInfo?.partition_name}`,
    };
  });

  /**
   * GET /api/orders?from=&to= — список заказов с partition pruning
   *
   * PostgreSQL автоматически определяет нужные партиции по условию WHERE.
   * При запросе за конкретный период сканируются только нужные партиции.
   */
  fastify.get('/api/orders', async (request) => {
    const {
      from = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
      to = new Date().toISOString(),
      limit = 50,
      offset = 0,
    } = request.query;

    // Основной запрос с partition pruning
    const { rows: orders } = await query(
      `SELECT o.id, o.user_id, u.name as user_name, o.product_id,
              p.name as product_name, p.category,
              o.quantity, o.total, o.status, o.created_at,
              o.tableoid::regclass::text as partition_name
       FROM orders o
       LEFT JOIN users u    ON u.id = o.user_id
       LEFT JOIN products p ON p.id = o.product_id
       WHERE o.created_at >= $1 AND o.created_at <= $2
       ORDER BY o.created_at DESC
       LIMIT $3 OFFSET $4`,
      [from, to, Math.min(parseInt(limit), 200), parseInt(offset)]
    );

    // EXPLAIN для демонстрации partition pruning
    const { rows: explainRows } = await query(
      `EXPLAIN (FORMAT JSON, ANALYZE false)
       SELECT * FROM orders WHERE created_at >= $1 AND created_at <= $2`,
      [from, to]
    );

    // Извлекаем список используемых партиций из EXPLAIN
    const planJson = explainRows[0]['QUERY PLAN'];
    const planText = JSON.stringify(planJson);
    const partitions = [];
    const partRegex = /orders_\d{4}_q\d/g;
    let match;
    while ((match = partRegex.exec(planText)) !== null) {
      if (!partitions.includes(match[0])) partitions.push(match[0]);
    }

    return {
      source: 'postgresql_range_partition',
      data: orders,
      meta: {
        total: orders.length,
        from,
        to,
        partitions_scanned: partitions,
        partition_pruning: partitions.length < 9 ? 'ACTIVE' : 'FULL_SCAN',
        explain_plan: planJson,
      },
    };
  });

  /**
   * GET /api/partitions — информация о размерах партиций
   */
  fastify.get('/api/partitions', async () => {
    const { rows } = await query(`
      SELECT
        child.relname AS partition_name,
        parent.relname AS parent_table,
        pg_size_pretty(pg_relation_size(child.oid)) AS size,
        pg_relation_size(child.oid) AS size_bytes,
        COALESCE(s.n_live_tup, 0) AS estimated_rows,
        CASE parent.relname
          WHEN 'orders' THEN
            CASE
              WHEN child.relname LIKE '%q1' THEN 'Jan–Mar'
              WHEN child.relname LIKE '%q2' THEN 'Apr–Jun'
              WHEN child.relname LIKE '%q3' THEN 'Jul–Sep'
              WHEN child.relname LIKE '%q4' THEN 'Oct–Dec'
              ELSE ''
            END
          ELSE ''
        END AS date_range
      FROM pg_inherits
      JOIN pg_class parent ON pg_inherits.inhparent = parent.oid
      JOIN pg_class child  ON pg_inherits.inhrelid  = child.oid
      LEFT JOIN pg_stat_user_tables s ON s.relname = child.relname
      WHERE parent.relname IN ('orders', 'products')
      ORDER BY parent.relname, child.relname
    `);

    return {
      source: 'postgresql_system_catalog',
      partitions: rows,
      summary: {
        orders_partitions: rows.filter(r => r.parent_table === 'orders').length,
        products_partitions: rows.filter(r => r.parent_table === 'products').length,
      },
    };
  });

  /**
   * GET /api/streams/pending — pending сообщения в Redis Stream
   * XPENDING — сообщения доставленные консьюмеру но не подтверждённые
   */
  fastify.get('/api/streams/pending', async () => {
    const redis = getRedis();

    // Длина стрима
    const streamLen = await redis.xlen(KEYS.ORDERS_STREAM);

    // Последние 20 сообщений
    const messages = await redis.xrevrange(KEYS.ORDERS_STREAM, '+', '-', 'COUNT', 20);

    // Pending сообщения в группе (доставлены, но не ACK-нуты)
    let pending = [];
    try {
      pending = await redis.xpending(KEYS.ORDERS_STREAM, KEYS.STREAM_GROUP, '-', '+', 20);
    } catch {
      // Группа может не существовать
    }

    return {
      source: 'redis_streams',
      stream_key: KEYS.ORDERS_STREAM,
      stream_length: streamLen,
      consumer_group: KEYS.STREAM_GROUP,
      pending_count: pending.length,
      recent_messages: messages.map(([id, fields]) => ({
        id,
        data: Object.fromEntries(
          fields.reduce((acc, v, i, arr) => {
            if (i % 2 === 0) acc.push([v, arr[i + 1]]);
            return acc;
          }, [])
        ),
      })),
      pending_messages: pending.map(p => ({
        id: p[0],
        consumer: p[1],
        idle_ms: p[2],
        delivery_count: p[3],
      })),
    };
  });

  /**
   * POST /api/pubsub/publish — публикация в Redis Pub/Sub канал
   */
  fastify.post('/api/pubsub/publish', {
    schema: {
      body: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string' },
          channel: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { message, channel = KEYS.NOTIFICATIONS_CHANNEL } = request.body;
    const pub = getPubClient();

    const payload = JSON.stringify({
      type: 'manual',
      message,
      timestamp: new Date().toISOString(),
    });

    const subscriberCount = await pub.publish(channel, payload);

    return {
      source: 'redis_pubsub',
      channel,
      payload,
      subscribers_notified: subscriberCount,
    };
  });
}
