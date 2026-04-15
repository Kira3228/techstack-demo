<template>
  <div class="card kpi-card">
    <div class="kpi-header">
      <div class="kpi-label">{{ label }}</div>
      <div class="kpi-icon" :style="{ background: color + '22', color }">
        <span v-html="icon"></span>
      </div>
    </div>

    <div class="kpi-value" ref="valueEl">
      <span v-if="loading" class="skeleton skeleton-text" style="height:32px;width:70%"></span>
      <span v-else>{{ prefix }}{{ displayValue }}{{ suffix }}</span>
    </div>

    <div class="kpi-footer">
      <span v-if="change !== null" class="kpi-change" :class="changeClass">
        <span v-html="changeIcon"></span>
        {{ Math.abs(change).toFixed(1) }}%
      </span>
      <span class="kpi-sub">{{ sub }}</span>
    </div>

    <!-- Mini sparkline canvas -->
    <canvas v-if="sparkData?.length" ref="sparkCanvas" class="spark" height="40"></canvas>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'

const props = defineProps({
  label:     { type: String, required: true },
  value:     { type: [Number, String], default: 0 },
  prefix:    { type: String, default: '' },
  suffix:    { type: String, default: '' },
  sub:       { type: String, default: '' },
  change:    { type: Number, default: null },
  icon:      { type: String, default: '' },
  color:     { type: String, default: '#6c63ff' },
  sparkData: { type: Array, default: null },
  loading:   { type: Boolean, default: false },
})

const sparkCanvas = ref(null)
const displayValue = ref(0)

const changeClass = computed(() =>
  props.change >= 0 ? 'change-up' : 'change-down'
)

const changeIcon = computed(() =>
  props.change >= 0
    ? '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="18 15 12 9 6 15"/></svg>'
    : '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="6 9 12 15 18 9"/></svg>'
)

// Animated count-up
function animateValue(target) {
  const start = 0
  const num = parseFloat(String(target).replace(/[^0-9.]/g, '')) || 0
  const duration = 800
  const startTime = performance.now()

  function update(now) {
    const elapsed = now - startTime
    const progress = Math.min(elapsed / duration, 1)
    const eased = 1 - Math.pow(1 - progress, 3) // ease-out cubic
    const current = start + (num - start) * eased

    if (typeof target === 'string' && target.includes('.')) {
      displayValue.value = current.toFixed(2)
    } else {
      displayValue.value = Math.floor(current).toLocaleString('ru-RU')
    }

    if (progress < 1) requestAnimationFrame(update)
    else displayValue.value = typeof target === 'string' ? target : num.toLocaleString('ru-RU')
  }

  requestAnimationFrame(update)
}

// Draw sparkline
function drawSpark() {
  if (!sparkCanvas.value || !props.sparkData?.length) return
  const canvas = sparkCanvas.value
  const ctx = canvas.getContext('2d')
  const data = props.sparkData
  const w = canvas.offsetWidth || 180
  const h = 40
  canvas.width = w

  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1

  ctx.clearRect(0, 0, w, h)

  const pts = data.map((v, i) => ({
    x: (i / (data.length - 1)) * w,
    y: h - ((v - min) / range) * (h - 8) - 4,
  }))

  // Gradient fill
  const grad = ctx.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, props.color + '44')
  grad.addColorStop(1, props.color + '00')

  ctx.beginPath()
  ctx.moveTo(pts[0].x, h)
  pts.forEach(p => ctx.lineTo(p.x, p.y))
  ctx.lineTo(pts[pts.length - 1].x, h)
  ctx.closePath()
  ctx.fillStyle = grad
  ctx.fill()

  // Line
  ctx.beginPath()
  pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))
  ctx.strokeStyle = props.color
  ctx.lineWidth = 2
  ctx.stroke()
}

watch(() => props.value, (v) => {
  if (!props.loading) animateValue(v)
}, { immediate: true })

watch(() => props.sparkData, () => nextTick(drawSpark), { deep: true })

onMounted(() => {
  nextTick(drawSpark)
})
</script>

<style scoped>
.kpi-card {
  position: relative;
  overflow: hidden;
  padding-bottom: 8px;
}

.kpi-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 12px;
}

.kpi-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.kpi-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.kpi-value {
  font-family: 'Syne', sans-serif;
  font-size: 28px;
  font-weight: 800;
  color: var(--text);
  margin-bottom: 8px;
  min-height: 36px;
}

.kpi-footer {
  display: flex;
  align-items: center;
  gap: 8px;
}

.kpi-change {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
}

.change-up   { background: #22c55e18; color: var(--success); }
.change-down { background: #ef444418; color: var(--danger); }

.kpi-sub {
  font-size: 11px;
  color: var(--text-3);
}

.spark {
  display: block;
  width: 100%;
  margin-top: 8px;
}
</style>
