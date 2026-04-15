<template>
  <div class="donut-wrap">
    <canvas ref="canvas"></canvas>
    <div class="donut-center" v-if="centerLabel">
      <div class="donut-total">{{ centerLabel }}</div>
      <div class="donut-sub">{{ centerSub }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { Chart, registerables } from 'chart.js'
Chart.register(...registerables)

const props = defineProps({
  data:        { type: Array, default: () => [] },
  labelKey:    { type: String, default: 'product_name' },
  valueKey:    { type: String, default: 'total_revenue' },
  centerLabel: { type: String, default: '' },
  centerSub:   { type: String, default: '' },
  height:      { type: Number, default: 220 },
})

const COLORS = ['#6c63ff','#a78bfa','#22c55e','#f59e0b','#ef4444','#06b6d4','#ec4899','#84cc16']

const canvas = ref(null)
let chart = null

function buildChart() {
  if (!canvas.value || !props.data.length) return
  if (chart) { chart.destroy(); chart = null }

  const labels = props.data.map(d => d[props.labelKey] || '')
  const values = props.data.map(d => parseFloat(d[props.valueKey]) || 0)

  chart = new Chart(canvas.value, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: COLORS.slice(0, values.length).map(c => c + 'cc'),
        hoverBackgroundColor: COLORS.slice(0, values.length),
        borderWidth: 2,
        borderColor: '#13131a',
        hoverBorderColor: '#13131a',
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '70%',
      animation: { duration: 600, animateRotate: true },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: '#888899',
            font: { size: 11 },
            padding: 12,
            usePointStyle: true,
            pointStyleWidth: 8,
          },
        },
        tooltip: {
          backgroundColor: '#1a1a24',
          borderColor: '#22222f',
          borderWidth: 1,
          titleColor: '#888899',
          bodyColor: '#e8e8f0',
          padding: 10,
          callbacks: {
            label: (ctx) => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0)
              const pct = total ? ((ctx.raw / total) * 100).toFixed(1) : 0
              return ` ${Number(ctx.raw).toLocaleString('ru-RU', { minimumFractionDigits: 2 })} (${pct}%)`
            },
          },
        },
      },
    },
  })
}

watch(() => props.data, buildChart, { deep: true })
onMounted(buildChart)
onUnmounted(() => { if (chart) chart.destroy() })
</script>

<style scoped>
.donut-wrap {
  position: relative;
  height: v-bind('height + "px"');
  width: 100%;
}

canvas { width: 100% !important; height: 100% !important; }

.donut-center {
  position: absolute;
  top: 35%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  pointer-events: none;
}

.donut-total {
  font-family: 'Syne', sans-serif;
  font-size: 18px;
  font-weight: 800;
  color: var(--text);
}

.donut-sub {
  font-size: 10px;
  color: var(--text-3);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  margin-top: 2px;
}
</style>
