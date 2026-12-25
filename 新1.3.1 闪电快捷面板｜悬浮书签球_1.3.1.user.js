// ==UserScript==
// @name         闪电快捷面板｜悬浮书签球
// @namespace    https://scriptcat.org/zh-CN/users/224033
// @version      1.3.1
// @description  修复长期运行、网页美化或浏览器异常后悬浮球不显示，增加自动恢复与运行日志
// @author       浪进_
// @match        *://*/*
// @license      MIT
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @grant        GM_openInTab
// @grant        GM_addStyle
// @run-at       document-end
// @homepageURL  https://scriptcat.org/zh-CN/users/224033
// @homepageURL  https://greasyfork.org/zh-CN/users/1673002-%E6%B5%AA%E8%BF%9B
// @homepageURL  https://github.com/langjin-langjin
// ==/UserScript==

(function () {
    'use strict';

    const VERSION = '1.3.1';
    const CFG_KEY = 'light_config';
    const BOOK_KEY = 'light_bookmarks';
    const LOG_KEY = 'light_debug_logs';
    const MAX_LOGS = 100;

    let config = null;
    let bookmarks = null;
    let floatBall = null;
    let panelWrap = null;
    let settingWrap = null;
    let initialized = false;
    let bootRetries = 0;
    let toastEl = null;
    let toastTimer = null;
    let viewportTimer = null;
    const recentExternalErrors = {};

    const DRAG_DELAY_MS = 150;
    const DRAG_THRESHOLD = 8;
    let dragTimer = null;
    let dragActive = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let ballStartX = 0;
    let ballStartY = 0;

    function log(message, type) {
        try {
            const list = GM_getValue(LOG_KEY, []);
            const logs = Array.isArray(list) ? list : [];

            logs.push({
                time: new Date().toLocaleString(),
                type: type || 'info',
                message: String(message)
            });

            while (logs.length > MAX_LOGS) logs.shift();
            GM_setValue(LOG_KEY, logs);
        } catch (e) {
            console.warn('[闪电快捷面板] 日志写入失败', e);
        }

        if (type === 'error') {
            console.error('[闪电快捷面板]', message);
        } else {
            console.log('[闪电快捷面板]', message);
        }
    }

    function hideToast() {
        if (toastTimer) {
            clearTimeout(toastTimer);
            toastTimer = null;
        }

        if (toastEl) {
            try {
                toastEl.remove();
            } catch (_) {}
            toastEl = null;
        }
    }

    function showToast(message) {
        try {
            if (!document.body) return;

            hideToast();

            const tip = document.createElement('div');
            tip.textContent = message;
            tip.style.cssText = [
                'position:fixed',
                'left:12px',
                'bottom:12px',
                'z-index:2147483647',
                'background:#b91c1c',
                'color:#fff',
                'padding:8px 10px',
                'border-radius:8px',
                'font-size:13px',
                'max-width:80vw'
            ].join(';');

            tip.onclick = function (e) {
                e.stopPropagation();
                hideToast();
                openSettingsSafe();
            };

            document.body.appendChild(tip);
            toastEl = tip;
            toastTimer = setTimeout(hideToast, 2500);
        } catch (_) {}
    }

    function getErrorMessage(err) {
        if (!err) return '未知异常';
        if (typeof err === 'string') return err;
        return err.stack || err.message || String(err);
    }

    function isIgnorableError(message) {
        return /ResizeObserver loop (completed with undelivered notifications|limit exceeded)/i.test(message);
    }

    function isOwnError(message) {
        return /闪电快捷面板|Lightning Bookmark Panel|createBall|buildPanel|buildSetting|togglePanel|toggleSetting|toggleBall|ensureBall|injectStyle|normalizeConfig/i.test(message);
    }

    function showError(err, where) {
        const msg = where + '：' + getErrorMessage(err);
        log(msg, 'error');
        showToast('⚡ 本面板遇到异常，点这里查看运行日志');
    }

    function reportExternalError(err, where) {
        const msg = where + '：' + getErrorMessage(err);

        if (isIgnorableError(msg)) {
            log(msg, 'browser');
            return;
        }

        if (isOwnError(msg)) {
            showError(err, where);
            return;
        }

        const key = msg.slice(0, 500);
        const now = Date.now();

        if (recentExternalErrors[key] && now - recentExternalErrors[key] < 10000) {
            return;
        }

        recentExternalErrors[key] = now;
        log(msg, 'other');
    }

    window.addEventListener('error', function (event) {
        reportExternalError(event.error || event.message, '页面/脚本错误');
    });

    window.addEventListener('unhandledrejection', function (event) {
        reportExternalError(event.reason, '未处理 Promise 异常');
    });

    function injectStyle() {
        try {
            GM_addStyle(`
                .light-float-ball {
                    position: fixed !important;
                    z-index: 2147483646 !important;
                    border-radius: 50% !important;
                    background: #2563eb !important;
                    color: #fff !important;
                    text-align: center !important;
                    font-size: 20px !important;
                    user-select: none !important;
                    -webkit-user-select: none !important;
                    touch-action: none !important;
                    box-shadow: 0 2px 10px #0004 !important;
                    cursor: grab !important;
                    display: flex !important;
                    align-items: center !important;
                    justify-content: center !important;
                    box-sizing: border-box !important;
                }

                .light-panel-wrap {
                    position: fixed !important;
                    z-index: 2147483645 !important;
                    background: #fff !important;
                    color: #111 !important;
                    border-radius: 14px !important;
                    box-shadow: 0 4px 20px #0003 !important;
                    padding: 14px !important;
                    box-sizing: border-box !important;
                    width: min(340px, 92vw) !important;
                    max-width: 92vw !important;
                    max-height: min(70vh, 520px) !important;
                    overflow-y: auto !important;
                }

                .light-setting-wrap {
                    position: fixed !important;
                    z-index: 2147483647 !important;
                    background: #fff !important;
                    color: #111 !important;
                    border-radius: 14px !important;
                    box-shadow: 0 4px 20px #0003 !important;
                    padding: 20px !important;
                    box-sizing: border-box !important;
                    width: min(340px, 92vw) !important;
                    max-height: 85vh !important;
                    overflow-y: auto !important;
                    top: 50% !important;
                    left: 50% !important;
                    transform: translate(-50%, -50%) !important;
                }

                .light-input {
                    padding: 8px !important;
                    border: 1px solid #ccc !important;
                    border-radius: 8px !important;
                    box-sizing: border-box !important;
                    font-size: 16px !important;
                    background: #fff !important;
                    color: #111 !important;
                }

                .light-btn {
                    border: none !important;
                    padding: 6px 10px !important;
                    border-radius: 6px !important;
                    font-size: 14px !important;
                    cursor: pointer !important;
                }

                .btn-refresh { background: #10b981 !important; color: #fff !important; }
                .btn-set { background: #e5e7eb !important; color: #111 !important; }
                .btn-close { background: #ef4444 !important; color: #fff !important; }
                .btn-save { background: #2563eb !important; color: #fff !important; }
                .btn-reset { background: #fecaca !important; color: #b91c1c !important; }
                .btn-cancel { background: #e5e7eb !important; color: #111 !important; }
            `);

            log('样式注入完成');
        } catch (e) {
            showError(e, 'injectStyle');
        }
    }

    function getDefaultConfig() {
        return {
            ballShow: true,
            panelOpacity: 0.92,
            ballSize: 44,
            ballPosX: Math.max(0, window.innerWidth - 60),
            ballPosY: Math.max(0, Math.floor(window.innerHeight / 2))
        };
    }

    function clampPosition(x, y) {
        const size = config ? config.ballSize : 44;
        const maxX = Math.max(0, window.innerWidth - size);
        const maxY = Math.max(0, window.innerHeight - size);

        return {
            x: Math.max(0, Math.min(maxX, Number(x) || 0)),
            y: Math.max(0, Math.min(maxY, Number(y) || 0))
        };
    }

    function normalizeConfig(raw) {
        const def = getDefaultConfig();

        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            log('配置不是有效对象，已恢复默认配置', 'warn');
            return def;
        }

        const result = {
            ballShow: typeof raw.ballShow === 'boolean' ? raw.ballShow : true,
            panelOpacity: Number(raw.panelOpacity) || def.panelOpacity,
            ballSize: Number(raw.ballSize) || def.ballSize,
            ballPosX: Number(raw.ballPosX),
            ballPosY: Number(raw.ballPosY)
        };

        result.panelOpacity = Math.max(0.1, Math.min(1, result.panelOpacity));
        result.ballSize = Math.max(24, Math.min(70, result.ballSize));

        if (!Number.isFinite(result.ballPosX)) result.ballPosX = def.ballPosX;
        if (!Number.isFinite(result.ballPosY)) result.ballPosY = def.ballPosY;

        const pos = clampPosition(result.ballPosX, result.ballPosY);
        result.ballPosX = pos.x;
        result.ballPosY = pos.y;

        return result;
    }

    function getBookmarks() {
        const fallback = [
            { name: '脚本猫主页', url: 'https://scriptcat.org/zh-CN/users/224033' },
            { name: 'GreasyFork主页', url: 'https://greasyfork.org/zh-CN/users/1673002-%E6%B5%AA%E8%BF%9B' },
            { name: 'Github主页', url: 'https://github.com/langjin-langjin' }
        ];

        try {
            const list = GM_getValue(BOOK_KEY, fallback);
            if (!Array.isArray(list)) {
                log('书签数据不是数组，已恢复默认', 'warn');
                return fallback;
            }

            return list.filter(function (item) {
                return item && typeof item.name === 'string' && typeof item.url === 'string';
            });
        } catch (e) {
            showError(e, 'getBookmarks');
            return fallback;
        }
    }

    function saveBookmarks(list) {
        try {
            GM_setValue(BOOK_KEY, list);
        } catch (e) {
            showError(e, 'saveBookmarks');
        }
    }

    function saveConfig() {
        try {
            GM_setValue(CFG_KEY, config);
        } catch (e) {
            showError(e, 'saveConfig');
        }
    }

    function closeScriptMenu() {
        try {
            window.dispatchEvent(new Event('pointercancel'));
            if (document.activeElement && document.activeElement.blur) {
                document.activeElement.blur();
            }
        } catch (_) {}
    }

    function resetDragState() {
        if (dragTimer) clearTimeout(dragTimer);
        dragTimer = null;
        dragActive = false;
    }

    function isConnected(el) {
        return !!(el && el.isConnected && el.parentNode);
    }

    function applyBallPosition() {
        if (!isConnected(floatBall) || !config) return;

        const pos = clampPosition(config.ballPosX, config.ballPosY);
        config.ballPosX = pos.x;
        config.ballPosY = pos.y;
        floatBall.style.left = pos.x + 'px';
        floatBall.style.top = pos.y + 'px';
    }

    function createBall() {
        try {
            if (isConnected(floatBall)) return true;

            if (floatBall) {
                try { floatBall.remove(); } catch (_) {}
                floatBall = null;
            }

            if (!document.body) {
                log('document.body 不存在，稍后重试', 'warn');
                return false;
            }

            floatBall = document.createElement('div');
            floatBall.className = 'light-float-ball';
            floatBall.textContent = '⚡';
            floatBall.title = '闪电快捷面板';

            floatBall.style.width = config.ballSize + 'px';
            floatBall.style.height = config.ballSize + 'px';
            floatBall.style.lineHeight = config.ballSize + 'px';

            document.body.appendChild(floatBall);
            applyBallPosition();

            function onStart(e) {
                try {
                    resetDragState();
                    const pt = e.touches ? e.touches[0] : e;
                    if (!pt) return;

                    dragStartX = pt.clientX;
                    dragStartY = pt.clientY;
                    ballStartX = floatBall.offsetLeft;
                    ballStartY = floatBall.offsetTop;

                    dragTimer = setTimeout(function () {
                        dragActive = true;
                        floatBall.style.cursor = 'grabbing';
                    }, DRAG_DELAY_MS);
                } catch (err) {
                    showError(err, 'onStart');
                }
            }

            function onMove(e) {
                try {
                    const pt = e.touches ? e.touches[0] : e;
                    if (!pt) return;

                    const dx = pt.clientX - dragStartX;
                    const dy = pt.clientY - dragStartY;
                    const dist = Math.hypot(dx, dy);

                    if (!dragActive) {
                        if (dist > DRAG_THRESHOLD) resetDragState();
                        return;
                    }

                    if (e.cancelable) e.preventDefault();

                    const nx = ballStartX + dx;
                    const ny = ballStartY + dy;
                    const pos = clampPosition(nx, ny);

                    config.ballPosX = pos.x;
                    config.ballPosY = pos.y;
                    floatBall.style.left = pos.x + 'px';
                    floatBall.style.top = pos.y + 'px';
                } catch (err) {
                    showError(err, 'onMove');
                }
            }

            function onEnd() {
                try {
                    if (dragActive) saveConfig();
                    resetDragState();
                    floatBall.style.cursor = 'grab';
                } catch (err) {
                    showError(err, 'onEnd');
                }
            }

            floatBall.addEventListener('mousedown', onStart);
            floatBall.addEventListener('touchstart', onStart, { passive: false });
            window.addEventListener('mousemove', onMove);
            window.addEventListener('touchmove', onMove, { passive: false });
            window.addEventListener('mouseup', onEnd);
            window.addEventListener('touchend', onEnd);

            floatBall.addEventListener('click', function (e) {
                e.stopPropagation();
                if (dragActive) return;
                togglePanel();
            });

            log('悬浮球创建成功');
            return true;
        } catch (e) {
            showError(e, 'createBall');
            return false;
        }
    }

    function destroyBall() {
        try {
            if (floatBall) floatBall.remove();
        } catch (e) {
            showError(e, 'destroyBall');
        }

        floatBall = null;
        resetDragState();
    }

    function toggleBall() {
        try {
            config.ballShow = !config.ballShow;
            saveConfig();

            if (config.ballShow) {
                if (!createBall()) {
                    setTimeout(createBall, 500);
                }
            } else {
                destroyBall();
            }

            log('菜单：' + (config.ballShow ? '显示悬浮球' : '隐藏悬浮球'));
            closeScriptMenu();
        } catch (e) {
            showError(e, 'toggleBall');
        }
    }

    function ensureBall() {
        if (!config || !config.ballShow) return;

        if (!isConnected(floatBall)) {
            log('检测到悬浮球节点丢失，准备重建', 'warn');
            floatBall = null;
            createBall();
            return;
        }

        applyBallPosition();
    }

    function scheduleViewportFix() {
        if (viewportTimer) clearTimeout(viewportTimer);
        viewportTimer = setTimeout(function () {
            viewportTimer = null;
            ensureBall();
        }, 300);
    }

    function buildPanel() {
        try {
            if (isConnected(panelWrap)) return;

            panelWrap = document.createElement('div');
            panelWrap.className = 'light-panel-wrap';
            panelWrap.style.opacity = String(config.panelOpacity);

            const panelWidth = Math.min(340, window.innerWidth - 16);
            const left = Math.max(
                8,
                Math.min(config.ballPosX || 20, window.innerWidth - panelWidth - 8)
            );
            const top = Math.max(
                8,
                Math.min((config.ballPosY || 100) + 55, window.innerHeight - 220)
            );

            panelWrap.style.left = left + 'px';
            panelWrap.style.top = top + 'px';

            const header = document.createElement('div');
            header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:6px;flex-wrap:wrap';

            const title = document.createElement('span');
            title.textContent = '⚡快捷书签';
            title.style.fontWeight = 'bold';

            const btnGroup = document.createElement('div');
            btnGroup.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';

            const btnRefresh = document.createElement('button');
            btnRefresh.className = 'light-btn btn-refresh';
            btnRefresh.textContent = '🔄 刷新页面';
            btnRefresh.onclick = function (ev) {
                ev.stopPropagation();
                location.reload();
            };

            const btnSet = document.createElement('button');
            btnSet.className = 'light-btn btn-set';
            btnSet.textContent = '设置';
            btnSet.onclick = function (ev) {
                ev.stopPropagation();
                toggleSetting();
            };

            const btnClose = document.createElement('button');
            btnClose.className = 'light-btn btn-close';
            btnClose.textContent = '关闭';
            btnClose.onclick = function (ev) {
                ev.stopPropagation();
                hidePanel();
            };

            btnGroup.append(btnRefresh, btnSet, btnClose);
            header.append(title, btnGroup);
            panelWrap.appendChild(header);

            const listBox = document.createElement('div');
            listBox.style.marginBottom = '10px';

            function renderList() {
                listBox.innerHTML = '';

                bookmarks.forEach(function (item, idx) {
                    const row = document.createElement('div');
                    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:7px 6px;border-radius:8px;background:#f3f4f6;margin:4px 0;';

                    const link = document.createElement('span');
                    link.textContent = item.name;
                    link.style.color = '#111';
                    link.style.cursor = 'pointer';
                    link.style.flex = '1';
                    link.style.wordBreak = 'break-all';

                    link.onclick = function (ev) {
                        ev.stopPropagation();
                        try {
                            GM_openInTab(item.url, { active: true });
                        } catch (err) {
                            showError(err, 'GM_openInTab');
                            window.open(item.url, '_blank');
                        }
                    };

                    const delBtn = document.createElement('button');
                    delBtn.className = 'light-btn btn-reset';
                    delBtn.textContent = '删';
                    delBtn.style.padding = '3px 6px';
                    delBtn.onclick = function (ev) {
                        ev.stopPropagation();
                        bookmarks.splice(idx, 1);
                        saveBookmarks(bookmarks);
                        renderList();
                    };

                    row.append(link, delBtn);
                    listBox.appendChild(row);
                });
            }

            renderList();
            panelWrap.appendChild(listBox);

            const addWrap = document.createElement('div');
            addWrap.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap';

            const inpName = document.createElement('input');
            inpName.className = 'light-input';
            inpName.placeholder = '输入名称';
            inpName.style.flex = '1 1 80px';

            const inpUrl = document.createElement('input');
            inpUrl.className = 'light-input';
            inpUrl.placeholder = '输入网址';
            inpUrl.style.flex = '2 1 140px';

            const addBtn = document.createElement('button');
            addBtn.className = 'light-btn btn-save';
            addBtn.textContent = '添加';
            addBtn.onclick = function (ev) {
                ev.stopPropagation();

                const n = inpName.value.trim();
                let u = inpUrl.value.trim();

                if (!n || !u) {
                    alert('名称和网址不能为空');
                    return;
                }

                if (!/^https?:\/\//i.test(u)) u = 'https://' + u;

                bookmarks.push({ name: n, url: u });
                saveBookmarks(bookmarks);
                renderList();
                inpName.value = '';
                inpUrl.value = '';
            };

            addWrap.append(inpName, inpUrl, addBtn);
            panelWrap.appendChild(addWrap);
            document.body.appendChild(panelWrap);

            log('书签面板已打开');
        } catch (e) {
            showError(e, 'buildPanel');
        }
    }

    function hidePanel() {
        try {
            if (panelWrap) panelWrap.remove();
        } catch (e) {
            showError(e, 'hidePanel');
        }
        panelWrap = null;
    }

    function togglePanel() {
        try {
            ensureBall();

            if (isConnected(panelWrap)) {
                hidePanel();
            } else {
                buildPanel();
            }

            closeScriptMenu();
        } catch (e) {
            showError(e, 'togglePanel');
        }
    }

    function buildSetting() {
        try {
            if (isConnected(settingWrap)) return;

            settingWrap = document.createElement('div');
            settingWrap.className = 'light-setting-wrap';

            settingWrap.innerHTML = `
                <h3 style="margin:0 0 18px 0">⚙️ 设置</h3>

                <div style="margin:12px 0;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <span style="width:90px">悬浮球大小：</span>
                    <input id="sBallSize" type="number" min="24" max="70" value="${config.ballSize}" class="light-input" style="width:90px">
                </div>

                <div style="margin:12px 0;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <span style="width:90px">面板透明度：</span>
                    <input id="sOpacity" type="number" step="0.01" min="0.1" max="1" value="${config.panelOpacity}" class="light-input" style="width:90px">
                </div>

                <div style="margin-top:20px;display:flex;gap:8px;flex-wrap:wrap">
                    <button id="saveSet" class="light-btn btn-save">保存</button>
                    <button id="rebuildBall" class="light-btn btn-set">重建悬浮球</button>
                    <button id="viewLog" class="light-btn btn-set">查看日志</button>
                    <button id="clearLog" class="light-btn btn-reset">清空日志</button>
                    <button id="resetAll" class="light-btn btn-reset">重置全部</button>
                    <button id="closeSet" class="light-btn btn-cancel">关闭</button>
                </div>

                <pre id="lightLogBox" style="display:none;margin-top:14px;padding:10px;background:#111;color:#7CFC00;border-radius:8px;font-size:11px;max-height:220px;overflow:auto;white-space:pre-wrap"></pre>
            `;

            document.body.appendChild(settingWrap);

            function refreshLog() {
                const box = settingWrap.querySelector('#lightLogBox');
                if (!box) return;

                let logs = [];
                try {
                    logs = GM_getValue(LOG_KEY, []);
                    if (!Array.isArray(logs)) logs = [];
                } catch (e) {
                    logs = [{
                        time: new Date().toLocaleString(),
                        type: 'error',
                        message: String(e)
                    }];
                }

                box.textContent = logs.length
                    ? logs.slice(-50).map(function (item) {
                        return '[' + item.time + '][' + item.type + '] ' + item.message;
                    }).join('\n')
                    : '暂无日志';
            }

            settingWrap.querySelector('#saveSet').onclick = function (ev) {
                ev.stopPropagation();

                const s = Number(settingWrap.querySelector('#sBallSize').value);
                const o = Number(settingWrap.querySelector('#sOpacity').value);

                config.ballSize = Math.max(24, Math.min(70, s || 44));
                config.panelOpacity = Math.max(0.1, Math.min(1, o || 0.92));
                saveConfig();

                destroyBall();
                createBall();

                if (isConnected(panelWrap)) {
                    hidePanel();
                    buildPanel();
                }

                log('设置已保存');
                alert('保存成功');
            };

            settingWrap.querySelector('#rebuildBall').onclick = function (ev) {
                ev.stopPropagation();
                destroyBall();
                createBall();
                log('手动重建悬浮球');
            };

            settingWrap.querySelector('#viewLog').onclick = function (ev) {
                ev.stopPropagation();
                const box = settingWrap.querySelector('#lightLogBox');
                refreshLog();
                box.style.display = box.style.display === 'none' ? 'block' : 'none';
            };

            settingWrap.querySelector('#clearLog').onclick = function (ev) {
                ev.stopPropagation();

                if (confirm('确认清空运行日志？')) {
                    GM_setValue(LOG_KEY, []);
                    refreshLog();
                    log('日志已清空');
                }
            };

            settingWrap.querySelector('#resetAll').onclick = function (ev) {
                ev.stopPropagation();

                if (confirm('确认重置全部配置和书签？')) {
                    GM_deleteValue(CFG_KEY);
                    GM_deleteValue(BOOK_KEY);
                    GM_deleteValue(LOG_KEY);
                    location.reload();
                }
            };

            settingWrap.querySelector('#closeSet').onclick = function (ev) {
                ev.stopPropagation();
                hideSetting();
            };

            refreshLog();
            log('设置面板已打开');
        } catch (e) {
            showError(e, 'buildSetting');
        }
    }

    function hideSetting() {
        try {
            if (settingWrap) settingWrap.remove();
        } catch (e) {
            showError(e, 'hideSetting');
        }
        settingWrap = null;
    }

    function toggleSetting() {
        try {
            if (isConnected(settingWrap)) {
                hideSetting();
            } else {
                buildSetting();
            }

            closeScriptMenu();
        } catch (e) {
            showError(e, 'toggleSetting');
        }
    }

    function openSettingsSafe() {
        try {
            if (!initialized) {
                alert('脚本还没有完成初始化，请先看脚本管理器里的错误信息');
                return;
            }
            toggleSetting();
        } catch (e) {
            showError(e, 'openSettingsSafe');
        }
    }

    function boot() {
        try {
            if (initialized) {
                ensureBall();
                return;
            }

            bootRetries++;
            log('启动 v' + VERSION + '，第 ' + bootRetries + ' 次');

            if (!document.body) {
                if (bootRetries < 10) {
                    setTimeout(boot, 300);
                    return;
                }

                log('等待 document.body 超时', 'error');
                return;
            }

            injectStyle();

            const rawConfig = GM_getValue(CFG_KEY, null);
            config = normalizeConfig(rawConfig);

            if (rawConfig !== null && (!rawConfig || typeof rawConfig !== 'object')) {
                log('旧配置损坏，已自动修复', 'warn');
                saveConfig();
            }

            bookmarks = getBookmarks();

            GM_registerMenuCommand('⚡开启/关闭悬浮球', toggleBall);
            GM_registerMenuCommand('📋打开/关闭快捷面板', togglePanel);
            GM_registerMenuCommand('⚙️打开/关闭设置面板', toggleSetting);
            GM_registerMenuCommand('🧨强制重建悬浮球', function () {
                destroyBall();
                createBall();
            });

            initialized = true;
            log('当前悬浮球状态：' + (config.ballShow ? '显示' : '隐藏'));

            if (config.ballShow) {
                if (!createBall()) {
                    setTimeout(function () {
                        ensureBall();
                    }, 500);
                }
            }

            document.addEventListener('click', function (ev) {
                try {
                    if (!isConnected(panelWrap) && !isConnected(settingWrap)) return;

                    if (isConnected(panelWrap) &&
                        !panelWrap.contains(ev.target) &&
                        !(isConnected(floatBall) && floatBall.contains(ev.target))) {
                        hidePanel();
                    }

                    if (isConnected(settingWrap) && !settingWrap.contains(ev.target)) {
                        hideSetting();
                    }
                } catch (e) {
                    showError(e, 'document click');
                }
            });

            document.addEventListener('visibilitychange', function () {
                if (!document.hidden) ensureBall();
            });

            window.addEventListener('pageshow', function () {
                ensureBall();
            });

            window.addEventListener('resize', scheduleViewportFix);
            window.addEventListener('orientationchange', scheduleViewportFix);

            setInterval(ensureBall, 3000);

            log('启动完成');
        } catch (e) {
            showError(e, 'boot');

            if (bootRetries < 10) {
                setTimeout(boot, 500);
            }
        }
    }

    boot();
})();
