# PULSE — Tech Stack Demo

Full-stack demo showcasing **PostgreSQL** declarative partitioning, **Redis** (Streams / Pub-Sub / ZSET / Geo), **Kafka + Debezium** CDC pipeline, and **ClickHouse** OLAP analytics — all wired together in a single e-commerce analytics dashboard.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| API   | Node.js 20 + Fastify 4 |
| OLTP  | PostgreSQL 16 (Range + Hash partitioning) |
| Cache / Queue | Redis 7 (Streams, Pub/Sub, ZSET, GEO) |
| CDC   | Debezium 2.5 + Apache Kafka |
| OLAP  | ClickHouse 23 (MergeTree) |
| Frontend | Vue 3 + Vite + Pinia + Chart.js |

## Quick Start

### 1. Start all services

```bash
docker compose up -d
```

Wait ~30 seconds for Kafka and ClickHouse to fully initialize. You can check status:

```bash
docker compose ps
docker compose logs -f app
```

### 2. Install backend dependencies

```bash
npm install
```

### 3. Seed the database

```bash
npm run seed
```

This will insert:
- 500 users with lat/lon coordinates
- 20 stores (Russia + CIS cities)
- 100 products (hash-partitioned across 4 buckets)
- 10,000 orders (range-partitioned across 9 quarterly partitions)
- Redis ZSET leaderboard + GEO store index
- ClickHouse analytics table

### 4. Start the API server

```bash
npm start
```

### 5. Open the dashboard

```
http://localhost:3000
```

---

## Development (with Vite HMR)

```bash
# Terminal 1 — Fastify API
npm start

# Terminal 2 — Vite dev server (port 5173)
npm run dev:frontend
```

Then open `http://localhost:5173`.

---

## API Endpoints

| Method | Path | Description | Source |
|--------|------|-------------|--------|
| GET | `/api/health` | Status of all 6 services | All |
| POST | `/api/orders` | Create order → Postgres + Redis Stream | PG + Redis |
| GET | `/api/orders?from=&to=` | List with partition pruning + EXPLAIN | PG |
| GET | `/api/leaderboard` | Top-10 users by spend | Redis ZSET |
| GET | `/api/nearby?lat=&lon=&r=` | Nearest stores by radius | Redis GEO |
| GET | `/api/analytics/sales?period=day` | Sales time series | ClickHouse |
| GET | `/api/analytics/top-products` | Top products by revenue | ClickHouse |
| GET | `/api/analytics/summary` | KPI summary | ClickHouse |
| POST | `/api/pubsub/publish` | Publish to Redis channel | Redis Pub/Sub |
| GET | `/api/streams/pending` | Redis Stream inspection | Redis Streams |
| GET | `/api/partitions` | Partition sizes & row counts | PG system catalog |

---

## PostgreSQL Partitioning

### Range Partitioning — `orders` table

```sql
CREATE TABLE orders (...) PARTITION BY RANGE (created_at);

CREATE TABLE orders_2024_q1 PARTITION OF orders
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
-- ... 9 quarterly partitions total
```

**Partition pruning** in action — query `WHERE created_at >= '2024-07-01' AND created_at <= '2024-09-30'` scans only `orders_2024_q3` instead of all 9 partitions. EXPLAIN plan is included in the API response.

### Hash Partitioning — `products` table

```sql
CREATE TABLE products (...) PARTITION BY HASH (id);

CREATE TABLE products_0 PARTITION OF products
  FOR VALUES WITH (MODULUS 4, REMAINDER 0);
-- products_0, products_1, products_2, products_3
```

---

## Redis Data Structures

| Structure | Key | Usage |
|-----------|-----|-------|
| **Stream** | `orders:stream` | New orders queue, at-least-once delivery via Consumer Groups |
| **ZSET**   | `leaderboard:spend` | User spend ranking, `ZINCRBY` on each order |
| **GEO**    | `stores:geo` | Store coordinates, `GEOSEARCH` by radius |
| **Pub/Sub** | `notifications` | Real-time notifications channel |

---

## Kafka / Debezium CDC

```
PostgreSQL WAL
    ↓ (wal_level=logical)
Debezium Connect (pgoutput plugin)
    ↓ publication: debezium_pub
Kafka topic: postgres.public.orders
    ↓
ClickHouse Sync Worker
    ↓ batch insert
analytics.orders_analytics
```

The Debezium connector is auto-configured on app startup via the REST API (`POST /connectors`).

---

## ClickHouse Schema

```sql
CREATE TABLE analytics.orders_analytics (
  order_id   UInt64,
  user_id    UInt32,
  product_id UInt32,
  quantity   UInt16,
  total      Float64,
  status     String,
  created_at DateTime
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(created_at)
ORDER BY (created_at, order_id);
```

Analytical queries use `GROUP BY toStartOfDay/Week/Month(created_at)` for time-series aggregations — up to 100× faster than PostgreSQL on large datasets.

---

## Project Structure

```
techstack-demo/
├── docker-compose.yml       # All services
├── Dockerfile               # App container
├── package.json
├── .env                     # Connection strings
├── src/
│   ├── index.js             # Fastify entry point
│   ├── db/
│   │   ├── postgres.js      # pg Pool
│   │   ├── redis.js         # ioredis + key constants
│   │   ├── clickhouse.js    # @clickhouse/client
│   │   └── kafka.js         # KafkaJS
│   ├── routes/
│   │   ├── orders.js        # POST/GET orders, stream, pubsub
│   │   ├── analytics.js     # ClickHouse OLAP
│   │   ├── leaderboard.js   # Redis ZSET
│   │   ├── geo.js           # Redis GEO
│   │   └── health.js        # Service health check
│   ├── workers/
│   │   ├── streamConsumer.js  # Redis Stream → ZSET leaderboard
│   │   └── clickhouseSync.js  # Kafka CDC → ClickHouse
│   └── setup/
│       ├── debezium.js      # Auto-configure connector
│       └── seed.js          # Generate test data
├── sql/
│   └── 01_schema.sql        # PG schema + partitions
└── frontend/
    ├── vite.config.js
    └── src/
        ├── views/           # Dashboard, Orders, Leaderboard, Analytics, Explorer
        ├── components/      # KpiCard, charts, StatusDot, SourceBadge
        ├── stores/          # Pinia: health, orders, analytics
        └── api/index.js     # Axios client
```

---

## Troubleshooting

**Debezium connector not connecting?**
```bash
# Check WAL level
docker exec td_postgres psql -U admin -d shop -c "SHOW wal_level;"
# Should show: logical

# Check connector status
curl http://localhost:8083/connectors/postgres-orders-connector/status
```

**ClickHouse empty?**
```bash
# Re-run seed
npm run seed

# Or query directly
docker exec td_clickhouse clickhouse-client --query \
  "SELECT count() FROM analytics.orders_analytics"
```

**Kafka topics not created?**
```bash
docker exec td_kafka kafka-topics --bootstrap-server localhost:9092 --list
```
