(function (root) {
  'use strict';

  const hours = Array.from({ length: 12 }, (_, index) => index + 6);
  const groups = [
    { name: 'North · Wheat', start: 6, end: 13, preferred: 6, need: 4 },
    { name: 'East · Onion', start: 7, end: 15, preferred: 7, need: 4 },
    { name: 'South · Chickpea', start: 9, end: 16, preferred: 14, need: 3 },
    { name: 'West · Vegetables', start: 10, end: 18, preferred: 15, need: 4 },
  ];
  const batchKw = 30;
  const waterPerBatch = 48;
  const scenarios = {
    clear: { label: 'Clear sky', weather: [0.13, 0.09, 0.16], limit: 90, water: 720 },
    cloud: { label: 'Midday clouds', weather: [0.22, 0.85, 0.40], limit: 90, water: 720 },
    water: { label: 'Water restriction', weather: [0.17, 0.25, 0.20], limit: 90, water: 480 },
    feeder: { label: 'Feeder derating', weather: [0.29, 0.29, 0.34], limit: 30, water: 720 },
  };

  // Seeded synthetic training days. Inputs are cloud fractions in three dayparts.
  function createDays(count, seed) {
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    return Array.from({ length: count }, () => {
      const cloud = [random(), random(), random()];
      const solar = hours.map((hour, index) => {
        const envelope = Math.sin(Math.PI * (hour + 0.5 - 6) / 12) ** 1.65;
        const transmission = 1 - 0.79 * cloud[Math.floor(index / 4)] ** 1.25;
        const variation = 0.94 + 0.12 * random();
        return Math.min(120, 120 * envelope * transmission * variation);
      });
      return { cloud, solar };
    });
  }

  const trainingDays = createDays(400, 2036);

  function forecast(weather) {
    const neighbors = trainingDays.map(day => ({
      day,
      distance: day.cloud.reduce((total, cloud, index) => total + (cloud - weather[index]) ** 2, 0),
    })).sort((a, b) => a.distance - b.distance).slice(0, 7);
    const weights = neighbors.map(({ distance }) => 1 / (0.005 + distance));
    const totalWeight = weights.reduce((total, weight) => total + weight, 0);
    return hours.map((_, index) => Math.round(neighbors.reduce((total, neighbor, n) =>
      total + neighbor.day.solar[index] * weights[n], 0) / totalWeight));
  }

  function allocateWater(cap) {
    const allowance = groups.map(() => 0);
    let remaining = Math.min(Math.floor(cap / waterPerBatch), groups.reduce((sum, group) => sum + group.need, 0));
    while (remaining > 0) {
      for (let i = 0; i < groups.length && remaining > 0; i += 1) {
        if (allowance[i] < groups[i].need) {
          allowance[i] += 1;
          remaining -= 1;
        }
      }
    }
    return allowance;
  }

  const isAvailable = (group, hour) => hour >= group.start && hour < group.end;
  const emptyPlan = () => hours.map(() => []);

  function fixedPlan(allowance, capacity) {
    const plan = emptyPlan();
    const remaining = [...allowance];
    hours.forEach((hour, index) => {
      groups.forEach((group, g) => {
        if (!isAvailable(group, hour) || !remaining[g] || plan[index].length >= capacity) return;
        if (hour < group.preferred && group.end - hour > remaining[g]) return;
        plan[index].push(g);
        remaining[g] -= 1;
      });
    });
    return plan;
  }

  // A state records each group's scheduled hours. Among equivalent states,
  // keep the least grid-intensive prefix and reconstruct the winning plan.
  function solarPlan(allowance, capacity, solar) {
    let states = new Map([['0,0,0,0', { counts: [0, 0, 0, 0], cost: 0, served: 0 }]]);
    hours.forEach((hour, index) => {
      const next = new Map();
      const options = Array.from({ length: 1 << groups.length }, (_, mask) =>
        groups.map((_, g) => g).filter(g => (mask & (1 << g)) !== 0))
        .filter(option => option.length <= capacity && option.every(g => isAvailable(groups[g], hour)));
      for (const state of states.values()) {
        for (const option of options) {
          if (option.some(g => state.counts[g] >= allowance[g])) continue;
          const counts = [...state.counts];
          option.forEach(g => { counts[g] += 1; });
          const key = counts.join(',');
          const cost = state.cost + Math.max(0, option.length * batchKw - solar[index]);
          if (next.has(key) && next.get(key).cost <= cost) continue;
          next.set(key, { counts, cost, served: state.served + option.length, previous: state, option });
        }
      }
      states = next;
    });
    const unmet = state => state.counts.reduce((sum, count, g) => sum + (allowance[g] - count) ** 2, 0);
    let best = null;
    for (const state of states.values()) {
      if (!best || state.served > best.served || (state.served === best.served &&
        (unmet(state) < unmet(best) || (unmet(state) === unmet(best) && state.cost < best.cost)))) best = state;
    }
    const plan = emptyPlan();
    for (let index = hours.length - 1; index >= 0; index -= 1) {
      plan[index] = best.option;
      best = best.previous;
    }
    return plan;
  }

  function summarize(plan, solar) {
    const load = plan.map(slot => slot.length * batchKw);
    const energy = load.reduce((sum, kw) => sum + kw, 0);
    const solarUsed = load.reduce((sum, kw, index) => sum + Math.min(kw, solar[index]), 0);
    const batches = groups.map((_, group) => plan.filter(slot => slot.includes(group)).length);
    return { plan, load, energy, solarUsed, grid: energy - solarUsed, batches,
      water: energy / batchKw * waterPerBatch, solarShare: energy ? solarUsed / energy : 0 };
  }

  function simulate({ weather, limit, water }) {
    const solar = forecast(weather);
    const capacity = Math.floor(limit / batchKw);
    const allowance = allocateWater(water);
    return { solar, allowance,
      fixed: summarize(fixedPlan(allowance, capacity), solar),
      optimized: summarize(solarPlan(allowance, capacity, solar), solar) };
  }

  function syntheticMae() {
    const sample = createDays(80, 3361);
    return sample.reduce((total, day) => total + forecast(day.cloud).reduce((sum, kw, index) =>
      sum + Math.abs(kw - day.solar[index]), 0), 0) / (sample.length * hours.length);
  }

  const model = { hours, groups, batchKw, waterPerBatch, scenarios, simulate, syntheticMae };
  if (typeof module !== 'undefined' && module.exports) module.exports = model;
  else root.SuryaModel = model;
})(globalThis);
