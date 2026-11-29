const series = [
  {key: 'currentBalanceCents', label: '按过去习惯', color: '#c46b3c'},
  {key: 'budgetBalanceCents', label: '遵守预算', color: '#d2a23d', dashed: true},
];
const basisLabel = {observed:'流水推算',estimated:'估算',forecast:'预测'};
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const percent = number => Number(number.toFixed(3));

function tickStep(span) {
  const raw = Math.max(1, span / 4);
  const unit = 10 ** Math.floor(Math.log10(raw));
  return unit * [1, 2, 2.5, 5, 10].find(n => n * unit >= raw);
}

function scales(values) {
  const min = Math.min(...values), max = Math.max(...values);
  const padding = Math.max(100, (max - min) * .06);
  const step = tickStep(max - min + 2 * padding);
  const low = Math.floor((min - padding) / step) * step;
  const high = Math.ceil((max + padding) / step) * step;
  const y = value => percent((high - value) / (high - low) * 100);
  const ticks = [];
  for (let value = high; value >= low; value -= step) ticks.push({value, y: y(value)});
  return {y, ticks};
}

function seriesPath(points, key, x, y) {
  const path = [];
  let connected = false;
  points.forEach((point, i) => {
    if (!Number.isFinite(point[key])) { connected = false; return; }
    path.push(`${connected ? 'L' : 'M'}${x(i)},${y(point[key])}`);
    connected = true;
  });
  return path.join(' ');
}

const style = `<style>
finance-forecast-chart{display:block;min-width:0;color:var(--ink)}
finance-forecast-chart .fc-legend,finance-forecast-chart .fc-readout,finance-forecast-chart output{display:flex;align-items:center;flex-wrap:wrap;gap:8px 18px;font-variant-numeric:tabular-nums;font-size:13px}
.forecast-panel details summary{font-size:13px;color:var(--muted);cursor:pointer}
.fc-model-details{display:grid;grid-template-columns:max-content 1fr;gap:6px 18px;font-size:13px}.fc-model-details dt{color:var(--muted)}.fc-model-details dd{margin:0}
finance-forecast-chart .fc-legend{margin:3px 0 18px}
finance-forecast-chart .fc-legend i{display:inline-block;width:22px;border-top:3px solid;margin-right:6px;vertical-align:middle}
finance-forecast-chart .fc-grid{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 8px;margin:0 4px}
finance-forecast-chart .fc-axis,finance-forecast-chart .fc-plot{position:relative;height:clamp(165px,23vw,260px)}
finance-forecast-chart .fc-axis{font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
finance-forecast-chart .fc-axis span{position:absolute;right:0;transform:translateY(-50%);white-space:nowrap}
finance-forecast-chart .fc-plot{touch-action:pan-y;cursor:crosshair}
finance-forecast-chart .fc-plot:focus-visible{outline:2px solid var(--accent,#3367a1);outline-offset:3px}
finance-forecast-chart .fc-plot svg{display:block;width:100%;height:100%;overflow:visible}
finance-forecast-chart .fc-dates{grid-column:2;position:relative;height:21px;margin-top:5px;font-size:11px;color:var(--muted)}
finance-forecast-chart .fc-dates span{position:absolute;transform:translateX(-50%);white-space:nowrap}
finance-forecast-chart .fc-dates span:first-child{transform:none}finance-forecast-chart .fc-dates span:last-child{transform:translateX(-100%)}
finance-forecast-chart .fc-readout{margin-top:10px}finance-forecast-chart .fc-readout span{white-space:nowrap}
finance-forecast-chart .fc-readout input{font-size:13px;min-height:34px;width:auto}
@media(max-width:620px){finance-forecast-chart .fc-dates span:nth-child(even):not(:last-child){display:none}}
</style>`;

export function forecastChart(points, fmt) {
  const values = points.flatMap(point => series.map(s => point[s.key])).filter(Number.isFinite);
  if (!values.length) return '<div class="empty-chart">暂无可绘制的余额预测</div>';
  const first = points[0], last = points.at(-1);
  const time = date => Date.parse(`${date}T00:00:00Z`);
  const start = time(first.date), span = time(last.date) - start;
  const x = i => span ? percent((time(points[i].date) - start) / span * 100) : 0;
  const {y, ticks} = scales(values);
  const cell = v => Number.isFinite(v) ? fmt(v) : '—';
  const table = points.map((p,i) => [p.date, x(i), ...series.map(s => cell(p[s.key])),
    ...series.map(s => Number.isFinite(p[s.key]) ? y(p[s.key]) : null), i === 0 ? '余额起点' : basisLabel[p.basis] ?? '']);
  const forecastIndex = points.findIndex(p => p.basis === 'forecast');
  const boundary = forecastIndex > 1 ? `<line x1="${x(forecastIndex)}%" x2="${x(forecastIndex)}%" y1="0" y2="100%" stroke="var(--muted)" stroke-dasharray="5 4"><title>预测开始</title></line>` : '';
  const legend = series.map(s => `<span><i style="border-color:${s.color};border-top-style:${s.dashed ? 'dashed' : 'solid'}"></i>${s.label}</span>`).join('');
  const axis = ticks.map(t => `<span style="top:${t.y}%">${escape(fmt(t.value)).replace(/\.00$/, '')}</span>`).join('');
  const longest = Math.max(...ticks.map(t => String(fmt(t.value)).length));
  const grid = ticks.map(t => `<line x1="0" x2="100%" y1="${t.y}%" y2="${t.y}%" stroke="${t.value === 0 ? 'var(--muted)' : 'var(--line,#dbe1e8)'}"/>`).join('');
  const paths = series.map(s => `<path d="${seriesPath(points,s.key,x,y)}" fill="none" stroke="${s.color}" stroke-width="${s.dashed ? 2 : 2.8}" ${s.dashed ? 'stroke-dasharray="6 4"' : ''} stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`).join('');
  const markers = series.map((s,i) => `<circle data-marker="${i}" cx="0%" cy="${table[0][4+i] ?? 0}%" r="${s.dashed ? 2.5 : 4}" stroke="${s.color}" stroke-width="2" fill="white" visibility="${table[0][4+i] === null ? 'hidden' : 'visible'}"/>`).join('');
  const n = Math.min(7, points.length);
  const dates = Array.from({length:n}, (_,tick) => {
    const i = Math.round(tick * (points.length - 1) / Math.max(1, n - 1));
    return `<span style="left:${x(i)}%">${escape(points[i].date.slice(2,7).replace('-','/'))}</span>`;
  }).join('');
  return `<finance-forecast-chart data-points="${escape(JSON.stringify(table))}">${style}
    <div class="fc-legend">${legend}</div><div class="fc-grid">
    <div class="fc-axis" aria-hidden="true" style="min-width:${longest}ch">${axis}</div>
    <div class="fc-plot" role="slider" tabindex="0" aria-label="按日期查看两种余额预测" aria-valuemin="0" aria-valuemax="${points.length-1}" aria-valuenow="0" aria-valuetext="${escape(table[0][0])}">
      <svg aria-hidden="true">${grid}${boundary}<svg viewBox="0 0 100 100" preserveAspectRatio="none">${paths}</svg><line data-cursor x1="0%" x2="0%" y1="0" y2="100%" stroke="var(--muted)" stroke-dasharray="2 4"/>${markers}</svg></div>
    <div class="fc-dates" aria-hidden="true">${dates}</div></div>
    <div class="fc-readout"><input type="date" aria-label="查看预测日期" min="${first.date}" max="${last.date}" value="${first.date}">
    <span data-basis>${escape(table[0][6])}</span><output>${series.map((s,i) => `<span>${s.label} <b style="color:${s.color}">${escape(table[0][i+2])}</b></span>`).join('')}</output></div></finance-forecast-chart>`;
}

if (typeof customElements !== 'undefined' && !customElements.get('finance-forecast-chart')) {
  customElements.define('finance-forecast-chart', class extends HTMLElement {
    connectedCallback() {
      if (this.points) return;
      this.points = JSON.parse(this.dataset.points);
      this.plot = this.querySelector('.fc-plot');
      this.picker = this.querySelector('input');
      this.markers = this.querySelectorAll('[data-marker]');
      this.readout = this.querySelectorAll('output b');
      this.cursor = this.querySelector('[data-cursor]');
      const byPointer = event => {
        const {left,width} = this.plot.getBoundingClientRect();
        if (width) this.chooseNearest((event.clientX-left) * 100 / width);
      };
      this.plot.addEventListener('pointermove', byPointer);
      this.plot.addEventListener('pointerdown', byPointer);
      this.plot.addEventListener('keydown', e => {
        const next = {ArrowLeft:this.index-1, ArrowRight:this.index+1, Home:0, End:this.points.length-1}[e.key];
        if (next !== undefined) {e.preventDefault();this.select(next);}
      });
      this.picker.addEventListener('change', () => {
        const date = this.picker.value;
        const at = this.points.findIndex(p => p[0] >= date);
        this.select(at < 0 ? this.points.length-1 : at);
      });
      this.select(0);
    }
    chooseNearest(position) {
      let left = 0, right = this.points.length-1;
      while (left < right) {
        const mid = Math.floor((left + right) / 2);
        if (this.points[mid][1] < position) left = mid+1; else right = mid;
      }
      const index = left && position-this.points[left-1][1] < this.points[left][1]-position ? left-1 : left;
      this.select(index);
    }
    select(index) {
      this.index = Math.max(0,Math.min(index,this.points.length-1));
      const [date, x, current, budget, currentY, budgetY, basis] = this.points[this.index];
      this.querySelector('[data-basis]').textContent = basis;
      this.picker.value = date;
      this.plot.setAttribute('aria-valuenow', this.index);
      this.plot.setAttribute('aria-valuetext', `${date}，按过去习惯 ${current}，遵守预算 ${budget}`);
      this.cursor.setAttribute('x1',`${x}%`);this.cursor.setAttribute('x2',`${x}%`);
      this.readout[0].textContent=current;this.readout[1].textContent=budget;
      [currentY,budgetY].forEach((y,i) => {
        this.markers[i].setAttribute('visibility', y === null ? 'hidden' : 'visible');
        this.markers[i].setAttribute('cx',`${x}%`);this.markers[i].setAttribute('cy',`${y ?? 0}%`);
      });
    }
  });
}
