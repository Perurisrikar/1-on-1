// Load after the main script
(() => {
  const css = document.createElement('style');
  css.textContent = '.msg.mine small::after{content:" ✓"}.msg.mine[data-seen] small::after{content:" ✓✓ Seen"}.live{padding:4px 20px;font-size:12.5px;color:var(--text-muted);min-height:27px}';
  document.head.append(css);

  const baseBubble = bubble;
  bubble = (box, who, m, ...rest) => { baseBubble(box, who, m, ...rest); box.lastElementChild.dataset.id = m.id; };

  async function enhance() {
    const box = document.getElementById('box');
    const line = document.createElement('div');
    line.className = 'live';
    document.querySelector('.chat-status').after(line);

    const s = await rpc('tk_status', { p_tok: token });
    if (!s || !box.isConnected) return;

    let seen = s.seen, online = false, typingUntil = 0, sentTyping = 0, marked = 0, newestMine = 0, typingTimer;
    const ch = db.channel('tk-' + s.channel, { config: { presence: { key: String(s.me) } } });
    const signal = event => ch.send({ type: 'broadcast', event, payload: {} });
    const show = () => line.textContent = Date.now() < typingUntil ? 'Typing…' : online ? 'Online' : 'Offline';
    const paint = () => box.querySelectorAll('.msg.mine').forEach(n => n.toggleAttribute('data-seen', +n.dataset.id <= seen));

    async function sync() {
      paint();
      const mine = Math.max(0, ...[...box.querySelectorAll('.msg.mine')].map(n => +n.dataset.id));
      if (mine > newestMine) { newestMine = mine; signal('new'); }
      if (document.hidden) return;
      const theirs = Math.max(0, ...[...box.querySelectorAll('.msg:not(.mine)')].map(n => +n.dataset.id));
      if (theirs > marked) {
        marked = theirs;
        await rpc('tk_seen', { p_tok: token, p_id: theirs });
        signal('seen');
      }
    }

    ch.on('broadcast', { event: 'new' }, () => {
        typingUntil = 0; show();
        document.dispatchEvent(new Event('visibilitychange')); // makes the chat fetch now
      })
      .on('broadcast', { event: 'seen' }, async () => {
        const d = await rpc('tk_status', { p_tok: token });
        if (d) { seen = d.seen; paint(); }
      })
      .on('broadcast', { event: 'typing' }, () => {
        typingUntil = Date.now() + 3000; show();
        clearTimeout(typingTimer); typingTimer = setTimeout(show, 3100);
      })
      .on('presence', { event: 'sync' }, () => {
        online = Object.keys(ch.presenceState()).some(k => k !== String(s.me));
        show();
      })
      .subscribe(async status => {
        if (status === 'SUBSCRIBED') { await ch.track({}); signal('new'); }
      });

    document.querySelector('.chat-composer textarea').addEventListener('input', () => {
      if (Date.now() - sentTyping > 1500) { sentTyping = Date.now(); signal('typing'); }
    });
    const watcher = new MutationObserver(sync);
    watcher.observe(box, { childList: true });
    document.addEventListener('visibilitychange', sync);
    cleanupFns.push(() => {
      watcher.disconnect();
      document.removeEventListener('visibilitychange', sync);
      clearTimeout(typingTimer);
      db.removeChannel(ch);
    });
    sync();
    show();
  }

  const baseChat = showChat;
  showChat = () => { baseChat(); enhance(); };
  if (token && !admin) showChat();
})();
