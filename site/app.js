'use strict';

(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rootEl = document.documentElement;

  // 1. Sticky nav scroll state
  const nav = document.getElementById('nav');
  const onScroll = () => nav && nav.classList.toggle('is-scrolled', window.scrollY > 10);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // 2. Global Light / Dark Mode (controlled cleanly by top-nav icon, synced with real app screenshots)
  const siteThemeBtn = document.getElementById('siteThemeBtn');
  let siteTheme = 'light';
  try {
    const saved = localStorage.getItem('fl-site-theme');
    if (saved === 'dark' || saved === 'light') siteTheme = saved;
  } catch {}

  // 3. Scroll reveal
  const reveals = [...document.querySelectorAll('.reveal')];
  if (reducedMotion || !('IntersectionObserver' in window)) {
    reveals.forEach(el => el.classList.add('is-in'));
  } else {
    const io = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          setTimeout(() => entry.target.classList.add('is-in'), Number(entry.target.dataset.delay || 0));
          io.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' }
    );
    reveals.forEach(el => io.observe(el));
  }

  // 4. Hero Living Stage (Real XJTU CompOrg Slides & Final Exam A-Paper)
  const stage = document.getElementById('heroStage');
  const tabs = [...document.querySelectorAll('.scene-tab')];
  const el = {
    crumb: document.getElementById('stageCrumb'),
    badge: document.getElementById('stageBadge'),
    dropStage: document.getElementById('dropStage'),
    dropFiles: document.getElementById('dropFiles'),
    dropStatusText: document.getElementById('dropStatusText'),
    dsSpinner: document.getElementById('dsSpinner'),
    dropResult: document.getElementById('dropResult'),
    slidesTrack: document.getElementById('slidesTrack'),
    slide4: document.getElementById('slide4'),
    slide5: document.getElementById('slide5'),
    lec1: document.getElementById('lec1'),
    lec2: document.getElementById('lec2'),
    ref1: document.getElementById('ref1'),
    ref2: document.getElementById('ref2'),
    paneLecture: document.getElementById('paneLecture'),
    paneCrop: document.getElementById('paneCrop'),
    paneQuiz: document.getElementById('paneQuiz'),
    cropMarquee: document.getElementById('cropMarquee'),
    cropPopover: document.getElementById('cropPopover'),
    erSaveBtn: document.getElementById('erSaveBtn'),
    qzTabExam: document.getElementById('qzTabExam'),
    qzTabAi: document.getElementById('qzTabAi'),
    qzExamView: document.getElementById('qzExamView'),
    qzAiView: document.getElementById('qzAiView'),
    qzCorrectOpt: document.getElementById('qzCorrectOpt'),
    qzWhy: document.getElementById('qzWhy'),
    cursor: document.getElementById('stageCursor'),
    msSec21: document.getElementById('msSec21'),
    msBranchCrop: document.getElementById('msBranchCrop'),
    msExam: document.getElementById('msExam')
  };

  const SCENES = ['import', 'crop', 'quiz'];
  let idx = 0;
  let timers = [];
  let paused = false;

  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  const after = (ms, fn) => timers.push(setTimeout(fn, ms));

  function moveCursor(xPct, yPct, show = true) {
    if (!el.cursor || !stage) return;
    const r = stage.getBoundingClientRect();
    el.cursor.style.transform = `translate3d(${Math.round(r.width * xPct)}px, ${Math.round(r.height * yPct)}px, 0)`;
    el.cursor.classList.toggle('is-visible', show && r.width >= 680);
  }

  function resetStage() {
    el.dropStage.classList.remove('is-show');
    el.dropFiles.classList.remove('is-dropped', 'is-snapped');
    el.dsSpinner.classList.remove('is-done');
    el.dropStatusText.textContent = '正在识别课件与历年卷…';
    el.dropResult.classList.remove('is-show');

    el.slidesTrack.style.transform = 'translateY(0)';
    el.slide4.classList.add('is-focused');
    el.slide5.classList.remove('is-focused');
    el.lec1.classList.add('is-lit');
    el.lec2.classList.remove('is-lit');
    el.ref1.classList.add('is-active');
    el.ref2.classList.remove('is-active');

    el.paneLecture.classList.remove('is-visible');
    el.paneCrop.classList.remove('is-visible');
    el.paneQuiz.classList.remove('is-visible');

    el.cropMarquee.classList.remove('is-drawn');
    el.cropPopover.classList.remove('is-show', 'is-tap');
    el.erSaveBtn.classList.remove('is-saved');
    el.erSaveBtn.textContent = '+ 加入习题集';

    el.qzTabExam.classList.add('is-on');
    el.qzTabAi.classList.remove('is-on');
    el.qzExamView.classList.add('is-show');
    el.qzAiView.classList.remove('is-show');
    el.qzCorrectOpt.classList.remove('is-picked');
    el.qzWhy.classList.remove('is-show');

    el.msSec21.classList.add('is-active');
    el.msBranchCrop.classList.remove('is-lit');
    el.msExam.classList.remove('is-lit');
    el.cursor.classList.remove('is-visible');
  }

  function runScene(name, auto = true) {
    clearTimers();
    resetStage();
    stage.dataset.scene = name;
    idx = SCENES.indexOf(name);

    tabs.forEach(tab => {
      const on = tab.dataset.scene === name;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', String(on));
      const fill = tab.querySelector('.st-fill');
      fill.classList.remove('is-running');
      if (on && auto && !reducedMotion && !paused) {
        void fill.offsetWidth;
        fill.classList.add('is-running');
      }
    });

    if (name === 'import') {
      el.paneLecture.classList.add('is-visible');
      el.crumb.textContent = '导入课程文件夹';
      el.badge.textContent = '自动整理';

      if (reducedMotion) {
        el.crumb.textContent = '2.1 存储层次与 Cache 地址映射';
        el.badge.textContent = '同步滚动';
        return;
      }

      el.dropStage.classList.add('is-show');
      after(120, () => el.dropFiles.classList.add('is-dropped'));
      after(1150, () => {
        el.dropFiles.classList.add('is-snapped');
        el.dsSpinner.classList.add('is-done');
        el.dropStatusText.textContent = '大纲与资料角色已就绪';
        el.dropResult.classList.add('is-show');
      });
      after(2200, () => {
        el.dropStage.classList.remove('is-show');
        el.crumb.textContent = '2.1 存储层次与 Cache 地址映射';
        el.badge.textContent = '同步滚动';
        moveCursor(0.72, 0.34, true);
      });
      after(3800, () => {
        moveCursor(0.74, 0.72, true);
        el.lec1.classList.remove('is-lit');
        el.lec2.classList.add('is-lit');
        el.ref1.classList.remove('is-active');
        el.ref2.classList.add('is-active');
        el.slide4.classList.remove('is-focused');
        el.slide5.classList.add('is-focused');
        // Dynamically shift left slides track so Slide 5 centers cleanly regardless of viewport width
        const shift = el.slide4 ? -(el.slide4.offsetHeight + 14) : -290;
        el.slidesTrack.style.transform = `translateY(${shift}px)`;
      });
      after(5900, () => moveCursor(0.74, 0.72, false));
    } else if (name === 'crop') {
      el.crumb.textContent = '期末试题A卷.pdf · 框选原图提问';
      el.badge.textContent = '框选提问';
      el.msSec21.classList.remove('is-active');
      el.msBranchCrop.classList.add('is-lit');

      if (reducedMotion) {
        el.cropMarquee.classList.add('is-drawn');
        el.paneCrop.classList.add('is-visible');
        el.erSaveBtn.classList.add('is-saved');
        el.erSaveBtn.textContent = '已加入真题库 ✓';
        return;
      }

      moveCursor(0.24, 0.43, true);
      after(500, () => {
        el.cropMarquee.classList.add('is-drawn');
        moveCursor(0.49, 0.68, true);
      });
      after(1350, () => el.cropPopover.classList.add('is-show'));
      after(2000, () => el.cropPopover.classList.add('is-tap'));
      after(2400, () => {
        el.cropPopover.classList.remove('is-tap');
        el.paneCrop.classList.add('is-visible');
        moveCursor(0.84, 0.76, true);
      });
      after(3950, () => {
        el.erSaveBtn.classList.add('is-saved');
        el.erSaveBtn.textContent = '已加入真题库 ✓';
        el.msExam.classList.add('is-lit');
      });
    } else if (name === 'quiz') {
      el.crumb.textContent = '历年真题库 · AI 自动出题';
      el.badge.textContent = '练习模式';
      el.paneQuiz.classList.add('is-visible');
      el.msSec21.classList.remove('is-active');
      el.msExam.classList.add('is-lit');

      if (reducedMotion) {
        el.qzTabExam.classList.remove('is-on');
        el.qzTabAi.classList.add('is-on');
        el.qzExamView.classList.remove('is-show');
        el.qzAiView.classList.add('is-show');
        el.qzCorrectOpt.classList.add('is-picked');
        el.qzWhy.classList.add('is-show');
        return;
      }

      moveCursor(0.72, 0.16, true);
      after(2200, () => {
        el.qzTabExam.classList.remove('is-on');
        el.qzTabAi.classList.add('is-on');
        el.qzExamView.classList.remove('is-show');
        el.qzAiView.classList.add('is-show');
        moveCursor(0.72, 0.54, true);
      });
      after(3600, () => {
        el.qzCorrectOpt.classList.add('is-picked');
        el.qzWhy.classList.add('is-show');
      });
    }

    if (auto && !reducedMotion && !paused) {
      after(6600, () => runScene(SCENES[(idx + 1) % SCENES.length], true));
    }
  }

  tabs.forEach(tab => tab.addEventListener('click', () => {
    paused = false;
    runScene(tab.dataset.scene, true);
  }));

  if (stage) {
    stage.addEventListener('mouseenter', () => {
      paused = true;
      const f = document.querySelector('.scene-tab.is-active .st-fill');
      if (f) f.style.animationPlayState = 'paused';
    });
    stage.addEventListener('mouseleave', () => {
      paused = false;
      runScene(SCENES[idx], true);
    });
    runScene('import', !reducedMotion);
  }

  // 5. Real App Screenshot Gallery (all 5 views have BOTH Light & Dark assets!)
  const SHOTS = {
    reading: { light: 'assets/reading-light.webp?v=5', dark: 'assets/reading-dark.webp?v=5' },
    branch: { light: 'assets/branch-light.webp?v=5', dark: 'assets/branch-dark.webp?v=5' },
    exam: { light: 'assets/exam-light.webp?v=5', dark: 'assets/exam-dark.webp?v=5' },
    notebook: { light: 'assets/notebook-light.webp?v=5', dark: 'assets/notebook-dark.webp?v=5' },
    tree: { light: 'assets/tree-light.webp?v=5', dark: 'assets/tree-dark.webp?v=5' }
  };
  const gTabs = [...document.querySelectorAll('#galleryTabs .seg-btn')];
  const gImg = document.getElementById('galleryImg');
  let activeShot = 'reading';

  function renderGallery() {
    const item = SHOTS[activeShot];
    const src = siteTheme === 'dark' ? item.dark : item.light;

    gTabs.forEach(b => {
      const on = b.dataset.shot === activeShot;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });

    if (gImg && gImg.getAttribute('src') !== src) {
      gImg.classList.add('is-swapping');
      const pre = new Image();
      pre.onload = () => {
        gImg.src = src;
        requestAnimationFrame(() => gImg.classList.remove('is-swapping'));
      };
      pre.src = src;
    }
  }

  function applyTheme(next) {
    siteTheme = next === 'dark' ? 'dark' : 'light';
    rootEl.dataset.theme = siteTheme;
    if (siteThemeBtn) {
      siteThemeBtn.setAttribute('aria-label', siteTheme === 'dark' ? '切换浅色模式' : '切换深色模式');
      siteThemeBtn.setAttribute('title', siteTheme === 'dark' ? '切换浅色模式' : '切换深色模式');
    }
    try { localStorage.setItem('fl-site-theme', siteTheme); } catch {}
    renderGallery();
  }

  siteThemeBtn?.addEventListener('click', () => applyTheme(siteTheme === 'dark' ? 'light' : 'dark'));
  gTabs.forEach(b => b.addEventListener('click', () => { activeShot = b.dataset.shot; renderGallery(); }));
  applyTheme(siteTheme);

  // 6. Side-by-Side macOS/Windows Download + Silent Unified Routing
  // - GitHub fast (<= 1100ms, proxy/overseas) -> silently select GitHub Releases (free)
  // - Otherwise -> silently select unified "国内高速下载", which silently races all configured
  //   domestic mirrors (free CNB/R2 + Huawei OBS) and picks the fastest healthy mirror
  //   (preferring a free mirror whenever its latency is comparable to paid OBS).
  const FALLBACK_DL = {
    version: '1.0.11',
    files: {
      macArm64: { arch: 'Apple Silicon · .dmg', file: 'ForkLearn-1.0.11-mac-arm64.dmg', size: '约 197 MB' },
      macX64: { arch: 'Intel 芯片 · .dmg', file: 'ForkLearn-1.0.11-mac-x64.dmg', size: '约 205 MB' },
      winSetup: { arch: 'Windows 10/11 x64 · .exe', file: 'ForkLearn-1.0.11-win-x64-setup.exe', size: '约 188 MB' }
    },
    speedTest: {
      githubProbeUrl: 'https://github.com/favicon.ico',
      githubFastThresholdMs: 1100,
      freeMarginMs: 350,
      freeRatio: 1.35,
      timeoutMs: 1600
    },
    channels: [
      {
        id: 'cn',
        name: '国内高速下载',
        ready: false,
        mirrors: [
          { id: 'cnfree', name: '国内免费节点', free: true, probeUrl: '', baseUrl: '', ready: false },
          { id: 'obs', name: '华为云 OBS', free: false, probeUrl: '', baseUrl: '', ready: false }
        ]
      },
      { id: 'github', name: 'GitHub Releases', baseUrl: '', releasePage: '', ready: false },
      { id: 'pan', name: '备用网盘', shareUrl: '', ready: false }
    ]
  };

  let dlConfig = FALLBACK_DL;
  let activeChannel = 'cn';
  let activeCnMirrorId = '';
  let userPickedChannel = false;
  const isWin = /Win/i.test(navigator.platform || navigator.userAgent);

  const dlMacBtn = document.getElementById('dlMacBtn');
  const dlMacIntelBtn = document.getElementById('dlMacIntelBtn');
  const dlWinBtn = document.getElementById('dlWinBtn');
  const dlMacSub = document.getElementById('dlMacSub');
  const dlMacIntelSub = document.getElementById('dlMacIntelSub');
  const dlWinSub = document.getElementById('dlWinSub');
  const dlVerLine = document.getElementById('dlVerLine');
  const footerVer = document.getElementById('footerVer');
  const dlNotice = document.getElementById('dlNotice');
  const chPills = [...document.querySelectorAll('#channelPills .ch-pill')];

  // Emphasize visitor's current OS while keeping all three side-by-side
  if (isWin && dlMacBtn && dlWinBtn) {
    dlWinBtn.classList.replace('btn-outline', 'btn-primary');
    dlMacBtn.classList.replace('btn-primary', 'btn-outline');
    dlMacIntelBtn?.classList.replace('btn-primary', 'btn-outline');
  }

  function getChannel(id) {
    return (dlConfig.channels || []).find(c => c.id === id);
  }

  function getReadyCnMirrors() {
    const cn = getChannel('cn');
    return (cn?.mirrors || []).filter(m => m && m.ready && (m.baseUrl || m.shareUrl));
  }

  function isChannelReady(ch) {
    if (!ch) return false;
    if (ch.id === 'cn') return getReadyCnMirrors().length > 0 || Boolean(ch.ready && (ch.baseUrl || ch.shareUrl));
    const hasShareUrls = Boolean(ch.shareUrls && Object.values(ch.shareUrls).some(Boolean));
    return Boolean(ch.ready && (ch.baseUrl || ch.shareUrl || hasShareUrls || ch.releasePage));
  }

  function resolveUrl(channelId, fileKey) {
    const ch = getChannel(channelId);
    const f = dlConfig.files?.[fileKey];
    if (!ch) return '';
    if (ch.id === 'cn') {
      const readyMirrors = getReadyCnMirrors();
      const picked = readyMirrors.find(m => m.id === activeCnMirrorId) || readyMirrors[0];
      if (picked) {
        if (picked.baseUrl && f?.file) return picked.baseUrl.replace(/\/+$/, '') + '/' + encodeURIComponent(f.file);
        if (picked.shareUrls?.[fileKey]) return picked.shareUrls[fileKey];
        if (picked.shareUrl) return picked.shareUrl;
      }
      if (ch.ready && ch.baseUrl && f?.file) return ch.baseUrl.replace(/\/+$/, '') + '/' + encodeURIComponent(f.file);
      return '';
    }
    if (!ch.ready) return '';
    if (ch.baseUrl && f?.file) return ch.baseUrl.replace(/\/+$/, '') + '/' + encodeURIComponent(f.file);
    if (ch.shareUrls?.[fileKey]) return ch.shareUrls[fileKey];
    if (ch.shareUrl) return ch.shareUrl;
    if (channelId === 'pan') return resolveUrl('cn', fileKey) || resolveUrl('github', fileKey);
    if (ch.releasePage) return ch.releasePage;
    return '';
  }

  function buildTrackedDownloadHref(channelId, fileKey, directUrl) {
    if (!directUrl) return '#download';
    if (!/^https?:$/i.test(location.protocol) || !/^forklearn\.ythqwq\.xyz$/i.test(location.hostname)) {
      return directUrl;
    }
    const plat = fileKey === 'macArm64' ? 'mac' : (fileKey === 'macX64' ? 'mac-x64' : (fileKey === 'winSetup' ? 'win' : ''));
    if (!plat) return directUrl;
    const params = new URLSearchParams();
    params.set('ch', channelId);
    if (channelId === 'cn') {
      const readyMirrors = getReadyCnMirrors();
      const picked = readyMirrors.find(m => m.id === activeCnMirrorId) || readyMirrors[0];
      if (picked?.id) params.set('m', picked.id);
    }
    return `/dl/${plat}?${params.toString()}`;
  }

  function renderDownload() {
    chPills.forEach(p => p.classList.toggle('is-active', p.dataset.ch === activeChannel));
    const v = dlConfig.version || '1.0.11';
    if (dlVerLine) dlVerLine.textContent = `v${v}`;
    if (footerVer) footerVer.textContent = `v${v} · macOS & Windows`;
    if (dlMacSub && dlConfig.files?.macArm64) dlMacSub.textContent = `${dlConfig.files.macArm64.arch} · ${dlConfig.files.macArm64.size}`;
    if (dlMacIntelSub && dlConfig.files?.macX64) dlMacIntelSub.textContent = `${dlConfig.files.macX64.arch} · ${dlConfig.files.macX64.size}`;
    if (dlWinSub && dlConfig.files?.winSetup) dlWinSub.textContent = `${dlConfig.files.winSetup.arch} · ${dlConfig.files.winSetup.size}`;

    for (const btn of [dlMacBtn, dlMacIntelBtn, dlWinBtn]) {
      if (!btn) continue;
      const u = resolveUrl(activeChannel, btn.dataset.fileKey);
      btn.href = buildTrackedDownloadHref(activeChannel, btn.dataset.fileKey, u);
      btn.target = u ? '_blank' : '_self';
      btn.rel = u ? 'noopener' : '';
    }
  }

  async function probeLatency(url, timeoutMs = 1600) {
    if (!url) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = performance.now();
    try {
      const sep = url.includes('?') ? '&' : '?';
      await fetch(url + sep + '_t=' + Date.now(), { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      return Math.max(1, Math.round(performance.now() - t0));
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  async function runSilentRouteProbe() {
    if (userPickedChannel) return;
    const st = dlConfig.speedTest || {};
    const ghUrl = st.githubProbeUrl || 'https://github.com/favicon.ico';
    const timeoutMs = st.timeoutMs || 1600;
    const fastLimit = st.githubFastThresholdMs || 1100;
    const freeMargin = Number.isFinite(st.freeMarginMs) ? st.freeMarginMs : 350;
    const freeRatio = Number.isFinite(st.freeRatio) ? st.freeRatio : 1.35;

    const ghCh = getChannel('github');
    const cnCh = getChannel('cn');
    const panCh = getChannel('pan');
    const anyReady = [ghCh, cnCh, panCh].some(isChannelReady);
    const chEligible = ch => Boolean(ch && (!anyReady || isChannelReady(ch)));

    // Probe GitHub + all ready domestic mirrors concurrently and silently
    const cnMirrors = getReadyCnMirrors();
    const [ghMs, mirrorResults] = await Promise.all([
      chEligible(ghCh) ? probeLatency(ghUrl, timeoutMs) : Promise.resolve(null),
      Promise.all(cnMirrors.map(async m => {
        const probe = m.probeUrl || (m.baseUrl ? m.baseUrl.replace(/\/+$/, '') + '/ping.txt' : '');
        const ms = probe ? await probeLatency(probe, timeoutMs) : null;
        return { mirror: m, ms };
      }))
    ]);

    // Pick fastest healthy domestic mirror (prefer free mirror if comparable to fastest paid mirror)
    const alive = mirrorResults.filter(x => x.ms !== null).sort((a, b) => a.ms - b.ms);
    if (alive.length) {
      const fastest = alive[0];
      const bestFree = alive.find(x => x.mirror.free);
      if (bestFree && (bestFree === fastest || bestFree.ms <= fastest.ms + freeMargin || bestFree.ms <= fastest.ms * freeRatio)) {
        activeCnMirrorId = bestFree.mirror.id;
      } else {
        activeCnMirrorId = fastest.mirror.id;
      }
    } else if (cnMirrors.length) {
      const firstFree = cnMirrors.find(m => m.free);
      activeCnMirrorId = (firstFree || cnMirrors[0]).id;
    }

    if (userPickedChannel) return;

    // 1. Prefer free GitHub Releases when GitHub responds fast (proxy/overseas)
    if (chEligible(ghCh) && ghMs !== null && ghMs <= fastLimit) {
      activeChannel = 'github';
    } else if (chEligible(cnCh)) {
      // 2. Otherwise use unified "国内高速下载" (backed by winning domestic mirror)
      activeChannel = 'cn';
    } else if (chEligible(ghCh)) {
      activeChannel = 'github';
    } else if (chEligible(panCh)) {
      activeChannel = 'pan';
    }
    renderDownload();
  }

  function handleDownloadClick(e) {
    const a = e.currentTarget;
    const u = resolveUrl(activeChannel, a.dataset.fileKey);
    if (!u) {
      e.preventDefault();
      const ch = getChannel(activeChannel);
      dlNotice.textContent = `${ch?.name || '当前线路'}安装包待上传，可切换其他线路。`;
    } else {
      dlNotice.textContent = '';
    }
  }

  chPills.forEach(p => p.addEventListener('click', () => {
    userPickedChannel = true;
    activeChannel = p.dataset.ch;
    dlNotice.textContent = '';
    renderDownload();
  }));
  dlMacBtn?.addEventListener('click', handleDownloadClick);
  dlMacIntelBtn?.addEventListener('click', handleDownloadClick);
  dlWinBtn?.addEventListener('click', handleDownloadClick);

  fetch('downloads.json')
    .then(r => (r.ok ? r.json() : null))
    .then(data => { if (data && data.files) dlConfig = data; })
    .catch(() => {})
    .finally(() => {
      renderDownload();
      runSilentRouteProbe();
    });

  // 7. Click-to-copy macOS Gatekeeper fix command & Feedback QQ
  const copyMacFixBtn = document.getElementById('copyMacFixBtn');
  copyMacFixBtn?.addEventListener('click', async () => {
    const cmd = copyMacFixBtn.dataset.cmd || 'xattr -cr /Applications/ForkLearn.app';
    try {
      await navigator.clipboard.writeText(cmd);
      const orig = copyMacFixBtn.textContent;
      copyMacFixBtn.textContent = '已复制 ✓';
      copyMacFixBtn.classList.add('is-copied');
      setTimeout(() => {
        copyMacFixBtn.textContent = orig;
        copyMacFixBtn.classList.remove('is-copied');
      }, 1800);
    } catch {}
  });

  const copyQqBtn = document.getElementById('copyQqBtn');
  copyQqBtn?.addEventListener('click', async () => {
    const qq = copyQqBtn.dataset.qq || '69923396';
    try {
      await navigator.clipboard.writeText(qq);
      const orig = copyQqBtn.textContent;
      copyQqBtn.textContent = `已复制 QQ：${qq} ✓`;
      copyQqBtn.classList.add('is-copied');
      setTimeout(() => {
        copyQqBtn.textContent = orig;
        copyQqBtn.classList.remove('is-copied');
      }, 1800);
    } catch {}
  });
})();
