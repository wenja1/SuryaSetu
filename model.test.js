const test = require('node:test');
const assert = require('node:assert/strict');
const { hours, groups, batchKw, waterPerBatch, scenarios, simulate } = require('./dist/model');

test('published scenarios reproduce their modeled water delivery and grid imports', () => {
  const expected = { clear: [118, 0, 720], cloud: [138, 65, 720], water: [99, 0, 480], feeder: [73, 73, 576] };
  for (const [key, scenario] of Object.entries(scenarios)) {
    const { fixed, optimized } = simulate(scenario);
    assert.deepEqual([fixed.grid, optimized.grid, optimized.water], expected[key]);
    assert.equal(fixed.water, optimized.water);
  }
});

test('plans honor pumping windows, water caps, and feeder limits across control values', () => {
  const weather = [0.27, 0.91, 0.43];
  for (const limit of [30, 60, 90, 120]) {
    for (let water = 0; water <= 720; water += waterPerBatch) {
      const { fixed, optimized, solar, allowance } = simulate({ weather, limit, water });
      assert.ok(optimized.water >= fixed.water);
      if (optimized.water === fixed.water && optimized.batches.every((hours, i) => hours === fixed.batches[i])) {
        assert.ok(optimized.grid <= fixed.grid);
      }
      for (const plan of [fixed, optimized]) {
        assert.ok(plan.water <= water);
        assert.equal(plan.grid + plan.solarUsed, plan.energy);
        assert.equal(plan.water / waterPerBatch * batchKw, plan.energy);
        plan.plan.forEach((slot, index) => {
          assert.equal(new Set(slot).size, slot.length);
          assert.equal(slot.length * batchKw, plan.load[index]);
          assert.ok(plan.load[index] <= limit);
          assert.ok(solar[index] >= 0 && solar[index] <= 120);
          slot.forEach(group => assert.ok(hours[index] >= groups[group].start && hours[index] < groups[group].end));
        });
        plan.batches.forEach((scheduled, group) => assert.ok(scheduled <= allowance[group]));
      }
    }
  }
});
