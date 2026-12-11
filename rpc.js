/*
 * Background presence engine (hidden extension, one per host app).
 * Every TICK_MS: reads config.json, asks the host .jsx for project info,
 * sends the activity to Discord when it changed, and writes status.json for the panel.
 */
(function () {
    var S = window.Shared;
    var cs = new CSInterface();
    var appId = cs.getApplicationID();
    var client = S.CLIENTS[appId];
    var TICK_MS = 2000;
    var RETRY_MS = 15000;
    var HOST_FUNCS = ["state", "details", "smallImageKey", "smallImageText", "largeImageText", "compName", "layerCount"];

    var times = { app: Date.now(), project: Date.now() };
    var lastProject = null;
    var discord = null;
    var user = null;
    var lastSent;          // JSON of the last activity Discord accepted
    var activity = null;
    var lastError = "";
    var retryTimer = null;
    var reconnectNow = false;
    var clientId = null;   // Discord app currently in use (default or the user's own)

    function log(msg) {
        S.log("rpc " + appId, msg);
    }

    function connect() {
        retryTimer = null;
        clientId = S.effectiveClientId(S.readConfig(), appId);
        log("Conectando ao Discord (" + (clientId === client.id ? "app " + client.name : "seu app " + clientId) + ")...");
        discord = S.connectDiscord(clientId, {
            onReady: function (u) {
                user = { id: u.id, username: u.global_name || u.username, avatar: u.avatar };
                lastSent = undefined;
                lastError = "";
                log("Conectado como " + user.username);
            },
            onClose: function (reason) {
                discord = null;
                lastError = reason;
                var delay = reconnectNow ? 0 : RETRY_MS;
                reconnectNow = false;
                log("Desconectado: " + reason + ". Nova tentativa em " + delay / 1000 + "s");
                retryTimer = setTimeout(connect, delay);
            }
        });
    }

    function evalHost(fn) {
        return new Promise(function (resolve) {
            cs.evalScript(fn + "()", function (res) {
                resolve(!res || res === "undefined" || res === "null" || /^EvalScript error/.test(res) ? "" : res);
            });
        });
    }

    function readHost() {
        return Promise.all(HOST_FUNCS.map(evalHost)).then(function (values) {
            var host = {};
            HOST_FUNCS.forEach(function (fn, i) {
                host[fn] = values[i];
            });
            return host;
        });
    }

    function writeStatus() {
        try {
            S.writeJSON(S.STATUS_FILE, {
                appId: appId,
                appName: client.name,
                clientId: clientId,
                connected: !!(discord && discord.isReady()),
                user: user,
                activity: activity,
                error: lastError,
                updatedAt: Date.now()
            });
        } catch (e) {
            log("Erro ao gravar status: " + e.message);
        }
    }

    // Temporary icon links (litterbox, 72h) are re-uploaded from the saved copy before they expire.
    var refreshing = false;
    var nextRefreshTry = 0;

    function refreshIcon(cfg) {
        if (refreshing || Date.now() < nextRefreshTry || !S.iconNeedsRefresh(cfg, Date.now())) return;
        refreshing = true;
        log("Link do ícone personalizado vai expirar, reenviando...");
        S.uploadImage(cfg.customIconFile, function (err, res) {
            refreshing = false;
            if (err) {
                nextRefreshTry = Date.now() + 10 * 60 * 1000;
                return log("Reenvio do ícone falhou (tento de novo em 10 min): " + err.message);
            }
            var latest = S.readConfig();
            if (latest.customIconFile !== cfg.customIconFile) return; // user picked another image meanwhile
            S.writeConfig(Object.assign(latest, { customIcon: res.url, customIconExpires: res.expiresAt }));
            log("Ícone reenviado (" + res.host + "): " + res.url);
        });
    }

    function tick() {
        var cfg = S.readConfig();
        refreshIcon(cfg);
        if (S.effectiveClientId(cfg, appId) !== clientId) {
            log("App do Discord mudou, reconectando");
            if (discord) {
                reconnectNow = true;
                discord.close();
            } else {
                clearTimeout(retryTimer);
                connect();
            }
        }
        readHost().then(function (host) {
            if (host.details !== lastProject) {
                lastProject = host.details;
                times.project = Date.now();
            }
            activity = S.buildActivity(cfg, host, times);
            var json = JSON.stringify(activity);
            if (discord && discord.isReady() && json !== lastSent) {
                lastSent = json;
                discord.setActivity(activity, function (err) {
                    if (err) {
                        lastSent = undefined;
                        lastError = err.message;
                        log("Discord recusou a atividade: " + err.message);
                    } else {
                        lastError = "";
                        log(activity ? "Atividade: " + (activity.details || "") + " | " + (activity.state || "") : "Presence desativado");
                    }
                });
            }
        }).catch(function (e) {
            log("Erro no tick: " + e.message);
        }).then(function () {
            writeStatus();
            setTimeout(tick, TICK_MS);
        });
    }

    // the panel asks for an immediate reconnect from the Debug tab
    cs.addEventListener("com.tee.rpc.reconnect", function () {
        log("Reconexão pedida pelo painel");
        if (discord) {
            reconnectNow = true;
            discord.close(); // onClose reconnects
        } else {
            clearTimeout(retryTimer);
            connect();
        }
    });

    window.addEventListener("error", function (e) {
        log("Erro: " + e.message);
    });

    if (!client) {
        S.log("rpc", "App não suportado: " + appId);
        return;
    }
    log("Iniciado");
    connect();
    tick();
})();
