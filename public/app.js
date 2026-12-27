const { createElement: h, useState, useEffect } = React;
const base = '/api/matches/demo';
async function api(url, body, token) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) } : undefined);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
}
const field = (name, label, type = 'text') => h('input', { name, type, placeholder: label, 'aria-label': label, required: true });
const onSubmit = fn => e => { e.preventDefault(); const f = e.target; fn(Object.fromEntries(new FormData(f)), () => f.reset()); };

function App() {
  const [feed, setFeed] = useState([]), [chat, setChat] = useState([]), [board, setBoard] = useState([]);
  const [note, setNote] = useState(''), [online, setOnline] = useState(false), [answer, setAnswer] = useState('');
  const [auth, setAuth] = useState(() => JSON.parse(localStorage.getItem('auth') || 'null'));
  const run = p => p.catch(e => setNote(e.message));
  const loadBoard = () => run(api(base + '/leaderboard').then(d => setBoard(d.leaderboard)));
  const loadChat = () => run(api(base + '/chat').then(d => setChat(d.messages)));

  useEffect(() => {
    let ws, timer, since = 0, stop = false;
    function connect() {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${since}`);
      ws.onopen = () => { setOnline(true); loadChat(); loadBoard(); };
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.type === 'ball') { since = m.seq; setFeed(f => [m, ...f].slice(0, 30)); }
        if (m.type === 'commentary') setFeed(f => f.map(b => b.seq === m.seq ? { ...b, commentary: m.text } : b));
        if (m.type === 'chat') setChat(c => [...c, m].slice(-30));
        if (m.type === 'leaderboard') loadBoard();
      };
      ws.onclose = () => { setOnline(false); if (!stop) timer = setTimeout(connect, 1000); };
    }
    run(api('/api/matches').then(d => { since = Math.max(0, (d.matches[0].state?.seq || 0) - 30); }))
      .then(() => { if (!stop) connect(); });
    return () => { stop = true; clearTimeout(timer); ws?.close(); };
  }, []);

  const b = feed[0];
  const open = !b ? { innings: 1, over: 1 } : b.inningsOver || b.over === 20 ? { innings: b.innings + 1, over: 1 } : { innings: b.innings, over: b.over + 1 };
  const inns = b ? feed.filter(x => x.innings === b.innings) : [];
  const overNos = [...new Set(inns.map(x => x.over))].slice(0, 3);
  const balls = n => inns.filter(x => x.over === n).reverse();
  const askNow = question => run(api(base + '/ask', { question }, auth.token).then(d => setAnswer(d.answer)));
  const speak = () => {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return setNote('Voice not supported in this browser');
    const r = new R();
    r.lang = 'en-IN';
    r.onresult = ev => askNow(ev.results[0][0].transcript);
    r.onerror = ev => setNote('Voice error: ' + ev.error);
    r.start();
  };
  const login = e => {
    e.preventDefault();
    const mode = e.nativeEvent.submitter.value;
    run(api('/api/auth/' + mode, Object.fromEntries(new FormData(e.target))).then(d => { localStorage.setItem('auth', JSON.stringify(d)); setAuth(d); setNote(''); }));
  };

  return h(React.Fragment, null,
    h('header', { 'aria-live': 'polite' }, b ? [h('div', { key: 1 }, `${b.team}, innings ${b.innings}`), h('b', { key: 2 }, `${b.total}/${b.wickets}`),
      h('div', { key: 3 }, `Overs ${b.overs}, run rate ${b.runRate}`)] : 'Waiting for the first ball…',
      h('div', null, online ? 'Live' : 'Reconnecting…')),
    h('p', { role: 'alert' }, note),
    !auth ? h('form', { onSubmit: login },
      h('input', { name: 'name', placeholder: 'Name (sign up only)', 'aria-label': 'Name' }), field('email', 'Email', 'email'), field('password', 'Password', 'password'),
      h('button', { value: 'login' }, 'Log in'), ' ', h('button', { value: 'signup' }, 'Sign up'))
      : h('button', { onClick: () => { localStorage.removeItem('auth'); setAuth(null); } }, 'Log out ' + auth.user.name),
    auth && h('section', null, h('h2', null, `Runs in over ${open.over}, innings ${open.innings}?`),
      ['0-5', '6-10', '11+'].map(bucket => h('button', { key: bucket, onClick: () => run(api(base + '/predictions', { ...open, bucket }, auth.token).then(() => setNote(`Predicted ${bucket} for over ${open.over}`))) }, bucket))),
    h('section', null, h('h2', null, 'Recent overs'), overNos.length ? overNos.map(n => h('div', { key: n },
      h('p', null, `Over ${n}: ${balls(n).reduce((t, x) => t + x.runs, 0)} runs`),
      balls(n).map(x => h('span', { key: x.seq, className: 'ball' }, x.wicket ? 'W' : x.wide ? 'Wd' : x.runs)))) : h('p', null, 'Waiting for the first ball…')),
    h('section', null, h('h2', null, 'Ball by ball'), h('ul', { className: 'scroll' }, feed.slice(0, 12).map(x => h('li', { key: x.seq }, h('strong', null, `Over ${x.over}: `), x.commentary)))),
    auth && h('section', null, h('h2', null, 'Ask the match'),
      ['What is the score?', 'Who is the top scorer?', 'Most wickets?', 'Last over?'].map(q => h('button', { key: q, onClick: () => askNow(q) }, q)),
      h('form', { onSubmit: onSubmit(v => askNow(v.question)) }, field('question', 'Or type your question'), h('button', null, 'Ask'), h('button', { type: 'button', onClick: speak }, 'Speak')),
      h('p', { 'aria-live': 'polite' }, answer)),
    h('section', null, h('h2', null, 'Leaderboard'), board.length ? h('ol', null, board.map(u => h('li', { key: u._id }, `${u.name}: ${u.points}`))) : h('p', null, 'No predictions yet. Make the first one.')),
    h('section', null, h('h2', null, 'Fan chat'),
      h('ul', { className: 'scroll' }, chat.length ? chat.slice(-8).map(m => h('li', { key: m.id }, h('strong', null, m.name + ': '), m.text)) : h('li', null, 'No messages yet.')),
      auth && h('form', { onSubmit: onSubmit((v, reset) => run(api(base + '/chat', v, auth.token).then(() => { reset(); setNote(''); }))) }, field('text', 'Message'), h('button', null, 'Send'))));
}
ReactDOM.createRoot(document.getElementById('root')).render(h(App));