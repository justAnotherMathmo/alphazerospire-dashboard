/* AlphaZeroSpire Static Live Training Dashboard — Zero External Dependencies */
(() => {
  const CHAR_META = {
    IRONCLAD:   { label: "Ironclad", short: "IRO", color: "#f87171" },
    THE_SILENT: { label: "Silent",   short: "SIL", color: "#34d399" },
    DEFECT:     { label: "Defect",   short: "DEF", color: "#38bdf8" },
    WATCHER:    { label: "Watcher",  short: "WAT", color: "#c084fc" },
  };
  const CHAR_ORDER = ["IRONCLAD", "THE_SILENT", "DEFECT", "WATCHER"];
  const STAGE_META = [
    ["act1_boss", "A1B"],
    ["act2_boss", "A2B"],
    ["act3_boss", "A3B"],
    ["act4_elite", "S&S"],
    ["act4_heart", "Heart"],
  ];

  const state = {
    data: null,
    runId: null,
    smooth: 5,
    feedMode: "notable",
    autoRefresh: true,
    timer: null,
    charts: {},
  };

  const $ = (id) => document.getElementById(id);

  const fmtNum = (n) => {
    if (n == null || Number.isNaN(n)) return "—";
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(1) + "k";
    return Number(n).toLocaleString();
  };
  const fmtPct = (x, digits = 1) =>
    x == null || Number.isNaN(x) ? "—" : (x * 100).toFixed(digits) + "%";
  const fmtFl = (x) =>
    x == null || Number.isNaN(x) ? "—" : Number(x).toFixed(1);

  function movingAvg(arr, win) {
    if (!arr || win <= 1) return arr;
    const out = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      let sum = 0, cnt = 0;
      const lo = Math.max(0, i - win + 1);
      for (let j = lo; j <= i; j++) {
        const v = arr[j];
        if (v != null && Number.isFinite(v)) { sum += v; cnt++; }
      }
      out[i] = cnt ? sum / cnt : null;
    }
    return out;
  }

  function timeAgo(iso) {
    if (!iso) return "—";
    const diff = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (diff < 60) return `${Math.round(diff)}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return `${(diff / 3600).toFixed(1)}h ago`;
  }

  /* ---------------- Interactive Canvas Line Chart ---------------- */
  class LineChart {
    constructor(canvas, legendEl) {
      this.canvas = canvas;
      this.legendEl = legendEl;
      this.spec = null;
      this.hoverIdx = null;
      this._bindEvents();
    }

    setSpec(spec) {
      this.spec = spec;
      this._renderLegend();
      this.draw();
    }

    _renderLegend() {
      if (!this.legendEl || !this.spec) return;
      this.legendEl.innerHTML = this.spec.series
        .map(
          (s) =>
            `<span class="legend-item"><span class="legend-swatch" style="background:${s.color};${
              s.dashed ? "border-top:2px dashed " + s.color + ";background:transparent;height:0" : ""
            }"></span>${s.name}</span>`
        )
        .join("");
    }

    _bindEvents() {
      const tip = $("tooltip");
      const handleMove = (clientX, clientY) => {
        if (!this.spec || !this.spec.xs.length) return;
        const rect = this.canvas.getBoundingClientRect();
        const px = clientX - rect.left;
        const padL = 44, padR = 14;
        const plotW = Math.max(1, rect.width - padL - padR);
        const frac = Math.max(0, Math.min(1, (px - padL) / plotW));
        const xs = this.spec.xs;
        const targetX = xs[0] + frac * (xs[xs.length - 1] - xs[0]);
        let best = 0, bestD = Infinity;
        for (let i = 0; i < xs.length; i++) {
          const d = Math.abs(xs[i] - targetX);
          if (d < bestD) { bestD = d; best = i; }
        }
        this.hoverIdx = best;
        this.draw();

        const xVal = xs[best];
        const rows = this.spec.series
          .map((s) => {
            const sxs = s.xs || xs;
            let v = null;
            if (s.xs) {
              let bi = 0, bd = Infinity;
              for (let j = 0; j < sxs.length; j++) {
                const dj = Math.abs(sxs[j] - xVal);
                if (dj < bd) { bd = dj; bi = j; }
              }
              if (sxs.length && bd <= Math.max(5, (xs[xs.length - 1] - xs[0]) * 0.04)) {
                v = s.ys[bi];
              }
            } else {
              v = s.ys[best];
            }
            const txt = v == null ? "—" : (this.spec.formatY ? this.spec.formatY(v) : v.toFixed(2));
            return `<div class="tt-row"><span style="color:${s.color}">${s.name}</span><strong>${txt}</strong></div>`;
          })
          .join("");
        tip.innerHTML = `<div class="tt-head">Iter ${xVal}</div>${rows}`;
        tip.classList.remove("hidden");
        const tw = tip.offsetWidth || 170;
        const th = tip.offsetHeight || 90;
        const left = clientX + 14 + tw > window.innerWidth ? clientX - tw - 14 : clientX + 14;
        const top = clientY + 14 + th > window.innerHeight ? clientY - th - 14 : clientY + 14;
        tip.style.left = Math.max(8, left) + "px";
        tip.style.top = Math.max(8, top) + "px";
      };

      this.canvas.addEventListener("mousemove", (e) => handleMove(e.clientX, e.clientY));
      this.canvas.addEventListener("touchmove", (e) => {
        if (e.touches.length) handleMove(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      const hide = () => {
        this.hoverIdx = null;
        this.draw();
        tip.classList.add("hidden");
      };
      this.canvas.addEventListener("mouseleave", hide);
      this.canvas.addEventListener("touchend", hide);
    }

    draw() {
      const spec = this.spec;
      if (!spec) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      this.canvas.width = Math.round(rect.width * dpr);
      this.canvas.height = Math.round(rect.height * dpr);
      const ctx = this.canvas.getContext("2d");
      ctx.scale(dpr, dpr);

      const W = rect.width, H = rect.height;
      const padL = 44, padR = 14, padT = 12, padB = 26;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      ctx.clearRect(0, 0, W, H);

      const xs = spec.xs;
      if (!xs || !xs.length) {
        ctx.fillStyle = "#5c6d89";
        ctx.font = "12px sans-serif";
        ctx.fillText("No data points yet", padL + 10, padT + plotH / 2);
        return;
      }

      const isLog = spec.yScale === "log";
      let yMin = spec.yMin != null ? spec.yMin : Infinity;
      let yMax = spec.yMax != null ? spec.yMax : -Infinity;
      for (const s of spec.series) {
        for (const v of s.ys) {
          if (v != null && Number.isFinite(v) && (!isLog || v > 0)) {
            if (spec.yMin == null && v < yMin) yMin = v;
            if (spec.yMax == null && v > yMax) yMax = v;
          }
        }
      }
      if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) { yMin = isLog ? 0.01 : 0; yMax = 1; }
      if (isLog) {
        yMin = Math.max(1e-4, yMin);
        yMax = Math.max(yMin * 1.5, yMax);
      } else {
        if (Math.abs(yMax - yMin) < 1e-6) { yMax = yMin + 1; }
        const padY = (yMax - yMin) * 0.08;
        if (spec.yMin == null) yMin = Math.max(0, yMin - padY);
        if (spec.yMax == null) yMax = yMax + padY;
      }

      const logMin = isLog ? Math.log10(yMin) - 0.06 * Math.max(0.5, Math.log10(yMax) - Math.log10(yMin)) : 0;
      const logMax = isLog ? Math.log10(yMax) + 0.06 * Math.max(0.5, Math.log10(yMax) - Math.log10(yMin)) : 1;
      const xMin = xs[0];
      const xMax = xs[xs.length - 1] === xMin ? xMin + 1 : xs[xs.length - 1];
      const toX = (x) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
      const toY = (y) => {
        if (isLog) {
          const ly = Math.log10(Math.max(1e-6, y));
          return padT + plotH - ((ly - logMin) / (logMax - logMin)) * plotH;
        }
        return padT + plotH - ((y - yMin) / (yMax - yMin)) * plotH;
      };

      // Horizontal grid + Y ticks
      ctx.font = '10.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const yTickVals = [];
      if (isLog) {
        const minExp = Math.floor(logMin);
        const maxExp = Math.ceil(logMax);
        for (let e = minExp; e <= maxExp; e++) {
          for (const m of [1, 2, 5]) {
            const v = m * Math.pow(10, e);
            const lv = Math.log10(v);
            if (lv >= logMin - 1e-6 && lv <= logMax + 1e-6) yTickVals.push(v);
          }
        }
      } else {
        const ticks = 4;
        for (let i = 0; i <= ticks; i++) {
          yTickVals.push(yMin + (i / ticks) * (yMax - yMin));
        }
      }
      for (const val of yTickVals) {
        const y = toY(val);
        ctx.strokeStyle = "rgba(139,155,180,0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(W - padR, y);
        ctx.stroke();
        ctx.fillStyle = "#6c7f9e";
        const lbl = isLog
          ? (val >= 1 ? val.toFixed(0) : val >= 0.1 ? val.toFixed(1) : val.toFixed(2))
          : (spec.formatY ? spec.formatY(val) : (yMax < 1 ? val.toFixed(3) : val.toFixed(1)));
        ctx.fillText(lbl, padL - 6, y);
      }

      // Reference lines (e.g. Boss floors 16/33/50 or Target KL)
      if (spec.refs) {
        for (const r of spec.refs) {
          if (r.y < yMin || r.y > yMax) continue;
          const ry = toY(r.y);
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = r.color || "rgba(251,191,36,0.35)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padL, ry);
          ctx.lineTo(W - padR, ry);
          ctx.stroke();
          ctx.fillStyle = r.color || "rgba(251,191,36,0.75)";
          ctx.textAlign = "right";
          ctx.textBaseline = "bottom";
          ctx.fillText(r.label, W - padR - 2, ry - 2);
          ctx.restore();
        }
      }

      // X ticks
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#6c7f9e";
      const xSteps = Math.min(5, Math.max(2, xs.length));
      for (let i = 0; i < xSteps; i++) {
        const xv = xMin + (i / (xSteps - 1)) * (xMax - xMin);
        ctx.fillText(Math.round(xv).toString(), toX(xv), H - padB + 6);
      }

      // Data series
      for (const s of spec.series) {
        ctx.save();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width || 2;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        if (s.dashed) ctx.setLineDash([5, 4]);

        let started = false;
        ctx.beginPath();
        const pts = [];
        const sxs = s.xs || xs;
        for (let i = 0; i < sxs.length; i++) {
          const v = s.ys[i];
          if (v == null || !Number.isFinite(v) || (isLog && v <= 0)) {
            started = false;
            continue;
          }
          const px = toX(sxs[i]);
          const py = toY(isLog ? v : Math.max(yMin, Math.min(yMax, v)));
          pts.push([px, py]);
          if (!started) { ctx.moveTo(px, py); started = true; }
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Subtle area fill for primary series
        if (s.fill && pts.length > 1) {
          ctx.setLineDash([]);
          ctx.lineTo(pts[pts.length - 1][0], padT + plotH);
          ctx.lineTo(pts[0][0], padT + plotH);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
          grad.addColorStop(0, s.fill);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = grad;
          ctx.fill();
        }

        // Points if sparse (e.g., eval checkpoints)
        if (s.points || pts.length <= 16) {
          ctx.setLineDash([]);
          ctx.fillStyle = s.color;
          for (const [px, py] of pts) {
            ctx.beginPath();
            ctx.arc(px, py, s.points ? 3 : 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Hover crosshair
      if (this.hoverIdx != null && this.hoverIdx < xs.length) {
        const hx = toX(xs[this.hoverIdx]);
        ctx.save();
        ctx.strokeStyle = "rgba(230,237,247,0.28)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hx, padT);
        ctx.lineTo(hx, padT + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const s of spec.series) {
          if (s.xs) continue;
          const v = s.ys[this.hoverIdx];
          if (v == null || !Number.isFinite(v) || (isLog && v <= 0)) continue;
          const hy = toY(isLog ? v : Math.max(yMin, Math.min(yMax, v)));
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(hx, hy, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#080c14";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  /* ---------------- Rendering ---------------- */
  function render() {
    const data = state.data;
    if (!data || !data.runs) return;
    const run = data.runs[state.runId];
    if (!run) return;

    // Header status
    const badge = $("status-badge");
    badge.textContent = run.is_live ? "LIVE" : "ARCHIVED";
    badge.className = "badge " + (run.is_live ? "badge-live" : "badge-idle");
    $("subtitle").textContent = `${run.label} · ${run.version.toUpperCase()} · Last update ${timeAgo(run.last_update_iso)}`;

    // Meta strip
    const gpu = data.gpu;
    $("gpu-pill").textContent = gpu
      ? `GPU: ${gpu.name.replace("NVIDIA GeForce ", "")} · ${gpu.util_pct ?? 0}% · ${(gpu.mem_used_mib / 1024).toFixed(1)}/${(gpu.mem_total_mib / 1024).toFixed(1)} GiB · ${gpu.temp_c ?? "—"}°C`
      : "GPU: static snapshot";
    $("updated-pill").textContent = `Snapshot: ${new Date(data.generated_at).toLocaleTimeString()}`;
    $("throughput-pill").textContent = `Speed: ${run.kpi.avg_iter_secs}s/iter · ${fmtNum(run.kpi.decisions_per_sec)} dec/s`;
    if (run.version === "v7") {
      const agrTxt = run.kpi.recent_agreement != null ? fmtPct(run.kpi.recent_agreement, 1) : "—";
      const covTxt = run.kpi.recent_ppo_cov != null ? fmtPct(run.kpi.recent_ppo_cov, 1) : "—";
      const lrTxt = run.kpi.latest_lr != null ? run.kpi.latest_lr.toExponential(1) : "—";
      $("shaping-pill").textContent = `Teacher(${run.kpi.teacher_execution || "best"}): ${fmtPct(run.kpi.shaping_scale, 0)} · Agree: ${agrTxt} · PPO Cov: ${covTxt} · LR: ${lrTxt} · KL: ${run.kpi.latest_kl ?? "—"}`;
    } else {
      const dynTxt = run.kpi.latest_dyn_loss != null ? ` · Dyn: ${run.kpi.latest_dyn_loss}` : "";
      const horTxt = run.kpi.latest_hor_loss != null ? ` · Hor: ${run.kpi.latest_hor_loss}` : "";
      const lthTxt = run.kpi.latest_missed_lethal_rate != null
        ? ` · Missed Lethal: ${fmtPct(run.kpi.latest_missed_lethal_rate, 1)} (${run.kpi.latest_lethal_missed}/${run.kpi.latest_lethal_opps})`
        : "";
      $("shaping-pill").textContent = `Shaping: ${run.kpi.shaping_scale} · KL: ${run.kpi.latest_kl ?? "—"} · Ent: ${run.kpi.latest_entropy ?? "—"}${dynTxt}${horTxt}${lthTxt}`;
    }

    // KPI Cards
    const k = run.kpi;
    const t = run.totals;
    const bankTot = run.scenario_bank ? run.scenario_bank.total : 0;
    const kpis = run.version === "v7" ? [
      {
        label: "Update",
        value: fmtNum(k.iter),
        sub: `${fmtNum(k.total_episodes)} eps · ${fmtNum(k.total_decisions)} dec`,
        accent: "#60a5fa",
      },
      {
        label: "Full-Run Mean Floor",
        value: fmtFl(k.recent_full_floor),
        sub: `Auto: ${fmtFl(k.recent_auto_floor)} · Asst: ${fmtFl(k.recent_assisted_floor)} · Eval: ${fmtFl(k.latest_eval_floor)}`,
        accent: "#34d399",
      },
      {
        label: "Teacher Distillation",
        value: k.recent_agreement != null ? fmtPct(k.recent_agreement, 1) : "—",
        sub: `Agree · Conf ${k.recent_confidence != null ? fmtPct(k.recent_confidence, 1) : "—"} · ${k.recent_teacher_failures ?? 0} fails (20u)`,
        accent: "#fbbf24",
      },
      {
        label: "Two-Phase KL & PPO",
        value: k.latest_kl != null ? k.latest_kl.toFixed(4) : "—",
        sub: `PPO KL · Total Cbt ${k.latest_post_combat_kl != null ? k.latest_post_combat_kl.toFixed(4) : "—"} · Cov ${k.recent_ppo_cov != null ? fmtPct(k.recent_ppo_cov, 0) : "—"}`,
        accent: "#f87171",
      },
      {
        label: "Full Runs Deep Reach",
        value: `${fmtNum(t.full_act2)} / ${fmtNum(t.full_act3)}`,
        sub: `Act 2 / Act 3 entries · ${t.full_a3_wins} A3 · ${t.full_heart_wins} ♥ · ${t.truncs} trunc`,
        accent: "#c084fc",
      },
      {
        label: "Live Replay Bank",
        value: fmtNum(k.bank_live || 0),
        sub: `${fmtNum(t.scen_eps)} replay eps · Ent ${k.latest_entropy ?? "—"} / ${k.latest_strategy_entropy ?? "—"}`,
        accent: "#fb923c",
      },
    ] : [
      {
        label: "Iteration",
        value: fmtNum(k.iter),
        sub: `${fmtNum(k.total_episodes)} eps · ${fmtNum(k.total_decisions)} dec`,
        accent: "#60a5fa",
      },
      {
        label: "Full-Run Mean Floor",
        value: fmtFl(k.recent_full_floor),
        sub: `Greedy eval: ${fmtFl(k.latest_eval_floor)}${k.latest_eval_iter != null ? " (it " + k.latest_eval_iter + ")" : ""}`,
        accent: "#34d399",
      },
      {
        label: "Scenario Heart WR",
        value: k.recent_scen_hw_rate != null ? fmtPct(k.recent_scen_hw_rate, 1) : "—",
        sub: `Total Heart kills: ${fmtNum(t.scen_heart_wins)} scen · ${fmtNum(t.full_heart_wins)} full`,
        accent: "#fbbf24",
      },
      {
        label: "Scenario Act 3 WR",
        value: k.recent_scen_a3_rate != null ? fmtPct(k.recent_scen_a3_rate, 1) : "—",
        sub: `Total A3 clears: ${fmtNum(t.scen_a3_wins)} scen · ${fmtNum(t.full_a3_wins)} full`,
        accent: "#38bdf8",
      },
      {
        label: "Full Runs Deep Reach",
        value: `${fmtNum(t.full_act2)} / ${fmtNum(t.full_act3)}`,
        sub: `Act 2 / Act 3 entries · ${t.truncs} truncs`,
        accent: "#c084fc",
      },
      {
        label: "ScenarioBank",
        value: (bankTot + (k.bank_live || 0)) ? fmtNum(bankTot + (k.bank_live || 0)) : (run.version === "v4" ? "—" : "0"),
        sub: run.version === "v4" ? "Not enabled in v4" : `${bankTot} bootstrap + ${k.bank_live || 0} live`,
        accent: "#fb923c",
      },
    ];
    $("kpi-grid").innerHTML = kpis
      .map(
        (c) => `
        <div class="kpi-card" style="--accent:${c.accent}">
          <div class="kpi-label">${c.label}</div>
          <div class="kpi-value">${c.value}</div>
          <div class="kpi-sub">${c.sub}</div>
        </div>`
      )
      .join("");

    // Character Cards
    $("char-grid").innerHTML = CHAR_ORDER.map((ch) => {
      const m = CHAR_META[ch];
      const c = run.characters[ch];
      if (!c) return "";
      const pctAsc = Math.round((c.ascension / 20) * 100);
      const stageHtml = STAGE_META.map(([sk, sl]) => {
        const st = c.stages[sk] || { n: 0, clear_rate: 0, hw_rate: 0, a3_rate: 0 };
        const rate = st.clear_rate != null ? st.clear_rate : (sk === "act4_heart" ? st.hw_rate : st.a3_rate);
        const display = st.n > 0 ? Math.round(rate * 100) + "%" : "—";
        const color = st.n === 0 ? "#5c6d89" : (rate >= 0.4 ? "#4ade80" : rate > 0 ? "#fbbf24" : "#94a3b8");
        return `<div class="stage-cell" title="${sl}: ${st.n} runs | Boss Kill ${fmtPct(rate,0)} | Heart ${fmtPct(st.hw_rate,0)}">
          <span class="sk">${sl}</span>
          <span class="sv" style="color:${color}">${display}</span>
        </div>`;
      }).join("");

      return `
        <div class="char-card" style="--ch-color:${m.color}">
          <div class="char-top">
            <span class="char-name">${m.label}</span>
            <span class="asc-badge">A${c.ascension} / A20</span>
          </div>
          <div class="asc-bar-bg"><div class="asc-bar-fill" style="width:${Math.max(4, pctAsc)}%"></div></div>
          <div class="char-stats">
            <div class="char-stat">
              <div class="char-stat-k">Recent Fl</div>
              <div class="char-stat-v">${fmtFl(c.recent_full_floor)}</div>
            </div>
            <div class="char-stat">
              <div class="char-stat-k">Eval Fl</div>
              <div class="char-stat-v">${fmtFl(c.eval_floor)}</div>
            </div>
            <div class="char-stat">
              <div class="char-stat-k">Best / H</div>
              <div class="char-stat-v">${c.max_floor} / ${c.full_heart_wins}</div>
            </div>
          </div>
          <div class="stage-strip">${stageHtml}</div>
        </div>`;
    }).join("");

    // Charts
    renderCharts(run);

    // Feed Table
    renderFeed(run);

    // ScenarioBank Matrix
    renderBank(run);

    // Console Tail
    $("console-tail").textContent = (run.console_tail && run.console_tail.length)
      ? run.console_tail.join("\n")
      : "No console log lines available.";

    $("footer-stats").textContent = `Run ${run.id} · ${fmtNum(k.total_decisions)} decisions · ${run.eval_series.length} eval checkpoints`;
  }

  function renderCharts(run) {
    const s = run.series;
    const w = state.smooth;

    // Toggle AZ7-only vs v5/v6-only cards BEFORE drawing so canvases measure real widths
    const isV7 = run.version === "v7" && run.az7_health;
    const az7Sec = $("az7-health-section");
    if (az7Sec) az7Sec.classList.toggle("hidden", !isV7);
    for (const cid of ["card-aux5", "card-horizon", "card-kl", "card-lethal"]) {
      const cel = $(cid);
      if (cel) cel.classList.toggle("hidden", isV7);
    }

    // 1. Floor Progression (self-play + exact eval checkpoint series)
    const ev = run.eval_series || [];
    state.charts.floor.setSpec({
      xs: s.iter,
      yMin: 0,
      refs: [
        { y: 16, label: "Act 1 Boss (16)", color: "rgba(251,191,36,0.38)" },
        { y: 33, label: "Act 2 Boss (33)", color: "rgba(251,146,60,0.38)" },
        { y: 50, label: "Act 3 Boss (50)", color: "rgba(192,132,252,0.40)" },
      ],
      series: [
        { name: "Full-Run Floor", ys: movingAvg(s.full_floor, w), color: "#38bdf8", fill: "rgba(56,189,248,0.16)", width: 2.2 },
        { name: "Greedy Eval", xs: ev.map((e) => e.iter), ys: ev.map((e) => e.mean), color: "#fbbf24", points: ev.length <= 30, width: 2 },
      ],
      formatY: (v) => v.toFixed(1),
    });

    // 2. Per-Character Full-Run Floor
    const cf = run.char_floor_series || [];
    const cfXs = cf.map((r) => r.iter);
    state.charts.charFloor.setSpec({
      xs: cfXs,
      yMin: 0,
      refs: [{ y: 16, label: "A1 Boss", color: "rgba(251,191,36,0.32)" }],
      series: CHAR_ORDER.map((ch) => ({
        name: CHAR_META[ch].label,
        ys: movingAvg(cf.map((r) => r[ch]), Math.min(w, 10)),
        color: CHAR_META[ch].color,
        width: 2,
      })),
      formatY: (v) => v.toFixed(1),
    });

    // 3. Win & Act Clear Rates (%)
    const toPctArr = (arr) => arr.map((v) => (v == null ? null : v * 100));
    const winSeries = [];
    if (run.version === "v7") {
      winSeries.push(
        { name: "Full Act 1 %", ys: movingAvg(toPctArr(s.full_a1 || []), w), color: "#38bdf8", fill: "rgba(56,189,248,0.14)", width: 2.2 },
        { name: "Full Act 2 %", ys: movingAvg(toPctArr(s.full_a2 || []), w), color: "#c084fc", width: 2 },
        { name: "Full Act 3 %", ys: movingAvg(toPctArr(s.full_a3), w), color: "#34d399", width: 2 },
        { name: "Full Heart %", ys: movingAvg(toPctArr(s.full_hw), w), color: "#fbbf24", width: 2 }
      );
    } else {
      if (run.version !== "v4") {
        winSeries.push(
          { name: "Scenario Act 3 %", ys: movingAvg(toPctArr(s.scen_a3), w), color: "#38bdf8", width: 2 },
          { name: "Scenario Heart %", ys: movingAvg(toPctArr(s.scen_hw), w), color: "#fbbf24", fill: "rgba(251,191,36,0.16)", width: 2.2 }
        );
      }
      winSeries.push(
        { name: "Full Act 3 %", ys: movingAvg(toPctArr(s.full_a3), w), color: "#34d399", width: 1.8, dashed: true },
        { name: "Full Heart %", ys: movingAvg(toPctArr(s.full_hw), w), color: "#f87171", width: 1.8 }
      );
    }
    state.charts.winrate.setSpec({
      xs: s.iter,
      yMin: 0,
      series: winSeries,
      formatY: (v) => v.toFixed(1) + "%",
    });

    // 4. Greedy Eval Floor by Character
    state.charts.evalChar.setSpec({
      xs: ev.map((r) => r.iter),
      yMin: 0,
      refs: [{ y: 16, label: "A1 Boss", color: "rgba(251,191,36,0.32)" }],
      series: CHAR_ORDER.map((ch) => ({
        name: CHAR_META[ch].label,
        ys: ev.map((r) => r[ch] ?? null),
        color: CHAR_META[ch].color,
        points: ev.length <= 24,
        width: 2,
      })),
      formatY: (v) => v.toFixed(1),
    });

    // 5. Losses (Value, 5-head Aux, and Combat Dynamics)
    const lossSeries = [
      { name: "Value Loss", ys: movingAvg(s.v_loss, w), color: "#60a5fa", width: 2 },
      { name: run.version !== "v4" ? "Aux Loss (5-head)" : "Win BCE Loss", ys: movingAvg(s.aux_loss, w), color: "#34d399", width: 2 },
    ];
    if (s.dyn_loss && s.dyn_loss.some((v) => v != null)) {
      lossSeries.push({
        name: "Dynamics (1-step)",
        ys: movingAvg(s.dyn_loss, w),
        color: "#fb923c",
        width: 2.1,
      });
    }
    if (s.hor_loss && s.hor_loss.some((v) => v != null)) {
      lossSeries.push({
        name: "Forward Horizons",
        ys: movingAvg(s.hor_loss, w),
        color: "#f472b6",
        width: 2.1,
      });
    }
    state.charts.loss.setSpec({
      xs: s.iter,
      yScale: "log",
      series: lossSeries,
      formatY: (v) => v.toFixed(3),
    });

    // 5b. 5-Head Auxiliary Loss Breakdown (log scale, full-resolution dedicated series)
    const a5 = run.aux5_series || [];
    state.charts.aux5.setSpec({
      xs: a5.map((r) => r.iter),
      yScale: "log",
      series: [
        { name: "Combat Win", ys: movingAvg(a5.map((r) => r.cwin), Math.min(w, 10)), color: "#34d399", width: 2 },
        { name: "Combat HP Loss", ys: movingAvg(a5.map((r) => r.chp), Math.min(w, 10)), color: "#f87171", width: 2 },
        { name: "Act Clear", ys: movingAvg(a5.map((r) => r.act), Math.min(w, 10)), color: "#38bdf8", width: 2 },
        { name: "Act 3 Win", ys: movingAvg(a5.map((r) => r.a3), Math.min(w, 10)), color: "#c084fc", width: 2 },
        { name: "Heart Win", ys: movingAvg(a5.map((r) => r.hw), Math.min(w, 10)), color: "#fbbf24", width: 2 },
      ],
      formatY: (v) => v.toFixed(4),
    });

    // 5c. Multi-Horizon Forward Losses (6 semantic milestones or legacy +5/+20/+75/+200, log scale)
    const hs = run.horizon_series || [];
    const hasMilestones = hs.some((r) => r.m_act5 != null);
    const horTitleEl = $("horizon-chart-title");
    if (hasMilestones) {
      const mhs = hs.filter((r) => r.m_act5 != null);
      if (horTitleEl) {
        horTitleEl.innerHTML = 'Milestone Forward Losses (+5/+20 · Floor · +3 Fl · Campfire · Act Boss) <span class="pill-subtle">log</span>';
      }
      state.charts.horizon.setSpec({
        xs: mhs.map((r) => r.iter),
        yScale: "log",
        series: [
          { name: "+5 acts (floor)", ys: movingAvg(mhs.map((r) => r.m_act5), Math.min(w, 10)), color: "#34d399", width: 2 },
          { name: "+20 acts (floor)", ys: movingAvg(mhs.map((r) => r.m_act20), Math.min(w, 10)), color: "#2dd4bf", width: 2 },
          { name: "End of Floor", ys: movingAvg(mhs.map((r) => r.m_floor), Math.min(w, 10)), color: "#38bdf8", width: 2 },
          { name: "+3 Floors (fire)", ys: movingAvg(mhs.map((r) => r.m_fl3), Math.min(w, 10)), color: "#a78bfa", width: 2 },
          { name: "Pre-Boss Campfire", ys: movingAvg(mhs.map((r) => r.m_fire), Math.min(w, 10)), color: "#fb923c", width: 2 },
          { name: "End of Act Boss", ys: movingAvg(mhs.map((r) => r.m_boss), Math.min(w, 10)), color: "#f472b6", width: 2 },
        ],
        formatY: (v) => v.toFixed(4),
      });
    } else {
      if (horTitleEl) {
        horTitleEl.innerHTML = 'Multi-Horizon Forward Losses (+5 / +20 / +75 / +200 steps) <span class="pill-subtle">log</span>';
      }
      state.charts.horizon.setSpec({
        xs: hs.map((r) => r.iter),
        yScale: "log",
        series: [
          { name: "+5 steps", ys: movingAvg(hs.map((r) => r.h5), Math.min(w, 10)), color: "#34d399", width: 2 },
          { name: "+20 steps", ys: movingAvg(hs.map((r) => r.h20), Math.min(w, 10)), color: "#38bdf8", width: 2 },
          { name: "+75 steps", ys: movingAvg(hs.map((r) => r.h75), Math.min(w, 10)), color: "#fb923c", width: 2 },
          { name: "+200 steps", ys: movingAvg(hs.map((r) => r.h200), Math.min(w, 10)), color: "#f472b6", width: 2 },
        ],
        formatY: (v) => v.toFixed(4),
      });
    }

    // 6. Approx KL & Entropy (scale KL x100 for visibility on shared axis or show KL directly)
    state.charts.kl.setSpec({
      xs: s.iter,
      yMin: 0,
      refs: [{ y: 0.015, label: "Target KL (0.015)", color: "rgba(248,113,113,0.5)" }],
      series: [
        { name: "Approx KL", ys: movingAvg(s.kl, w), color: "#f87171", fill: "rgba(248,113,113,0.12)", width: 2 },
        { name: "Entropy / 100", ys: movingAvg(s.entropy.map((v) => (v == null ? null : v / 100)), w), color: "#c084fc", width: 1.8, dashed: true },
      ],
      formatY: (v) => v.toFixed(4),
    });

    // 7. Missed Guaranteed Lethal Rate (%) — diagnostic eval-only
    const el = run.eval_lethal_series || [];
    const elPct = (v) => (v == null ? null : v * 100);
    state.charts.lethal.setSpec({
      xs: el.map((r) => r.iter),
      yMin: 0,
      series: [
        {
          name: "Overall",
          ys: el.map((r) => elPct(r.overall)),
          color: "#fbbf24",
          fill: "rgba(251,191,36,0.12)",
          points: el.length <= 24,
          width: 2.5,
        },
        ...CHAR_ORDER.map((ch) => ({
          name: CHAR_META[ch].label,
          ys: el.map((r) => elPct(r[ch])),
          color: CHAR_META[ch].color,
          points: el.length <= 24,
          width: 1.6,
          dashed: true,
        })),
      ],
      formatY: (v) => v.toFixed(1) + "%",
    });

    // 8. Dedicated AZ7 Health Charts
    if (isV7) {
      const h = run.az7_health;
      const hxs = h.iter || [];
      state.charts.az7Regime.setSpec({
        xs: hxs,
        yMin: 0,
        refs: [{ y: 16, label: "Act 1 Boss (16)", color: "rgba(251,191,36,0.38)" }],
        series: [
          { name: "Assisted Full", ys: movingAvg(h.assisted_floor, w), color: "#fbbf24", width: 2.2 },
          { name: "Autonomous Full", ys: movingAvg(h.auto_floor, w), color: "#34d399", fill: "rgba(52,211,153,0.12)", width: 2.2 },
          { name: "Live Replay", ys: movingAvg(h.replay_floor, w), color: "#c084fc", width: 1.7, dashed: true },
          { name: "Auto Eval", xs: ev.map((e) => e.iter), ys: ev.map((e) => e.mean), color: "#38bdf8", points: ev.length <= 30, width: 2 },
        ],
        formatY: (v) => v.toFixed(1),
      });

      state.charts.az7Teacher.setSpec({
        xs: hxs,
        yMin: 0,
        yMax: 100,
        series: [
          { name: "Agreement %", ys: movingAvg(h.agreement_pct, w), color: "#34d399", fill: "rgba(52,211,153,0.12)", width: 2.2 },
          { name: "Confidence %", ys: movingAvg(h.confidence_pct, w), color: "#fbbf24", width: 2 },
          { name: "Action Cov %", ys: movingAvg(h.action_cov_pct, w), color: "#38bdf8", width: 1.8 },
          { name: "Branch Revisit %", ys: movingAvg(h.branch_rev_pct, w), color: "#c084fc", width: 1.8, dashed: true },
          { name: "Guided Combat %", ys: movingAvg(h.guided_pct, w), color: "#fb923c", width: 1.6, dashed: true },
        ],
        formatY: (v) => v.toFixed(1) + "%",
      });

      state.charts.az7Kl.setSpec({
        xs: hxs,
        yMin: 0,
        refs: [{ y: 0.015, label: "Target KL (0.015)", color: "rgba(248,113,113,0.5)" }],
        series: [
          { name: "Post-PPO Combat", ys: movingAvg(h.post_ppo_combat_kl, w), color: "#38bdf8", width: 2.1 },
          { name: "Supervised Combat", ys: movingAvg(h.supervised_combat_kl, w), color: "#fb923c", width: 2 },
          { name: "Total Combat", ys: movingAvg(h.post_combat_kl, w), color: "#f87171", fill: "rgba(248,113,113,0.10)", width: 2.1 },
          { name: "Post-PPO Strategy", ys: movingAvg(h.post_ppo_strategy_kl, w), color: "#34d399", width: 1.8, dashed: true },
          { name: "Total Strategy", ys: movingAvg(h.post_strategy_kl, w), color: "#c084fc", width: 1.8, dashed: true },
        ],
        formatY: (v) => v.toFixed(4),
      });

      state.charts.az7Actor.setSpec({
        xs: hxs,
        yMin: 0,
        series: [
          { name: "Combat Entropy", ys: movingAvg(h.combat_entropy, w), color: "#38bdf8", width: 2.1 },
          { name: "Strategy Entropy", ys: movingAvg(h.strategy_entropy, w), color: "#c084fc", width: 2.1 },
          { name: "PPO Cov (0-1)", ys: movingAvg((h.ppo_cov_pct || []).map((v) => (v == null ? null : v / 100)), w), color: "#34d399", width: 1.9, dashed: true },
          { name: "Actor LR (×1e4)", ys: movingAvg(h.lr_1e4, w), color: "#fbbf24", width: 1.8, dashed: true },
        ],
        formatY: (v) => v.toFixed(3),
      });

      state.charts.az7Critics.setSpec({
        xs: hxs,
        yScale: "log",
        series: [
          { name: "Combat V", ys: movingAvg(h.combat_v, w), color: "#38bdf8", width: 2 },
          { name: "Strategy V", ys: movingAvg(h.strategy_v, w), color: "#34d399", width: 2 },
          { name: "Global V", ys: movingAvg(h.global_v, w), color: "#c084fc", width: 2 },
          { name: "Imitation CE", ys: movingAvg(h.imitation, w), color: "#fbbf24", width: 2.1 },
          { name: "Search Q", ys: movingAvg(h.search_q, w), color: "#fb923c", width: 1.8 },
          { name: "Tactical Lethal", ys: movingAvg(h.tactical, w), color: "#f87171", width: 1.8, dashed: true },
        ],
        formatY: (v) => v.toFixed(4),
      });

      state.charts.az7Aux.setSpec({
        xs: hxs,
        yScale: "log",
        series: [
          { name: "Dynamics (1-step)", ys: movingAvg(h.dynamics, w), color: "#fb923c", width: 2 },
          { name: "Horizons (6-mile)", ys: movingAvg(h.horizon, w), color: "#f472b6", width: 2 },
          { name: "Profile Query", ys: movingAvg(h.profile, w), color: "#38bdf8", width: 2 },
          { name: "Events BCE", ys: movingAvg(h.events, w), color: "#34d399", width: 2 },
          { name: "Act 3 BCE", ys: movingAvg(h.act3_bce, w), color: "#c084fc", width: 1.8, dashed: true },
          { name: "Resources", ys: movingAvg(h.resources, w), color: "#fbbf24", width: 1.8, dashed: true },
        ],
        formatY: (v) => v.toFixed(4),
      });
    }
  }

  function renderFeed(run) {
    const rows = state.feedMode === "notable" ? (run.notable_runs || []) : (run.recent_episodes || []);
    $("feed-title").textContent = state.feedMode === "notable"
      ? "Notable Runs & Heart Wins"
      : "Latest Self-Play Episodes";
    if (!rows.length) {
      $("feed-tbody").innerHTML = `<tr><td colspan="7" style="color:var(--muted);text-align:center;padding:18px;">No matching runs yet.</td></tr>`;
      return;
    }
    $("feed-tbody").innerHTML = rows.map((r) => {
      const cm = CHAR_META[r.character] || { short: r.character, color: "#fff" };
      let resTag = `<span class="tag tag-die">DEFEAT</span>`;
      if (r.heart) resTag = `<span class="tag tag-heart">♥ HEART WIN</span>`;
      else if (r.act3) resTag = `<span class="tag tag-a3">ACT 3 CLEAR</span>`;
      else if (r.truncated) resTag = `<span class="tag tag-trunc">TRUNC</span>`;
      const modeLbl = r.scenario === "full" ? "Full" : r.scenario;
      return `<tr>
        <td>${r.iter}</td>
        <td style="color:${cm.color};font-weight:700">${cm.short}</td>
        <td>A${r.ascension}</td>
        <td style="color:${r.scenario === "full" ? "var(--text)" : "var(--gold)"}">${modeLbl}</td>
        <td>${r.floor}</td>
        <td>${r.keys}/3</td>
        <td>${resTag}</td>
      </tr>`;
    }).join("");
  }

  function renderBank(run) {
    const b = run.scenario_bank;
    if (!b) {
      $("bank-badge").textContent = "N/A";
      $("bank-matrix").innerHTML = `<p style="color:var(--muted);margin:6px 0;font-size:12px;">ScenarioBank not enabled for this run.</p>`;
      return;
    }
    $("bank-badge").textContent = `${b.bootstrap} boot · ${run.kpi.bank_live} live`;
    const head = `<tr><th>Char</th>${STAGE_META.map(([, l]) => `<th>${l}</th>`).join("")}<th>Sum</th></tr>`;
    const body = CHAR_ORDER.map((ch) => {
      const m = CHAR_META[ch];
      const row = b.by_char_stage[ch] || {};
      let sum = 0;
      const cells = STAGE_META.map(([k]) => {
        const v = row[k] || 0;
        sum += v;
        return `<td>${v}</td>`;
      }).join("");
      return `<tr><td style="color:${m.color};font-weight:700">${m.short}</td>${cells}<td><strong>${sum}</strong></td></tr>`;
    }).join("");
    const ascPills = Object.entries(b.by_ascension || {})
      .map(([a, n]) => `<span class="pill-subtle">A${a}: ${n}</span>`)
      .join("");
    $("bank-matrix").innerHTML = `<table class="bank-table"><thead>${head}</thead><tbody>${body}</tbody></table><div class="asc-pills">${ascPills}</div>`;
  }

  /* ---------------- Data Loading & Polling ---------------- */
  function applyData(payload) {
    state.data = payload;
    const sel = $("run-select");
    const runIds = Object.keys(payload.runs || {});
    if (!state.runId || !payload.runs[state.runId]) {
      state.runId = payload.default_run || runIds[0];
    }
    const prev = sel.value;
    if (sel.options.length !== runIds.length) {
      sel.innerHTML = runIds
        .map((id) => `<option value="${id}">${id} (${payload.runs[id].version})</option>`)
        .join("");
    }
    if (prev && payload.runs[prev]) state.runId = prev;
    sel.value = state.runId;
    render();
  }

  async function fetchLive() {
    // Try HTTP fetch first (works on GitHub Pages, Netlify, local http.server)
    if (window.location.protocol !== "file:") {
      try {
        const res = await fetch(`data/summary.json?t=${Date.now()}`, { cache: "no-store" });
        if (res.ok) {
          applyData(await res.json());
          return;
        }
      } catch (_e) {
        // Fall through to window.__AZS_DATA__
      }
    }
    if (window.__AZS_DATA__) {
      applyData(window.__AZS_DATA__);
    }
  }

  function resetPolling() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    const btn = $("live-toggle");
    btn.classList.toggle("active", state.autoRefresh);
    $("live-label").textContent = state.autoRefresh ? "Auto · 15s" : "Paused";
    if (state.autoRefresh) {
      state.timer = setInterval(fetchLive, 15000);
    }
  }

  function init() {
    state.charts = {
      floor: new LineChart($("chart-floor"), $("legend-floor")),
      charFloor: new LineChart($("chart-char-floor"), $("legend-char-floor")),
      winrate: new LineChart($("chart-winrate"), $("legend-winrate")),
      evalChar: new LineChart($("chart-eval-char"), $("legend-eval-char")),
      loss: new LineChart($("chart-loss"), $("legend-loss")),
      aux5: new LineChart($("chart-aux5"), $("legend-aux5")),
      horizon: new LineChart($("chart-horizon"), $("legend-horizon")),
      kl: new LineChart($("chart-kl"), $("legend-kl")),
      lethal: new LineChart($("chart-lethal"), $("legend-lethal")),
      az7Regime: new LineChart($("chart-az7-regime"), $("legend-az7-regime")),
      az7Teacher: new LineChart($("chart-az7-teacher"), $("legend-az7-teacher")),
      az7Kl: new LineChart($("chart-az7-kl"), $("legend-az7-kl")),
      az7Actor: new LineChart($("chart-az7-actor"), $("legend-az7-actor")),
      az7Critics: new LineChart($("chart-az7-critics"), $("legend-az7-critics")),
      az7Aux: new LineChart($("chart-az7-aux"), $("legend-az7-aux")),
    };

    $("run-select").addEventListener("change", (e) => {
      state.runId = e.target.value;
      render();
    });
    $("smooth-select").addEventListener("change", (e) => {
      state.smooth = parseInt(e.target.value, 10) || 1;
      render();
    });
    $("live-toggle").addEventListener("click", () => {
      state.autoRefresh = !state.autoRefresh;
      resetPolling();
    });
    $("refresh-btn").addEventListener("click", fetchLive);

    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.feedMode = btn.dataset.feed;
        if (state.data && state.runId) renderFeed(state.data.runs[state.runId]);
      });
    });

    window.addEventListener("resize", () => {
      Object.values(state.charts).forEach((c) => c.draw());
    });

    fetchLive();
    resetPolling();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
