import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import api from '../api/index.js'

export const useHealthStore = defineStore('health', () => {
  const services = ref({
    postgres:   { ok: false },
    redis:      { ok: false },
    kafka:      { ok: false },
    debezium:   { ok: false },
    clickhouse: { ok: false },
    app:        { ok: false },
  })
  const loading = ref(false)
  const lastCheck = ref(null)

  const allHealthy = computed(() => Object.values(services.value).every(s => s.ok))

  async function fetch() {
    loading.value = true
    try {
      const data = await api.health()
      services.value = data.services
      lastCheck.value = data.timestamp
    } catch (e) {
      // если health недоступен — отмечаем app как down
      services.value.app = { ok: false, error: e.message }
    } finally {
      loading.value = false
    }
  }

  // Автообновление каждые 10 секунд
  function startPolling() {
    fetch()
    return setInterval(fetch, 10000)
  }

  return { services, loading, lastCheck, allHealthy, fetch, startPolling }
})
