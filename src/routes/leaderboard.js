// ============================================================
// Leaderboard API — рейтинг пользователей через Redis ZSET
//
// Redis Sorted Set (ZSET) — структура данных, где каждый элемент
// имеет числовой score. ZSET автоматически поддерживает сортировку.
// Операции: O(log N) для вставки и O(log N + M) для диапазонных запросов.
//
// Паттерн: при создании заказа увеличиваем score пользователя
// (ZINCRBY), при чтении — берём топ-10 (ZREVRANGE WITHSCORES).
// ============================================================
import { getRedis, KEYS } from '../db/redis.js';
import { query } from '../db/postgres.js';

export default async function leaderboardRoutes(fastify) {

  /**
   * GET /api/leaderboard — топ-10 пользователей по тратам
   *
   * ZREVRANGEBYSCORE — выборка от большего к меньшему score.
   * WITHSCORES — включить числовой score в ответ.
   * LIMIT — ограничение результата.
   */
  fastify.get('/api/leaderboard', async () => {
    const redis = getRedis();

    // Получаем топ-10 из ZSET (от большего score к меньшему)
    const topEntries = await redis.zrevrange(
      KEYS.LEADERBOARD,
      0,    // начало диапазона (0 = первый)
      9,    // конец диапазона (9 = десятый)
      'WITHSCORES'
    );

    // ZREVRANGE возвращает чередующийся массив [member, score, member, score...]
    const leaderboard = [];
    for (let i = 0; i < topEntries.length; i += 2) {
      const member = topEntries[i];      // 'user:42'
      const score = topEntries[i + 1];  // '152340.50'
      const userId = parseInt(member.split(':')[1]);

      leaderboard.push({ rank: Math.floor(i / 2) + 1, member, user_id: userId, total_spend: parseFloat(score) });
    }

    // Обогащаем данные именами пользователей из PostgreSQL
    if (leaderboard.length > 0) {
      const ids = leaderboard.map(e => e.user_id);
      const { rows: users } = await query(
        `SELECT id, name, email FROM users WHERE id = ANY($1)`,
        [ids]
      );
      const userMap = Object.fromEntries(users.map(u => [u.id, u]));

      for (const entry of leaderboard) {
        const user = userMap[entry.user_id] || {};
        entry.name = user.name || `User #${entry.user_id}`;
        entry.email = user.email || '';
        entry.initials = (user.name || 'U?').split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
      }
    }

    // Статистика ZSET
    const totalInLeaderboard = await redis.zcard(KEYS.LEADERBOARD);

    return {
      source: 'redis_zset',
      key: KEYS.LEADERBOARD,
      command: 'ZREVRANGE ... 0 9 WITHSCORES',
      total_users_in_leaderboard: totalInLeaderboard,
      leaderboard,
    };
  });

  /**
   * GET /api/leaderboard/rank/:userId — ранг конкретного пользователя
   */
  fastify.get('/api/leaderboard/rank/:userId', async (request, reply) => {
    const { userId } = request.params;
    const redis = getRedis();

    // ZREVRANK — ранг от большего к меньшему (0-based)
    const rank = await redis.zrevrank(KEYS.LEADERBOARD, `user:${userId}`);
    const score = await redis.zscore(KEYS.LEADERBOARD, `user:${userId}`);

    if (rank === null) {
      return reply.code(404).send({ error: 'Пользователь не в лидерборде' });
    }

    return {
      source: 'redis_zset',
      user_id: parseInt(userId),
      rank: rank + 1,  // конвертируем из 0-based в 1-based
      total_spend: parseFloat(score),
    };
  });

  /**
   * POST /api/leaderboard/update — обновить score вручную (демо)
   * В production обновление происходит автоматически через Redis Stream
   */
  fastify.post('/api/leaderboard/update', {
    schema: {
      body: {
        type: 'object',
        required: ['user_id', 'amount'],
        properties: {
          user_id: { type: 'integer' },
          amount:  { type: 'number' },
        },
      },
    },
  }, async (request) => {
    const { user_id, amount } = request.body;
    const redis = getRedis();

    // ZINCRBY — атомарное увеличение score (thread-safe)
    const newScore = await redis.zincrby(KEYS.LEADERBOARD, amount, `user:${user_id}`);
    const rank = await redis.zrevrank(KEYS.LEADERBOARD, `user:${user_id}`);

    return {
      source: 'redis_zset',
      command: `ZINCRBY ${KEYS.LEADERBOARD} ${amount} user:${user_id}`,
      user_id,
      new_total_spend: parseFloat(newScore),
      new_rank: rank !== null ? rank + 1 : null,
    };
  });
}
