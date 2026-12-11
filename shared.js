/*
 * Shared by the panel (index.html) and the background presence engine (rpc.html).
 * The two run in separate CEP processes, so they talk through files in %APPDATA%\ae-discord-rpc:
 *   config.json  - written by the panel, read by the engine every tick
 *   status.json  - written by the engine, shown in the panel's Preview/Debug tabs
 *   log.txt      - engine + panel log, shown in the Debug tab
 * Also loadable from plain Node (module.exports) so it can be tested outside After Effects.
 */
(function (global) {
    var req = global.cep_node ? global.cep_node.require : require;
    var fs = req("fs");
    var path = req("path");
    var os = req("os");
    var net = req("net");
    var proc = req("process");
    var childProcess = req("child_process");
    var Buf = req("buffer").Buffer;

    var DATA_DIR = path.join(proc.env.APPDATA || path.join(os.homedir(), "Library", "Application Support"), "ae-discord-rpc");
    var CONFIG_FILE = path.join(DATA_DIR, "config.json");
    var STATUS_FILE = path.join(DATA_DIR, "status.json");
    var LOG_FILE = path.join(DATA_DIR, "log.txt");
    var LOG_MAX = 256 * 1024;

    var CLIENTS = {
        AEFT: { name: "After Effects", id: "748568089939148832" },
        AICY: { name: "InCopy", id: "756139390924750859" },
        AUDT: { name: "Audition", id: "750462631176830977" },
        DRWV: { name: "Dreamweaver", id: "756169802766221502" },
        FLPR: { name: "Animate", id: "756143118604173384" },
        IDSN: { name: "InDesign", id: "753663267137912953" },
        ILST: { name: "Illustrator", id: "751430009716998144" },
        PHSP: { name: "Photoshop", id: "748586506888806460" },
        PHXS: { name: "Photoshop", id: "748586506888806460" },
        PPRO: { name: "Premiere Pro", id: "748580494324662353" },
        PRLD: { name: "Prelude", id: "756139699051036797" },
        RUSH: { name: "Premiere Rush", id: "756158973241196595" },
        MEDIA_ENCODER: { name: "Media Encoder", id: "756149565429776453" }
    };

    var DEFAULT_CONFIG = {
        enabled: true,
        clientId: "",       // own Discord application ID (changes the "Playing X" name); empty = default app
        // text templates, see TEMPLATE_VARS; empty = line hidden
        detailsText: "{projeto}",
        stateText: "{status}",
        largeText: "",      // hover text of the big icon; empty = app name
        timerMode: "app",   // "app" (since AE opened) | "project" (since project opened) | "off"
        button1Label: "",
        button1Url: "",
        button2Label: "",
        button2Url: "",
        smallIcon: true,    // current tool icon
        largeIcon: "new",   // "old" | "new" | "custom"
        customIcon: "",     // https URL used when largeIcon is "custom"
        customIconFile: "", // local copy of an uploaded image, for re-uploads
        customIconExpires: 0 // when customIcon stops working (0 = permanent / typed by hand)
    };

    function ensureDir() {
        // no { recursive } option: AE 2019/2020 ship Node 8
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
    }

    function readJSON(file, fallback) {
        try {
            return JSON.parse(fs.readFileSync(file, "utf8"));
        } catch (e) {
            return fallback;
        }
    }

    function writeJSON(file, data) {
        ensureDir();
        var tmp = file + "." + proc.pid + ".tmp";
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
        fs.renameSync(tmp, file);
    }

    function readConfig() {
        var saved = readJSON(CONFIG_FILE, {}) || {};
        // configs from before the text templates used on/off switches
        if (saved.details === false && saved.detailsText === undefined) saved.detailsText = "";
        if (saved.state === false && saved.stateText === undefined) saved.stateText = "";
        if (saved.timestamp === false && saved.timerMode === undefined) saved.timerMode = "off";
        delete saved.details;
        delete saved.state;
        delete saved.timestamp;
        return Object.assign({}, DEFAULT_CONFIG, saved);
    }

    function writeConfig(cfg) {
        writeJSON(CONFIG_FILE, Object.assign({}, DEFAULT_CONFIG, cfg));
    }

    function log(source, msg) {
        var line = new Date().toLocaleTimeString() + " [" + source + "] " + msg + "\n";
        try {
            console.log(line.trim());
            ensureDir();
            fs.appendFileSync(LOG_FILE, line);
            if (fs.statSync(LOG_FILE).size > LOG_MAX) {
                var text = fs.readFileSync(LOG_FILE, "utf8");
                fs.writeFileSync(LOG_FILE, text.slice(text.length - LOG_MAX / 2));
            }
        } catch (e) { /* logging must never break the extension */ }
    }

    function readLog() {
        try {
            return fs.readFileSync(LOG_FILE, "utf8");
        } catch (e) {
            return "";
        }
    }

    function clearLog() {
        try {
            fs.writeFileSync(LOG_FILE, "");
        } catch (e) { /* ignore */ }
    }

    function largeImageKey(cfg) {
        if (cfg.largeIcon === "old") return "logo";
        if (cfg.largeIcon === "custom" && /^https?:\/\//.test(cfg.customIcon)) return cfg.customIcon;
        return "logo2";
    }

    // Discord rejects text fields shorter than 2 or longer than 128 characters.
    function fit(text) {
        text = String(text);
        if (text.length < 2) text += "⠀";
        return text.length > 128 ? text.slice(0, 127) + "…" : text;
    }

    // {name} placeholders for the text templates -> host .jsx function that fills them
    var TEMPLATE_VARS = {
        projeto: "details",
        project: "details",
        status: "state",
        comp: "compName",
        camadas: "layerCount",
        layers: "layerCount",
        app: "smallImageText"
    };

    function fillTemplate(template, host) {
        return String(template || "").replace(/\{(\w+)\}/g, function (m, name) {
            return TEMPLATE_VARS[name] ? host[TEMPLATE_VARS[name]] || "" : m;
        }).replace(/\s*\(\s*\)/g, "").replace(/\s+/g, " ").trim(); // drop "()" left by empty vars
    }

    // Discord buttons: label 1-32 chars, http(s) URL, max 2. Only other people see them.
    function buttons(cfg) {
        return [[cfg.button1Label, cfg.button1Url], [cfg.button2Label, cfg.button2Url]].filter(function (b) {
            return String(b[0] || "").trim() && /^https?:\/\/\S+$/.test(String(b[1] || "").trim());
        }).map(function (b) {
            return { label: String(b[0]).trim().slice(0, 32), url: String(b[1]).trim().slice(0, 512) };
        });
    }

    // host: strings returned by the host .jsx functions ("" when missing)
    // times: { app: ms when the app opened, project: ms when the current project was opened }
    function buildActivity(cfg, host, times) {
        if (!cfg.enabled) return null;
        var activity = { instance: false, assets: { large_image: largeImageKey(cfg) } };
        var largeText = fillTemplate(cfg.largeText, host) || host.largeImageText;
        var details = fillTemplate(cfg.detailsText, host);
        var state = fillTemplate(cfg.stateText, host);
        if (largeText) activity.assets.large_text = fit(largeText);
        if (details) activity.details = fit(details);
        if (state) activity.state = fit(state);
        if (cfg.timerMode !== "off") activity.timestamps = { start: cfg.timerMode === "project" ? times.project : times.app };
        var btns = buttons(cfg);
        if (btns.length) activity.buttons = btns;
        if (cfg.smallIcon && host.smallImageKey) {
            activity.assets.small_image = host.smallImageKey;
            if (host.smallImageText) activity.assets.small_text = fit(host.smallImageText);
        }
        return activity;
    }

    /*
     * Minimal Discord RPC client over the local IPC pipe (replaces the discord-rpc npm bundle).
     * Frame = int32 LE opcode, int32 LE length, JSON payload.
     * handlers: onReady(user), onClose(reason)
     */
    var OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };

    function encode(op, data) {
        var json = Buf.from(JSON.stringify(data), "utf8");
        var head = Buf.alloc(8);
        head.writeInt32LE(op, 0);
        head.writeInt32LE(json.length, 4);
        return Buf.concat([head, json]);
    }

    function pipePath(i) {
        if (proc.platform === "win32") return "\\\\?\\pipe\\discord-ipc-" + i;
        var dir = proc.env.XDG_RUNTIME_DIR || proc.env.TMPDIR || proc.env.TMP || proc.env.TEMP || "/tmp";
        return path.join(dir, "discord-ipc-" + i);
    }

    function connectDiscord(clientId, handlers, pipeOverride) {
        var socket = null;
        var buffer = Buf.alloc(0);
        var closed = false;
        var ready = false;
        var nonce = 0;
        var pending = {};

        function finish(reason) {
            if (closed) return;
            closed = true;
            if (socket) socket.destroy();
            Object.keys(pending).forEach(function (n) {
                pending[n](new Error(reason));
            });
            pending = {};
            handlers.onClose(reason);
        }

        function onFrame(op, payload) {
            if (op === OP.PING) return socket.write(encode(OP.PONG, payload));
            if (op === OP.CLOSE) return finish(payload.message || "Discord fechou a conexão (código " + payload.code + ")");
            if (op !== OP.FRAME) return;
            if (payload.cmd === "DISPATCH" && payload.evt === "READY") {
                ready = true;
                return handlers.onReady(payload.data.user);
            }
            var cb = pending[payload.nonce];
            if (cb) {
                delete pending[payload.nonce];
                cb(payload.evt === "ERROR" ? new Error(payload.data.message) : null, payload.data);
            }
        }

        function tryPipe(i) {
            if (closed) return;
            if (i > 9) return finish("Discord não encontrado (está aberto?)");
            socket = net.createConnection(pipeOverride || pipePath(i));
            var connected = false;
            socket.once("connect", function () {
                connected = true;
                socket.write(encode(OP.HANDSHAKE, { v: 1, client_id: clientId }));
            });
            socket.on("data", function (chunk) {
                buffer = Buf.concat([buffer, chunk]);
                while (buffer.length >= 8) {
                    var len = buffer.readInt32LE(4);
                    if (buffer.length < 8 + len) break;
                    var op = buffer.readInt32LE(0);
                    var payload;
                    try {
                        payload = JSON.parse(buffer.slice(8, 8 + len).toString("utf8"));
                    } catch (e) {
                        payload = {};
                    }
                    buffer = buffer.slice(8 + len);
                    onFrame(op, payload);
                }
            });
            socket.on("error", function (err) {
                if (!connected && !pipeOverride) return tryPipe(i + 1);
                finish(err.message);
            });
            socket.on("close", function () {
                if (connected) finish("Conexão com o Discord encerrada");
            });
        }

        tryPipe(0);

        return {
            isReady: function () {
                return ready && !closed;
            },
            // activity null clears the presence
            setActivity: function (activity, cb) {
                cb = cb || function () {};
                if (!ready || closed) return cb(new Error("não conectado"));
                var n = String(++nonce);
                pending[n] = cb;
                var args = { pid: proc.pid };
                if (activity) args.activity = activity;
                socket.write(encode(OP.FRAME, { cmd: "SET_ACTIVITY", args: args, nonce: n }));
            },
            close: function () {
                finish("fechado");
            }
        };
    }

    /*
     * Discord can only show images from a URL, so local files are uploaded anonymously (public link).
     * litterbox keeps files 72h, so links get an expiry and the engine re-uploads the saved copy
     * before it runs out. files.catbox.moe is not used: Discord's media proxy answers 502 for it
     * (presence accepted, image never shows), while litter.catbox.moe loads fine.
     * Uses the system curl: Node's https inside CEP hung on uploads.
     */
    var HOUR = 3600 * 1000;
    var UPLOAD_HOSTS = [
        { name: "litterbox", url: "https://litterbox.catbox.moe/resources/internals/api.php", fields: ["reqtype=fileupload", "time=72h"], ttl: 72 * HOUR }
    ];

    function curlUpload(host, filePath, cb) {
        var curl = proc.platform === "win32" ? "curl.exe" : "curl";
        var args = ["-sS", "--max-time", "90", "-A", "ae-discord-rpc"];
        host.fields.forEach(function (f) {
            args.push("-F", f);
        });
        args.push("-F", "fileToUpload=@\"" + filePath + "\"", host.url);
        childProcess.execFile(curl, args, { windowsHide: true }, function (err, stdout, stderr) {
            var out = String(stdout || "").trim();
            if (/^https:\/\/\S+$/.test(out)) return cb(null, out);
            var msg = String(stderr || "").trim() || out.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() || (err && err.message);
            cb(new Error(host.name + ": " + (msg || "falha no upload").slice(0, 120)));
        });
    }

    // cb(err, { url, expiresAt })   expiresAt = 0 when permanent
    function uploadImage(filePath, cb, hosts) {
        hosts = hosts || UPLOAD_HOSTS;
        var errors = [];
        (function next(i) {
            if (i >= hosts.length) return cb(new Error(errors.join(" | ")));
            curlUpload(hosts[i], filePath, function (err, url) {
                if (err) {
                    errors.push(err.message);
                    return next(i + 1);
                }
                cb(null, { url: url, host: hosts[i].name, expiresAt: hosts[i].ttl ? Date.now() + hosts[i].ttl : 0 });
            });
        })(0);
    }

    // A temporary link needs a new upload when it has less than 12h left;
    // old files.catbox.moe links (Discord can't load them) are replaced right away.
    function iconNeedsRefresh(cfg, now) {
        if (cfg.largeIcon !== "custom" || !cfg.customIconFile) return false;
        if (/^https:\/\/files\.catbox\.moe\//.test(cfg.customIcon)) return true;
        return cfg.customIconExpires > 0 && now > cfg.customIconExpires - 12 * HOUR;
    }

    // Keep our own copy, so re-uploads still work if the original file moves.
    function saveIconCopy(filePath) {
        ensureDir();
        var dest = path.join(DATA_DIR, "custom-icon" + path.extname(filePath).toLowerCase());
        fs.copyFileSync(filePath, dest);
        return dest;
    }

    // Client ID to use: the user's own Discord app when set, else the default one for this host app.
    function effectiveClientId(cfg, appId) {
        var own = String(cfg.clientId || "").trim();
        if (/^\d{17,20}$/.test(own)) return own;
        return CLIENTS[appId] ? CLIENTS[appId].id : "";
    }

    function fetchJSON(url, cb) {
        var curl = proc.platform === "win32" ? "curl.exe" : "curl";
        childProcess.execFile(curl, ["-sS", "--max-time", "15", url], { windowsHide: true }, function (err, stdout) {
            try {
                cb(null, JSON.parse(stdout));
            } catch (e) {
                cb(err || e);
            }
        });
    }

    // For the panel preview: the app's name and image URLs of its asset keys ("logo", "logo2", "9012"...).
    function fetchAppInfo(clientId, cb) {
        var base = "https://discord.com/api/v9/oauth2/applications/" + clientId;
        fetchJSON(base + "/rpc", function (err, app) {
            fetchJSON(base + "/assets", function (err2, assets) {
                var urls = {};
                (Array.isArray(assets) ? assets : []).forEach(function (a) {
                    urls[a.name] = "https://cdn.discordapp.com/app-assets/" + clientId + "/" + a.id + ".png";
                });
                cb(err || err2, { name: app && app.name || "", assetUrls: urls });
            });
        });
    }

    var api = {
        DATA_DIR: DATA_DIR,
        CONFIG_FILE: CONFIG_FILE,
        STATUS_FILE: STATUS_FILE,
        LOG_FILE: LOG_FILE,
        CLIENTS: CLIENTS,
        DEFAULT_CONFIG: DEFAULT_CONFIG,
        readJSON: readJSON,
        writeJSON: writeJSON,
        readConfig: readConfig,
        writeConfig: writeConfig,
        log: log,
        readLog: readLog,
        clearLog: clearLog,
        largeImageKey: largeImageKey,
        TEMPLATE_VARS: TEMPLATE_VARS,
        fillTemplate: fillTemplate,
        buildActivity: buildActivity,
        connectDiscord: connectDiscord,
        UPLOAD_HOSTS: UPLOAD_HOSTS,
        uploadImage: uploadImage,
        iconNeedsRefresh: iconNeedsRefresh,
        saveIconCopy: saveIconCopy,
        effectiveClientId: effectiveClientId,
        fetchAppInfo: fetchAppInfo
    };
    global.Shared = api;
    if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
