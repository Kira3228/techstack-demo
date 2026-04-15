import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  { path: '/',           redirect: '/dashboard' },
  { path: '/dashboard',  component: () => import('../views/Dashboard.vue'),   meta: { title: 'Dashboard' } },
  { path: '/orders',     component: () => import('../views/Orders.vue'),       meta: { title: 'Orders' } },
  { path: '/leaderboard',component: () => import('../views/Leaderboard.vue'), meta: { title: 'Leaderboard' } },
  { path: '/analytics',  component: () => import('../views/Analytics.vue'),   meta: { title: 'Analytics' } },
  { path: '/explorer',   component: () => import('../views/Explorer.vue'),     meta: { title: 'Explorer' } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.afterEach((to) => {
  document.title = `${to.meta.title || 'Pulse'} — Pulse`
})

export default router
