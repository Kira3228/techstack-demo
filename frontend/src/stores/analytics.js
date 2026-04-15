import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '../api/index.js'

export const useAnalyticsStore = defineStore('analytics', () => {
  const summary = ref(null)
  const salesData = ref([])
  const topProducts = ref([])
  const loading = ref(false)
  const period = ref('day')

  async function fetchSummary() {
    try {
      summary.value = await api.getAnalyticsSummary()
    } catch (e) {
      console.warn('Analytics summary error:', e.message)
    }
  }

  async function fetchSales(p = period.value) {
    loading.value = true
    try {
      const data = await api.getSalesByPeriod({ period: p, days: p === 'day' ? 30 : p === 'week' ? 90 : 365 })
      salesData.value = data.data
      period.value = p
    } catch (e) {
      console.warn('Sales data error:', e.message)
    } finally {
      loading.value = false
    }
  }

  async function fetchTopProducts() {
    try {
      const data = await api.getTopProducts({ limit: 10 })
      topProducts.value = data.data
    } catch (e) {
      console.warn('Top products error:', e.message)
    }
  }

  async function fetchAll() {
    await Promise.all([fetchSummary(), fetchSales(), fetchTopProducts()])
  }

  return { summary, salesData, topProducts, loading, period, fetchSummary, fetchSales, fetchTopProducts, fetchAll }
})
