const tickFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const font = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

function tickStep(range, count) {
  const target = range / count;
  const power = 10 ** Math.floor(Math.log10(target));
  const fraction = target / power;
  return power * ([1, 2, 2.5, 5, 10].find(step => fraction <= step * 1.35) ?? 10);
}

function nearestTime(times, target) {
  let low = 0;
  let high = times.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (times[mid] < target) low = mid + 1;
    else high = mid;
  }
  return low > 0 && target - times[low - 1] < times[low] - target ? low - 1 : low;
}

export class ConcentrationChart {
  constructor(canvas, tooltip, reading, formatAmount) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.tooltip = tooltip;
    this.reading = reading;
    this.formatAmount = formatAmount;
    const styles = getComputedStyle(canvas);
    this.colors = Object.fromEntries(["renewal", "lymph", "blood"].map(key =>
      [key, styles.getPropertyValue(`--${key}`).trim()]
    ));

    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener("pointermove", event => this.point(event));
    canvas.addEventListener("pointerdown", event => this.point(event));
    canvas.addEventListener("pointerleave", () => this.clearFocus());
    canvas.addEventListener("blur", () => this.clearFocus());
    canvas.addEventListener("keydown", event => this.keyboard(event));
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.context.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
    this.draw();
  }

  setData(data) {
    this.data = data;
    this.clearFocus();
  }

  clearFocus() {
    this.index = undefined;
    this.tooltip.hidden = true;
    this.reading.textContent = "";
    this.draw();
  }

  point(event) {
    if (!this.data?.series.length || !this.bounds) return;
    const rect = this.canvas.getBoundingClientRect();
    const { left, right, top, bottom } = this.bounds;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x < left || x > right || y < top || y > bottom) {
      if (this.index !== undefined) this.clearFocus();
      return;
    }
    const time = (x - left) * this.data.times.at(-1) / (right - left);
    this.focusIndex(nearestTime(this.data.times, time));
  }

  keyboard(event) {
    if (!this.data?.series.length || !this.bounds) return;
    const { times } = this.data;
    const current = this.index ?? 0;
    const targets = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: times.length - 1 };
    if (event.key === "Escape") return this.clearFocus();
    if (!(event.key in targets)) return;
    event.preventDefault();
    this.focusIndex(Math.max(0, Math.min(times.length - 1, targets[event.key])), true);
  }

  focusIndex(index, announce = false) {
    if (index === this.index) return;
    this.index = index;
    this.draw();
    if (announce) this.reading.textContent = Array.from(this.tooltip.children, row => row.textContent).join(". ");
  }

  draw() {
    if (!this.data || !this.width || !this.height) return;
    const { context: ctx, width, height, data } = this;
    const { times, series, T, relative } = data;
    const end = times.at(-1);
    const maxValue = Math.max(relative ? 1 : 0, ...series.map(item => Math.max(...item.values)));
    const stepY = tickStep((maxValue || 1) * 1.04, 5);
    const countY = Math.ceil((maxValue || 1) * 1.045 / stepY);
    const maxY = stepY * countY;
    const axisFormat = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: Math.max(2, Math.ceil(-Math.log10(stepY)) + 1),
    });
    const formatY = value => value !== 0 && (value < 0.001 || value >= 10000)
      ? value.toExponential(1)
      : axisFormat.format(value);
    ctx.font = `12px ${font}`;
    const labelWidth = Math.max(...Array.from({ length: countY + 1 }, (_, i) =>
      ctx.measureText(formatY(i * stepY)).width
    ));
    const left = Math.ceil(labelWidth) + 23;
    const right = width - 17;
    const top = 18;
    const bottom = height - 31;
    this.bounds = { left, right, top, bottom };
    const plotWidth = right - left;
    const plotHeight = bottom - top;
    const xAt = time => left + time / end * plotWidth;
    const yAt = value => bottom - value / maxY * plotHeight;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#b89bff18";
    ctx.fillRect(left, top, xAt(Math.min(T, end)) - left, plotHeight);

    ctx.fillStyle = "#9f95ae";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= countY; i++) {
      const value = i * stepY;
      const y = yAt(value);
      const isBaseline = relative && Math.abs(value - 1) < 1e-10;
      ctx.fillText(formatY(value), left - 11, y);
      this.line(left, y, right, y, isBaseline ? "#655974" : "#302b3b", isBaseline ? [4, 4] : []);
    }

    const stepX = Math.max(1, tickStep(end, plotWidth < 400 ? 4 : 7));
    const ticks = [0];
    for (let time = stepX; time < end; time += stepX) {
      if (xAt(end) - xAt(time) > 32) ticks.push(time);
    }
    ticks.push(end);
    ctx.textBaseline = "top";
    for (const time of ticks) {
      const x = xAt(time);
      if (time > 0) this.line(x, top, x, bottom, "#302b3b");
      ctx.textAlign = time === end ? "right" : "center";
      ctx.fillText(tickFormat.format(time), x, bottom + 10);
    }
    this.line(left, top, left, bottom, "#51485e");
    this.line(left, bottom, right, bottom, "#51485e");
    if (T < end) this.line(xAt(T), top, xAt(T), bottom, "#8b75b0", [4, 4]);

    ctx.save();
    ctx.beginPath();
    ctx.rect(left - 2, top - 2, plotWidth + 4, plotHeight + 4);
    ctx.clip();
    for (const item of series) {
      ctx.beginPath();
      ctx.moveTo(xAt(0), yAt(item.values[0]));
      for (let i = 1; i < times.length; i++) ctx.lineTo(xAt(times[i]), yAt(item.values[i]));
      ctx.lineWidth = 2.35;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.strokeStyle = this.colors[item.key];
      ctx.setLineDash(item.key === "blood" ? [5, 3] : []);
      ctx.stroke();
    }
    ctx.restore();

    if (this.index !== undefined) {
      const x = xAt(times[this.index]);
      this.line(x, top, x, bottom, "#bdb1cc", [3, 3]);
      for (const item of series) {
        ctx.beginPath();
        ctx.arc(x, yAt(item.values[this.index]), 3.8, 0, Math.PI * 2);
        ctx.fillStyle = this.colors[item.key];
        ctx.fill();
        ctx.strokeStyle = "#181620";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      this.showTooltip(x, top);
    }
  }

  line(x1, y1, x2, y2, color, dash = []) {
    const { context: ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  showTooltip(x, top) {
    const title = document.createElement("div");
    title.className = "tooltip-title";
    title.textContent = `Time ${tickFormat.format(this.data.times[this.index])}`;
    this.tooltip.replaceChildren(title);
    for (const item of this.data.series) {
      const row = document.createElement("div");
      row.className = `tooltip-row ${item.key}`;
      const dot = document.createElement("span");
      dot.className = "legend-dot";
      const value = document.createElement("strong");
      value.textContent = this.formatAmount(item.values[this.index], this.data.relative, true);
      row.append(dot, `${item.label} `, value);
      this.tooltip.append(row);
    }
    this.tooltip.hidden = false;
    const tooltipWidth = this.tooltip.offsetWidth;
    const nextToLine = x + 12 + tooltipWidth <= this.width - 5 ? x + 12 : x - tooltipWidth - 12;
    this.tooltip.style.left = `${Math.max(5, Math.min(this.width - tooltipWidth - 5, nextToLine))}px`;
    this.tooltip.style.top = `${top + 9}px`;
  }
}
