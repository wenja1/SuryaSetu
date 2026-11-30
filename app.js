'use strict';

const { hours, groups, waterPerBatch, scenarios, simulate, syntheticMae } = SuryaModel;
const byId = id => document.getElementById(id);
const clouds = ['morning', 'midday', 'evening'].map(byId);
const limit = byId('limit');
const water = byId('water');
const canvas = byId('power-chart');
const format = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const qty = (value, unit) => `${format.format(value)} ${unit}`;
const time = hour => `${String(hour).padStart(2, '0')}:00`;
const windowLabel = (start, end) => `${time(start)}–${time(end)}`;
let preset = 'clear';
let mode = 'optimized';
let config;
let result;
let pending;

function choose(key) {
  const scenario = scenarios[key];
  preset = key;
  clouds.forEach((input, index) => { input.value = Math.round(scenario.weather[index] * 100); });
  limit.value = scenario.limit;
  water.value = scenario.water;
  queueRender();
}

function queueRender() {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    config = { weather: clouds.map(input => Number(input.value) / 100), limit: Number(limit.value), water: Number(water.value) };
    clouds.forEach(input => { byId(`${input.id}-value`).value = `${input.value}%`; });
    byId('water-value').value = qty(config.water, 'm³');
    document.querySelectorAll('[data-preset]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.preset === preset));
    });
    result = simulate(config);
    renderResults();
  });
}

function renderResults() {
  const { fixed, optimized } = result;
  const demand = groups.reduce((total, group) => total + group.need * waterPerBatch, 0);
  const remaining = demand - optimized.water;
  const sameDelivery = fixed.water === optimized.water;
  const delta = fixed.grid - optimized.grid;
  const title = preset ? scenarios[preset].label : 'Custom scenario';
  byId('scenario-summary').textContent = `${title} · ${config.limit} kW feeder limit`;
  const metrics = [
    ['Solar share', `${format.format(optimized.solarShare * 100)}%`, `${format.format(fixed.solarShare * 100)}% in fixed plan`],
    ['Grid import', qty(optimized.grid, 'kWh'), `${qty(fixed.grid, 'kWh')} in fixed plan`],
    ['Water delivered', qty(optimized.water, 'm³'), `of ${qty(demand, 'm³')} requested`],
  ];
  byId('metrics').innerHTML = metrics.map(([label, value, context]) =>
    `<div class="metric"><p>${label}</p><strong>${value}</strong><span>${context}</span></div>`).join('');

  const banner = byId('outcome');
  const waterDenied = demand - result.allowance.reduce((sum, hours) => sum + hours * waterPerBatch, 0);
  const feederDenied = remaining - waterDenied;
  const shortages = [waterDenied && `${qty(waterDenied, 'm³')} above the water cap`,
    feederDenied && `${qty(feederDenied, 'm³')} blocked by feeder limits and run windows`].filter(Boolean);
  const sameGroups = optimized.batches.every((count, group) => count === fixed.batches[group]);
  let comparison;
  if (optimized.water === 0) comparison = 'Neither schedule runs pumps at this water cap.';
  else if (!sameDelivery) comparison = `The solar-aware plan delivers ${qty(optimized.water - fixed.water, 'm³')} more water than the fixed timetable, so the grid totals reflect different delivery volumes.`;
  else if (!sameGroups) comparison = 'Both plans deliver the same total volume. The solar-aware plan distributes that water differently across pump groups.';
  else if (delta > 0) comparison = `Shifting pump hours avoids ${qty(delta, 'kWh')} of grid import at the same water delivery.`;
  else comparison = 'Both plans use the same grid energy and deliver the same volume.';
  banner.textContent = shortages.length ? `${comparison} Unserved request: ${shortages.join(' and ')}.` : comparison;
  banner.classList.toggle('warning', remaining > 0);

  function runWindows(plan, groupIndex) {
    const windows = [];
    plan.forEach((slot, hourIndex) => {
      if (!slot.includes(groupIndex)) return;
      const hour = hours[hourIndex];
      const previous = windows[windows.length - 1];
      if (previous && previous[1] === hour) previous[1] = hour + 1;
      else windows.push([hour, hour + 1]);
    });
    return windows.map(range => windowLabel(...range)).join(', ') || 'Unscheduled';
  }
  const schedule = groups.map((group, index) =>
    `<tr><th scope="row">${group.name}</th><td>${windowLabel(group.start, group.end)}</td><td>${runWindows(fixed.plan, index)}</td><td>${runWindows(optimized.plan, index)}</td><td>${optimized.batches[index]} of ${group.need} h</td><td>${qty(optimized.batches[index] * waterPerBatch, 'm³')}</td></tr>`);
  byId('schedule-data').innerHTML = makeTable(['Pump group', 'Available (IST)', 'Fixed run times (IST)', 'Solar-aware run times (IST)', 'Solar-aware hours met', 'Solar-aware water'], schedule);
  renderChartMode();
}

function makeTable(headings, rows) {
  return `<table><thead><tr>${headings.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function renderChartMode() {
  const plan = result[mode];
  const data = hours.map((hour, index) => `<tr><th scope="row">${time(hour)}</th><td>${result.solar[index]}</td><td>${plan.load[index]}</td><td>${Math.max(0, plan.load[index] - result.solar[index])}</td></tr>`);
  byId('hourly-data').innerHTML = makeTable(['Hour (IST)', 'Forecast solar (kW)', 'Pump load (kW)', 'Grid import (kW)'], data);
  drawChart();
}

function drawChart() {
  if (!result) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const left = 43;
  const top = 13;
  const base = height - 28;
  const space = (width - left - 10) / hours.length;
  const x = index => left + (index + 0.5) * space;
  const y = power => base - (base - top) * power / 120;
  ctx.font = '12px system-ui';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (const kw of [0, 30, 60, 90, 120]) {
    ctx.strokeStyle = '#dce6df';
    ctx.beginPath();
    ctx.moveTo(left, y(kw));
    ctx.lineTo(width - 6, y(kw));
    ctx.stroke();
    ctx.fillStyle = '#53665c';
    ctx.fillText(kw === 120 ? '120 kW' : kw, left - 5, y(kw));
  }
  const bars = Math.min(space * .62, 38);
  const loads = result[mode].load;
  hours.forEach((hour, i) => {
    const used = Math.min(loads[i], result.solar[i]);
    ctx.fillStyle = '#327b5d';
    ctx.fillRect(x(i) - bars / 2, y(used), bars, base - y(used));
    ctx.fillStyle = '#a8b9cf';
    ctx.fillRect(x(i) - bars / 2, y(loads[i]), bars, y(used) - y(loads[i]));
    if (width > 570 || i % 2 === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#53665c';
      ctx.fillText(time(hour), x(i), base + 15);
    }
  });
  ctx.strokeStyle = '#bf7e22';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  result.solar.forEach((power, index) => { if (index === 0) ctx.moveTo(x(index), y(power)); else ctx.lineTo(x(index), y(power)); });
  ctx.stroke();
}

function downloadCsv() {
  if (!result) return;
  const rows = [['Hour IST', 'Morning cloud %', 'Midday cloud %', 'Afternoon cloud %', 'Feeder limit kW', 'Daily water cap m3', 'Forecast solar kW', 'Fixed load kW', 'Fixed grid kWh', 'Fixed water m3', 'Fixed groups', 'Solar-aware load kW', 'Solar-aware grid kWh', 'Solar-aware water m3', 'Solar-aware groups']];
  const byHour = (plan, i) => [plan.load[i], Math.max(0, plan.load[i] - result.solar[i]), plan.plan[i].length * waterPerBatch,
    plan.plan[i].map(group => groups[group].name).join(' | ')];
  hours.forEach((hour, i) => rows.push([time(hour), ...config.weather.map(value => Math.round(value * 100)), config.limit, config.water,
    result.solar[i], ...byHour(result.fixed, i), ...byHour(result.optimized, i)]));
  const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'suryasetu-schedule.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

for (const [key, scenario] of Object.entries(scenarios)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = scenario.label;
  button.dataset.preset = key;
  button.addEventListener('click', () => choose(key));
  byId('presets').append(button);
}

for (const input of [...clouds, limit, water]) input.addEventListener('input', () => { preset = null; queueRender(); });
for (const button of document.querySelectorAll('[data-mode]')) button.addEventListener('click', () => {
  mode = button.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  if (result) renderChartMode();
});
byId('export').addEventListener('click', downloadCsv);
new ResizeObserver(drawChart).observe(canvas);
byId('error').textContent = qty(syntheticMae(), 'kW');
choose(preset);
