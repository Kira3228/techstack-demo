<template>
  <div class="layout">
    <Sidebar />
    <div class="main-area">
      <TopBar />
      <div class="page-content">
        <RouterView v-slot="{ Component }">
          <Transition name="page" mode="out-in">
            <component :is="Component" />
          </Transition>
        </RouterView>
      </div>
    </div>

    <!-- Mobile bottom nav -->
    <nav class="bottom-nav">
      <RouterLink v-for="item in navItems" :key="item.path"
        :to="item.path" class="bottom-nav-item"
        :class="{ active: $route.path === item.path }">
        <span v-html="item.icon" style="width:20px;height:20px;display:block"></span>
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>

    <!-- Toast notifications -->
    <div class="toast-container">
      <TransitionGroup name="toast">
        <div v-for="toast in ordersStore.toasts" :key="toast.id"
          class="toast" :class="toast.type">
          <div style="font-weight:600;font-size:13px;margin-bottom:2px">
            {{ toast.type === 'success' ? '✓' : '!' }} {{ toast.message }}
          </div>
        </div>
      </TransitionGroup>
    </div>
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import Sidebar from './components/Sidebar.vue'
import TopBar from './components/TopBar.vue'
import { useHealthStore } from './stores/health.js'
import { useOrdersStore } from './stores/orders.js'

const healthStore = useHealthStore()
const ordersStore = useOrdersStore()

const navItems = [
  { path: '/dashboard',   label: 'Home',   icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>' },
  { path: '/orders',      label: 'Orders', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>' },
  { path: '/leaderboard', label: 'Top',    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>' },
  { path: '/analytics',   label: 'Stats',  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>' },
  { path: '/explorer',    label: 'Infra',  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 010 14.14"/><path d="M4.93 4.93a10 10 0 000 14.14"/></svg>' },
]

onMounted(() => {
  healthStore.startPolling()
})
</script>

<style scoped>
.toast-enter-active, .toast-leave-active { transition: all 0.3s; }
.toast-enter-from { transform: translateX(120%); opacity: 0; }
.toast-leave-to   { transform: translateX(120%); opacity: 0; }
</style>
