const ExtensionUtils = imports.misc.extensionUtils;
const Main = imports.ui.main;
const GLib = imports.gi.GLib;
const Meta = imports.gi.Meta;
const St = imports.gi.St;
const Settings = imports.ui.settings;
const Mainloop = imports.mainloop;

const Me = ExtensionUtils.getCurrentExtension();
const Core = Me.imports.core.KubikCinnamonCore;

const DIRECTIONS = ["left", "right", "up", "down"];
const KEY_NAMES = { left: "Left", right: "Right", up: "Up", down: "Down" };

class KubikExtension {
    constructor(metadata) {
        this.metadata = metadata;
        this.uuid = metadata.uuid;
        this.settings = null;
        this.trees = new Map();
        this.windows = new Map();
        this.locations = new Map();
        this.originalRects = new Map();
        this.floating = new Set();
        this.animations = new Map();
        this.signals = [];
        this.focusBorder = null;
        this.tilingActive = false;
        this.ready = false;
    }

    enable() {
        this.settings = new Settings.ExtensionSettings(this, this.uuid);
        this.outerGap = 4;
        this.innerGap = 4;
        this.animationDuration = 160;
        this.settings.bind("enabled", "tilingEnabled", () => {
            if (this.ready) {
                this._setTilingEnabled(this.tilingEnabled);
            }
        });
        this.settings.bind("outer-gap", "outerGap", () => this._relayout());
        this.settings.bind("inner-gap", "innerGap", () => this._relayout());
        this.settings.bind("animation-duration", "animationDuration", () => this._relayout());
        this.tilingActive = this.tilingEnabled;

        this._addHotkey("kubik-toggle", "Super_L+y", () => this._setTilingEnabled(!this.tilingActive));
        this._addHotkey("kubik-float", "Super_L+f", () => this._toggleFloat());
        for (const direction of DIRECTIONS) {
            this._addHotkey(`kubik-focus-${direction}`, `Super_L+Ctrl+${KEY_NAMES[direction]}`, () => this._focus(direction));
            this._addHotkey(`kubik-resize-${direction}`, `Super_L+Alt+${KEY_NAMES[direction]}`, () => this._resize(direction));
        }
        this._addHotkey("kubik-monocle", "Super_L+m", () => this._toggleMonocle());

        this.signals.push([
            global.display,
            global.display.connect("window-created", (_display, window) => this._watch(window)),
        ]);
        this.signals.push([
            global.display,
            global.display.connect("notify::focus-window", () => this._updateFocusBorder()),
        ]);
        this.signals.push([
            global.display,
            global.display.connect("workareas-changed", () => this._relayout()),
        ]);
        this.signals.push([
            global.workspace_manager,
            global.workspace_manager.connect("active-workspace-changed", () => this._relayout()),
        ]);
        this.signals.push([
            Main.layoutManager,
            Main.layoutManager.connect("monitors-changed", () => this._rebuild()),
        ]);

        for (const window of global.display.get_tab_list(Meta.TabList.NORMAL, null)) {
            this._watch(window);
        }
        this.focusBorder = new St.Widget({
            reactive: false,
            visible: false,
            style: "background-color: transparent; border: 3px solid #5294e2; border-radius: 2px;",
        });
        Main.uiGroup.add_child(this.focusBorder);
        this.ready = true;
        this._rebuild();
        this._updateFocusBorder();
    }

    disable() {
        this.ready = false;
        for (const [object, id] of this.signals) {
            object.disconnect(id);
        }
        this.signals = [];
        for (const name of [
            "kubik-toggle",
            "kubik-float",
            "kubik-monocle",
            ...DIRECTIONS.flatMap((dir) => [`kubik-focus-${dir}`, `kubik-resize-${dir}`]),
        ]) {
            Main.keybindingManager.removeHotKey(name);
        }
        for (const id of this.animations.keys()) {
            this._cancelAnimation(id);
        }
        for (const [id, window] of this.windows) {
            const rect = this.originalRects.get(id);
            if (rect && !window.minimized) {
                this._moveResize(window, rect, false);
            }
        }
        for (const [window, id] of this._windowSignals || []) {
            window.disconnect(id);
        }
        this._windowSignals = [];
        this.windows.clear();
        this.locations.clear();
        this.originalRects.clear();
        this.floating.clear();
        this.trees.clear();
        if (this.focusBorder) {
            this.focusBorder.destroy();
            this.focusBorder = null;
        }
        this.settings = null;
    }

    _addHotkey(name, binding, callback) {
        if (!Main.keybindingManager.addHotKey(name, binding, callback)) {
            global.logWarning(`Kubik: couldn't register hotkey ${binding}; it may be in use`);
        }
    }

    _watch(window) {
        const id = String(window.get_id());
        if (this.windows.has(id)) {
            return;
        }
        this.windows.set(id, window);
        if (!this._windowSignals) {
            this._windowSignals = [];
        }
        const connect = (signal, callback) => {
            try {
                const signalId = window.connect(signal, callback);
                this._windowSignals.push([window, signalId]);
            } catch (error) {
                global.logError(`Kubik: couldn't connect ${signal}: ${error}`);
            }
        };
        connect("unmanaged", () => this._forget(id));
        connect("minimized", () => this._remove(id, false));
        connect("unminimized", () => this._add(window));
        connect("workspace-changed", () => this._rehome(window));
        connect("notify::fullscreen", () => this._stateChanged(window));
        connect("notify::maximized-horizontally", () => this._stateChanged(window));
        connect("notify::maximized-vertically", () => this._stateChanged(window));
        connect("notify::monitor", () => this._rehome(window));
        connect("position-changed", () => this._updateFocusBorder());
        connect("size-changed", () => this._updateFocusBorder());
        Mainloop.timeout_add(100, () => {
            if (this.windows.has(id)) {
                this._add(window);
            }
            return false;
        });
    }

    _eligible(window) {
        return window.get_window_type() === Meta.WindowType.NORMAL
            && !window.minimized
            && !window.fullscreen
            && !window.get_maximized()
            && !window.get_transient_for()
            && !window.is_skip_taskbar()
            && !window.is_override_redirect();
    }

    _location(window) {
        const workspace = window.get_workspace();
        return `${window.get_monitor()}:${workspace ? workspace.index() : 0}`;
    }

    _tree(key, window) {
        let entry = this.trees.get(key);
        if (!entry) {
            entry = {
                tree: new Core.Tree(),
                monitor: window.get_monitor(),
                monocle: false,
            };
            this.trees.set(key, entry);
        }
        return entry.tree;
    }

    _add(window) {
        const id = String(window.get_id());
        if (!this.tilingEnabled || !this._eligible(window) || this.floating.has(id)) {
            return;
        }
        const key = this._location(window);
        const previous = this.locations.get(id);
        if (previous === key) {
            return;
        }
        if (previous) {
            this._remove(id, false);
        }
        if (!this.originalRects.has(id)) {
            this.originalRects.set(id, this._frameRect(window));
        }
        this.locations.set(id, key);
        this._tree(key, window).insert(id, null, this._area(window.get_monitor()), this._gaps());
        this._relayoutKey(key);
    }

    _remove(id, restore) {
        const key = this.locations.get(id);
        if (!key) {
            return;
        }
        const entry = this.trees.get(key);
        if (entry) {
            entry.tree.remove(id);
            if (entry.tree.size === 0) {
                this.trees.delete(key);
            } else {
                this._relayoutKey(key);
            }
        }
        this.locations.delete(id);
        const window = this.windows.get(id);
        const rect = this.originalRects.get(id);
        if (restore && window && rect && !window.minimized) {
            this._moveResize(window, rect);
        }
    }

    _forget(id) {
        this._remove(id, false);
        this._cancelAnimation(id);
        this.windows.delete(id);
        this.originalRects.delete(id);
        this.floating.delete(id);
        this._windowSignals = (this._windowSignals || []).filter(([window]) => String(window.get_id()) !== id);
    }

    _rehome(window) {
        const id = String(window.get_id());
        this._remove(id, false);
        this._add(window);
    }

    _stateChanged(window) {
        if (window.fullscreen || window.get_maximized()) {
            this._remove(String(window.get_id()), false);
        } else {
            this._add(window);
        }
        this._updateFocusBorder();
    }

    _setTilingEnabled(enabled) {
        if (this.tilingActive === enabled) {
            return;
        }
        this.tilingActive = enabled;
        this.tilingEnabled = enabled;
        this.settings.setValue("enabled", enabled);
        if (enabled) {
            this._rebuild();
        } else {
            for (const id of [...this.locations.keys()]) {
                this._remove(id, true);
            }
        }
    }

    _rebuild() {
        this.trees.clear();
        this.locations.clear();
        if (this.tilingEnabled) {
            for (const window of this.windows.values()) {
                this._add(window);
            }
        }
    }

    _toggleFloat() {
        const window = global.display.get_focus_window();
        if (!window) {
            return;
        }
        const id = String(window.get_id());
        if (this.floating.has(id)) {
            this.floating.delete(id);
            this._add(window);
        } else if (this.locations.has(id)) {
            this._remove(id, true);
            this.floating.add(id);
        }
    }

    _focus(direction) {
        const active = global.display.get_focus_window();
        if (!active) {
            return;
        }
        const id = String(active.get_id());
        const key = this.locations.get(id);
        const entry = key && this.trees.get(key);
        if (!entry) {
            return;
        }
        if (entry.monocle) {
            const ids = entry.tree.ids().filter((candidateId) => {
                const candidate = this.windows.get(candidateId);
                return candidate && !candidate.minimized;
            });
            if (ids.length > 1) {
                const index = ids.indexOf(id);
                const step = direction === "left" || direction === "up" ? -1 : 1;
                const target = this.windows.get(ids[(index + step + ids.length) % ids.length]);
                target.activate(global.get_current_time());
            }
            return;
        }
        const from = this._frameRect(active);
        const candidates = [];
        for (const candidateId of entry.tree.ids()) {
            if (candidateId === id) {
                continue;
            }
            const candidate = this.windows.get(candidateId);
            if (candidate && !candidate.minimized) {
                candidates.push({ id: candidateId, rect: this._frameRect(candidate) });
            }
        }
        const neighbor = Core.neighbor(from, candidates, direction);
        const target = neighbor && this.windows.get(neighbor);
        if (target) {
            target.activate(global.get_current_time());
        }
    }

    _resize(direction) {
        const window = global.display.get_focus_window();
        if (!window) {
            return;
        }
        const id = String(window.get_id());
        const key = this.locations.get(id);
        const entry = key && this.trees.get(key);
        if (!entry || entry.monocle) {
            return;
        }
        const horizontal = direction === "left" || direction === "right";
        const axis = horizontal ? "horizontal" : "vertical";
        const area = this._area(entry.monitor);
        const extent = horizontal ? area.width : area.height;
        const delta = Math.max(1, Math.round(extent * 0.05));
        const sign = direction === "left" || direction === "up" ? -1 : 1;
        if (entry.tree.nudge(id, axis, sign * delta, area, this._gaps())) {
            this._relayoutKey(key);
        }
    }

    _toggleMonocle() {
        const window = global.display.get_focus_window();
        if (!window) {
            return;
        }
        const id = String(window.get_id());
        const key = this.locations.get(id);
        const entry = key && this.trees.get(key);
        if (!entry) {
            return;
        }
        entry.monocle = !entry.monocle;
        this._relayoutKey(key);
    }

    _updateFocusBorder() {
        if (!this.focusBorder) {
            return;
        }
        const window = global.display.get_focus_window();
        if (!window
            || window.get_window_type() !== Meta.WindowType.NORMAL
            || window.fullscreen
            || window.get_maximized()
            || window.minimized) {
            this.focusBorder.hide();
            return;
        }
        const rect = this._frameRect(window);
        const border = 3;
        this.focusBorder.set_position(rect.x - border, rect.y - border);
        this.focusBorder.set_size(rect.width + border * 2, rect.height + border * 2);
        this.focusBorder.show();
    }

    _relayout() {
        for (const key of this.trees.keys()) {
            this._relayoutKey(key);
        }
    }

    _relayoutKey(key) {
        const entry = this.trees.get(key);
        if (!entry) {
            return;
        }
        const area = this._area(entry.monitor);
        if (entry.monocle) {
            for (const id of entry.tree.ids()) {
                const window = this.windows.get(id);
                if (window && !window.minimized && !window.fullscreen) {
                    this._moveResize(window, area);
                }
            }
        } else {
            const layout = entry.tree.layout(area, this._gaps());
            for (const [id, rect] of layout) {
                const window = this.windows.get(id);
                if (window && !window.minimized && !window.fullscreen) {
                    this._moveResize(window, rect);
                }
            }
        }
    }

    _area(monitor) {
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor);
        return { x: area.x, y: area.y, width: area.width, height: area.height };
    }

    _gaps() {
        return { outer: this.outerGap, inner: this.innerGap };
    }

    _frameRect(window) {
        const rect = window.get_frame_rect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }

    _moveResize(window, rect, animate = true) {
        const id = String(window.get_id());
        this._cancelAnimation(id);
        const start = this._frameRect(window);
        const target = {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
        };
        if (!animate || this.animationDuration <= 0
            || (start.x === target.x && start.y === target.y
                && start.width === target.width && start.height === target.height)) {
            this._moveResizeFrame(window, target);
            return;
        }
        const startedAt = GLib.get_monotonic_time() / 1000;
        const duration = this.animationDuration;
        const source = Mainloop.timeout_add(16, () => {
            if (!this.windows.has(id) || window.minimized) {
                this.animations.delete(id);
                return false;
            }
            const progress = Math.min(1, (GLib.get_monotonic_time() / 1000 - startedAt) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            this._moveResizeFrame(window, {
                x: Math.round(start.x + (target.x - start.x) * eased),
                y: Math.round(start.y + (target.y - start.y) * eased),
                width: Math.round(start.width + (target.width - start.width) * eased),
                height: Math.round(start.height + (target.height - start.height) * eased),
            });
            if (progress >= 1) {
                this.animations.delete(id);
                return false;
            }
            return true;
        });
        this.animations.set(id, source);
    }

    _moveResizeFrame(window, rect) {
        window.move_resize_frame(false, rect.x, rect.y, rect.width, rect.height);
    }

    _cancelAnimation(id) {
        const source = this.animations.get(id);
        if (source !== undefined) {
            Mainloop.source_remove(source);
            this.animations.delete(id);
        }
    }
}

let extension;

function init(metadata) {
    extension = new KubikExtension(metadata);
}

function enable() {
    extension.enable();
}

function disable() {
    extension.disable();
}
