/* Panel UI: Preview / Config / Debug. All state goes through the files in Shared (see shared.js). */
(function () {
    var S = window.Shared;
    var cs = new CSInterface();
    var $ = function (id) {
        return document.getElementById(id);
    };
    var STALE_MS = 10000;
    var assetUrls = {};
    var assetsFor = null;
    var appName = "";
    var lastLog = null;

    function log(msg) {
        S.log("painel", msg);
    }

    // follow the host's interface brightness (Edit > Preferences > Appearance)
    function syncSkin() {
        try {
            var c = cs.getHostEnvironment().appSkinInfo.panelBackgroundColor.color;
            document.documentElement.style.setProperty("--bg", "rgb(" + [c.red, c.green, c.blue].map(Math.round).join(",") + ")");
        } catch (e) { /* keep the CSS default */ }
    }
    syncSkin();
    cs.addEventListener("com.adobe.csxs.events.ThemeColorChanged", syncSkin);

    // Portuguese when the host app is in Portuguese, English otherwise
    var EN = !/^pt/i.test(cs.getHostEnvironment().appUILocale || "pt");
    function t(pt, en) {
        return EN ? en : pt;
    }
    if (EN) {
        document.documentElement.lang = "en";
        document.querySelectorAll("[data-en]").forEach(function (el) {
            el.innerHTML = el.getAttribute("data-en");
        });
        document.querySelectorAll("[data-en-ph]").forEach(function (el) {
            el.placeholder = el.getAttribute("data-en-ph");
        });
        document.querySelectorAll("[data-en-value]").forEach(function (el) {
            el.value = el.getAttribute("data-en-value");
        });
    }

    // ---- tabs
    var activeTab = "preview";
    document.querySelectorAll("nav button").forEach(function (btn) {
        btn.addEventListener("click", function () {
            activeTab = btn.dataset.tab;
            document.querySelectorAll("nav button, .tab").forEach(function (el) {
                el.classList.toggle("active", el.dataset.tab === activeTab || el.id === activeTab);
            });
            lastLog = null;
            refresh();
        });
    });

    // ---- config
    var cfg = S.readConfig();

    function showConfig() {
        document.querySelectorAll("[data-key]").forEach(function (el) {
            el.checked = !!cfg[el.dataset.key];
        });
        document.querySelectorAll("[data-text]").forEach(function (el) {
            if (el !== document.activeElement) el.value = cfg[el.dataset.text];
        });
        document.querySelectorAll("[data-select]").forEach(function (el) {
            el.value = cfg[el.dataset.select];
        });
        // text presets: a value that is not one of the options means "write my own"
        var anyCustom = false;
        document.querySelectorAll("[data-preset]").forEach(function (el) {
            var key = el.dataset.preset;
            var isPreset = Array.prototype.some.call(el.options, function (o) {
                return o.value !== "custom" && o.value === cfg[key];
            });
            var custom = customMode[key] || !isPreset;
            el.value = custom ? "custom" : cfg[key];
            document.querySelector('.customText[data-text="' + key + '"]').style.display = custom ? "" : "none";
            anyCustom = anyCustom || custom;
        });
        $("varsHint").style.display = anyCustom ? "" : "none";
        $("largeIcon").value = cfg.largeIcon;
        $("customUrl").value = cfg.customIcon;
        $("customBox").style.display = cfg.largeIcon === "custom" ? "" : "none";
        var own = String(cfg.clientId || "").trim();
        $("clientIdMsg").textContent = !own ? t("Usando o app padrão (\"After Effects\").", "Using the default app (\"After Effects\").")
            : /^\d{17,20}$/.test(own) ? t("Usando o seu app. Escolha \"Minha imagem\" no ícone grande: os logos e o ícone da ferramenta não existem no seu app.", "Using your app. Pick \"My image\" as the large icon: the logos and the tool icon don't exist in your app.")
            : t("ID inválido: só números, de 17 a 20 dígitos. Usando o app padrão.", "Invalid ID: digits only, 17 to 20 of them. Using the default app.");
        setImg($("customPreview"), /^https?:\/\//.test(cfg.customIcon) ? cfg.customIcon : "");
    }

    function save(patch) {
        Object.assign(cfg, patch);
        try {
            S.writeConfig(cfg);
        } catch (e) {
            log("Erro ao salvar config: " + e.message);
        }
        showConfig();
    }

    document.querySelectorAll("[data-key]").forEach(function (el) {
        el.addEventListener("change", function () {
            var patch = {};
            patch[el.dataset.key] = el.checked;
            save(patch);
        });
    });
    document.querySelectorAll("[data-text]").forEach(function (el) {
        el.addEventListener("change", function () {
            var patch = {};
            patch[el.dataset.text] = el.value;
            save(patch);
        });
    });
    document.querySelectorAll("[data-select]").forEach(function (el) {
        el.addEventListener("change", function () {
            var patch = {};
            patch[el.dataset.select] = el.value;
            save(patch);
        });
    });
    var customMode = {};
    document.querySelectorAll("[data-preset]").forEach(function (el) {
        el.addEventListener("change", function () {
            var key = el.dataset.preset;
            customMode[key] = el.value === "custom";
            if (customMode[key]) {
                showConfig();
                document.querySelector('.customText[data-text="' + key + '"]').focus();
                return;
            }
            var patch = {};
            patch[key] = el.value;
            save(patch);
        });
    });
    $("largeIcon").addEventListener("change", function (e) {
        save({ largeIcon: e.target.value });
    });
    $("customUrl").addEventListener("change", function (e) {
        // a typed link is the user's own: nothing to re-upload
        save({ customIcon: e.target.value.trim(), customIconFile: "", customIconExpires: 0 });
        $("uploadMsg").textContent = "";
    });

    $("pick").addEventListener("click", function () {
        var res = window.cep.fs.showOpenDialog(false, false, t("Escolher ícone", "Choose icon"), "", ["png", "jpg", "jpeg", "gif", "webp"]);
        var file = res && res.err === 0 && res.data && res.data[0];
        if (!file) return;
        var copy;
        try {
            copy = S.saveIconCopy(file);
        } catch (e) {
            $("uploadMsg").textContent = t("Não consegui ler a imagem: ", "Couldn't read the image: ") + e.message;
            return;
        }
        var btn = $("pick");
        btn.disabled = true;
        $("uploadMsg").textContent = t("Enviando...", "Uploading...");
        log("Enviando imagem: " + file);
        S.uploadImage(copy, function (err, up) {
            btn.disabled = false;
            if (err) {
                $("uploadMsg").textContent = t("O envio falhou. Tente de novo ou cole um link. ", "Upload failed. Try again or paste a link. ") + err.message;
                log("Upload falhou: " + err.message);
                return;
            }
            $("uploadMsg").textContent = up.expiresAt
                ? t("Pronto. O link dura 72h e é renovado sozinho com o AE aberto.", "Done. The link lasts 72h and renews itself while AE is open.")
                : t("Pronto. Ícone aplicado.", "Done. Icon applied.");
            log("Upload ok (" + up.host + "): " + up.url);
            save({ largeIcon: "custom", customIcon: up.url, customIconFile: copy, customIconExpires: up.expiresAt });
        });
    });

    // ---- debug
    $("reconnect").addEventListener("click", function () {
        cs.dispatchEvent(new CSEvent("com.tee.rpc.reconnect", "APPLICATION"));
        log("Pedido de reconexão enviado");
    });
    $("clearLog").addEventListener("click", function () {
        S.clearLog();
        lastLog = null;
        refresh();
    });
    $("openFolder").addEventListener("click", function () {
        window.cep_node.require("child_process").execFile("explorer.exe", [S.DATA_DIR]);
    });

    // ---- preview
    function setImg(img, src) {
        if (img.getAttribute("src") !== src) img.src = src;
        img.style.visibility = src ? "visible" : "hidden";
    }

    function elapsed(start) {
        var s = Math.max(0, Math.floor((Date.now() - start) / 1000));
        var pad = function (n) {
            return (n < 10 ? "0" : "") + n;
        };
        return pad(Math.floor(s / 3600)) + ":" + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60) + t(" decorrido", " elapsed");
    }

    function iconUrl(key) {
        if (!key) return "";
        return /^https?:\/\//.test(key) ? key : assetUrls[key] || "";
    }

    function showPreview(status) {
        var alive = status && Date.now() - status.updatedAt < STALE_MS;
        var conn = $("conn");
        if (!alive) {
            conn.textContent = t("RPC parado. Feche e abra o After Effects.", "RPC stopped. Close and reopen After Effects.");
            conn.className = "conn bad";
        } else if (status.connected) {
            conn.textContent = t("Conectado como ", "Connected as ") + status.user.username;
            conn.className = "conn ok";
        } else {
            conn.textContent = !status.error ? t("Conectando ao Discord...", "Connecting to Discord...")
                : /não encontrado/.test(status.error) ? t("Discord fechado. Abra o app do Discord no PC.", "Discord is closed. Open the Discord desktop app.")
                : t("Sem Discord: ", "No Discord: ") + status.error;
            conn.className = "conn bad";
        }
        if (!status) return;

        if (assetsFor !== status.clientId) {
            assetsFor = status.clientId;
            appName = "";
            S.fetchAppInfo(status.clientId, function (err, info) {
                if (err) log("Não consegui buscar o app do Discord: " + err.message);
                assetUrls = info.assetUrls;
                appName = info.name;
            });
        }

        var u = status.user;
        $("username").textContent = u ? u.username : t("Usuário", "User");
        setImg($("avatar"), u && u.avatar ? "https://cdn.discordapp.com/avatars/" + u.id + "/" + u.avatar + ".png?size=128" : "https://cdn.discordapp.com/embed/avatars/0.png");

        var a = status.activity;
        $("appname").textContent = appName || status.appName;
        $("details").textContent = a && a.details || "";
        $("state").textContent = a ? a.state || "" : t("Desligado nos Ajustes", "Turned off in Settings");
        $("elapsed").textContent = a && a.timestamps ? elapsed(a.timestamps.start) : "";
        var btns = $("buttons");
        var labels = (a && a.buttons || []).map(function (b) {
            return b.label;
        });
        if (btns.dataset.labels !== labels.join("\n")) {
            btns.dataset.labels = labels.join("\n");
            btns.textContent = "";
            labels.forEach(function (label) {
                var el = document.createElement("div");
                el.textContent = label;
                btns.appendChild(el);
            });
        }
        $("large").title = a && a.assets.large_text || "";
        setImg($("large"), a ? iconUrl(a.assets.large_image) : "");
        setImg($("small"), a ? iconUrl(a.assets.small_image) : "");
    }

    function showDebug(status) {
        $("status").textContent = status ? JSON.stringify(status, null, 2) : t("Sem status: o RPC ainda não rodou.", "No status: the RPC hasn't run yet.");
        var text = S.readLog();
        if (text === lastLog) return;
        lastLog = text;
        var pre = $("log");
        var atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 20;
        pre.textContent = text || t("(log vazio)", "(log empty)");
        if (atBottom) pre.scrollTop = pre.scrollHeight;
    }

    function refresh() {
        var status = S.readJSON(S.STATUS_FILE, null);
        if (activeTab === "preview") showPreview(status);
        if (activeTab === "config") {
            var a = status && status.activity;
            $("miniApp").textContent = appName || status && status.appName || "After Effects";
            $("miniDetails").textContent = a ? a.details || "" : t("Desligado, nada aparece no Discord", "Off, nothing shows on Discord");
            $("miniState").textContent = a && a.state || "";
        }
        if (activeTab === "debug") showDebug(status);
    }

    window.addEventListener("error", function (e) {
        log("Erro: " + e.message);
    });

    showConfig();
    refresh();
    setInterval(refresh, 1000);
})();
