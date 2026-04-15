import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import api from '../api/index.js'

export const useOrdersStore = defineStore('orders', () => {
  const orders = ref([])
  const loading = ref(false)
  const error = ref(null)
  const meta = ref(null)
  const lastPartition = ref(null)
  const toasts = ref([])

  const totalRevenue = computed(() =>
    orders.value.reduce((sum, o) => sum + parseFloat(o.total || 0), 0)
  )

  async function fetchOrders(params = {}) {
    loading.value = true
    error.value = null
    try {
      const data = await api.getOrders(params)
      orders.value = data.data
      meta.value = data.meta
    } catch (e) {
      error.value = e.message
    } finally {
      loading.value = false
    }
  }

  async function createOrder(payload) {
    const data = await api.createOrder(payload)
    // Добавить в начало списка с флагом "new" для анимации
    const newOrder = { ...data.order, _new: true }
    orders.value.unshift(newOrder)
    lastPartition.value = data.order.partition
    showToast(`Заказ #${data.order.id} создан в ${data.order.partition}`, 'success')
    // Убрать флаг через 3 сек
    setTimeout(() => {
      const idx = orders.value.findIndex(o => o.id === newOrder.id)
      if (idx !== -1) orders.value[idx]._new = false
    }, 3000)
    return data
  }

  function showToast(message, type = 'info') {
    const id = Date.now()
    toasts.value.push({ id, message, type })
    setTimeout(() => {
      toasts.value = toasts.value.filter(t => t.id !== id)
    }, 4000)
  }

  return { orders, loading, error, meta, lastPartition, toasts, totalRevenue, fetchOrders, createOrder, showToast }
})
