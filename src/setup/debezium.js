// ============================================================
// Debezium Setup — автоматическая настройка CDC коннектора
// Debezium читает PostgreSQL Write-Ahead Log (WAL) и публикует
// каждое изменение (INSERT/UPDATE/DELETE) в Kafka топик.
// Это называется Change Data Capture (CDC) паттерн.
//
// Конфигурация происходит через REST API Kafka Connect:
// POST /connectors — создать коннектор
// GET  /connectors — список существующих
// ============================================================
import 'dotenv/config';

const DEBEZIUM_URL = process.env.DEBEZIUM_URL || 'http://localhost:8083';
const CONNECTOR_NAME = 'postgres-orders-connector';

/**
 * Конфигурация Debezium PostgreSQL коннектора.
 * plugin.name=pgoutput — встроенный в PostgreSQL 10+ декодер WAL
 * slot.name — логический слот репликации (создаётся автоматически)
 * table.include.list — только таблица orders (не все таблицы)
 */
const CONNECTOR_CONFIG = {
  name: CONNECTOR_NAME,
  config: {
    'connector.class': 'io.debezium.connector.postgresql.PostgresConnector',
    'database.hostname': process.env.POSTGRES_HOST || (process.env.NODE_ENV === 'production' ? 'postgres' : 'localhost'),
    'database.port': '5432',
    'database.user': 'admin',
    'database.password': 'secret',
    'database.dbname': 'shop',
    'topic.prefix': 'postgres',

    // Только таблица заказов — не засоряем Kafka лишними топиками
    'table.include.list': 'public.orders',

    // pgoutput — родной декодер PostgreSQL (не нужно устанавливать плагины)
    'plugin.name': 'pgoutput',
    'slot.name': 'debezium_slot',
    'publication.name': 'debezium_pub',
    'publication.autocreate.mode': 'filtered',

    // Формат ключа и значения — JSON (легко читать в Kafka Consumer)
    'key.converter': 'org.apache.kafka.connect.json.JsonConverter',
    'value.converter': 'org.apache.kafka.connect.json.JsonConverter',
    'key.converter.schemas.enable': 'true',
    'value.converter.schemas.enable': 'true',

    // Включаем поле timestamp для каждого события
    'transforms': 'unwrap',
    'transforms.unwrap.type': 'io.debezium.transforms.ExtractNewRecordState',
    'transforms.unwrap.add.fields': 'op,ts_ms',
    'transforms.unwrap.delete.handling.mode': 'rewrite',
  },
};

/**
 * Ждать доступности Debezium REST API с экспоненциальным backoff.
 * Debezium стартует медленно — нужно подождать готовности.
 */
async function waitForDebezium(maxAttempts = 20) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(`${DEBEZIUM_URL}/connectors`);
      if (res.ok) {
        console.log('[Debezium] REST API доступен');
        return true;
      }
    } catch {
      // Сервис ещё не поднялся
    }
    const delay = Math.min(attempt * 1000, 10000);
    console.log(`[Debezium] Ожидание... попытка ${attempt}/${maxAttempts} (следующая через ${delay}ms)`);
    await new Promise(r => setTimeout(r, delay));
  }
  return false;
}

/**
 * Проверить и создать Debezium коннектор если не существует.
 */
export async function setupDebeziumConnector() {
  const available = await waitForDebezium();
  if (!available) {
    console.warn('[Debezium] REST API недоступен — CDC не будет работать');
    return false;
  }

  try {
    // Проверяем существующие коннекторы
    const listRes = await fetch(`${DEBEZIUM_URL}/connectors`);
    const existingConnectors = await listRes.json();

    if (existingConnectors.includes(CONNECTOR_NAME)) {
      console.log(`[Debezium] Коннектор "${CONNECTOR_NAME}" уже существует`);

      // Проверяем его статус
      const statusRes = await fetch(`${DEBEZIUM_URL}/connectors/${CONNECTOR_NAME}/status`);
      const status = await statusRes.json();
      console.log(`[Debezium] Статус: ${status.connector?.state}`);
      return true;
    }

    // Создаём новый коннектор
    console.log(`[Debezium] Создание коннектора "${CONNECTOR_NAME}"...`);
    const createRes = await fetch(`${DEBEZIUM_URL}/connectors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(CONNECTOR_CONFIG),
    });

    if (createRes.ok) {
      const connector = await createRes.json();
      console.log(`[Debezium] Коннектор создан успешно: ${connector.name}`);
      return true;
    } else {
      const error = await createRes.text();
      console.error(`[Debezium] Ошибка создания: ${error}`);
      return false;
    }
  } catch (err) {
    console.error('[Debezium] Ошибка настройки:', err.message);
    return false;
  }
}

/**
 * Получить статус коннектора для health check.
 */
export async function getConnectorStatus() {
  try {
    const res = await fetch(`${DEBEZIUM_URL}/connectors/${CONNECTOR_NAME}/status`);
    if (!res.ok) return { ok: false, state: 'NOT_FOUND' };
    const data = await res.json();
    return {
      ok: data.connector?.state === 'RUNNING',
      state: data.connector?.state,
      tasks: data.tasks?.map(t => ({ id: t.id, state: t.state })),
    };
  } catch {
    return { ok: false, state: 'UNAVAILABLE' };
  }
}
