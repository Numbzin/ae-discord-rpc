// After Effects info for the presence engine (rpc.js calls each function with evalScript).
// ExtendScript is ES3: no JSON, no let; keep non-ASCII text as \u escapes.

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
            return "Renderizando" + (total > 1 ? " (" + current + " de " + total + ")" : "");
        }

        var item = app.project.activeItem;
        if (item instanceof CompItem) {
            lastComp = item.name + " (" + item.numLayers + (item.numLayers === 1 ? " camada)" : " camadas)");
            return lastComp;
        }
        if (item) return item.name;
    } catch (e) {}
    return lastComp || "Nenhuma composição aberta";
}

function details() {
    try {
        if (app.project.file) return app.project.file.displayName;
    } catch (e) {}
    return "Projeto sem título";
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
