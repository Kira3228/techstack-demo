// ============================================================
// ClickHouse Sync Worker — синхронизация через Kafka CDC
//
// Поток данных:
//   PostgreSQL → (WAL) → Debezium → Kafka → этот воркер → ClickHouse
//
// Debezium публикует каждое изменение строки в Kafka топик.
// Формат сообщения: { before: {...}, after: {...}, op: 'c'|'u'|'d' }
//   'c' = create (INSERT)
//   'u' = update (UPDATE)
//   'd' = delete (DELETE)
//   'r' = read (snapshot)
//
// Воркер читает события вставки и вставляет в ClickHouse,
// создавая аналитическую копию транзакционных данных в реальном времени.
// ============================================================
import { getKafka, TOPICS } from '../db/kafka.js';
import { getClickHouse } from '../db/clickhouse.js';

let consumer = null;
let isRunning = false;

/**
 * Запустить Kafka Consumer для синхронизации с ClickHouse.
 * Использует экспоненциальный backoff при недоступности Kafka.
 */
export async function startClickHouseSync() {
  if (isRunning) return;

  // Пытаемся подключиться к Kafka с retry
  let attempt = 0;
  while (!consumer) {
    try {
      const kafka = getKafka();
      consumer = kafka.consumer({ groupId: 'clickhouse-sync-group' });
      await consumer.connect();
      await consumer.subscribe({ topic: TOPICS.ORDERS_CDC, fromBeginning: false });
      console.log('[ClickHouseSync] Подключено к Kafka, подписка на:', TOPICS.ORDERS_CDC);
    } catch (err) {
      consumer = null;
      attempt++;
      const delay = Math.min(attempt * 2000, 30000);
      console.warn(`[ClickHouseSync] Kafka недоступна (попытка ${attempt}), повтор через ${delay}ms`);
      await new Promise(r => setTimeout(r, delay));

      if (attempt > 15) {
        console.warn('[ClickHouseSync] Kafka недоступна — воркер не запущен');
        return;
      }
    }
  }

  isRunning = true;
  console.log('[ClickHouseSync] Воркер запущен');

  // Буфер для батч-вставки в ClickHouse
  const buffer = [];
  let flushTimer = null;

  const flush = async () => {
    if (buffer.length === 0) return;
    const batch = buffer.splice(0, buffer.length);

    try {
      const ch = getClickHouse();
      await ch.insert({
        table: 'analytics.orders_analytics',
        values: batch,
        format: 'JSONEachRow',
      });
      console.log(`[ClickHouseSync] Вставлено ${batch.length} записей в ClickHouse`);
    } catch (err) {
      console.error('[ClickHouseSync] Ошибка вставки в ClickHouse:', err.message);
      // Возвращаем записи в буфер для повтора
      buffer.unshift(...batch);
    }
  };

  // Запускаем периодический flush каждые 5 секунд
  flushTimer = setInterval(flush, 5000);

  try {
    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          if (!message.value) return;

          const event = JSON.parse(message.value.toString());

          // После применения трансформа ExtractNewRecordState
          // поля Debezium находятся напрямую в объекте
          // op: 'c' = INSERT, 'u' = UPDATE, 'r' = SNAPSHOT
          const op = event.__op || event.op;
          if (op !== 'c' && op !== 'u' && op !== 'r') return;

          // Если трансформ применён — поля находятся напрямую
          // Если нет — в event.after
          const data = event.after || event;

          if (!data || !data.id) return;

          buffer.push({
            order_id:   Number(data.id),
            user_id:    Number(data.user_id),
            product_id: Number(data.product_id),
            quantity:   Number(data.quantity || 1),
            total:      parseFloat(data.total || 0),
            status:     String(data.status || 'completed'),
            // Debezium хранит timestamp в microseconds
            created_at: data.created_at
              ? new Date(Number(data.created_at) / 1000).toISOString().replace('T', ' ').substring(0, 19)
              : new Date().toISOString().replace('T', ' ').substring(0, 19),
          });

          // Flush при накоплении 100 записей
          if (buffer.length >= 100) {
            await flush();
          }

        } catch (err) {
          console.error('[ClickHouseSync] Ошибка парсинга сообщения:', err.message);
        }
      },
    });
  } catch (err) {
    console.error('[ClickHouseSync] Ошибка consumer:', err.message);
  } finally {
    clearInterval(flushTimer);
    await flush();
    isRunning = false;
  }
}

/**
 * Остановить воркер (для graceful shutdown).
 */
export async function stopClickHouseSync() {
  isRunning = false;
  if (consumer) {
    try {
      await consumer.disconnect();
    } catch {}
    consumer = null;
  }
  console.log('[ClickHouseSync] Остановлен');
}
