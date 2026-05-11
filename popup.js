function send(msg) {
  return new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve));
}

function formatDuration(ms) {
  if (ms == null || isNaN(ms)) return '未知';
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s} 秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h} 小时 ${rm} 分钟`;
}

async function refresh() {
  const res = await send({ type: 'getStatus' });
  if (!res?.ok) return;
  const { tab, lastActive, kept, favorited, settings } = res.data;
  document.getElementById('tab-title').textContent = tab?.title || '(无标题)';
  document.getElementById('tab-url').textContent = tab?.url || '';

  const meta = document.getElementById('meta');
  const idleMs = lastActive ? Date.now() - lastActive : null;
  const limitMs = Math.max(1, Number(settings.inactiveMinutes) || 60) * 60 * 1000;
  const remain = lastActive ? limitMs - idleMs : null;

  meta.innerHTML = '';
  const items = [
    `状态：${kept ? '已永久保留 ✅' : '受自动关闭管理'}${favorited ? ' · 已收藏 ⭐' : ''}`,
    `不活跃时长：${formatDuration(idleMs)}`,
    `配置上限：${settings.inactiveMinutes} 分钟`,
    kept ? '' : `剩余：${remain != null && remain > 0 ? formatDuration(remain) : '随时可能关闭'}`
  ].filter(Boolean);
  for (const t of items) {
    const div = document.createElement('div');
    div.textContent = t;
    meta.appendChild(div);
  }

  document.getElementById('keep-id').textContent = kept ? '取消永久保留' : '永久保留此 Tab';
  document.getElementById('favorite').textContent = favorited ? '取消收藏' : '收藏此 URL';
}

document.getElementById('keep-id').addEventListener('click', async () => {
  await send({ type: 'toggleKeepCurrentTab' });
  refresh();
});

document.getElementById('favorite').addEventListener('click', async () => {
  const res = await send({ type: 'toggleFavoriteCurrentTab' });
  if (!res?.ok) {
    const btn = document.getElementById('favorite');
    const original = btn.textContent;
    btn.textContent = res?.error || '收藏失败';
    setTimeout(() => { btn.textContent = original; }, 2000);
    return;
  }
  refresh();
});

document.getElementById('open-favorites').addEventListener('click', async () => {
  const btn = document.getElementById('open-favorites');
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '打开中…';
  const res = await send({ type: 'openFavorites' });
  if (res?.ok) {
    const { opened, skipped } = res.data || {};
    btn.textContent = `已打开 ${opened}，跳过 ${skipped}`;
  } else {
    btn.textContent = '打开失败：' + (res?.error || '未知');
  }
  setTimeout(() => {
    btn.textContent = original;
    btn.disabled = false;
  }, 2500);
});

document.getElementById('check-now').addEventListener('click', async () => {
  await send({ type: 'checkNow' });
  refresh();
});

document.getElementById('open-options').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

refresh();
