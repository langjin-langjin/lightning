// ==UserScript==
// @name         闪电快捷面板｜悬浮书签球
// @namespace    https://scriptcat.org/zh-CN/users/224033
// @version      1.3.0
// @description  悬浮闪电球快捷书签面板，延时长按拖动防误触，顶部增加刷新按钮，设置面板置顶不被遮挡，美化布局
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
// // @grant        unsafeWindow
// @homepageURL  https://scriptcat.org/zh-CN/users/224033
// @homepageURL  https://greasyfork.org/zh-CN/users/1673002-%E6%B5%AA%E8%BF%9B
// @homepageURL  https://github.com/langjin-langjin
// ==/UserScript==

(function() {
    'use strict';

    GM_addStyle(`
        .light-float-ball {
            position: fixed;
            z-index: 99999999;
            border-radius: 50%;
            background: #2563eb;
            color: #fff;
            text-align: center;
            font-size: 20px;
            user-select: none;
            touch-action: none;
            box-shadow: 0 2px 10px #0004;
            cursor: grab;
        }
        .light-panel-wrap {
            position: fixed;
            z-index: 99999998;
            background: #fff;
            border-radius: 14px;
            box-shadow: 0 4px 20px #0003;
            padding: 14px;
            box-sizing: border-box;
            max-width: min(340px, 92vw);
            max-height: min(70vh, 520px);
            overflow-y: auto;
        }
        .light-setting-wrap {
            position: fixed;
            z-index: 99999996;
            background: #fff;
            border-radius: 14px;
            box-shadow: 0 4px 20px #0003;
            padding: 20px;
            box-sizing: border-box;
            width: min(340px, 92vw);
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
        }
        .light-input {
            padding: 8px;
            border: 1px solid #ccc;
            border-radius: 8px;
            box-sizing: border-box;
            font-size:16px;
        }
        .light-btn {
            border:none;
            padding:6px 10px;
            border-radius:6px;
            font-size:14px;
            cursor:pointer;
        }
        .btn-refresh {
            background:#10b981;
            color:white;
        }
        .btn-set {
            background:#e5e7eb;
        }
        .btn-close {
            background:#ef4444;
            color:white;
        }
        .btn-save {
            background:#2563eb;
            color:white;
        }
        .btn-reset {
            background:#fecaca;
            color:#b91c1c;
        }
        .btn-cancel {
            background:#e5e7eb;
        }
    `);

    const defaultBookmarks = [
        { name: "脚本猫主页", url: "https://scriptcat.org/zh-CN/users/224033" },
        { name: "GreasyFork主页", url: "https://greasyfork.org/zh-CN/users/1673002-%E6%B5%AA%E8%BF%9B" },
        { name: "Github主页", url: "https://github.com/langjin-langjin" }
    ];

    function getBookmarks() {
        return GM_getValue("light_bookmarks", defaultBookmarks);
    }
    function saveBookmarks(list) {
        GM_setValue("light_bookmarks", list);
    }
    function getConfig() {
        return GM_getValue("light_config", {
            ballShow: true,
            panelOpacity: 0.92,
            ballSize: 44,
            ballPosX: window.innerWidth - 60,
            ballPosY: window.innerHeight / 2
        });
    }
    function saveConfig(cfg) {
        GM_setValue("light_config", cfg);
    }

    let config = getConfig();
    let bookmarks = getBookmarks();
    let floatBall = null;
    let panelWrap = null;
    let settingWrap = null;

    const DRAG_DELAY_MS = 150;
    const DRAG_THRESHOLD = 8;
    let dragTimer = null;
    let dragActive = false;
    let dragStartX, dragStartY, ballStartX, ballStartY;

    function closeScriptMenu() {
        try {
            window.dispatchEvent(new Event('pointercancel'));
            document.activeElement?.blur();
        } catch(e) {}
    }

    function resetDragState() {
        clearTimeout(dragTimer);
        dragActive = false;
    }

    function createBall() {
        if (floatBall) return;
        floatBall = document.createElement("div");
        floatBall.className = "light-float-ball";
        floatBall.innerText = "⚡";
        floatBall.style.width = `${config.ballSize}px`;
        floatBall.style.height = `${config.ballSize}px`;
        floatBall.style.lineHeight = `${config.ballSize}px`;
        floatBall.style.left = `${config.ballPosX}px`;
        floatBall.style.top = `${config.ballPosY}px`;
        document.body.appendChild(floatBall);

        function onStart(e) {
            resetDragState();
            const pt = e.touches ? e.touches[0] : e;
            dragStartX = pt.clientX;
            dragStartY = pt.clientY;
            ballStartX = floatBall.offsetLeft;
            ballStartY = floatBall.offsetTop;

            dragTimer = setTimeout(() => {
                dragActive = true;
                floatBall.style.cursor = "grabbing";
            }, DRAG_DELAY_MS);
        }

        function onMove(e) {
            const pt = e.touches ? e.touches[0] : e;
            const dx = pt.clientX - dragStartX;
            const dy = pt.clientY - dragStartY;
            const dist = Math.hypot(dx, dy);

            if (!dragActive) {
                if (dist > DRAG_THRESHOLD) resetDragState();
                return;
            }

            let nx = ballStartX + dx;
            let ny = ballStartY + dy;
            nx = Math.max(0, Math.min(window.innerWidth - config.ballSize, nx));
            ny = Math.max(0, Math.min(window.innerHeight - config.ballSize, ny));
            floatBall.style.left = nx + "px";
            floatBall.style.top = ny + "px";
        }

        function onEnd() {
            if (dragActive) {
                config.ballPosX = floatBall.offsetLeft;
                config.ballPosY = floatBall.offsetTop;
                saveConfig(config);
            }
            resetDragState();
            floatBall.style.cursor = "grab";
        }

        floatBall.addEventListener("mousedown", onStart);
        floatBall.addEventListener("touchstart", onStart, { passive: false });
        window.addEventListener("mousemove", onMove);
        window.addEventListener("touchmove", onMove, { passive: false });
        window.addEventListener("mouseup", onEnd);
        window.addEventListener("touchend", onEnd);

        floatBall.onclick = (e) => {
            if (dragActive) return;
            e.stopPropagation();
            togglePanel();
        };
    }

    function destroyBall() {
        if (floatBall) {
            floatBall.remove();
            floatBall = null;
        }
    }

    function toggleBall() {
        config.ballShow = !config.ballShow;
        saveConfig(config);
        if (config.ballShow) createBall();
        else destroyBall();
        closeScriptMenu();
    }

    function buildPanel() {
        if (panelWrap) return;
        panelWrap = document.createElement("div");
        panelWrap.className = "light-panel-wrap";
        panelWrap.style.opacity = config.panelOpacity;
        panelWrap.style.left = `${Math.min(config.ballPosX || 20, window.innerWidth - 360)}px`;
        panelWrap.style.top = `${Math.min((config.ballPosY || 100) + 55, window.innerHeight - 320)}px`;

        const header = document.createElement("div");
        header.style.cssText = `display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:6px;flex-wrap:wrap`;
        const title = document.createElement("span");
        title.innerText = "⚡快捷书签";
        title.style.fontWeight = "bold";
        const btnGroup = document.createElement("div");
        btnGroup.style.cssText = "display:flex;gap:6px;";

        const btnRefresh = document.createElement("button");
        btnRefresh.className = "light-btn btn-refresh";
        btnRefresh.innerText = "🔄 刷新页面";
        btnRefresh.onclick = (ev) => {
            ev.stopPropagation();
            location.reload(true);
        };

        const btnSet = document.createElement("button");
        btnSet.className = "light-btn btn-set";
        btnSet.innerText = "设置";
        btnSet.onclick = (ev) => {
            ev.stopPropagation();
            toggleSetting();
        };

        const btnClose = document.createElement("button");
        btnClose.className = "light-btn btn-close";
        btnClose.innerText = "关闭";
        btnClose.onclick = (ev) => {
            ev.stopPropagation();
            hidePanel();
        };

        btnGroup.append(btnRefresh, btnSet, btnClose);
        header.append(title, btnGroup);
        panelWrap.appendChild(header);

        const listBox = document.createElement("div");
        listBox.style.marginBottom = "10px";
        function renderList() {
            listBox.innerHTML = "";
            bookmarks.forEach((item, idx) => {
                const row = document.createElement("div");
                row.style.cssText = `display:flex;justify-content:space-between;align-items:center;padding:7px 6px;border-radius:8px;background:#f3f4f6;margin:4px 0`;
                const link = document.createElement("span");
                link.innerText = item.name;
                link.style.color = "#111";
                link.style.cursor = "pointer";
                link.onclick = (ev) => {
                    ev.stopPropagation();
                    GM_openInTab(item.url, { active: true });
                };
                const delBtn = document.createElement("button");
                delBtn.className = "light-btn btn-reset";
                delBtn.innerText = "删";
                delBtn.style.padding = "3px 6px";
                delBtn.onclick = (ev) => {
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

        const addWrap = document.createElement("div");
        addWrap.style.cssText = `display:flex;gap:4px;flex-wrap:wrap`;
        const inpName = document.createElement("input");
        inpName.className = "light-input";
        inpName.placeholder = "输入名称";
        inpName.style.flex = "1 1 80px";
        const inpUrl = document.createElement("input");
        inpUrl.className = "light-input";
        inpUrl.placeholder = "输入网址";
        inpUrl.style.flex = "2 1 140px";
        const addBtn = document.createElement("button");
        addBtn.className = "light-btn btn-save";
        addBtn.innerText = "添加";
        addBtn.onclick = (ev) => {
            ev.stopPropagation();
            const n = inpName.value.trim();
            const u = inpUrl.value.trim();
            if (!n || !u) return alert("名称和网址不能为空");
            bookmarks.push({ name: n, url: u });
            saveBookmarks(bookmarks);
            renderList();
            inpName.value = "";
            inpUrl.value = "";
        };
        addWrap.append(inpName, inpUrl, addBtn);
        panelWrap.appendChild(addWrap);
        document.body.appendChild(panelWrap);
    }

    function hidePanel() {
        if (panelWrap) {
            panelWrap.remove();
            panelWrap = null;
        }
    }
    function togglePanel() {
        panelWrap ? hidePanel() : buildPanel();
        closeScriptMenu();
    }

    function buildSetting() {
        if (settingWrap) return;
        settingWrap = document.createElement("div");
        settingWrap.className = "light-setting-wrap";
        settingWrap.innerHTML = `
            <h3 style="margin:0 0 18px 0;display:flex;align-items:center;gap:8px">⚙️ 设置</h3>
            <div style="margin:12px 0;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span style="width:90px">悬浮球大小：</span>
              <input id="sBallSize" type="number" min="24" max="70" value="${config.ballSize}" class="light-input" style="width:90px">
            </div>
            <div style="margin:12px 0;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span style="width:90px">面板透明度：</span>
              <input id="sOpacity" type="number" step="0.01" min="0.1" max="1" value="${config.panelOpacity}" class="light-input" style="width:90px">
            </div>
            <div style="margin-top:20px;display:flex;gap:8px;flex-wrap:wrap;">
              <button id="saveSet" class="light-btn btn-save">保存</button>
              <button id="resetAll" class="light-btn btn-reset">重置全部</button>
              <button id="closeSet" class="light-btn btn-cancel">关闭</button>
            </div>
        `;
        document.body.appendChild(settingWrap);

        settingWrap.querySelector("#saveSet").onclick = (ev) => {
            ev.stopPropagation();
            const s = Number(settingWrap.querySelector("#sBallSize").value);
            const o = Number(settingWrap.querySelector("#sOpacity").value);
            config.ballSize = Math.max(24, Math.min(70, s));
            config.panelOpacity = Math.max(0.1, Math.min(1, o));
            saveConfig(config);
            alert("保存成功，球/面板重新打开生效");
        };
        settingWrap.querySelector("#resetAll").onclick = (ev) => {
            ev.stopPropagation();
            if (confirm("确认重置全部配置+书签？")) {
                GM_deleteValue("light_config");
                GM_deleteValue("light_bookmarks");
                location.reload();
            }
        };
        settingWrap.querySelector("#closeSet").onclick = (ev) => {
            ev.stopPropagation();
            hideSetting();
        };
    }
    function hideSetting() {
        if (settingWrap) {
            settingWrap.remove();
            settingWrap = null;
        }
    }
    function toggleSetting() {
        settingWrap ? hideSetting() : buildSetting();
        closeScriptMenu();
    }

    GM_registerMenuCommand("⚡开启/关闭悬浮球", toggleBall);
    GM_registerMenuCommand("📋打开/关闭快捷面板", togglePanel);
    GM_registerMenuCommand("⚙️打开/关闭设置面板", toggleSetting);

    if (config.ballShow) createBall();

    document.addEventListener("click", (ev) => {
        if (!panelWrap && !settingWrap) return;
        if (panelWrap && !panelWrap.contains(ev.target) && !floatBall?.contains(ev.target)) hidePanel();
        if (settingWrap && !settingWrap.contains(ev.target)) hideSetting();
    });
})();
