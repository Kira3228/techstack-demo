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
  data:     { type: Array, default: () => [] },
  labelKey: { type: String, default: 'period' },
  valueKey: { type: String, default: 'revenue' },
  label:    { type: String, default: 'Value' },
  color:    { type: String, default: '#6c63ff' },
  height:   { type: Number, default: 220 },
})

const canvas = ref(null)
let chart = null

function buildChart() {
  if (!canvas.value) return
  if (chart) { chart.destroy(); chart = null }

  const labels = props.data.map(d => String(d[props.labelKey] || '').slice(0, 10))
  const values = props.data.map(d => parseFloat(d[props.valueKey]) || 0)

  chart = new Chart(canvas.value, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: props.label,
        data: values,
        backgroundColor: props.color + '99',
        hoverBackgroundColor: props.color,
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 500 },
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
          grid: { display: false },
          ticks: { color: '#555566', font: { size: 11 }, maxTicksLimit: 10 },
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
.chart-wrap { position: relative; height: v-bind('height + "px"'); width: 100%; }
canvas { width: 100% !important; height: 100% !important; }
</style>
