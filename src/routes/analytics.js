// ============================================================
// Analytics API — аналитические запросы через ClickHouse
// ClickHouse специализируется на OLAP запросах:
//   - Агрегации по большим объёмам данных
//   - GROUP BY с суммами и счётчиками
//   - Временные ряды (продажи по дням/неделям/месяцам)
// Скорость: в 10-100x быстрее PostgreSQL на аналитических запросах
// ============================================================
import { getClickHouse } from '../db/clickhouse.js';

export default async function analyticsRoutes(fastify) {

  /**
   * GET /api/analytics/sales?period=day|week|month
   *
   * Продажи по периодам — временной ряд из ClickHouse.
   * toStartOfDay/Week/Month — ClickHouse функции для группировки дат.
   */
  fastify.get('/api/analytics/sales', async (request) => {
    const { period = 'day', days = 30 } = request.query;
    const ch = getClickHouse();

    // Выбираем функцию группировки в зависимости от периода
    const groupFn = {
      day:   'toStartOfDay(created_at)',
      week:  'toStartOfWeek(created_at)',
      month: 'toStartOfMonth(created_at)',
    }[period] || 'toStartOfDay(created_at)';

    const result = await ch.query({
      query: `
        SELECT
          ${groupFn} AS period,
          COUNT()    AS orders_count,
          SUM(total) AS revenue,
          AVG(total) AS avg_order_value,
          uniq(user_id) AS unique_users
        FROM analytics.orders_analytics
        WHERE
          created_at >= now() - INTERVAL ${parseInt(days)} DAY
          AND status = 'completed'
        GROUP BY period
        ORDER BY period ASC
      `,
      format: 'JSONEachRow',
    });

    const rows = await result.json();

    return {
      source: 'clickhouse',
      engine: 'MergeTree',
      period,
      days_range: parseInt(days),
      data: rows.map(r => ({
        period: r.period,
        orders_count: Number(r.orders_count),
        revenue: parseFloat(r.revenue).toFixed(2),
        avg_order_value: parseFloat(r.avg_order_value).toFixed(2),
        unique_users: Number(r.unique_users),
      })),
    };
  });

  /**
   * GET /api/analytics/top-products?limit=10
   *
   * Топ продуктов по выручке — агрегация с JOIN в ClickHouse.
   * JOIN в ClickHouse менее эффективен чем в PostgreSQL,
   * поэтому денормализация данных — рекомендуемый паттерн.
   */
  fastify.get('/api/analytics/top-products', async (request) => {
    const { limit = 10 } = request.query;
    const ch = getClickHouse();

    const result = await ch.query({
      query: `
        SELECT
          oa.product_id,
          pd.name AS product_name,
          pd.category,
          COUNT()        AS orders_count,
          SUM(oa.total)  AS total_revenue,
          SUM(oa.quantity) AS total_units,
          AVG(oa.total)  AS avg_order_value
        FROM analytics.orders_analytics oa
        LEFT JOIN analytics.products_dim pd ON pd.product_id = oa.product_id
        WHERE oa.status = 'completed'
        GROUP BY oa.product_id, pd.name, pd.category
        ORDER BY total_revenue DESC
        LIMIT ${parseInt(limit)}
      `,
      format: 'JSONEachRow',
    });

    const rows = await result.json();

    return {
      source: 'clickhouse',
      engine: 'MergeTree + ReplacingMergeTree (JOIN)',
      data: rows.map(r => ({
        product_id: Number(r.product_id),
        product_name: r.product_name || `Product #${r.product_id}`,
        category: r.category || 'Без категории',
        orders_count: Number(r.orders_count),
        total_revenue: parseFloat(r.total_revenue).toFixed(2),
        total_units: Number(r.total_units),
        avg_order_value: parseFloat(r.avg_order_value).toFixed(2),
      })),
    };
  });

  /**
   * GET /api/analytics/summary — сводная статистика
   *
   * KPI метрики для дашборда: общая выручка, заказы, пользователи.
   */
  fastify.get('/api/analytics/summary', async () => {
    const ch = getClickHouse();

    const [summaryResult, hourlyResult] = await Promise.all([
      ch.query({
        query: `
          SELECT
            COUNT()        AS total_orders,
            SUM(total)     AS total_revenue,
            AVG(total)     AS avg_order_value,
            uniq(user_id)  AS unique_users,
            countIf(status = 'completed') AS completed_orders,
            countIf(status = 'cancelled') AS cancelled_orders
          FROM analytics.orders_analytics
        `,
        format: 'JSONEachRow',
      }),
      // Пиковый час по количеству заказов
      ch.query({
        query: `
          SELECT
            toHour(created_at) AS hour,
            COUNT() AS cnt
          FROM analytics.orders_analytics
          GROUP BY hour
          ORDER BY cnt DESC
          LIMIT 1
        `,
        format: 'JSONEachRow',
      }),
    ]);

    const [summary] = await summaryResult.json();
    const [peakHour] = await hourlyResult.json();

    // Данные за вчера для сравнения % изменения
    const yesterdayResult = await ch.query({
      query: `
        SELECT
          COUNT()    AS orders,
          SUM(total) AS revenue
        FROM analytics.orders_analytics
        WHERE
          created_at >= toStartOfDay(now() - INTERVAL 1 DAY)
          AND created_at < toStartOfDay(now())
          AND status = 'completed'
      `,
      format: 'JSONEachRow',
    });
    const [yesterday] = await yesterdayResult.json();

    const todayResult = await ch.query({
      query: `
        SELECT
          COUNT()    AS orders,
          SUM(total) AS revenue
        FROM analytics.orders_analytics
        WHERE
          created_at >= toStartOfDay(now())
          AND status = 'completed'
      `,
      format: 'JSONEachRow',
    });
    const [today] = await todayResult.json();

    return {
      source: 'clickhouse',
      summary: {
        total_orders: Number(summary.total_orders),
        total_revenue: parseFloat(summary.total_revenue || 0).toFixed(2),
        avg_order_value: parseFloat(summary.avg_order_value || 0).toFixed(2),
        unique_users: Number(summary.unique_users),
        completed_orders: Number(summary.completed_orders),
        cancelled_orders: Number(summary.cancelled_orders),
        peak_hour: Number(peakHour?.hour ?? 12),
      },
      today: {
        orders: Number(today.orders),
        revenue: parseFloat(today.revenue || 0).toFixed(2),
      },
      yesterday: {
        orders: Number(yesterday.orders),
        revenue: parseFloat(yesterday.revenue || 0).toFixed(2),
      },
    };
  });

  /**
   * GET /api/analytics/activity — активность пользователей по часам
   */
  fastify.get('/api/analytics/activity', async () => {
    const ch = getClickHouse();

    const result = await ch.query({
      query: `
        SELECT
          toHour(created_at)    AS hour,
          toDayOfWeek(created_at) AS dow,
          COUNT()               AS orders_count,
          SUM(total)            AS revenue
        FROM analytics.orders_analytics
        WHERE status = 'completed'
        GROUP BY hour, dow
        ORDER BY dow, hour
      `,
      format: 'JSONEachRow',
    });

    const rows = await result.json();

    return {
      source: 'clickhouse',
      data: rows.map(r => ({
        hour: Number(r.hour),
        day_of_week: Number(r.dow),
        orders_count: Number(r.orders_count),
        revenue: parseFloat(r.revenue).toFixed(2),
      })),
    };
  });
}
