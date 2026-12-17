/* Visual configuration only. No application state, routes or data are changed. */
(() => {
  const styles = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
  const token = (name, fallback) => styles?.getPropertyValue(name).trim() || fallback;
  const palette = Object.freeze({
    emerald: token('--green', '#34d399'), rise: token('--chart-up', '#fb7185'), fall: token('--chart-down', '#34d399'),
    blue: token('--blue', '#60a5fa'), violet: token('--violet', '#a78bfa'), gold: token('--amber', '#fbbf24'),
    text: token('--text', '#e9f1fc'), secondary: token('--text-secondary', '#b1c1d6'), muted: token('--muted', '#8fa2bc'),
    background: token('--chart-bg', '#090f19'), grid: token('--chart-grid', 'rgba(158,190,229,.075)'),
    axis: token('--chart-axis', 'rgba(158,190,229,.18)'), tooltip: token('--chart-tooltip', 'rgba(13,23,37,.91)')
  });
  const axis = {
    axisLine: {lineStyle: {color: palette.axis}}, axisTick: {show: false},
    axisLabel: {color: palette.muted, fontSize: 10, fontFamily: token('--mono', 'monospace')},
    splitLine: {lineStyle: {color: palette.grid, type: 'dashed'}}
  };
  const common = {
    backgroundColor: palette.background, animation: false,
    textStyle: {color: palette.secondary, fontFamily: token('--sans', 'system-ui')},
    tooltip: {
      trigger: 'axis', axisPointer: {type: 'cross', lineStyle: {color: 'rgba(110,231,183,.35)', type: 'dashed'}},
      backgroundColor: palette.tooltip, borderColor: 'rgba(195,218,248,.15)', borderWidth: 1, padding: [11,15],
      textStyle: {color: palette.text, fontSize: 12}, confine: true, renderMode: 'html', className: 'terminal-chart-tooltip',
      extraCssText: 'backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-radius:8px;box-shadow:0 18px 48px rgba(0,0,0,.45);'
    },
    legend: {textStyle: {color: palette.muted, fontSize: 10}, top: 8, inactiveColor: '#40536b', itemWidth: 12, itemHeight: 7},
    toolbox: {right: 10, top: 4, iconStyle: {borderColor: palette.muted}, emphasis: {iconStyle: {borderColor: palette.emerald}},
      feature: {restore: {}, saveAsImage: {pixelRatio: 2, backgroundColor: palette.background}}}
  };
  const areaGradient = color => ({type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
    colorStops: [{offset: 0, color: /^#[\da-f]{6}$/i.test(color) ? color + '24' : 'rgba(52,211,153,.14)'},
      {offset: 1, color: 'rgba(52,211,153,0)'}]});
  window.StockLensTheme = Object.freeze({palette, charts: {axis, common}, areaGradient});
})();
