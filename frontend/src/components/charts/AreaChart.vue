<template>
  <div class="chart-wrap">
    <canvas ref="canvas"></canvas>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { Chart, registerables } from 'chart.js'
Chart.register(...registerables)

const props = defineProps({
  data:   { type: Array, default: () => [] },
  labelKey: { type: String, default: 'period' },
  valueKey: { type: String, default: 'revenue' },
  label:  { type: String, default: 'Revenue' },
  color:  { type: String, default: '#6c63ff' },
  height: { type: Number, default: 260 },
})

const canvas = ref(null)
let chart = null

function buildChart() {
  if (!canvas.value) return
  if (chart) { chart.destroy(); chart = null }

  const labels = props.data.map(d => {
    const v = d[props.labelKey]
    if (!v) return ''
    const s = String(v)
    return s.length > 10 ? s.slice(0, 10) : s
  })
  const values = props.data.map(d => parseFloat(d[props.valueKey]) || 0)

  const ctx = canvas.value.getContext('2d')
  const grad = ctx.createLinearGradient(0, 0, 0, props.height)
  grad.addColorStop(0,   props.color + 'aa')
  grad.addColorStop(0.6, props.color + '22')
  grad.addColorStop(1,   props.color + '00')

  chart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: props.label,
        data: values,
        borderColor: props.color,
        borderWidth: 2,
        backgroundColor: grad,
        fill: true,
        tension: 0.4,
        pointRadius: labels.length > 20 ? 0 : 3,
        pointBackgroundColor: props.color,
        pointHoverRadius: 5,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600, easing: 'easeOutQuart' },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1a1a24',
          borderColor: '#22222f',
          borderWidth: 1,
          titleColor: '#888899',
          bodyColor: '#e8e8f0',
          padding: 10,
          callbacks: {
            label: (ctx) => ` ${Number(ctx.raw).toLocaleString('ru-RU', { minimumFractionDigits: 2 })}`,
          },
        },
      },
      scales: {
        x: {
          grid: { color: '#22222f', drawBorder: false },
          ticks: { color: '#555566', font: { size: 11 }, maxTicksLimit: 8 },
          border: { display: false },
        },
        y: {
          grid: { color: '#22222f', drawBorder: false },
          ticks: {
            color: '#555566',
            font: { size: 11 },
            callback: (v) => v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v,
          },
          border: { display: false },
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
.chart-wrap {
  position: relative;
  height: v-bind('height + "px"');
  width: 100%;
}
canvas { width: 100% !important; height: 100% !important; }
</style>
