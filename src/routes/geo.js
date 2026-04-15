// ============================================================
// Geo API — поиск ближайших магазинов через Redis GEO
//
// Redis GEO — встроенная поддержка геопространственных запросов.
// Под капотом использует Sorted Set с geohash в качестве score.
// GEODIST — расстояние между двумя точками
// GEOSEARCH — поиск точек в радиусе от заданных координат
// Точность: ~0.6% погрешности (приемлема для коммерческих приложений)
// ============================================================
import { getRedis, KEYS } from '../db/redis.js';
import { query } from '../db/postgres.js';

export default async function geoRoutes(fastify) {

  /**
   * GET /api/nearby?lat=55.75&lon=37.62&r=500
   *
   * Ближайшие магазины в радиусе r километров от точки (lat, lon).
   * GEOSEARCH — команда Redis 6.2+ (заменяет GEORADIUS)
   */
  fastify.get('/api/nearby', async (request, reply) => {
    const {
      lat = 55.7558,   // По умолчанию — Москва
      lon = 37.6173,
      r = 1000,        // Радиус в км
      unit = 'km',
      limit = 10,
    } = request.query;

    const redis = getRedis();

    // GEOSEARCH FROM <key> FROMMEMBER|FROMLONLAT <lon> <lat> BYRADIUS <r> <unit>
    // Возвращает элементы в пределах радиуса, отсортированные по расстоянию
    const results = await redis.call(
      'GEOSEARCH',
      KEYS.STORES_GEO,
      'FROMLONLAT', lon, lat,     // исходная точка поиска
      'BYRADIUS', r, unit,         // радиус поиска
      'ASC',                        // ближайшие первыми
      'LIMIT', limit,
      'WITHCOORD',                  // включить координаты в ответ
      'WITHDIST'                    // включить расстояние в ответ
    );

    // Парсим результат: [[name, dist, [lon, lat]], ...]
    const stores = (results || []).map(item => {
      const [member, dist, [storeLon, storeLat]] = item;
      // Парсим имя вида 'store:1:Pulse Store Москва'
      const parts = member.split(':');
      const storeId = parseInt(parts[1]);
      const storeName = parts.slice(2).join(':');

      return {
        id: storeId,
        name: storeName,
        distance_km: parseFloat(dist).toFixed(2),
        coordinates: {
          lat: parseFloat(storeLat),
          lon: parseFloat(storeLon),
        },
      };
    });

    // Дополняем данными из PostgreSQL (город и т.д.)
    if (stores.length > 0) {
      const ids = stores.map(s => s.id).filter(Boolean);
      if (ids.length > 0) {
        const { rows: dbStores } = await query(
          'SELECT id, name, city, lat, lon FROM stores WHERE id = ANY($1)',
          [ids]
        );
        const storeMap = Object.fromEntries(dbStores.map(s => [s.id, s]));
        for (const store of stores) {
          const db = storeMap[store.id];
          if (db) store.city = db.city;
        }
      }
    }

    return {
      source: 'redis_geo',
      key: KEYS.STORES_GEO,
      command: `GEOSEARCH ${KEYS.STORES_GEO} FROMLONLAT ${lon} ${lat} BYRADIUS ${r} ${unit} ASC`,
      search_point: { lat: parseFloat(lat), lon: parseFloat(lon) },
      radius_km: parseFloat(r),
      stores_found: stores.length,
      stores,
    };
  });

  /**
   * GET /api/stores — все магазины из PostgreSQL и Redis GEO
   */
  fastify.get('/api/stores', async () => {
    const redis = getRedis();
    const { rows: stores } = await query('SELECT * FROM stores ORDER BY id');

    // Получаем позиции из GEO индекса для верификации
    const geoPositions = await Promise.all(
      stores.map(s =>
        redis.call('GEOPOS', KEYS.STORES_GEO, `store:${s.id}:${s.name}`)
          .catch(() => [[null, null]])
      )
    );

    return {
      source: 'postgresql + redis_geo',
      stores: stores.map((s, i) => ({
        ...s,
        in_geo_index: geoPositions[i]?.[0]?.[0] !== null,
      })),
    };
  });

  /**
   * POST /api/stores/:id/distance — расстояние до конкретного магазина
   */
  fastify.post('/api/stores/:id/distance', {
    schema: {
      body: {
        type: 'object',
        required: ['lat', 'lon'],
        properties: {
          lat: { type: 'number' },
          lon: { type: 'number' },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params;
    const { lat, lon } = request.body;

    const { rows: [store] } = await query('SELECT * FROM stores WHERE id = $1', [id]);
    if (!store) return reply.code(404).send({ error: 'Магазин не найден' });

    const redis = getRedis();

    // Добавляем временную точку и считаем расстояние через GEODIST
    const tempKey = `tmp:geo:${Date.now()}`;
    await redis.geoadd(tempKey, lon, lat, 'user_location');
    await redis.geoadd(tempKey, store.lon, store.lat, 'store');
    await redis.expire(tempKey, 10);

    const dist = await redis.geodist(tempKey, 'user_location', 'store', 'km');

    return {
      source: 'redis_geo',
      store: { id: store.id, name: store.name, city: store.city },
      user_location: { lat, lon },
      distance_km: dist ? parseFloat(dist).toFixed(2) : null,
    };
  });
}
