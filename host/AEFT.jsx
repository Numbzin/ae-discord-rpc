// After Effects info for the presence engine (rpc.js calls each function with evalScript).
// ExtendScript is ES3: no JSON, no let; keep non-ASCII text as \u escapes.

// Portuguese when AE is in Portuguese, English otherwise
var PT = /^pt/i.test(app.isoLanguage);

var lastComp = "";
var lastCompName = "";
var lastLayers = "";

// remembers the last composition, so the status survives clicking on other panels
function activeComp() {
    try {
        var item = app.project.activeItem;
        if (item instanceof CompItem) {
            lastCompName = item.name;
            lastLayers = String(item.numLayers);
        }
    } catch (e) {}
}

function compName() {
    activeComp();
    return lastCompName;
}

function layerCount() {
    activeComp();
    return lastLayers;
}

function state() {
    try {
        var rq = app.project.renderQueue;
        if (rq.rendering) {
            var current = 0, total = 0;
            for (var i = 1; i <= rq.numItems; i++) {
                var s = rq.item(i).status;
                if (s === RQItemStatus.RENDERING || s === RQItemStatus.QUEUED) {
                    total++;
                    if (s === RQItemStatus.RENDERING) current = total;
                }
            }
            return (PT ? "Renderizando" : "Rendering") + (total > 1 ? " (" + current + (PT ? " de " : " of ") + total + ")" : "");
        }

        var item = app.project.activeItem;
        if (item instanceof CompItem) {
            lastComp = item.name + " (" + item.numLayers + (item.numLayers === 1 ? (PT ? " camada)" : " layer)") : (PT ? " camadas)" : " layers)"));
            return lastComp;
        }
        if (item) return item.name;
    } catch (e) {}
    return lastComp || (PT ? "Nenhuma composi\u00E7\u00E3o aberta" : "No composition open");
}

function details() {
    try {
        if (app.project.file) return app.project.file.displayName;
    } catch (e) {}
    return PT ? "Projeto sem t\u00EDtulo" : "Untitled project";
}

// The Discord app has an icon per tool, named after the ToolType value (9012...).
function smallImageKey() {
    try {
        return String(app.project.toolType);
    } catch (e) {
        return "";
    }
}

function smallImageText() {
    try {
        return "After Effects " + app.version.split("x")[0];
    } catch (e) {
        return "";
    }
}

function largeImageText() {
    return "Adobe After Effects";
}
