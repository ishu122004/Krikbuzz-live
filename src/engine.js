const squad = s => s.split(' ');
export const TEAMS = [
  { name: 'Kovai Kings', players: squad('Arun Bala Charan Dinesh Ezhil Farooq Guna Hari Irfan Jeeva Karthik') },
  { name: 'Madurai Mavericks', players: squad('Mani Naveen Prabhu Rahul Sanjay Tarun Uday Vimal Yusuf Ashwin Vetri') }
];
const OUTCOMES = [0,0,0,1,1,1,1,1,2,2,4,4,6,'W','wd'];
export const randomOutcome = () => OUTCOMES[Math.floor(Math.random() * OUTCOMES.length)];

export function nextBall(last, outcome) {
  const fresh = !last || last.inningsOver;
  const innings = !last ? 1 : last.innings + (last.inningsOver ? 1 : 0);
  const side = (innings - 1) % 2;
  const bat = TEAMS[side], bowl = TEAMS[1 - side];
  const p = fresh ? { total: 0, wickets: 0, legalBalls: 0, overRuns: 0, nextStriker: bat.players[0], nextOther: bat.players[1] } : last;
  const wide = outcome === 'wd', wicket = outcome === 'W';
  const runs = wide ? 1 : wicket ? 0 : outcome;
  const over = Math.floor(p.legalBalls / 6) + 1;
  const legalBalls = p.legalBalls + (wide ? 0 : 1);
  const wickets = p.wickets + (wicket ? 1 : 0);
  const overEnd = !wide && legalBalls % 6 === 0;
  const inningsOver = wickets === 10 || legalBalls === 120;
  const startOfOver = !last || fresh || last.overEnd;
  let a = p.nextStriker, b = p.nextOther;
  const striker = a;
  if (wicket) a = bat.players[wickets + 1] ?? '';
  if (!wide && runs % 2) [a, b] = [b, a];
  if (overEnd) [a, b] = [b, a];
  return {
    seq: (last?.seq ?? 0) + 1, innings, team: bat.name, over, striker,
    bowler: bowl.players[10 - ((over - 1) % 5)], runs, wide, wicket,
    total: p.total + runs, wickets, legalBalls,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    runRate: legalBalls ? Number(((p.total + runs) * 6 / legalBalls).toFixed(2)) : 0,
    overRuns: (startOfOver ? 0 : p.overRuns) + runs,
    overEnd, inningsOver, nextStriker: a, nextOther: b
  };
}

// The only over a fan may predict: the next one that has not started.
export function openOver(last) {
  if (!last) return { innings: 1, over: 1 };
  if (last.inningsOver || last.over === 20) return { innings: last.innings + 1, over: 1 };
  return { innings: last.innings, over: last.over + 1 };
}
export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = r => r <= 5 ? '0-5' : r <= 10 ? '6-10' : '11+';
export const points = (guess, actual) =>
  [10, 3, 0][Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(actual))];

export function stats(balls) {
  const bat = {}, bowl = {};
  let fours = 0, sixes = 0;
  for (const x of balls) {
    bat[x.striker] = (bat[x.striker] || 0) + (x.wide ? 0 : x.runs);
    bowl[x.bowler] = (bowl[x.bowler] || 0) + (x.wicket ? 1 : 0);
    if (x.runs === 4) fours++;
    if (x.runs === 6) sixes++;
  }
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
  return { bat, bowl, fours, sixes, topBat: top(bat), topBowl: top(bowl), last: balls.at(-1) };
}
