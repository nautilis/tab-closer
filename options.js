function send(msg) {
  return new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve));
}

const form = document.getElementById('settings-form');
const status = document.getElementById('save-status');
const favoritesList = document.getElementById('favorites-list');

async function loadSettings() {
  const res = await send({ type: 'getSettings' });
  if (!res?.ok) return;
  const s = res.data;
  form.inactiveMinutes.value = s.inactiveMinutes;
  form.checkIntervalMinutes.value = s.checkIntervalMinutes;
  form.pinnedAlwaysKeep.checked = !!s.pinnedAlwaysKeep;
  form.audibleAlwaysKeep.checked = !!s.audibleAlwaysKeep;
  form.keepActiveTab.checked = !!s.keepActiveTab;
  form.autoOpenOnStartup.checked = !!s.autoOpenOnStartup;
}

function sortFavoritesAsc(entries) {
  return entries.slice().sort((a, b) => {
    const oa = a[1].order ?? Number.MAX_SAFE_INTEGER;
    const ob = b[1].order ?? Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return (a[1].addedAt || 0) - (b[1].addedAt || 0);
  });
}

async function persistOrder(orderedUrls) {
  await send({ type: 'reorderFavorites', urls: orderedUrls });
}

async function loadFavorites() {
  const res = await send({ type: 'getFavorites' });
  favoritesList.innerHTML = '';
  if (!res?.ok) return;
  const entries = sortFavoritesAsc(Object.entries(res.data || {}));
  if (!entries.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = '暂无收藏。可在 popup 点击「收藏此 URL」加入。';
    favoritesList.appendChild(li);
    return;
  }
  const urls = entries.map(([u]) => u);
  entries.forEach(([url, val], idx) => {
    const li = document.createElement('li');
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = val.title || url;
    const sub = document.createElement('div');
    sub.className = 'sub';
    sub.textContent = url;
    const body = document.createElement('div');
    body.className = 'body';
    body.appendChild(title);
    body.appendChild(sub);

    const controls = document.createElement('div');
    controls.className = 'controls';

    const upBtn = document.createElement('button');
    upBtn.textContent = '↑';
    upBtn.className = 'ghost';
    upBtn.title = '上移';
    upBtn.disabled = idx === 0;
    upBtn.addEventListener('click', async () => {
      const next = urls.slice();
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      await persistOrder(next);
      loadFavorites();
    });

    const downBtn = document.createElement('button');
    downBtn.textContent = '↓';
    downBtn.className = 'ghost';
    downBtn.title = '下移';
    downBtn.disabled = idx === entries.length - 1;
    downBtn.addEventListener('click', async () => {
      const next = urls.slice();
      [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
      await persistOrder(next);
      loadFavorites();
    });

    const removeBtn = document.createElement('button');
    removeBtn.textContent = '移除';
    removeBtn.className = 'danger';
    removeBtn.addEventListener('click', async () => {
      await send({ type: 'removeFavorite', url });
      loadFavorites();
    });

    controls.appendChild(upBtn);
    controls.appendChild(downBtn);
    controls.appendChild(removeBtn);

    li.appendChild(body);
    li.appendChild(controls);
    favoritesList.appendChild(li);
  });
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = {
    inactiveMinutes: Number(form.inactiveMinutes.value),
    checkIntervalMinutes: Number(form.checkIntervalMinutes.value),
    pinnedAlwaysKeep: form.pinnedAlwaysKeep.checked,
    audibleAlwaysKeep: form.audibleAlwaysKeep.checked,
    keepActiveTab: form.keepActiveTab.checked,
    autoOpenOnStartup: form.autoOpenOnStartup.checked
  };
  const res = await send({ type: 'saveSettings', data });
  status.textContent = res?.ok ? '已保存' : '保存失败';
  setTimeout(() => (status.textContent = ''), 1500);
});

document.getElementById('check-now').addEventListener('click', async () => {
  status.textContent = '检查中…';
  await send({ type: 'checkNow' });
  status.textContent = '检查完成';
  setTimeout(() => (status.textContent = ''), 1500);
});

const openStatus = document.getElementById('open-status');
document.getElementById('open-favorites').addEventListener('click', async () => {
  openStatus.textContent = '打开中…';
  const res = await send({ type: 'openFavorites' });
  if (res?.ok) {
    const { opened, skipped } = res.data || {};
    openStatus.textContent = `已打开 ${opened} 个，跳过 ${skipped} 个已存在`;
  } else {
    openStatus.textContent = '打开失败：' + (res?.error || '未知');
  }
  setTimeout(() => (openStatus.textContent = ''), 2500);
});

loadSettings();
loadFavorites();
