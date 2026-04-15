<template>
  <div>
    <div class="section-header" style="margin-bottom:24px">
      <div>
        <h1 style="font-size:22px">Dashboard</h1>
        <div class="section-subtitle">E-commerce analytics overview</div>
      </div>
      <SourceBadge source="clickhouse" />
    </div>

    <!-- KPI Cards -->
    <div class="grid-4" style="margin-bottom:24px">
      <KpiCard
        label="Total Orders"
        :value="kpis.total_orders"
        :change="ordersChange"
        sub="vs yesterday"
        color="#6c63ff"
        :spark-data="revenueSparkline"
        :loading="loading"
        icon='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>'
      />
      <KpiCard
        label="Total Revenue"
        :value="kpis.total_revenue"
        prefix="₽"
        :change="revenueChange"
        sub="vs yesterday"
        color="#22c55e"
        :spark-data="revenueSparkline"
        :loading="loading"
        icon='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>'
      />
      <KpiCard
        label="Active Users"
        :value="kpis.unique_users"
        :change="2.4"
        sub="unique buyers"
        color="#f59e0b"
        :loading="loading"
        icon='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>'
      />
      <KpiCard
        label="Avg Order Value"
        :value="kpis.avg_order_value"
        prefix="₽"
        :change="-1.2"
        sub="per order"
        color="#a78bfa"
        :loading="loading"
        icon='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>'
      />
    </div>

    <!-- Revenue Chart -->
    <div class="card" style="margin-bottom:24px">
      <div class="section-header">
        <div>
          <div class="section-title">Revenue — last 30 days</div>
          <div class="section-subtitle">Daily aggregation from ClickHouse MergeTree</div>
        </div>
        <SourceBadge source="clickhouse" />
      </div>
      <div v-if="loading" class="skeleton skeleton-block" style="height:260px"></div>
      <AreaChart v-else :data="salesData" label-key="period" value-key="revenue" label="Revenue ₽" :height="260" />
    </div>

    <!-- Bottom Row -->
    <div class="grid-2">
      <!-- Orders by status -->
      <div class="card">
        <div class="section-header">
          <div class="section-title">Orders by Status</div>
          <SourceBadge source="clickhouse" />
        </div>
        <div v-if="loading">
          <div class="skeleton skeleton-block" style="height:60px;margin-bottom:8px"></div>
          <div class="skeleton skeleton-block" style="height:60px"></div>
        </div>
        <div v-else>
          <div v-for="item in statusItems" :key="item.label" style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;margin-bottom:5px">
              <span style="font-size:13px">{{ item.label }}</span>
              <span style="font-size:13px;font-weight:600">{{ item.value.toLocaleString('ru-RU') }}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" :style="{ width: item.pct + '%', background: item.color }"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Peak hours -->
      <div class="card">
        <div class="section-header">
          <div class="section-title">Stats</div>
          <SourceBadge source="clickhouse" />
        </div>
        <div class="stats-list">
          <div class="stat-row" v-for="s in statRows" :key="s.label">
            <span class="stat-label">{{ s.label }}</span>
            <span class="stat-value">{{ s.value }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import KpiCard from '../components/KpiCard.vue'
import AreaChart from '../components/charts/AreaChart.vue'
import SourceBadge from '../components/SourceBadge.vue'
import { useAnalyticsStore } from '../stores/analytics.js'

const store = useAnalyticsStore()
const loading = ref(true)

const kpis = computed(() => store.summary?.summary || {
  total_orders: 0, total_revenue: '0', avg_order_value: '0', unique_users: 0,
  completed_orders: 0, cancelled_orders: 0, peak_hour: 12,
})

const salesData = computed(() => store.salesData)

const revenueSparkline = computed(() =>
  store.salesData.slice(-14).map(d => parseFloat(d.revenue) || 0)
)

const ordersChange = computed(() => {
  const s = store.summary
  if (!s) return null
  const prev = Number(s.yesterday?.orders) || 1
  const curr = Number(s.today?.orders) || 0
  return ((curr - prev) / prev) * 100
})

const revenueChange = computed(() => {
  const s = store.summary
  if (!s) return null
  const prev = parseFloat(s.yesterday?.revenue) || 1
  const curr = parseFloat(s.today?.revenue) || 0
  return ((curr - prev) / prev) * 100
})

const statusItems = computed(() => {
  const k = kpis.value
  const total = Number(k.total_orders) || 1
  return [
    { label: 'Completed', value: Number(k.completed_orders || 0), color: '#22c55e', pct: (Number(k.completed_orders || 0) / total) * 100 },
    { label: 'Pending',   value: total - Number(k.completed_orders || 0) - Number(k.cancelled_orders || 0), color: '#f59e0b', pct: ((total - Number(k.completed_orders || 0) - Number(k.cancelled_orders || 0)) / total) * 100 },
    { label: 'Cancelled', value: Number(k.cancelled_orders || 0), color: '#ef4444', pct: (Number(k.cancelled_orders || 0) / total) * 100 },
  ]
})

const statRows = computed(() => {
  const k = kpis.value
  return [
    { label: 'Total Orders',    value: Number(k.total_orders || 0).toLocaleString('ru-RU') },
    { label: 'Total Revenue',   value: '₽' + parseFloat(k.total_revenue || 0).toLocaleString('ru-RU') },
    { label: 'Avg Order Value', value: '₽' + parseFloat(k.avg_order_value || 0).toLocaleString('ru-RU') },
    { label: 'Unique Buyers',   value: Number(k.unique_users || 0).toLocaleString('ru-RU') },
    { label: 'Peak Hour',       value: `${k.peak_hour || 0}:00 UTC` },
    { label: 'Completion Rate', value: k.total_orders ? ((Number(k.completed_orders) / Number(k.total_orders)) * 100).toFixed(1) + '%' : '—' },
  ]
})

onMounted(async () => {
  await store.fetchAll()
  loading.value = false
})
</script>

<style scoped>
.stats-list { display: flex; flex-direction: column; gap: 2px; }
.stat-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}
.stat-row:last-child { border-bottom: none; }
.stat-label { font-size: 13px; color: var(--text-2); }
.stat-value { font-size: 13px; font-weight: 600; color: var(--text); }
</style>
