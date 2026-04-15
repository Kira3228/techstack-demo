// ============================================================
// Kafka клиент — KafkaJS для подключения к Apache Kafka
// Kafka используется как шина событий для CDC (Change Data Capture):
// Debezium читает WAL из PostgreSQL → публикует в Kafka топик
// Наш воркер читает из Kafka → вставляет в ClickHouse
// ============================================================
import { Kafka, logLevel } from 'kafkajs';
import 'dotenv/config';

let kafkaInstance = null;
let adminClient = null;

/**
 * Singleton Kafka клиент.
 */
export function getKafka() {
  if (!kafkaInstance) {
    const brokers = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',');
    kafkaInstance = new Kafka({
      clientId: 'techstack-demo',
      brokers,
      logLevel: logLevel.WARN,
      retry: {
        initialRetryTime: 300,
        retries: 10,
      },
    });
  }
  return kafkaInstance;
}

/**
 * Kafka Admin API — управление топиками.
 */
export async function getAdmin() {
  if (!adminClient) {
    adminClient = getKafka().admin();
    await adminClient.connect();
  }
  return adminClient;
}

/**
 * Проверка доступности Kafka через Admin API.
 */
export async function checkKafka() {
  try {
    const admin = getKafka().admin();
    await admin.connect();
    const topics = await admin.listTopics();
    await admin.disconnect();
    return {
      ok: true,
      topics_count: topics.length,
      topics: topics.filter(t => !t.startsWith('_')).slice(0, 10),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * Имена Kafka топиков.
 * Debezium создаёт топики по схеме: <server>.<schema>.<table>
 */
export const TOPICS = {
  // Топик куда Debezium публикует изменения таблицы orders
  ORDERS_CDC: 'postgres.public.orders',
};

export default getKafka;
