"use strict";
var KubikCinnamonCore = (() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/cinnamon/core.ts
  var core_exports = {};
  __export(core_exports, {
    Tree: () => Tree,
    neighbor: () => neighbor
  });

  // src/core/rect.ts
  function inset(r, amount) {
    return {
      x: r.x + amount,
      y: r.y + amount,
      width: Math.max(1, r.width - 2 * amount),
      height: Math.max(1, r.height - 2 * amount)
    };
  }

  // src/core/tree.ts
  var MIN_SIDE = 60;
  var NO_MINS = /* @__PURE__ */ new Map();
  var Tree = class _Tree {
    /** @param tabHeight altura da barra de abas das pilhas (px). */
    constructor(tabHeight = 0) {
      this.tabHeight = tabHeight;
      this.root = null;
      /** Janela → o tile dela (as janelas de uma pilha apontam para o mesmo). */
      this.leaves = /* @__PURE__ */ new Map();
    }
    /** Número de janelas (não de tiles). */
    get size() {
      return this.leaves.size;
    }
    has(id) {
      return this.leaves.has(id);
    }
    /** Ids na ordem da árvore (primeiro filho antes do segundo; abas em ordem). */
    ids() {
      const out = [];
      const walk = (n) => {
        if (!n) return;
        if (n.kind === "leaf") out.push(...n.ids);
        else {
          walk(n.first);
          walk(n.second);
        }
      };
      walk(this.root);
      return out;
    }
    /** As janelas do tile de `id` (só ela, se não estiver numa pilha). */
    stackOf(id) {
      var _a, _b;
      return [...(_b = (_a = this.leaves.get(id)) == null ? void 0 : _a.ids) != null ? _b : []];
    }
    /** A aba à vista no tile de `id`. */
    activeOf(id) {
      const l = this.leaves.get(id);
      return l ? l.ids[l.active] : null;
    }
    /** Põe `id` à vista na pilha dela. */
    setActive(id) {
      const l = this.leaves.get(id);
      if (l) l.active = l.ids.indexOf(id);
    }
    /**
     * Insere `id` dividindo a janela `target` ao meio pelo lado mais longo
     * (estilo Pop!_Shell). A janela nova fica à direita/embaixo.
     * Sem `target` válido, divide a maior janela da árvore.
     */
    insert(id, target, area, gaps) {
      if (this.leaves.has(id)) return;
      const leaf = this.newLeaf(id);
      if (!this.root) {
        this.root = leaf;
        return;
      }
      const rects = this.leafRects(area, gaps, NO_MINS);
      const victim = this.pickTarget(target, rects);
      const r = rects.get(victim);
      this.splitLeaf(victim, leaf, r.width >= r.height ? "horizontal" : "vertical", false);
    }
    /**
     * Insere `id` ao lado `side` da janela `target`, dividindo-a ao meio
     * (arrastar e soltar perto da borda do alvo). Sem alvo válido, usa insert().
     */
    insertBeside(id, target, side, area, gaps) {
      const victim = this.leaves.get(target);
      if (this.leaves.has(id)) return;
      if (!victim) return this.insert(id, null, area, gaps);
      const horizontal = side === "left" || side === "right";
      this.splitLeaf(victim, this.newLeaf(id), horizontal ? "horizontal" : "vertical", side === "left" || side === "up");
    }
    /** Empilha `id` (fora da árvore) no tile de `target`, como aba ativa. */
    stack(id, target) {
      const l = this.leaves.get(target);
      if (!l || this.leaves.has(id)) return;
      l.ids.push(id);
      l.active = l.ids.length - 1;
      this.leaves.set(id, l);
    }
    /** A folha de `oldId` passa a ser de `newId` (troca entre árvores). */
    replaceId(oldId, newId) {
      const leaf = this.leaves.get(oldId);
      if (!leaf || this.leaves.has(newId)) return;
      this.leaves.delete(oldId);
      leaf.ids[leaf.ids.indexOf(oldId)] = newId;
      this.leaves.set(newId, leaf);
    }
    /** Cópia independente (para simular um drop e mostrar a prévia). */
    clone() {
      const t = new _Tree(this.tabHeight);
      const copy = (n, parent) => {
        if (n.kind === "leaf") {
          const l = { kind: "leaf", ids: [...n.ids], active: n.active, parent };
          for (const id of l.ids) t.leaves.set(id, l);
          return l;
        }
        const s = { kind: "split", orientation: n.orientation, ratio: n.ratio, first: null, second: null, parent };
        s.first = copy(n.first, s);
        s.second = copy(n.second, s);
        return s;
      };
      t.root = this.root ? copy(this.root, null) : null;
      return t;
    }
    /**
     * Remove `id`. Numa pilha, só sai a aba (a vizinha fica à vista); senão o
     * irmão ocupa o espaço que era do pai.
     */
    remove(id) {
      const leaf = this.leaves.get(id);
      if (!leaf) return;
      this.leaves.delete(id);
      if (leaf.ids.length > 1) {
        const i = leaf.ids.indexOf(id);
        leaf.ids.splice(i, 1);
        if (i < leaf.active || leaf.active >= leaf.ids.length) leaf.active = Math.max(0, leaf.active - 1);
        return;
      }
      const parent = leaf.parent;
      if (!parent) {
        this.root = null;
        return;
      }
      const sibling = parent.first === leaf ? parent.second : parent.first;
      sibling.parent = parent.parent;
      this.replace(parent, sibling);
    }
    /**
     * Geometria de cada janela dentro de `area`, já com os gaps. Com `mins`, as
     * divisões cedem para cada janela caber no seu mínimo (quando possível).
     * Janelas de uma pilha ficam abaixo da barra de abas.
     */
    layout(area, gaps, mins = NO_MINS) {
      const out = /* @__PURE__ */ new Map();
      for (const [leaf, r] of this.leafRects(area, gaps, mins)) {
        const w = leaf.ids.length > 1 ? this.belowBar(r) : r;
        for (const id of leaf.ids) out.set(id, w);
      }
      return out;
    }
    /** O tile inteiro de `id` (com a barra de abas, se for uma pilha). */
    tileRect(id, area, gaps, mins = NO_MINS) {
      var _a;
      const l = this.leaves.get(id);
      return l ? (_a = this.leafRects(area, gaps, mins).get(l)) != null ? _a : null : null;
    }
    /** As pilhas (tiles com 2+ janelas) e a barra de abas de cada uma. */
    stacks(area, gaps, mins = NO_MINS) {
      const out = [];
      for (const [leaf, r] of this.leafRects(area, gaps, mins)) {
        if (leaf.ids.length < 2) continue;
        out.push({ bar: { x: r.x, y: r.y, width: r.width, height: this.tabHeight }, ids: [...leaf.ids], active: leaf.ids[leaf.active] });
      }
      return out;
    }
    /** Janelas que, mesmo redistribuindo, ficam abaixo do mínimo (com 1 px de folga). */
    violations(area, gaps, mins) {
      const out = [];
      for (const [id, r] of this.layout(area, gaps, mins)) {
        const m = mins.get(id);
        if (m && (r.width + 1 < m.width || r.height + 1 < m.height)) out.push(id);
      }
      return out;
    }
    /** A janela à vista no tile que contém `p` (os gaps não pertencem a ninguém). */
    idAt(p, area, gaps, mins = NO_MINS) {
      for (const [leaf, r] of this.leafRects(area, gaps, mins))
        if (p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height) return leaf.ids[leaf.active];
      return null;
    }
    /** Troca duas janelas de lugar; a forma da árvore não muda. */
    swap(a, b) {
      const la = this.leaves.get(a);
      const lb = this.leaves.get(b);
      if (!la || !lb || a === b) return;
      const ia = la.ids.indexOf(a);
      const ib = lb.ids.indexOf(b);
      la.ids[ia] = b;
      lb.ids[ib] = a;
      this.leaves.set(a, lb);
      this.leaves.set(b, la);
    }
    /**
     * Ajusta as proporções das divisões para que a janela `id` fique o mais
     * perto possível de `desired` (o retângulo que o usuário arrastou).
     * Cada borda que mudou move a divisão ancestral que fica naquela borda;
     * bordas sem vizinho (borda da tela) são ignoradas.
     */
    resizeTo(id, desired, area, gaps) {
      const leaf = this.leaves.get(id);
      if (!leaf) return;
      if (leaf.ids.length > 1)
        desired = __spreadProps(__spreadValues({}, desired), { y: desired.y - this.tabHeight, height: desired.height + this.tabHeight });
      const edges = [
        // [orientação, lado em que a janela está, tamanho desejado do 1º filho]
        ["horizontal", "first", (s) => desired.x + desired.width - s.x],
        ["horizontal", "second", (s) => desired.x - gaps.inner - s.x],
        ["vertical", "first", (s) => desired.y + desired.height - s.y],
        ["vertical", "second", (s) => desired.y - gaps.inner - s.y]
      ];
      for (const [orientation, side, firstSize] of edges) {
        const split = this.ancestorAt(leaf, orientation, side);
        if (!split) continue;
        const sr = this.nodeRects(area, gaps).get(split);
        const usable = (orientation === "horizontal" ? sr.width : sr.height) - gaps.inner;
        if (usable <= 2 * MIN_SIDE) continue;
        const wanted = Math.min(usable - MIN_SIDE, Math.max(MIN_SIDE, firstSize(sr)));
        split.ratio = wanted / usable;
      }
    }
    /** Meta+O: a divisão que contém a janela passa de lado a lado para um sobre o outro (e vice-versa). */
    rotate(id) {
      var _a;
      const split = (_a = this.leaves.get(id)) == null ? void 0 : _a.parent;
      if (!split) return false;
      split.orientation = split.orientation === "horizontal" ? "vertical" : "horizontal";
      return true;
    }
    /**
     * Teclado (Meta+Alt+setas): move uma divisa da janela `id` em `delta` px
     * (positivo = para a direita/para baixo). No eixo horizontal, a divisa é a
     * da DIREITA da janela, ou a da esquerda se ela estiver na borda direita;
     * no vertical, a de BAIXO, ou a de cima. Assim a seta sempre diz para onde
     * a divisa anda. Devolve false se não há divisa naquele eixo.
     */
    nudge(id, axis, delta, area, gaps) {
      var _a;
      const leaf = this.leaves.get(id);
      if (!leaf) return false;
      const split = (_a = this.ancestorAt(leaf, axis, "first")) != null ? _a : this.ancestorAt(leaf, axis, "second");
      if (!split) return false;
      const sr = this.nodeRects(area, gaps).get(split);
      const usable = (axis === "horizontal" ? sr.width : sr.height) - gaps.inner;
      if (usable <= 2 * MIN_SIDE) return false;
      const first = Math.min(usable - MIN_SIDE, Math.max(MIN_SIDE, split.ratio * usable + delta));
      split.ratio = first / usable;
      return true;
    }
    shape() {
      const s = (n) => n.kind === "leaf" ? n.ids.length === 1 ? n.ids[0] : { stack: [...n.ids], active: n.ids[n.active] } : { split: n.orientation, ratio: n.ratio, first: s(n.first), second: s(n.second) };
      return this.root ? s(this.root) : null;
    }
    newLeaf(id) {
      const leaf = { kind: "leaf", ids: [id], active: 0, parent: null };
      this.leaves.set(id, leaf);
      return leaf;
    }
    /** Divide `victim` ao meio; `leaf` fica antes (esquerda/cima) se `before`. */
    splitLeaf(victim, leaf, orientation, before) {
      const split = {
        kind: "split",
        orientation,
        ratio: 0.5,
        first: before ? leaf : victim,
        second: before ? victim : leaf,
        parent: victim.parent
      };
      this.replace(victim, split);
      victim.parent = split;
      leaf.parent = split;
    }
    belowBar(r) {
      const h = Math.min(this.tabHeight, Math.max(0, r.height - 1));
      return { x: r.x, y: r.y + h, width: r.width, height: r.height - h };
    }
    /** O ancestral mais próximo com essa orientação em que `leaf` está no lado `side`. */
    ancestorAt(leaf, orientation, side) {
      let child = leaf;
      for (let p = leaf.parent; p; child = p, p = p.parent)
        if (p.orientation === orientation && p[side] === child) return p;
      return null;
    }
    nodeRects(area, gaps, mins = NO_MINS) {
      const nodes = /* @__PURE__ */ new Map();
      if (this.root) this.place(this.root, inset(area, gaps.outer), gaps.inner, nodes, mins);
      return nodes;
    }
    /** O retângulo de cada tile, em ordem da árvore. */
    leafRects(area, gaps, mins) {
      const out = /* @__PURE__ */ new Map();
      for (const [n, r] of this.nodeRects(area, gaps, mins)) if (n.kind === "leaf") out.set(n, r);
      return out;
    }
    pickTarget(target, rects) {
      const chosen = target !== null ? this.leaves.get(target) : void 0;
      if (chosen) return chosen;
      let best = null;
      let bestArea = -1;
      for (const [leaf, r] of rects) {
        if (r.width * r.height > bestArea) {
          bestArea = r.width * r.height;
          best = leaf;
        }
      }
      return best;
    }
    replace(old, next) {
      const p = old.parent;
      if (!p) this.root = next;
      else if (p.first === old) p.first = next;
      else p.second = next;
    }
    /** Mínimo de uma subárvore: soma no eixo da divisão, máximo no outro. */
    minOf(n, inner, mins) {
      if (n.kind === "leaf") {
        let width = 0;
        let height = 0;
        for (const id of n.ids) {
          const m = mins.get(id);
          if (m) {
            width = Math.max(width, m.width);
            height = Math.max(height, m.height);
          }
        }
        if (n.ids.length > 1 && height > 0) height += this.tabHeight;
        return { width, height };
      }
      const a = this.minOf(n.first, inner, mins);
      const b = this.minOf(n.second, inner, mins);
      return n.orientation === "horizontal" ? { width: a.width + inner + b.width, height: Math.max(a.height, b.height) } : { width: Math.max(a.width, b.width), height: a.height + inner + b.height };
    }
    /** Tamanho do 1º filho: a proporção, cedendo para os mínimos dos dois lados. */
    firstSize(usable, ratio, minFirst, minSecond) {
      if (minFirst + minSecond > usable && minFirst + minSecond > 0)
        return Math.round(usable * minFirst / (minFirst + minSecond));
      const wanted = Math.round(usable * ratio);
      return Math.min(usable - minSecond, Math.max(minFirst, wanted));
    }
    place(n, r, inner, nodes, mins) {
      nodes.set(n, r);
      if (n.kind === "leaf") return;
      const mf = this.minOf(n.first, inner, mins);
      const ms = this.minOf(n.second, inner, mins);
      if (n.orientation === "horizontal") {
        const usable = Math.max(0, r.width - inner);
        const a = Math.max(1, this.firstSize(usable, n.ratio, mf.width, ms.width));
        const b = Math.max(1, usable - a);
        this.place(n.first, { x: r.x, y: r.y, width: a, height: r.height }, inner, nodes, mins);
        this.place(n.second, { x: r.x + a + inner, y: r.y, width: b, height: r.height }, inner, nodes, mins);
      } else {
        const usable = Math.max(0, r.height - inner);
        const a = Math.max(1, this.firstSize(usable, n.ratio, mf.height, ms.height));
        const b = Math.max(1, usable - a);
        this.place(n.first, { x: r.x, y: r.y, width: r.width, height: a }, inner, nodes, mins);
        this.place(n.second, { x: r.x, y: r.y + a + inner, width: r.width, height: b }, inner, nodes, mins);
      }
    }
  };

  // src/core/direction.ts
  function overlap(a0, a1, b0, b1) {
    return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  }
  function neighbor(from, candidates, dir) {
    var _a;
    const horizontal = dir === "left" || dir === "right";
    const cx = from.x + from.width / 2;
    const cy = from.y + from.height / 2;
    let best = null;
    for (const c of candidates) {
      const r = c.rect;
      let gap;
      if (dir === "right") gap = r.x - (from.x + from.width);
      else if (dir === "left") gap = from.x - (r.x + r.width);
      else if (dir === "down") gap = r.y - (from.y + from.height);
      else gap = from.y - (r.y + r.height);
      const rcx = r.x + r.width / 2;
      const rcy = r.y + r.height / 2;
      if (dir === "right" && rcx <= cx) continue;
      if (dir === "left" && rcx >= cx) continue;
      if (dir === "down" && rcy <= cy) continue;
      if (dir === "up" && rcy >= cy) continue;
      const ov = horizontal ? overlap(from.y, from.y + from.height, r.y, r.y + r.height) : overlap(from.x, from.x + from.width, r.x, r.x + r.width);
      const offAxis = horizontal ? Math.abs(rcy - cy) : Math.abs(rcx - cx);
      const key = [ov > 0 ? 0 : 1, Math.max(0, gap), -ov, offAxis];
      if (!best || less(key, best.key)) best = { id: c.id, key };
    }
    return (_a = best == null ? void 0 : best.id) != null ? _a : null;
  }
  function less(a, b) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  }
  return __toCommonJS(core_exports);
})();
