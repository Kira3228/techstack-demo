<template>
  <div>
    <div class="section-header" style="margin-bottom:24px">
      <div>
        <h1 style="font-size:22px">Analytics</h1>
        <div class="section-subtitle">OLAP queries via ClickHouse MergeTree</div>
      </div>
      <SourceBadge source="clickhouse" />
    </div>

    <!-- Period toggle -->
    <div style="display:flex;align-items:center;gap:16px;margin-bottom:24px">
      <div class="tabs">
        <div v-for="p in periods" :key="p.value"
          class="tab" :class="{ active: store.period === p.value }"
          @click="changePeriod(p.value)">{{ p.label }}</div>
      </div>
      <span style="font-size:12px;color:var(--text-3)">
        Partition: <code style="background:var(--surface2);padding:1px 5px;border-radius:3px">toYYYYMM(created_at)</code>
      </span>
    </div>

    <!-- Metrics row -->
    <div class="grid-3" style="margin-bottom:24px">
      <div class="card" v-for="m in metrics" :key="m.label">
        <div style="font-size:11px;color:var(--text-3);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px">{{ m.label }}</div>
        <div style="font-family:'Syne',sans-serif;font-size:22px;font-weight:800">{{ m.value }}</div>
      </div>
    </div>

    <!-- Charts -->
    <div class="grid-2" style="margin-bottom:24px">
      <div class="card">
        <div class="section-header">
          <div class="section-title">Sales by {{ store.period }}</div>
          <SourceBadge source="clickhouse" />
        </div>
        <div v-if="store.loading" class="skeleton skeleton-block" style="height:220px"></div>
        <BarChart v-else :data="store.salesData" label-key="period" value-key="revenue" label="Revenue ₽" :height="220" />
      </div>

      <div class="card">
        <div class="section-header">
          <div class="section-title">Top 5 Products</div>
          <SourceBadge source="clickhouse" />
        </div>
        <div v-if="!store.topProducts.length" class="skeleton skeleton-block" style="height:220px"></div>
        <DonutChart v-else
          :data="store.topProducts.slice(0, 5)"
          label-key="product_name"
          value-key="total_revenue"
          :height="220"
        />
      </div>
    </div>

    <!-- Top Products Table -->
    <div class="card" style="padding:0;overflow:hidden">
      <div style="padding:14px 20px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
        <span class="section-title">Top Products by Revenue</span>
        <SourceBadge source="clickhouse" />
      </div>
      <table class="data-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Product</th>
            <th>Category</th>
            <th>Orders</th>
            <th>Units</th>
            <th>Revenue</th>
            <th>Avg Order</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!store.topProducts.length">
            <td colspan="7" style="text-align:center;color:var(--text-3);padding:24px">Loading...</td>
          </tr>
          <tr v-for="(p, i) in store.topProducts" :key="p.product_id">
            <td style="color:var(--text-3);font-weight:700">{{ i + 1 }}</td>
            <td style="font-weight:500">{{ p.product_name }}</td>
            <td><span class="badge badge-neutral">{{ p.category }}</span></td>
            <td>{{ Number(p.orders_count).toLocaleString('ru-RU') }}</td>
            <td>{{ Number(p.total_units).toLocaleString('ru-RU') }}</td>
            <td style="font-weight:700;color:var(--accent)">₽{{ parseFloat(p.total_revenue).toLocaleString('ru-RU') }}</td>
            <td style="color:var(--text-2)">₽{{ parseFloat(p.avg_order_value).toLocaleString('ru-RU') }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import SourceBadge from '../components/SourceBadge.vue'
import BarChart from '../components/charts/BarChart.vue'
import DonutChart from '../components/charts/DonutChart.vue'
import { useAnalyticsStore } from '../stores/analytics.js'

const store = useAnalyticsStore()

const periods = [
  { value: 'day',   label: 'Day' },
  { value: 'week',  label: 'Week' },
  { value: 'month', label: 'Month' },
]

async function changePeriod(p) {
  await store.fetchSales(p)
}

const metrics = computed(() => {
  const s = store.summary?.summary
  if (!s) return Array(3).fill({ label: '—', value: '...' })
  return [
    { label: 'Avg Order Value',      value: '₽' + parseFloat(s.avg_order_value || 0).toLocaleString('ru-RU', { maximumFractionDigits: 0 }) },
    { label: 'Total Transactions',   value: Number(s.total_orders || 0).toLocaleString('ru-RU') },
    { label: 'Peak Hour',            value: `${s.peak_hour || 0}:00 – ${(Number(s.peak_hour || 0) + 1) % 24}:00` },
  ]
})

onMounted(async () => {
  await store.fetchAll()
})
</script>
