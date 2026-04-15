// ============================================================
// Fastify Application Entry Point
// Инициализация приложения в правильном порядке:
//   1. Подключение к базам данных (с retry)
//   2. Инициализация ClickHouse схемы
//   3. Регистрация маршрутов
//   4. Запуск фоновых воркеров
//   5. Настройка Debezium коннектора
//   6. Запуск HTTP сервера
// ============================================================
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCors from '@fastify/cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';
import 'dotenv/config';

import { getPool, checkPostgres, ensureOrderPartitions } from './db/postgres.js';
import { getRedis, checkRedis } from './db/redis.js';
import { initClickHouse } from './db/clickhouse.js';

import healthRoutes from './routes/health.js';
import ordersRoutes from './routes/orders.js';
import analyticsRoutes from './routes/analytics.js';
import leaderboardRoutes from './routes/leaderboard.js';
import geoRoutes from './routes/geo.js';

import { startStreamConsumer } from './workers/streamConsumer.js';
import { startClickHouseSync } from './workers/clickhouseSync.js';
import { setupDebeziumConnector } from './setup/debezium.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ──────────────────────────────────────────────────────────────
// СОЗДАНИЕ FASTIFY ПРИЛОЖЕНИЯ
// ──────────────────────────────────────────────────────────────
const fastify = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || 'info',
  },
});

// CORS — разрешаем все источники для демо (в production ограничить!)
await fastify.register(fastifyCors, { origin: true });

// ──────────────────────────────────────────────────────────────
// СТАТИЧЕСКИЕ ФАЙЛЫ ФРОНТЕНДА
// В production Vite сборка находится в frontend/dist
// ──────────────────────────────────────────────────────────────
const distPath = join(__dirname, '..', 'frontend', 'dist');
if (existsSync(distPath)) {
  await fastify.register(fastifyStatic, {
    root: distPath,
    prefix: '/',
  });

  // SPA fallback — все несуществующие пути отдают index.html
  fastify.setNotFoundHandler((request, reply) => {
    if (!request.url.startsWith('/api')) {
      reply.sendFile('index.html');
    } else {
      reply.code(404).send({ error: 'API endpoint not found' });
    }
  });
}

// ──────────────────────────────────────────────────────────────
// РЕГИСТРАЦИЯ API МАРШРУТОВ
// ──────────────────────────────────────────────────────────────
await fastify.register(healthRoutes);
await fastify.register(ordersRoutes);
await fastify.register(analyticsRoutes);
await fastify.register(leaderboardRoutes);
await fastify.register(geoRoutes);

// ──────────────────────────────────────────────────────────────
// ВСПОМОГАТЕЛЬНАЯ ФУНКЦИЯ: ожидание готовности сервиса
// Экспоненциальный backoff: 1s, 2s, 4s, ... до 30s
// ──────────────────────────────────────────────────────────────
async function waitForService(name, checkFn, maxAttempts = 20) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await checkFn();
      console.log(`✓ ${name} готов`);
      return true;
    } catch (err) {
      const delay = Math.min(1000 * Math.pow(1.5, attempt - 1), 30000);
      console.log(`⏳ ${name} не готов (попытка ${attempt}/${maxAttempts}): ${err.message}`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  console.warn(`⚠ ${name} недоступен — продолжаем без него`);
  return false;
}

// ──────────────────────────────────────────────────────────────
// ЗАПУСК ПРИЛОЖЕНИЯ
// ──────────────────────────────────────────────────────────────
async function start() {
  console.log('\n🚀 Запуск techstack-demo...\n');

  // Ожидаем критичные сервисы (PostgreSQL и Redis)
  await waitForService('PostgreSQL', checkPostgres, 20);
  await ensureOrderPartitions();
  await waitForService('Redis', checkRedis, 10);

  // ClickHouse не критичен — приложение работает без него
  try {
    await initClickHouse();
    console.log('✓ ClickHouse схема инициализирована');
  } catch (err) {
    console.warn('⚠ ClickHouse недоступен:', err.message);
  }

  // Запускаем Redis Stream Consumer в фоне (не блокирует запуск)
  console.log('▶ Запуск Redis Stream Consumer...');
  startStreamConsumer().catch(err => {
    console.error('[StreamConsumer] Фатальная ошибка:', err.message);
  });

  // Запускаем ClickHouse Sync Worker (Kafka → ClickHouse)
  console.log('▶ Запуск ClickHouse Sync Worker...');
  startClickHouseSync().catch(err => {
    console.warn('[ClickHouseSync] Воркер не запущен:', err.message);
  });

  // Настраиваем Debezium коннектор асинхронно (долгая операция)
  console.log('▶ Настройка Debezium CDC коннектора...');
  setupDebeziumConnector().catch(err => {
    console.warn('[Debezium] Коннектор не настроен:', err.message);
  });

  // Запускаем HTTP сервер
  const port = parseInt(process.env.PORT || '3000');
  const host = '0.0.0.0';

  await fastify.listen({ port, host });
  console.log(`\n✅ Сервер запущен: http://localhost:${port}`);
  console.log(`   API health:    http://localhost:${port}/api/health`);
  console.log(`   Frontend:      http://localhost:${port}\n`);
}

// ──────────────────────────────────────────────────────────────
// GRACEFUL SHUTDOWN
// ──────────────────────────────────────────────────────────────
const shutdown = async (signal) => {
  console.log(`\n🛑 Получен сигнал ${signal}, завершение...`);
  try {
    await fastify.close();
    await getPool().end();
    console.log('✓ Завершено корректно');
  } catch (err) {
    console.error('Ошибка при завершении:', err);
  }
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start().catch(err => {
  console.error('Ошибка запуска:', err);
  process.exit(1);
});
