/* Account state and points are owned by the host's authenticated API, never this scene. */
function createManorRefreshInput(doc) {
  const pointers = new Set(), keys = new Set(), waiting = [];
  let timer, settling = false;
  const pressed = () => pointers.size || keys.size || settling;
  const flush = () => { if (!pressed()) waiting.splice(0).forEach(resolve => resolve()); };
  // pointerup/keyup precede the browser's click. Paint on the next task so the
  // control that received the press survives until its click has dispatched.
  const release = () => { settling = true; clearTimeout(timer); timer = setTimeout(() => { settling = false; flush(); }, 0); };
  const down = e => { pointers.add(e.pointerId); };
  const up = e => { pointers.delete(e.pointerId); release(); };
  const key = e => e.key === 'Enter' || e.code === 'Space';
  const keyDown = e => { if (key(e)) keys.add(e.code || e.key); };
  const keyUp = e => { if (key(e)) { keys.delete(e.code || e.key); release(); } };
  const blur = () => { pointers.clear(); keys.clear(); release(); };
  const listeners = [['pointerdown',down],['pointerup',up],['pointercancel',up],['keydown',keyDown],['keyup',keyUp]];
  listeners.forEach(([name, listener]) => doc.addEventListener(name, listener, true));
  doc.defaultView?.addEventListener('blur', blur);
  return {
    waitForRelease: () => pressed() ? new Promise(resolve => waiting.push(resolve)) : Promise.resolve(),
    destroy() {
      listeners.forEach(([name, listener]) => doc.removeEventListener(name, listener, true));
      doc.defaultView?.removeEventListener('blur', blur);
      clearTimeout(timer); pointers.clear(); keys.clear(); settling = false; flush();
    },
  };
}
(() => {
  const nonce = new URLSearchParams(location.search).get('bridge');
  const { uiScript, uiIntegrity, manorVersion } = document.currentScript.dataset;
  if (!nonce || window.parent === window || window.manorAssetFailed) return;
  let snapshot, busy = false, sequence = 0, ready = false, refreshing = null, syncedAt = performance.now();
  let activeCommand = null, readQueue = Promise.resolve();
  const waiting = new Map();
  const origin = location.origin;
  const refreshInput = createManorRefreshInput(document);
  const copy = key => snapshot?.copy?.[key] || ({
    actionFailed:'操作未完成，请稍后重试',offline:'当前网络不可用，恢复连接后会自动同步',
    castSync:'正在同步垂钓结果，请稍后再操作'
  })[key];
  const actionError = (message, code, value) => Object.assign(new Error(message), {manor:true,code,snapshot:value});
  const presentingCatch = () => typeof fishingPhase !== 'undefined' && fishingPhase !== 'idle' || !!document.querySelector('.catch-reveal');
  let menuOpen = false;
  const paintSync = () => {
    update();
    if (menuOpen) request('refresh-menu', manorMenuSummary());
    if(typeof refreshSynchronizedView==='function')refreshSynchronizedView();else FarmUI.refreshInventory();
  };
  const request = (action, payload = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    waiting.set(id, { resolve, reject });
    window.parent.postMessage({ type: 'lightnote-manor', nonce, version: manorVersion, id, action, payload }, origin);
  });
  let overlayOpen = false, overlayQueued = false;
  // An idle callback alone can run in the very first interactive frame.
  // Invalidate the pending callback and stop filling the download pool when
  // a panel opens. Already started resources remain usable by a direct trip.
  let previewTimer, previewVersion = 0, previewDone = false, previewJob = null;
  const pausePreview = () => {
    clearTimeout(previewTimer);
    previewVersion++;
  };
  const schedulePreview = () => {
    pausePreview();
    if (!ready || previewDone || overlayOpen || menuOpen || document.hidden || navigator.onLine === false) return;
    if (FarmStage.profile() !== 'mobile' || FarmStage.cal().area !== 'garden') return;
    const version = previewVersion;
    const eligible = () => version === previewVersion && FarmStage.cal().area === 'garden'
      && !document.querySelector('.area-changing');
    previewTimer = setTimeout(() => {
      const startPreview = async () => {
        if (!eligible()) return;
        const job = previewJob = GardenArea.prepare(FARM_CAL.mobileBay, true, eligible);
        try {
          if (await job) previewDone = true;
        } finally {
          if (previewJob === job) previewJob = null;
        }
      };
      if (window.requestIdleCallback) window.requestIdleCallback(startPreview, { timeout: 1000 });
      else startPreview();
    }, 300);
  };
  const syncOverlay = (force = false) => {
    if (!ready) return;
    const next = ['modal', 'tankProduction'].some(id => {
      const element = document.getElementById(id);
      return element && !element.hidden;
    });
    if (force || next !== overlayOpen) {
      overlayOpen = next;
      schedulePreview();
      request('dialog', { open: next });
    }
  };
  const queueOverlaySync = () => {
    if (overlayQueued) return;
    overlayQueued = true;
    // A panel can hand off to a detail in one click. Publish the final layer,
    // keeping one host history entry rather than briefly closing/reopening it.
    Promise.resolve().then(() => { overlayQueued = false; syncOverlay(); });
  };
  const backOverlay = () => {
    if (!document.getElementById('modal').hidden) backFromDialog(!!document.querySelector('#dialog.diary-dialog'));
    else closeTankManagement();
    // System back has already consumed the host entry. Re-register only if a
    // nested detail returned to the still-open atlas/panel.
    syncOverlay(true);
  };
  const apply = (target, next) => {
    // 最后一轮已结算时，保留水面输入锁直到出水或脱钩动画结束。
    const animating = target.casting && typeof fishingPhase !== 'undefined' && fishingPhase !== 'idle';
    for (const name of Object.keys(target)) if (!(name in next)) delete target[name];
    Object.assign(target, next);
    if (animating) target.casting = true;
  };
  const send = (target, action, args) => {
    if (busy) return Promise.reject(new Error('庄园操作正在处理中'));
    if(navigator.onLine===false)return Promise.reject(actionError(copy('offline'),'MANOR_OFFLINE'));
    busy = true;
    document.documentElement.setAttribute('aria-busy', 'true');
    // Preserve the revision that the user actually saw, even if a background
    // calibration arrives while their pointer is held down.
    const revision = snapshot.revision;
    activeCommand = (async () => {
      if (refreshing) await refreshing;
      let next;
      try { next = await request('command', { action, args, revision }); }
      catch(error) {
        if(error.snapshot) {
          await refreshInput.waitForRelease();
          snapshot=error.snapshot;syncedAt=performance.now();apply(target,snapshot.state);paintSync();error.synced=true;
        }
        throw error;
      }
      snapshot = next; syncedAt = performance.now();
      apply(target, next.state);
      return next.result;
    })().finally(() => {
      busy = false;
      activeCommand = null;
      document.documentElement.removeAttribute('aria-busy');
    });
    return activeCommand;
  };
  const methods = ['adopt','plant','water','waterRegrowth','claimMemberSupply','harvest','fertilize','remove','buySeed','sellCrop','sellAllCrops',
    'convertBait','buyBait','buyFry','beginCast','resolveCast','selectBait','sell','sellAllWaitingFish','release','buyback',
    'place','placeShow','unplace','fillEmptySlots','collect','collectSlot','pickPoop','deliverBirdSeed','pickBirdSeed',
    'buyPurifier','claimPurifier','buyFacility','collectCompost','upgradeComposter','upgradePurifier','startCraft','collectCraft','refillPollen',
    'pollinate','claimAllDailyWater','claimLevelReward','claimAllLevelRewards','claimCollection',
    'readAtlasEntry'];
  async function start(data) {
    snapshot = data; syncedAt = performance.now();
    if(typeof GardenStartup!=='undefined'){
      const [bound]=await Promise.all([GardenStartup.bindingsReady ?? GardenStartup.assetsReady, GardenStartup.prepareState?.(data.state)]);
      if(bound===false)return;
    }
    GardenModel.create = () => structuredClone(snapshot.state);
    for (const name of methods) {
      GardenModel[name] = async (target, ...args) => {
        args = args.filter(v => v !== FISH && typeof v !== 'function');
        if (name === 'resolveCast') {
          args = [target.castId, ...args];
          // 收菜或浇水可能还未返回。保留按下时的这一轮凭据，不能替另一轮收线。
          if (activeCommand) await activeCommand.catch(() => {});
        }
        if (name === 'buyFry') args = [];
        if (name !== 'readAtlasEntry') return send(target, name, args);
        // Reading entries is metadata: serialize receipts without holding
        // navigation or waiting for unrelated atlas images.
        const read = readQueue.catch(() => {}).then(async () => {
          if (activeCommand) await activeCommand.catch(() => {});
          if (!GardenModel.atlasEntryUnread(target, ...args)) return false;
          return send(target, name, args);
        });
        readQueue = read;
        return read;
      };
    }
    const script = document.createElement('script');
    if (uiIntegrity) script.integrity = uiIntegrity;
    script.src = uiScript;
    script.onload = async () => {
      if(typeof GardenStartup!=='undefined'&&!await GardenStartup.ready())return;
      ready = true;
      if(snapshot.notice)toast(snapshot.notice);
      const modal = document.getElementById('modal');
      syncOverlay();
      schedulePreview();
      document.addEventListener('visibilitychange', schedulePreview);
      window.addEventListener('pagehide', pausePreview);
      window.addEventListener('pageshow', schedulePreview);
      window.addEventListener('online', schedulePreview);
      window.addEventListener('offline', pausePreview);
      navigator.connection?.addEventListener?.('change', schedulePreview);
      new MutationObserver(queueOverlaySync).observe(modal, { attributes: true, attributeFilter: ['hidden'] });
      resumeCatch().catch(() => {});
    };
    script.onerror = () => {if(typeof GardenStartup!=='undefined')GardenStartup.fail();else request('load-error');};
    document.body.append(script);
  }
  window.GardenLive = {
    get quests() { return snapshot?.quests || []; },
    get snapshot() { return snapshot; },
    get preparingBay() { return !!previewJob; },
    get busy() { return busy; },
    serverNow: () => snapshot.state.clockOrigin + snapshot.state.now * 3600000 + performance.now() - syncedAt,
    get testing() { return Boolean(snapshot?.testing); },
    get canTest() { return Boolean(snapshot?.canTest); },
    resetTest: () => request("reset-test"),
    restoreFormal: () => request("restore-formal"),
    exit: () => request('exit'),
    tasks: index => request('tasks', { index }),
    leaderboard: () => request('leaderboard'),
    ledger: () => request('ledger'),
    menu: async () => {
      if (menuOpen) return;
      closeTankManagement(false);
      menuOpen = true;
      pausePreview();
      try { await request('menu', manorMenuSummary()); }
      catch (error) { menuOpen = false; schedulePreview(); throw error; }
    },
    dismissGuide: target => send(target, 'dismissGuide', []),
    claimSupply: (target, id) => send(target, 'claimSupply', [id]),
  };
  // Reloading between bait consumption and resolution resumes the same server cast.
  // A first companion already caught before a reload keeps the existing placement dialog.
  async function resumeCatch() {
    if (busy || presentingCatch()) return;
    const pending = state.casting && state.castId;
    if (pending && state.castRound) return playCast();
    let result;
    if (pending) result = await GardenModel.resolveCast(state);
    else if (state.firstCompanionPending) {
      const fish = state.fish.find(f => f.id === state.firstCompanionPending);
      if (fish) result = { fish, firstCatch: true, discovered: false };
    }
    if (pending) update();
    if (result?.fish) {
      const again = await revealCaught(result, document.querySelector('#pondSpot'));
      if (again) await continueFishing(again);
    }
  }
  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== window.parent || event.origin !== origin || data?.nonce !== nonce) return;
    if (data?.type === 'lightnote-manor-control' && ready) {
      if (data.action === 'close-dialog') backOverlay();
      else if (menuOpen && data.action?.startsWith('menu-')) {
        menuOpen = false;
        schedulePreview();
        if (overlayOpen) return;
        if (data.action === 'menu-daily') dailyDialog();
        else if (data.action === 'menu-level') growthDialog('level');
        else if (data.action === 'menu-memories') memoriesDialog();
        else if (data.action === 'menu-rules') rulesDialog();
        else if (data.action === 'menu-leaderboard') GardenLive.leaderboard().catch(error => toast(error.message));
        else Array.from(document.querySelectorAll('[data-action="manor-menu"]')).find(el => el.offsetWidth)?.focus({preventScroll:true});
      }
      else if (data.action === 'open-ledger') ledgerDialog();
      // 从每日任务跳去完成后回到庄园：直接打开任务列表，进度已按最新任务刷新。
      else if (data.action === 'open-daily') { if (!overlayOpen && !state.guide) dailyDialog(); }
      else if (data.action === 'navigation-back') {
        const allow = !overlayOpen && confirmManorExit();
        if (overlayOpen) backOverlay();
        request('navigation', { requestId: data.requestId, allow });
      }
      else if (data.action === 'back') {
        if (overlayOpen) backOverlay();else requestManorExit();
      }
      return;
    }
    if (data?.type !== 'lightnote-manor-reply') return;
    const waiter = waiting.get(data.id);
    if (!waiter) return;
    waiting.delete(data.id);
    if (data.error) waiter.reject(actionError(data.error,data.errorCode,data.value));
    else waiter.resolve(data.value);
  });
  document.addEventListener('manor-overlay-change', queueOverlaySync);
  const readOnlyActions = new Set(['exit', 'close', 'dialog-back', 'atlas', 'atlas-filter', 'fish-detail', 'crop-detail', 'wildlife-detail']);
  document.addEventListener('click', event => {
    const action = event.target.closest('[data-action]');
    if (busy && action?.dataset.action === 'cast' && presentingCatch()) return;
    if (busy && action && !readOnlyActions.has(action.dataset.action)) {
      event.preventDefault(); event.stopImmediatePropagation();
    } else if(ready && action && state.casting && !presentingCatch() && !readOnlyActions.has(action.dataset.action)) {
      event.preventDefault();event.stopImmediatePropagation();
      toast(copy('castSync'));
      refresh()?.then(()=>resumeCatch()).catch(error=>toast(error.manor?error.message:copy('actionFailed')));
    }
  }, true);
  window.addEventListener('unhandledrejection', event => {
    if(!event.reason?.manor)return;
    event.preventDefault();
    if (ready) {
      const error=event.reason;
      toast(error.message||copy('actionFailed'));
      if(!error.synced&&error.code!=='MANOR_VERSION_UNSUPPORTED'&&error.code!=='MANOR_OFFLINE')
        refresh()?.then(() => resumeCatch()).catch(() => {});
    }
  });
  const contentKey = value => JSON.stringify({ revision: value.revision, quests: value.quests,
    state: Object.fromEntries(Object.entries(value.state).filter(([key]) => key !== 'now')) });
  const refresh = (background = false) => {
    if (!ready || document.hidden || navigator.onLine === false || busy || presentingCatch()) return;
    if(refreshing)return refreshing;
    refreshing = request('get', { background }).then(async next => {
      await refreshInput.waitForRelease();
      if(next.revision<snapshot.revision)return;
      const changed = contentKey(snapshot) !== contentKey(next);
      snapshot = next; syncedAt = performance.now(); apply(state, next.state);
      if (changed) paintSync();else refreshClocks();
      if(next.notice)toast(next.notice);
    }).finally(() => { refreshing = null; });
    return refreshing;
  };
  document.addEventListener('visibilitychange', () => { refresh()?.catch(() => {}); });
  // 宿主在场景就绪时主动交出键盘焦点。刚拿到的存档无需重读，真正切回窗口仍立即同步。
  let initialFocus = true;
  window.addEventListener('blur', () => { initialFocus = false; });
  window.addEventListener('focus', () => {
    const justOpened = initialFocus && performance.now() - syncedAt < 10_000;
    initialFocus = false;
    if (!justOpened) refresh()?.catch(() => {});
  });
  window.addEventListener('online', () => { refresh()?.then(()=>resumeCatch()).catch(() => {}); });
  // Only a visible formal scene calibrates across devices, every 30 seconds; a new
  // calendar day is checked locally every 10 seconds. Test saves stay isolated;
  // passive reads yield to foreground work in the shared scheduler.
  let calibrationTicks = 0;
  setInterval(() => {
    if (!ready || document.hidden) return;
    calibrationTicks = (calibrationTicks + 1) % 3;
    const value = snapshot.state;
    const now = value.clockOrigin + value.now * 3600000 + performance.now() - syncedAt;
    const day = value.calendarTimezone
      ? new Intl.DateTimeFormat('en-CA', { timeZone: value.calendarTimezone, year:'numeric',month:'2-digit',day:'2-digit' }).formatToParts(new Date(now)).filter(p => ['year','month','day'].includes(p.type)).map(p => [p.type,p.value])
      : null;
    const parts = day && Object.fromEntries(day);
    const key = parts ? `${parts.year}${parts.month}${parts.day}` : new Date(now + value.calendarOffsetMinutes * 60000).toISOString().slice(0,10).replaceAll('-', '');
    if (key !== value.dayKey || (!snapshot.testing && calibrationTicks === 0)) refresh(true)?.catch(() => {});
  }, 10000);
  request('get').then(start).catch(() => request('load-error'));
})();
if (typeof module !== 'undefined') module.exports = { createManorRefreshInput };
