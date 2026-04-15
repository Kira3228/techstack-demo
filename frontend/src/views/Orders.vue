<template>
  <div>
    <div class="section-header" style="margin-bottom:16px">
      <div>
        <h1 style="font-size:22px">Orders</h1>
        <div class="section-subtitle">Real-time feed · PostgreSQL Range Partitioning</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <SourceBadge source="postgresql_range_partition" />
        <button class="btn btn-primary" @click="showPanel = true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          New Order
        </button>
      </div>
    </div>

    <!-- Partition banner -->
    <div v-if="ordersStore.lastPartition" class="partition-banner">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
      Last order inserted into partition: <strong>{{ ordersStore.lastPartition }}</strong>
      · Partition pruning: <strong>{{ meta?.partition_pruning || '—' }}</strong>
      · Partitions scanned: <strong>{{ (meta?.partitions_scanned || []).join(', ') || '—' }}</strong>
    </div>

    <!-- Table -->
    <div class="card" style="overflow:hidden;padding:0">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
        <span style="font-size:13px;color:var(--text-2)">
          Showing {{ orders.length }} orders · auto-refresh every 3s
        </span>
        <div style="display:flex;gap:4px">
          <input v-model="dateFrom" type="date" class="form-input" style="width:auto;padding:5px 8px;font-size:12px">
          <input v-model="dateTo"   type="date" class="form-input" style="width:auto;padding:5px 8px;font-size:12px">
          <button class="btn btn-ghost btn-sm" @click="loadOrders">Filter</button>
        </div>
      </div>

      <div v-if="ordersStore.loading && orders.length === 0" style="padding:20px">
        <div v-for="i in 8" :key="i" style="display:flex;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)">
          <div class="skeleton" style="width:32px;height:32px;border-radius:8px;flex-shrink:0"></div>
          <div style="flex:1">
            <div class="skeleton skeleton-text" style="margin-bottom:6px"></div>
            <div class="skeleton skeleton-text" style="width:40%;height:11px"></div>
          </div>
          <div class="skeleton" style="width:60px;height:20px;border-radius:4px"></div>
        </div>
      </div>

      <table v-else class="data-table">
        <thead>
          <tr>
            <th>User</th>
            <th>Product</th>
            <th>Qty</th>
            <th>Total</th>
            <th>Partition</th>
            <th>Status</th>
            <th>Time</th>
          </tr>
        </thead>
        <TransitionGroup name="row" tag="tbody">
          <tr v-for="order in orders" :key="order.id"
            :class="{ 'row-new': order._new }">
            <td>
              <div style="display:flex;align-items:center;gap:8px">
                <div class="avatar" :style="{ background: avatarColor(order.user_id) }">
                  {{ initials(order.user_name) }}
                </div>
                <div>
                  <div style="font-weight:500;font-size:13px">{{ order.user_name || `User #${order.user_id}` }}</div>
                  <div style="color:var(--text-3);font-size:11px">#{{ order.user_id }}</div>
                </div>
              </div>
            </td>
            <td>
              <div style="font-size:13px">{{ order.product_name || `Product #${order.product_id}` }}</div>
              <div style="font-size:11px;color:var(--text-3)">{{ order.category }}</div>
            </td>
            <td style="font-weight:600">{{ order.quantity }}</td>
            <td style="font-weight:700;color:var(--accent)">₽{{ parseFloat(order.total).toLocaleString('ru-RU') }}</td>
            <td>
              <span class="badge badge-accent" style="font-size:9px">{{ order.partition_name || '—' }}</span>
            </td>
            <td>
              <span class="badge" :class="statusClass(order.status)">{{ order.status }}</span>
            </td>
            <td style="color:var(--text-2);font-size:12px">{{ timeAgo(order.created_at) }}</td>
          </tr>
        </TransitionGroup>
      </table>
    </div>

    <!-- Slide-over panel: New Order -->
    <Transition name="overlay">
      <div v-if="showPanel" class="overlay" @click.self="showPanel = false">
        <div class="slideover">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:24px">
            <h2 style="font-size:18px">New Order</h2>
            <button class="btn btn-ghost btn-sm" @click="showPanel = false">✕</button>
          </div>

          <form @submit.prevent="submitOrder">
            <div class="form-group">
              <label class="form-label">User ID</label>
              <input v-model.number="form.user_id" type="number" class="form-input" placeholder="1–500" min="1" max="500" required />
            </div>
            <div class="form-group">
              <label class="form-label">Product ID</label>
              <input v-model.number="form.product_id" type="number" class="form-input" placeholder="1–100" min="1" max="100" required />
            </div>
            <div class="form-group">
              <label class="form-label">Quantity</label>
              <input v-model.number="form.quantity" type="number" class="form-input" placeholder="1–10" min="1" max="10" required />
            </div>

            <div v-if="submitError" style="color:var(--danger);font-size:12px;margin-bottom:12px">{{ submitError }}</div>

            <button type="submit" class="btn btn-primary" style="width:100%" :disabled="submitting">
              {{ submitting ? 'Creating...' : 'Create Order' }}
            </button>
          </form>

          <div v-if="lastResult" style="margin-top:16px;background:var(--surface2);border-radius:8px;padding:12px">
            <div style="font-size:11px;color:var(--text-2);margin-bottom:6px">RESULT</div>
            <div style="font-size:12px;font-family:monospace;white-space:pre-wrap;color:var(--text)">{{ JSON.stringify(lastResult, null, 2) }}</div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import SourceBadge from '../components/SourceBadge.vue'
import { useOrdersStore } from '../stores/orders.js'

const ordersStore = useOrdersStore()
const showPanel = ref(false)
const submitting = ref(false)
const submitError = ref('')
const lastResult = ref(null)

const dateFrom = ref('')
const dateTo = ref('')

const form = ref({ user_id: Math.floor(Math.random() * 500) + 1, product_id: Math.floor(Math.random() * 100) + 1, quantity: 1 })

const orders = computed(() => ordersStore.orders)
const meta   = computed(() => ordersStore.meta)

function initials(name) {
  if (!name) return '?'
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
}

const AVATAR_COLORS = ['#6c63ff','#22c55e','#f59e0b','#ef4444','#06b6d4','#ec4899','#84cc16','#a78bfa']
function avatarColor(id) { return AVATAR_COLORS[id % AVATAR_COLORS.length] }

function statusClass(s) {
  return { completed: 'badge-success', pending: 'badge-warning', cancelled: 'badge-danger' }[s] || 'badge-neutral'
}

function timeAgo(ts) {
  if (!ts) return '—'
  const diff = (Date.now() - new Date(ts)) / 1000
  if (diff < 60) return `${Math.floor(diff)}s ago`
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return new Date(ts).toLocaleDateString('ru-RU')
}

async function loadOrders() {
  const params = {}
  if (dateFrom.value) params.from = new Date(dateFrom.value).toISOString()
  if (dateTo.value)   params.to   = new Date(dateTo.value + 'T23:59:59').toISOString()
  await ordersStore.fetchOrders(params)
}

async function submitOrder() {
  submitting.value = true
  submitError.value = ''
  try {
    const result = await ordersStore.createOrder(form.value)
    lastResult.value = result
    form.value.user_id    = Math.floor(Math.random() * 500) + 1
    form.value.product_id = Math.floor(Math.random() * 100) + 1
    form.value.quantity   = 1
  } catch (e) {
    submitError.value = e.message
  } finally {
    submitting.value = false
  }
}

let pollTimer = null
onMounted(() => {
  loadOrders()
  pollTimer = setInterval(loadOrders, 3000)
})
onUnmounted(() => clearInterval(pollTimer))
</script>

<style scoped>
.row-enter-active { transition: all 0.4s ease; }
.row-enter-from   { opacity: 0; transform: translateY(-10px); }
.overlay-enter-active, .overlay-leave-active { transition: opacity 0.2s; }
.overlay-enter-from, .overlay-leave-to       { opacity: 0; }
</style>
