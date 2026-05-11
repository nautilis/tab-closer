function send(msg) {
  return new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve));
}

const form = document.getElementById('settings-form');
const status = document.getElementById('save-status');
const keepList = document.getElementById('keep-list');

async function loadSettings() {
  const res = await send({ type: 'getSettings' });
  if (!res?.ok) return;
  const s = res.data;
  form.inactiveMinutes.value = s.inactiveMinutes;
  form.checkIntervalMinutes.value = s.checkIntervalMinutes;
  form.pinnedAlwaysKeep.checked = !!s.pinnedAlwaysKeep;
  form.audibleAlwaysKeep.checked = !!s.audibleAlwaysKeep;
  form.keepActiveTab.checked = !!s.keepActiveTab;
}

async function loadKeepList() {
  const res = await send({ type: 'getKeepTabs' });
  keepList.innerHTML = '';
  if (!res?.ok) return;
  const entries = Object.entries(res.data || {});
  if (!entries.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = '暂无永久保留的 tab。';
    keepList.appendChild(li);
    return;
  }
  for (const [key, val] of entries) {
    const li = document.createElement('li');
    const kind = key.startsWith('url:') ? 'URL' : 'TAB';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = val.title || val.url || key;
    const sub = document.createElement('div');
    sub.className = 'sub';
    sub.textContent = `[${kind}] ${val.url || key.replace(/^id:/, 'tabId=')}`;
    const btn = document.createElement('button');
    btn.textContent = '移除';
    btn.className = 'danger';
    btn.addEventListener('click', async () => {
      await send({ type: 'removeKeepEntry', key });
      loadKeepList();
    });
    const body = document.createElement('div');
    body.className = 'body';
    body.appendChild(title);
    body.appendChild(sub);
    li.appendChild(body);
    li.appendChild(btn);
    keepList.appendChild(li);
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = {
    inactiveMinutes: Number(form.inactiveMinutes.value),
    checkIntervalMinutes: Number(form.checkIntervalMinutes.value),
    pinnedAlwaysKeep: form.pinnedAlwaysKeep.checked,
    audibleAlwaysKeep: form.audibleAlwaysKeep.checked,
    keepActiveTab: form.keepActiveTab.checked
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

loadSettings();
loadKeepList();
