<template>
  <div>
    <div class="section-header" style="margin-bottom:24px">
      <div>
        <h1 style="font-size:22px">Infrastructure Explorer</h1>
        <div class="section-subtitle">Inspect internals of all services</div>
      </div>
    </div>

    <!-- Tabs -->
    <div class="tabs" style="margin-bottom:24px">
      <div v-for="t in tabs" :key="t.id" class="tab"
        :class="{ active: activeTab === t.id }"
        @click="activeTab = t.id; loadTab(t.id)">
        {{ t.label }}
      </div>
    </div>

    <!-- Tab 1: Postgres Partitions -->
    <div v-if="activeTab === 'postgres'">
      <div class="card" style="padding:0;overflow:hidden">
        <div style="padding:14px 20px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between">
          <span class="section-title">Partition Sizes</span>
          <SourceBadge source="postgresql_system_catalog" />
        </div>
        <div v-if="loadingPartitions" style="padding:20px">
          <div v-for="i in 12" :key="i" class="skeleton" style="height:40px;margin-bottom:4px;border-radius:6px"></div>
        </div>
        <table v-else class="data-table">
          <thead>
            <tr>
              <th>Partition</th>
              <th>Parent</th>
              <th>Type</th>
              <th>Rows (est.)</th>
              <th>Size</th>
              <th style="width:160px">Relative Size</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in partitions" :key="p.partition_name">
              <td style="font-family:monospace;font-size:12px;color:var(--accent)">{{ p.partition_name }}</td>
              <td style="font-size:12px">{{ p.parent_table }}</td>
              <td>
                <span class="badge badge-neutral" style="font-size:9px">
                  {{ p.parent_table === 'orders' ? 'RANGE' : 'HASH' }}
                </span>
              </td>
              <td>{{ Number(p.estimated_rows).toLocaleString('ru-RU') }}</td>
              <td style="font-size:12px;color:var(--text-2)">{{ p.size }}</td>
              <td>
                <div class="progress-track">
                  <div class="progress-fill" :style="{ width: sizePct(p, p.parent_table) + '%', background: p.parent_table === 'orders' ? '#6c63ff' : '#22c55e' }"></div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Tab 2: Redis -->
    <div v-if="activeTab === 'redis'">
      <div class="grid-2" style="margin-bottom:16px">
        <!-- Stream info -->
        <div class="card">
          <div class="section-header">
            <div class="section-title">Redis Stream</div>
            <SourceBadge source="redis_streams" />
          </div>
          <div v-if="loadingRedis" class="skeleton skeleton-block" style="height:100px"></div>
          <div v-else>
            <div class="stat-row">
              <span>Stream Key</span>
              <code style="font-size:11px;background:var(--surface2);padding:2px 6px;border-radius:4px">{{ streamInfo?.stream_key }}</code>
            </div>
            <div class="stat-row">
              <span>Length</span>
              <strong>{{ streamInfo?.stream_length }}</strong>
            </div>
            <div class="stat-row">
              <span>Consumer Group</span>
              <code style="font-size:11px;background:var(--surface2);padding:2px 6px;border-radius:4px">{{ streamInfo?.consumer_group }}</code>
            </div>
            <div class="stat-row">
              <span>Pending Messages</span>
              <strong>{{ streamInfo?.pending_count }}</strong>
            </div>
          </div>
        </div>

        <!-- Leaderboard ZSET -->
        <div class="card">
          <div class="section-header">
            <div class="section-title">ZSET Leaderboard</div>
            <SourceBadge source="redis_zset" />
          </div>
          <div v-if="loadingRedis" class="skeleton skeleton-block" style="height:100px"></div>
          <div v-else>
            <div v-for="entry in leaderboardTop5" :key="entry.user_id" class="stat-row">
              <span style="font-size:12px">{{ entry.name || entry.member }}</span>
              <span style="font-size:12px;font-weight:600;color:var(--accent)">₽{{ Number(entry.total_spend).toLocaleString('ru-RU', { maximumFractionDigits: 0 }) }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- GEO Stores Map (CSS-only) -->
      <div class="card">
        <div class="section-header">
          <div class="section-title">GEO — Store Locations</div>
          <SourceBadge source="redis_geo" />
        </div>
        <div class="geo-map">
          <div v-for="store in geoStores" :key="store.id"
            class="geo-pin" :style="geoStyle(store)"
            :title="store.name + '\n' + store.city">
            <div class="geo-dot"></div>
            <div class="geo-label">{{ store.city }}</div>
          </div>
        </div>
        <div style="font-size:11px;color:var(--text-3);margin-top:8px">
          {{ geoStores.length }} stores in Redis GEO index (Russia + CIS)
        </div>
      </div>
    </div>

    <!-- Tab 3: Kafka / Debezium -->
    <div v-if="activeTab === 'kafka'">
      <div class="grid-2">
        <div class="card">
          <div class="section-header">
            <div class="section-title">Kafka Broker</div>
            <SourceBadge source="kafka" />
          </div>
          <div v-if="loadingKafka" class="skeleton skeleton-block" style="height:120px"></div>
          <div v-else-if="kafkaStatus">
            <div class="stat-row">
              <span>Status</span>
              <span class="badge" :class="kafkaStatus.ok ? 'badge-success' : 'badge-danger'">
                {{ kafkaStatus.ok ? 'HEALTHY' : 'DOWN' }}
              </span>
            </div>
            <div class="stat-row">
              <span>Topics</span>
              <strong>{{ kafkaStatus.topics_count }}</strong>
            </div>
            <div v-for="t in kafkaStatus.topics" :key="t" class="stat-row">
              <code style="font-size:11px;color:var(--accent)">{{ t }}</code>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="section-header">
            <div class="section-title">Debezium Connector</div>
            <span class="source-badge" style="background:#f5a62322;color:#f5a623">Debezium CDC</span>
          </div>
          <div v-if="loadingKafka" class="skeleton skeleton-block" style="height:120px"></div>
          <div v-else-if="debeziumStatus">
            <div class="stat-row">
              <span>Connector State</span>
              <span class="badge" :class="debeziumStatus.ok ? 'badge-success' : 'badge-warning'">
                {{ debeziumStatus.state || 'UNKNOWN' }}
              </span>
            </div>
            <div v-for="task in debeziumStatus.tasks || []" :key="task.id" class="stat-row">
              <span style="font-size:12px">Task #{{ task.id }}</span>
              <span class="badge" :class="task.state === 'RUNNING' ? 'badge-success' : 'badge-danger'">
                {{ task.state }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab 4: Services Health -->
    <div v-if="activeTab === 'health'">
      <div class="grid-2">
        <div v-for="(svc, key) in healthStore.services" :key="key" class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
            <div style="font-size:15px;font-weight:700;font-family:'Syne',sans-serif;text-transform:capitalize">{{ key }}</div>
            <span class="badge" :class="svc.ok ? 'badge-success' : 'badge-danger'">
              {{ svc.ok ? 'HEALTHY' : 'DOWN' }}
            </span>
          </div>
          <div v-if="svc.version" class="stat-row">
            <span>Version</span>
            <code style="font-size:11px">{{ svc.version }}</code>
          </div>
          <div v-if="svc.topics_count !== undefined" class="stat-row">
            <span>Topics</span>
            <strong>{{ svc.topics_count }}</strong>
          </div>
          <div v-if="svc.state" class="stat-row">
            <span>State</span>
            <strong>{{ svc.state }}</strong>
          </div>
          <div v-if="svc.uptime_sec !== undefined" class="stat-row">
            <span>Uptime</span>
            <strong>{{ formatUptime(svc.uptime_sec) }}</strong>
          </div>
          <div v-if="svc.error" class="stat-row">
            <span>Error</span>
            <span style="color:var(--danger);font-size:12px">{{ svc.error }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import SourceBadge from '../components/SourceBadge.vue'
import { useHealthStore } from '../stores/health.js'
import api from '../api/index.js'

const healthStore = useHealthStore()
const activeTab = ref('postgres')

const tabs = [
  { id: 'postgres', label: 'Postgres Partitions' },
  { id: 'redis',    label: 'Redis' },
  { id: 'kafka',    label: 'Kafka / Debezium' },
  { id: 'health',   label: 'Services Health' },
]

// Postgres
const partitions = ref([])
const loadingPartitions = ref(false)

async function loadPartitions() {
  loadingPartitions.value = true
  try {
    const data = await api.getPartitions()
    partitions.value = data.partitions
  } catch (e) { console.warn(e) }
  finally { loadingPartitions.value = false }
}

function maxBytes(parent) {
  return Math.max(...partitions.value.filter(p => p.parent_table === parent).map(p => Number(p.size_bytes) || 0), 1)
}
function sizePct(p, parent) {
  return (Number(p.size_bytes) / maxBytes(parent)) * 100
}

// Redis
const streamInfo = ref(null)
const leaderboardTop5 = ref([])
const geoStores = ref([])
const loadingRedis = ref(false)

async function loadRedis() {
  loadingRedis.value = true
  try {
    const [stream, lb, stores] = await Promise.all([
      api.getStreamPending(),
      api.getLeaderboard(),
      api.getStores(),
    ])
    streamInfo.value = stream
    leaderboardTop5.value = lb.leaderboard.slice(0, 5)
    geoStores.value = stores.stores
  } catch (e) { console.warn(e) }
  finally { loadingRedis.value = false }
}

// Simple CSS map: lon 37-100 → 5%-85%, lat 42-65 → 5%-90%
function geoStyle(store) {
  const x = ((store.lon - 30) / 110) * 88 + 4
  const y = 90 - ((store.lat - 40) / 35) * 80
  return { left: `${Math.max(2, Math.min(95, x))}%`, top: `${Math.max(2, Math.min(93, y))}%` }
}

// Kafka
const kafkaStatus = ref(null)
const debeziumStatus = ref(null)
const loadingKafka = ref(false)

async function loadKafka() {
  loadingKafka.value = true
  try {
    const health = await api.health()
    kafkaStatus.value = health.services.kafka
    debeziumStatus.value = health.services.debezium
  } catch (e) { console.warn(e) }
  finally { loadingKafka.value = false }
}

function formatUptime(sec) {
  if (sec < 60) return `${sec}s`
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${sec % 60}s`
  return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`
}

function loadTab(id) {
  if (id === 'postgres') loadPartitions()
  else if (id === 'redis') loadRedis()
  else if (id === 'kafka') loadKafka()
}

onMounted(() => loadPartitions())
</script>

<style scoped>
.stat-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
  color: var(--text-2);
}
.stat-row:last-child { border-bottom: none; }
.stat-row span:last-child { color: var(--text); }

.geo-map {
  position: relative;
  height: 240px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background-image: radial-gradient(circle at 1px 1px, var(--border) 1px, transparent 0);
  background-size: 24px 24px;
}

.geo-pin {
  position: absolute;
  transform: translate(-50%, -50%);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.geo-dot {
  width: 8px;
  height: 8px;
  background: var(--accent);
  border-radius: 50%;
  border: 2px solid var(--bg);
  box-shadow: 0 0 6px var(--accent);
}

.geo-label {
  font-size: 8px;
  color: var(--text-2);
  white-space: nowrap;
  background: var(--surface);
  padding: 1px 3px;
  border-radius: 2px;
}
</style>
