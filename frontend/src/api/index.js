import axios from 'axios'

// Axios инстанс с базовым URL
// В dev режиме Vite проксирует /api/* → localhost:3000
const api = axios.create({
  baseURL: '/api',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.response.use(
  res => res.data,
  err => {
    const message = err.response?.data?.error || err.message || 'Ошибка сети'
    return Promise.reject(new Error(message))
  }
)

export default {
  // Health
  health:            () => api.get('/health'),

  // Orders
  getOrders:         (params) => api.get('/orders', { params }),
  createOrder:       (data)   => api.post('/orders', data),
  getPartitions:     ()       => api.get('/partitions'),
  getStreamPending:  ()       => api.get('/streams/pending'),
  publishPubSub:     (data)   => api.post('/pubsub/publish', data),

  // Analytics (ClickHouse)
  getSalesByPeriod:  (params) => api.get('/analytics/sales', { params }),
  getTopProducts:    (params) => api.get('/analytics/top-products', { params }),
  getAnalyticsSummary: ()     => api.get('/analytics/summary'),
  getUserActivity:   ()       => api.get('/analytics/activity'),

  // Leaderboard (Redis ZSET)
  getLeaderboard:    ()       => api.get('/leaderboard'),
  getUserRank:       (id)     => api.get(`/leaderboard/rank/${id}`),

  // Geo (Redis GEO)
  getNearbyStores:   (params) => api.get('/nearby', { params }),
  getStores:         ()       => api.get('/stores'),
}
