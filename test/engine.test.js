import test from 'node:test';
import assert from 'node:assert';
import { nextBall, openOver, points } from '../src/engine.js';
import { ask } from '../src/ai.js';

const play = list => list.reduce((all, o) => [...all, nextBall(all.at(-1), o)], []);
test('wides add runs but not legal balls', () => {
  const b = play(['wd', 1, 1, 1, 1, 1, 1]).at(-1);
  assert.deepEqual([b.total, b.overs, b.overEnd, b.overRuns], [7, '1.0', true, 7]);
});
test('ten wickets ends the innings', () => {
  const all = play([...Array(10).fill('W'), 4]);
  assert.equal(all[9].inningsOver, true);
  assert.deepEqual([all[10].innings, all[10].total, all[10].seq], [2, 4, 11]);
});
test('prediction window and points', () => {
  assert.deepEqual(openOver(play([1]).at(-1)), { innings: 1, over: 2 });
  assert.deepEqual([points('0-5', '0-5'), points('0-5', '6-10'), points('0-5', '11+')], [10, 3, 0]);
});
test('ask uses data and refuses the rest', async () => {
  const balls = play([4, 2]);
  assert.match(await ask('Who is the top scorer?', balls), /Arun.*6 runs/);
  assert.match(await ask('What is his strike rate?', balls), /can’t answer/);
});
