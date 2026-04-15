<template>
  <header class="topbar">
    <div class="breadcrumb">
      <span class="breadcrumb-home">Pulse</span>
      <span class="breadcrumb-sep">/</span>
      <span class="breadcrumb-current">{{ currentTitle }}</span>
    </div>

    <div class="topbar-right">
      <!-- Live UTC Clock -->
      <div class="clock">{{ clock }}</div>

      <!-- Service Status Dots -->
      <div class="status-dots">
        <StatusDot
          v-for="(svc, key) in services"
          :key="key"
          :name="svcLabel(key)"
          :ok="svc.ok"
        />
      </div>
    </div>
  </header>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import StatusDot from './StatusDot.vue'
import { useHealthStore } from '../stores/health.js'

const route = useRoute()
const healthStore = useHealthStore()
const clock = ref('')
let clockTimer = null

const currentTitle = computed(() => route.meta?.title || 'Dashboard')
const services = computed(() => healthStore.services)

function svcLabel(key) {
  return { postgres: 'PG', redis: 'Redis', kafka: 'Kafka', debezium: 'DBZ', clickhouse: 'CH', app: 'App' }[key] || key
}

function updateClock() {
  clock.value = new Date().toUTCString().slice(17, 25) + ' UTC'
}

onMounted(() => {
  updateClock()
  clockTimer = setInterval(updateClock, 1000)
})

onUnmounted(() => clearInterval(clockTimer))
</script>

<style scoped>
.topbar {
  height: var(--topbar-h);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  flex-shrink: 0;
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.breadcrumb-home { color: var(--text-3); }
.breadcrumb-sep  { color: var(--text-3); }
.breadcrumb-current { font-weight: 600; color: var(--text); }

.topbar-right {
  display: flex;
  align-items: center;
  gap: 20px;
}

.clock {
  font-size: 12px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
  font-family: 'DM Sans', monospace;
}

.status-dots {
  display: flex;
  align-items: center;
  gap: 10px;
}
</style>
