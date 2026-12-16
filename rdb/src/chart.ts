import type { TemperaturePoint } from "../../rdt/src/contract.ts";

const MARGIN = { top: 12, right: 16, bottom: 28, left: 40 };
const MIN_TICK_PX = 64;
const MIN_SPAN_C = 2; // so that sensor noise does not look like a storm

export interface Interval {
  from: number;
  to: number;
  tickMs: number;
  /** Points further apart than this are not joined: there was no data between. */
  maxGapMs: number;
}

/** Line chart of the temperature, with a crosshair (pointer or arrow keys). */
export class TemperatureChart {
  #root: HTMLElement;
  #points: TemperaturePoint[] = [];
  #interval: Interval | null = null;
  #selected: number | null = null; // time of the point under the crosshair
  #svg = svg("svg", { tabindex: 0, role: "img" });
  #tooltip = document.createElement("div");

  constructor(root: HTMLElement) {
    this.#root = root;
    this.#tooltip.className = "tooltip";
    this.#svg.addEventListener("pointermove", (e) => this.#point(e.clientX));
    this.#svg.addEventListener("pointerdown", (e) => this.#point(e.clientX));
    this.#svg.addEventListener("pointerleave", () => this.#select(null));
    this.#svg.addEventListener("blur", () => this.#select(null));
    this.#svg.addEventListener("keydown", (e) => this.#key(e as KeyboardEvent));
    new ResizeObserver(() => this.#draw()).observe(root);
  }

  show(points: TemperaturePoint[], interval: Interval): void {
    this.#points = points;
    this.#interval = interval;
    this.#draw();
  }

  get #scaleX() {
    const { from, to } = this.#interval!;
    const width = this.#root.clientWidth - MARGIN.left - MARGIN.right;
    return (t: number) => MARGIN.left + ((t - from) / (to - from)) * width;
  }

  #point(clientX: number): void {
    if (!this.#interval || this.#points.length === 0) return;
    const px = clientX - this.#svg.getBoundingClientRect().left;
    const x = this.#scaleX;
    const distance = (p: TemperaturePoint) => Math.abs(x(p.t) - px);
    this.#select(this.#points.reduce((a, b) => (distance(b) < distance(a) ? b : a)).t);
  }

  #key(e: KeyboardEvent): void {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (step === 0 || this.#points.length === 0) return;
    e.preventDefault();
    const last = this.#points.length - 1;
    const now = this.#points.findIndex((p) => p.t === this.#selected);
    this.#select(this.#points[now < 0 ? last : Math.min(last, Math.max(0, now + step))]!.t);
  }

  #select(t: number | null): void {
    if (t === this.#selected) return;
    this.#selected = t;
    this.#draw();
  }

  #draw(): void {
    const interval = this.#interval;
    const width = this.#root.clientWidth;
    const height = this.#root.clientHeight;
    if (!interval || width === 0) return;

    if (this.#points.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No readings in this interval yet.";
      this.#root.replaceChildren(empty);
      return;
    }

    const values = this.#points.map((p) => p.value);
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const min = ticks.at(0)!;
    const max = ticks.at(-1)!;
    const bottom = height - MARGIN.bottom;
    const right = width - MARGIN.right;
    const x = this.#scaleX;
    const y = (v: number) => bottom - ((v - min) / (max - min)) * (bottom - MARGIN.top);

    const nodes: SVGElement[] = [];
    for (const v of ticks) {
      nodes.push(
        svg("line", { class: v === min ? "axis" : "grid", x1: MARGIN.left, x2: right, y1: y(v), y2: y(v) }),
        svg("text", { x: MARGIN.left - 8, y: y(v) + 4, "text-anchor": "end" }, String(v)),
      );
    }
    for (const t of timeTicks(interval, right - MARGIN.left)) {
      nodes.push(svg("text", { x: x(t), y: height - 8, "text-anchor": "middle" }, clock(t)));
    }

    let path = "";
    this.#points.forEach((p, i) => {
      const previous = this.#points[i - 1];
      const joined = previous && p.t - previous.t <= interval.maxGapMs;
      path += `${joined ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.value).toFixed(1)}`;
      // Zero-length segment: the round cap makes an isolated point visible.
      if (!joined) path += "h0";
    });
    nodes.push(svg("path", { class: "line", d: path }));

    const selected = this.#points.find((p) => p.t === this.#selected);
    const marked = selected ?? this.#points.at(-1)!;
    if (selected) {
      nodes.push(svg("line", { class: "axis", x1: x(selected.t), x2: x(selected.t), y1: MARGIN.top, y2: bottom }));
    }
    nodes.push(svg("circle", { class: "dot", cx: x(marked.t), cy: y(marked.value), r: 5 }));

    this.#svg.setAttribute(
      "aria-label",
      `Temperature from ${Math.min(...values).toFixed(1)} to ${Math.max(...values).toFixed(1)} °C, ` +
        `${selected ? `at ${clock(selected.t, true)}` : "latest"} ${marked.value.toFixed(1)} °C`,
    );
    this.#svg.replaceChildren(...nodes);

    // Re-attaching the svg would drop keyboard focus, so do it only when needed.
    if (this.#svg.parentNode !== this.#root) this.#root.replaceChildren(this.#svg);
    if (!selected) {
      this.#tooltip.remove();
      return;
    }
    const value = document.createElement("strong");
    value.textContent = `${selected.value.toFixed(1)} °C`;
    this.#tooltip.replaceChildren(value, clock(selected.t, true));
    this.#root.append(this.#tooltip);
    // Beside the crosshair, so that it does not cover the point.
    const after = x(selected.t) + 12;
    const space = width - this.#tooltip.offsetWidth;
    const left = after <= space ? after : Math.max(0, after - 24 - this.#tooltip.offsetWidth);
    this.#tooltip.style.left = `${left}px`;
  }
}

export function clock(t: number, seconds = false): string {
  return new Date(t).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds && { second: "2-digit" }),
  });
}

/** Round values covering [low, high], at most 6. */
function niceTicks(low: number, high: number): number[] {
  const spare = Math.max(0, MIN_SPAN_C - (high - low)) / 2;
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => (high - low + 2 * spare) / s <= 4) ?? 500;
  const first = Math.floor((low - spare) / step);
  const last = Math.ceil((high + spare) / step);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

/** Round local times inside the interval, thinned out to fit the width. */
function timeTicks({ from, to, tickMs }: Interval, width: number): number[] {
  const perTick = (tickMs / (to - from)) * width;
  const step = tickMs * Math.max(1, Math.ceil(MIN_TICK_PX / perTick));
  const offset = new Date(from).getTimezoneOffset() * 60_000;
  const ticks: number[] = [];
  for (let t = Math.ceil((from - offset) / step) * step + offset; t <= to; t += step) ticks.push(t);
  return ticks;
}

function svg(name: string, attributes: Record<string, string | number>, text = ""): SVGElement {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  node.textContent = text;
  return node;
}
