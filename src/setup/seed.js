// ============================================================
// Seed script — наполнение БД тестовыми данными
// Генерирует реалистичные данные с помощью @faker-js/faker:
//   - 500 пользователей с геокоординатами
//   - 20 магазинов по России и СНГ
//   - 100 продуктов (hash-партиционированных)
//   - 10 000 заказов (range-партиционированных по дате)
// Также инициализирует Redis структуры и ClickHouse
// ============================================================
import { faker } from '@faker-js/faker/locale/ru';
import pg from 'pg';
import Redis from 'ioredis';
import { createClient } from '@clickhouse/client';
import { KEYS } from '../db/redis.js';
import { initClickHouse } from '../db/clickhouse.js';
import 'dotenv/config';

const { Pool } = pg;

const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const redis = new Redis(process.env.REDIS_URL);
const ch = createClient({
  host: process.env.CLICKHOUSE_URL,
  database: 'analytics',
  username: 'default',
  password: '',
});

// ──────────────────────────────────────────────────────────────
// МАГАЗИНЫ — города России и СНГ с реальными координатами
// ──────────────────────────────────────────────────────────────
const STORES = [
  { name: 'Pulse Store Москва',          city: 'Москва',       lat: 55.7558, lon: 37.6173 },
  { name: 'Pulse Store Санкт-Петербург', city: 'Санкт-Петербург', lat: 59.9311, lon: 30.3609 },
  { name: 'Pulse Store Новосибирск',     city: 'Новосибирск',  lat: 54.9885, lon: 82.9207 },
  { name: 'Pulse Store Екатеринбург',    city: 'Екатеринбург', lat: 56.8389, lon: 60.6057 },
  { name: 'Pulse Store Казань',          city: 'Казань',       lat: 55.7887, lon: 49.1221 },
  { name: 'Pulse Store Нижний Новгород', city: 'Нижний Новгород', lat: 56.2965, lon: 43.9361 },
  { name: 'Pulse Store Челябинск',       city: 'Челябинск',    lat: 55.1644, lon: 61.4368 },
  { name: 'Pulse Store Омск',            city: 'Омск',         lat: 54.9885, lon: 73.3242 },
  { name: 'Pulse Store Самара',          city: 'Самара',       lat: 53.2001, lon: 50.1500 },
  { name: 'Pulse Store Ростов-на-Дону',  city: 'Ростов-на-Дону', lat: 47.2357, lon: 39.7015 },
  { name: 'Pulse Store Уфа',             city: 'Уфа',          lat: 54.7388, lon: 55.9721 },
  { name: 'Pulse Store Красноярск',      city: 'Красноярск',   lat: 56.0184, lon: 92.8672 },
  { name: 'Pulse Store Воронеж',         city: 'Воронеж',      lat: 51.6720, lon: 39.1843 },
  { name: 'Pulse Store Пермь',           city: 'Пермь',        lat: 58.0105, lon: 56.2502 },
  { name: 'Pulse Store Волгоград',       city: 'Волгоград',    lat: 48.7080, lon: 44.5133 },
  { name: 'Pulse Store Краснодар',       city: 'Краснодар',    lat: 45.0355, lon: 38.9753 },
  { name: 'Pulse Store Тюмень',          city: 'Тюмень',       lat: 57.1522, lon: 65.5272 },
  { name: 'Pulse Store Алматы',          city: 'Алматы',       lat: 43.2220, lon: 76.8512 },
  { name: 'Pulse Store Минск',           city: 'Минск',        lat: 53.9045, lon: 27.5615 },
  { name: 'Pulse Store Ташкент',         city: 'Ташкент',      lat: 41.2995, lon: 69.2401 },
];

// ──────────────────────────────────────────────────────────────
// КАТЕГОРИИ И ПРОДУКТЫ
// ──────────────────────────────────────────────────────────────
const CATEGORIES = ['Электроника', 'Одежда', 'Книги', 'Спорт', 'Дом и сад', 'Косметика', 'Игрушки', 'Автозапчасти'];

async function seedStores(client) {
  console.log('📍 Заполнение магазинов...');
  await client.query('TRUNCATE stores RESTART IDENTITY CASCADE');

  for (const store of STORES) {
    await client.query(
      'INSERT INTO stores (name, city, lat, lon) VALUES ($1, $2, $3, $4)',
      [store.name, store.city, store.lat, store.lon]
    );
  }
  console.log(`  ✓ ${STORES.length} магазинов добавлено`);
}

async function seedUsers(client, count = 500) {
  console.log(`👥 Заполнение пользователей (${count})...`);
  await client.query('TRUNCATE users RESTART IDENTITY CASCADE');

  const batch = [];
  for (let i = 0; i < count; i++) {
    batch.push([
      faker.person.fullName(),
      faker.internet.email(),
      // Случайные координаты в пределах России (приближённо)
      parseFloat((Math.random() * 30 + 45).toFixed(6)),  // lat 45-75
      parseFloat((Math.random() * 100 + 37).toFixed(6)), // lon 37-137
    ]);
  }

  for (const user of batch) {
    await client.query(
      'INSERT INTO users (name, email, lat, lon) VALUES ($1, $2, $3, $4)',
      user
    );
  }
  console.log(`  ✓ ${count} пользователей добавлено`);
  return count;
}

async function seedProducts(client, count = 100) {
  console.log(`📦 Заполнение продуктов (${count}) с hash-партиционированием...`);
  await client.query('DELETE FROM products');

  const products = [];
  for (let i = 1; i <= count; i++) {
    const category = CATEGORIES[Math.floor(Math.random() * CATEGORIES.length)];
    const price = parseFloat((Math.random() * 9900 + 100).toFixed(2));
    products.push({ id: i, name: faker.commerce.productName(), category, price });
    await client.query(
      'INSERT INTO products (id, name, category, price) VALUES ($1, $2, $3, $4)',
      [i, products[i - 1].name, category, price]
    );
  }
  console.log(`  ✓ ${count} продуктов добавлено (распределены по 4 hash-секциям)`);
  return products;
}

async function seedOrders(client, userCount, products, orderCount = 10000) {
  console.log(`🛒 Заполнение заказов (${orderCount}) с range-партиционированием...`);
  await client.query('DELETE FROM orders');

  // Распределяем заказы по 2024-2025 годам
  const startDate = new Date('2024-01-01');
  const endDate = new Date('2025-12-31');
  const timeRange = endDate - startDate;

  const statuses = ['completed', 'completed', 'completed', 'pending', 'cancelled'];
  const BATCH_SIZE = 500;

  let inserted = 0;
  for (let batch = 0; batch < orderCount; batch += BATCH_SIZE) {
    const values = [];
    const placeholders = [];
    let paramIdx = 1;

    const batchSize = Math.min(BATCH_SIZE, orderCount - batch);
    for (let i = 0; i < batchSize; i++) {
      const userId = Math.floor(Math.random() * userCount) + 1;
      const product = products[Math.floor(Math.random() * products.length)];
      const quantity = Math.floor(Math.random() * 5) + 1;
      const total = parseFloat((product.price * quantity).toFixed(2));
      const status = statuses[Math.floor(Math.random() * statuses.length)];
      const createdAt = new Date(startDate.getTime() + Math.random() * timeRange);

      values.push(userId, product.id, quantity, total, status, createdAt.toISOString());
      placeholders.push(`($${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++})`);
    }

    await client.query(
      `INSERT INTO orders (user_id, product_id, quantity, total, status, created_at) VALUES ${placeholders.join(',')}`,
      values
    );
    inserted += batchSize;
    process.stdout.write(`\r  Вставлено ${inserted}/${orderCount} заказов...`);
  }
  console.log(`\n  ✓ ${orderCount} заказов добавлено`);
}

async function seedRedis(pgClient) {
  console.log('⚡ Заполнение Redis структур...');

  // Очищаем существующие ключи
  await redis.del(KEYS.LEADERBOARD, KEYS.STORES_GEO);

  // 1. ZSET Leaderboard — суммарные траты пользователей
  const { rows: spendRows } = await pgClient.query(`
    SELECT user_id, SUM(total) as total_spend
    FROM orders WHERE status = 'completed'
    GROUP BY user_id
    ORDER BY total_spend DESC
    LIMIT 100
  `);

  const zsetArgs = [];
  for (const row of spendRows) {
    zsetArgs.push(parseFloat(row.total_spend), `user:${row.user_id}`);
  }
  if (zsetArgs.length > 0) {
    await redis.zadd(KEYS.LEADERBOARD, ...zsetArgs);
  }
  console.log(`  ✓ ZSET leaderboard: ${spendRows.length} пользователей`);

  // 2. GEO — координаты магазинов
  const { rows: storeRows } = await pgClient.query('SELECT id, name, lat, lon FROM stores');
  const geoArgs = [];
  for (const store of storeRows) {
    geoArgs.push(store.lon, store.lat, `store:${store.id}:${store.name}`);
  }
  if (geoArgs.length > 0) {
    await redis.geoadd(KEYS.STORES_GEO, ...geoArgs);
  }
  console.log(`  ✓ GEO: ${storeRows.length} магазинов добавлено`);

  // 3. Создаём Consumer Group для Stream (если не существует)
  try {
    await redis.xgroup('CREATE', KEYS.ORDERS_STREAM, KEYS.STREAM_GROUP, '0', 'MKSTREAM');
    console.log(`  ✓ Redis Stream consumer group создана`);
  } catch (err) {
    if (err.message.includes('BUSYGROUP')) {
      console.log(`  ℹ Redis Stream consumer group уже существует`);
    } else {
      console.warn(`  ⚠ Stream group: ${err.message}`);
    }
  }
}

async function seedClickHouse(pgClient) {
  console.log('📊 Заполнение ClickHouse...');

  await initClickHouse();

  // Очищаем и вставляем данные из PostgreSQL в ClickHouse
  await ch.exec({ query: 'TRUNCATE TABLE IF EXISTS analytics.orders_analytics' });

  const { rows: orders } = await pgClient.query(
    'SELECT id, user_id, product_id, quantity, total, status, created_at FROM orders LIMIT 10000'
  );

  if (orders.length > 0) {
    // Вставляем пакетами по 1000
    const batchSize = 1000;
    for (let i = 0; i < orders.length; i += batchSize) {
      const batch = orders.slice(i, i + batchSize);
      await ch.insert({
        table: 'analytics.orders_analytics',
        values: batch.map(o => ({
          order_id: Number(o.id),
          user_id: Number(o.user_id),
          product_id: Number(o.product_id),
          quantity: Number(o.quantity),
          total: parseFloat(o.total),
          status: o.status,
          created_at: new Date(o.created_at).toISOString().replace('T', ' ').substring(0, 19),
        })),
        format: 'JSONEachRow',
      });
    }
    console.log(`  ✓ ${orders.length} заказов загружено в ClickHouse`);
  }

  // Продукты-измерение
  const { rows: products } = await pgClient.query('SELECT id, name, category, price FROM products');
  if (products.length > 0) {
    await ch.insert({
      table: 'analytics.products_dim',
      values: products.map(p => ({
        product_id: Number(p.id),
        name: p.name,
        category: p.category,
        price: parseFloat(p.price),
      })),
      format: 'JSONEachRow',
    });
    console.log(`  ✓ ${products.length} продуктов загружено в ClickHouse`);
  }
}

async function main() {
  console.log('\n🚀 Запуск seed скрипта...\n');
  const client = await pool.connect();

  try {
    await seedStores(client);
    const userCount = await seedUsers(client, 500);
    const products = await seedProducts(client, 100);
    await seedOrders(client, userCount, products, 10000);
    await seedRedis(client);
    await seedClickHouse(client);

    console.log('\n✅ Seed завершён успешно!\n');
    console.log('Запустите: npm start');
  } catch (err) {
    console.error('\n❌ Ошибка seed:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
    await redis.quit();
    await ch.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
