// ============================================================
// Redis Stream Consumer — воркер обработки заказов
//
// Redis Streams — персистентная очередь сообщений с гарантией
// доставки at-least-once через Consumer Groups.
//
// Отличие от Pub/Sub:
//   - Pub/Sub: нет гарантий доставки, сообщения теряются если нет подписчика
//   - Streams: сообщения сохраняются, можно перечитать, есть ACK механизм
//
// Процесс:
//   XREADGROUP — читает новые сообщения (не обработанные другими консьюмерами)
//   XACK      — подтверждаем обработку (убирает из PEL — Pending Entries List)
//   Если воркер падает — сообщения остаются в PEL и можно перечитать через XPENDING
// ============================================================
import { getRedis, KEYS } from '../db/redis.js';

let isRunning = false;

/**
 * Запустить Redis Stream Consumer в фоне.
 * Читает заказы из стрима и обновляет ZSET лидерборд.
 */
export async function startStreamConsumer() {
  if (isRunning) return;
  isRunning = true;

  const redis = getRedis();

  // Создаём Consumer Group если не существует
  // MKSTREAM создаёт стрим если не существует
  // '$' означает читать только новые сообщения (с момента старта)
  try {
    await redis.xgroup('CREATE', KEYS.ORDERS_STREAM, KEYS.STREAM_GROUP, '$', 'MKSTREAM');
    console.log('[StreamConsumer] Consumer group создана');
  } catch (err) {
    if (!err.message.includes('BUSYGROUP')) {
      console.error('[StreamConsumer] Ошибка создания группы:', err.message);
    }
  }

  console.log('[StreamConsumer] Запущен, ожидание сообщений...');

  // Основной цикл обработки
  while (isRunning) {
    try {
      // XREADGROUP GROUP <group> <consumer> COUNT <n> BLOCK <ms> STREAMS <key> >
      // '>' — специальный ID: читать только новые (не обработанные этой группой) сообщения
      // BLOCK 2000 — блокирующее чтение с timeout 2 секунды
      const response = await redis.xreadgroup(
        'GROUP', KEYS.STREAM_GROUP,
        KEYS.STREAM_CONSUMER,
        'COUNT', 10,
        'BLOCK', 2000,
        'STREAMS', KEYS.ORDERS_STREAM,
        '>'   // читать только новые сообщения
      );

      if (!response) continue;  // timeout, нет новых сообщений

      for (const [streamKey, messages] of response) {
        for (const [messageId, fields] of messages) {
          try {
            // Парсим поля сообщения из чередующегося массива
            const data = {};
            for (let i = 0; i < fields.length; i += 2) {
              data[fields[i]] = fields[i + 1];
            }

            await processOrderMessage(redis, messageId, data);

            // Подтверждаем обработку — убираем из Pending Entries List
            // После ACK сообщение нельзя получить повторно через обычный XREADGROUP
            await redis.xack(KEYS.ORDERS_STREAM, KEYS.STREAM_GROUP, messageId);

          } catch (err) {
            console.error(`[StreamConsumer] Ошибка обработки ${messageId}:`, err.message);
            // Не делаем ACK — сообщение остаётся в PEL для повторной обработки
          }
        }
      }
    } catch (err) {
      if (err.message?.includes('NOGROUP')) {
        // Группа была удалена — пересоздаём
        try {
          await redis.xgroup('CREATE', KEYS.ORDERS_STREAM, KEYS.STREAM_GROUP, '$', 'MKSTREAM');
        } catch {}
      } else if (isRunning) {
        console.error('[StreamConsumer] Ошибка чтения:', err.message);
        await new Promise(r => setTimeout(r, 1000));
      }
    }
  }
}

/**
 * Обработка одного сообщения из Redis Stream.
 * Обновляет ZSET лидерборд при поступлении нового заказа.
 */
async function processOrderMessage(redis, messageId, data) {
  const { order_id, user_id, total } = data;

  if (!user_id || !total) return;

  // ZINCRBY — атомарно увеличиваем score пользователя в ZSET
  // Это O(log N) операция — очень быстро даже для миллионов пользователей
  const newScore = await redis.zincrby(
    KEYS.LEADERBOARD,
    parseFloat(total),
    `user:${user_id}`
  );

  console.log(
    `[StreamConsumer] Обработан заказ #${order_id} | ` +
    `user:${user_id} новый score: ${parseFloat(newScore).toFixed(2)}`
  );
}

/**
 * Остановить воркер (для graceful shutdown).
 */
export function stopStreamConsumer() {
  isRunning = false;
  console.log('[StreamConsumer] Остановлен');
}
