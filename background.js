const DEFAULTS = {
  inactiveMinutes: 60,
  checkIntervalMinutes: 1,
  pinnedAlwaysKeep: true,
  audibleAlwaysKeep: true,
  keepActiveTab: true
};

const STORAGE_KEYS = {
  settings: 'settings',
  lastActive: 'lastActive',
  keepTabs: 'keepTabs'
};

async function getSettings() {
  const data = await chrome.storage.sync.get(STORAGE_KEYS.settings);
  return { ...DEFAULTS, ...(data[STORAGE_KEYS.settings] || {}) };
}

async function getLastActive() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.lastActive);
  return data[STORAGE_KEYS.lastActive] || {};
}

async function setLastActive(map) {
  await chrome.storage.local.set({ [STORAGE_KEYS.lastActive]: map });
}

async function touchTab(tabId) {
  const map = await getLastActive();
  map[tabId] = Date.now();
  await setLastActive(map);
}

async function getKeepTabs() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.keepTabs);
  return data[STORAGE_KEYS.keepTabs] || {};
}

async function setKeepTabs(map) {
  await chrome.storage.local.set({ [STORAGE_KEYS.keepTabs]: map });
}

function tabKey(tab) {
  return tab.url || tab.pendingUrl || '';
}

async function isTabKept(tab) {
  if (!tab) return false;
  const keep = await getKeepTabs();
  if (keep[`id:${tab.id}`]) return true;
  const url = tabKey(tab);
  if (url && keep[`url:${url}`]) return true;
  return false;
}

async function initLastActiveForAllTabs() {
  const tabs = await chrome.tabs.query({});
  const map = await getLastActive();
  const now = Date.now();
  for (const t of tabs) {
    if (map[t.id] == null) map[t.id] = now;
  }
  for (const key of Object.keys(map)) {
    if (!tabs.find(t => String(t.id) === String(key))) {
      delete map[key];
    }
  }
  await setLastActive(map);
}

async function scheduleAlarm() {
  const { checkIntervalMinutes } = await getSettings();
  const period = Math.max(0.5, Number(checkIntervalMinutes) || 1);
  await chrome.alarms.clear('tab-closer-check');
  await chrome.alarms.create('tab-closer-check', { periodInMinutes: period });
}

async function checkAndClose() {
  const settings = await getSettings();
  const inactiveMs = Math.max(1, Number(settings.inactiveMinutes) || 60) * 60 * 1000;
  const map = await getLastActive();
  const keep = await getKeepTabs();
  const now = Date.now();

  const tabs = await chrome.tabs.query({});
  const activeByWindow = new Set();
  for (const t of tabs) {
    if (t.active) activeByWindow.add(t.id);
  }

  const toClose = [];
  for (const t of tabs) {
    if (settings.pinnedAlwaysKeep && t.pinned) continue;
    if (settings.audibleAlwaysKeep && t.audible) continue;
    if (settings.keepActiveTab && activeByWindow.has(t.id)) continue;
    if (keep[`id:${t.id}`]) continue;
    const url = tabKey(t);
    if (url && keep[`url:${url}`]) continue;

    let last = map[t.id];
    if (last == null) {
      map[t.id] = now;
      continue;
    }
    if (now - last >= inactiveMs) {
      toClose.push(t.id);
    }
  }

  if (toClose.length) {
    try {
      await chrome.tabs.remove(toClose);
    } catch (e) {
      console.warn('tab close failed', e);
    }
    for (const id of toClose) delete map[id];
    await setLastActive(map);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await initLastActiveForAllTabs();
  await scheduleAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await initLastActiveForAllTabs();
  await scheduleAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'tab-closer-check') {
    checkAndClose();
  }
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  touchTab(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url || changeInfo.audible != null) {
    touchTab(tabId);
  }
});

chrome.tabs.onCreated.addListener((tab) => {
  touchTab(tab.id);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const map = await getLastActive();
  if (map[tabId] != null) {
    delete map[tabId];
    await setLastActive(map);
  }
  const keep = await getKeepTabs();
  if (keep[`id:${tabId}`]) {
    delete keep[`id:${tabId}`];
    await setKeepTabs(keep);
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (tab) touchTab(tab.id);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes[STORAGE_KEYS.settings]) {
    scheduleAlarm();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      switch (msg?.type) {
        case 'getSettings':
          sendResponse({ ok: true, data: await getSettings() });
          break;
        case 'saveSettings':
          await chrome.storage.sync.set({ [STORAGE_KEYS.settings]: { ...DEFAULTS, ...msg.data } });
          await scheduleAlarm();
          sendResponse({ ok: true });
          break;
        case 'getKeepTabs':
          sendResponse({ ok: true, data: await getKeepTabs() });
          break;
        case 'toggleKeepCurrentTab': {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (!tab) { sendResponse({ ok: false, error: 'no active tab' }); break; }
          const keep = await getKeepTabs();
          const idKey = `id:${tab.id}`;
          const urlKey = tab.url ? `url:${tab.url}` : null;
          const wasKept = keep[idKey] || (urlKey && keep[urlKey]);
          if (wasKept) {
            delete keep[idKey];
            if (urlKey) delete keep[urlKey];
          } else {
            if (msg.mode === 'url' && urlKey) {
              keep[urlKey] = { title: tab.title || '', url: tab.url, addedAt: Date.now() };
            } else {
              keep[idKey] = { title: tab.title || '', url: tab.url || '', addedAt: Date.now() };
            }
          }
          await setKeepTabs(keep);
          sendResponse({ ok: true, kept: !wasKept, tab });
          break;
        }
        case 'removeKeepEntry':
          {
            const keep = await getKeepTabs();
            delete keep[msg.key];
            await setKeepTabs(keep);
            sendResponse({ ok: true });
          }
          break;
        case 'getStatus': {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          const map = await getLastActive();
          const settings = await getSettings();
          sendResponse({
            ok: true,
            data: {
              tab,
              lastActive: tab ? map[tab.id] : null,
              kept: tab ? await isTabKept(tab) : false,
              settings
            }
          });
          break;
        }
        case 'checkNow':
          await checkAndClose();
          sendResponse({ ok: true });
          break;
        default:
          sendResponse({ ok: false, error: 'unknown message' });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String(e) });
    }
  })();
  return true;
});
