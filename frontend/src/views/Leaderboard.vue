<template>
  <div>
    <div class="section-header" style="margin-bottom:24px">
      <div>
        <h1 style="font-size:22px">Leaderboard</h1>
        <div class="section-subtitle">Top users by total spend · auto-refresh every 5s</div>
      </div>
      <SourceBadge source="redis_zset" />
    </div>

    <!-- Podium: Top 3 -->
    <div v-if="loading" style="display:flex;gap:16px;margin-bottom:24px">
      <div v-for="i in 3" :key="i" class="skeleton" style="flex:1;height:160px;border-radius:12px"></div>
    </div>
    <div v-else-if="top3.length" class="podium" style="margin-bottom:24px">
      <!-- Silver (2nd) -->
      <div class="podium-card podium-silver" v-if="top3[1]">
        <div class="podium-rank">2</div>
        <div class="avatar" style="width:48px;height:48px;font-size:16px;margin:0 auto 8px"
          :style="{ background: avatarColor(top3[1].user_id) }">
          {{ top3[1].initials }}
        </div>
        <div class="podium-name">{{ top3[1].name }}</div>
        <div class="podium-amount">₽{{ formatNum(top3[1].total_spend) }}</div>
        <div class="podium-icon">🥈</div>
      </div>

      <!-- Gold (1st) -->
      <div class="podium-card podium-gold" v-if="top3[0]">
        <div class="podium-rank">1</div>
        <div class="avatar" style="width:56px;height:56px;font-size:18px;margin:0 auto 8px"
          :style="{ background: avatarColor(top3[0].user_id) }">
          {{ top3[0].initials }}
        </div>
        <div class="podium-name">{{ top3[0].name }}</div>
        <div class="podium-amount">₽{{ formatNum(top3[0].total_spend) }}</div>
        <div class="podium-icon">👑</div>
      </div>

      <!-- Bronze (3rd) -->
      <div class="podium-card podium-bronze" v-if="top3[2]">
        <div class="podium-rank">3</div>
        <div class="avatar" style="width:44px;height:44px;font-size:14px;margin:0 auto 8px"
          :style="{ background: avatarColor(top3[2].user_id) }">
          {{ top3[2].initials }}
        </div>
        <div class="podium-name">{{ top3[2].name }}</div>
        <div class="podium-amount">₽{{ formatNum(top3[2].total_spend) }}</div>
        <div class="podium-icon">🥉</div>
      </div>
    </div>

    <!-- Ranks 4-10 -->
    <div class="card" style="padding:0;overflow:hidden">
      <div style="padding:14px 20px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between">
        <span style="font-size:13px;font-weight:600">Ranks 4–10</span>
        <span style="font-size:11px;color:var(--text-3)">{{ totalInLeaderboard }} users total in ZSET</span>
      </div>
      <div v-if="loading" style="padding:16px">
        <div v-for="i in 7" :key="i" style="display:flex;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid var(--border)">
          <div class="skeleton" style="width:24px;height:24px;border-radius:50%"></div>
          <div class="skeleton" style="width:36px;height:36px;border-radius:8px"></div>
          <div style="flex:1"><div class="skeleton skeleton-text"></div></div>
          <div class="skeleton" style="width:80px;height:4px;border-radius:2px"></div>
        </div>
      </div>
      <TransitionGroup v-else tag="div" name="rank">
        <div v-for="entry in rest" :key="entry.user_id" class="rank-row">
          <div class="rank-num">{{ entry.rank }}</div>
          <div class="avatar" :style="{ background: avatarColor(entry.user_id) }">
            {{ entry.initials }}
          </div>
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{{ entry.name }}</div>
            <div style="font-size:11px;color:var(--text-3)">user #{{ entry.user_id }}</div>
          </div>
          <div style="width:140px;text-align:right">
            <div style="font-size:12px;font-weight:600;color:var(--accent);margin-bottom:4px">₽{{ formatNum(entry.total_spend) }}</div>
            <div class="progress-track">
              <div class="progress-fill" :style="{ width: spendPct(entry.total_spend) + '%' }"></div>
            </div>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import SourceBadge from '../components/SourceBadge.vue'
import api from '../api/index.js'

const leaderboard = ref([])
const loading = ref(true)
const totalInLeaderboard = ref(0)

const top3 = computed(() => leaderboard.value.slice(0, 3))
const rest  = computed(() => leaderboard.value.slice(3))

const maxSpend = computed(() =>
  leaderboard.value.length ? Math.max(...leaderboard.value.map(e => e.total_spend)) : 1
)

function spendPct(v) { return (v / maxSpend.value) * 100 }

function formatNum(n) {
  return Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 0 })
}

const COLORS = ['#6c63ff','#22c55e','#f59e0b','#ef4444','#06b6d4','#ec4899','#84cc16','#a78bfa']
function avatarColor(id) { return COLORS[id % COLORS.length] }

async function load() {
  try {
    const data = await api.getLeaderboard()
    leaderboard.value = data.leaderboard
    totalInLeaderboard.value = data.total_users_in_leaderboard
  } catch (e) {
    console.warn(e)
  } finally {
    loading.value = false
  }
}

let timer = null
onMounted(() => { load(); timer = setInterval(load, 5000) })
onUnmounted(() => clearInterval(timer))
</script>

<style scoped>
.podium {
  display: grid;
  grid-template-columns: 1fr 1.15fr 1fr;
  gap: 12px;
  align-items: end;
}

.podium-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 20px 16px;
  text-align: center;
  position: relative;
  transition: transform 0.2s;
}

.podium-card:hover { transform: translateY(-2px); }

.podium-gold   { border-color: var(--gold); background: linear-gradient(135deg, var(--surface) 60%, #ffd70011); }
.podium-silver { border-color: var(--silver); }
.podium-bronze { border-color: var(--bronze); }

.podium-rank {
  position: absolute;
  top: 10px;
  left: 12px;
  font-size: 11px;
  font-weight: 800;
  color: var(--text-3);
  font-family: 'Syne', sans-serif;
}

.podium-icon {
  font-size: 24px;
  margin-bottom: 4px;
}

.podium-name {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.podium-amount {
  font-family: 'Syne', sans-serif;
  font-size: 16px;
  font-weight: 800;
  color: var(--accent);
}

.rank-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--border);
  transition: background 0.1s;
}
.rank-row:last-child { border-bottom: none; }
.rank-row:hover { background: var(--surface2); }

.rank-num {
  width: 24px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-3);
}

.rank-enter-active { transition: all 0.3s ease; }
.rank-enter-from   { opacity: 0; transform: translateX(-10px); }
.rank-move         { transition: transform 0.5s ease; }
</style>
