// ===== HAKKAN-DOJO :: TWO-LANE BUILD =====
/* BUILD: v2.3 (production, hotfix-TitleNav & remove-export)
   - Modes: "one" / "two"（左右独立判定）
   - Pause/Resume/Retry 完備
   - 記録館: localStorage 保存/表示（保持 30日 / 最大 50件）
   - メトロノーム: リードインから鳴動 / BPM同期
   - 付点系リズム: 拍=1.0 基準
   - 本番: デバッグパネル/紫ピン無効、GAME内デバッグUIはCSSで非表示
   - Hotfix: 記録館/オプション「タイトルへ」確実化、エクスポート削除
*/

(function () {
  // ---------- 0) PRODUCTION FLAGS ----------
  var DEBUG = false; // ← 本番：false
  var METRO_ENABLED = true;

  // Debug helpers (no-op in production)
  var panel = document.createElement("div");
  function pset(t) {
    if (!DEBUG) return;
    if (!panel.parentNode) document.body.appendChild(panel);
    panel.textContent = String(t);
  }
  function padd(t) {
    if (!DEBUG) return;
    if (!panel.parentNode) document.body.appendChild(panel);
    panel.textContent += "\n" + t;
  }
  function makePanel() {
    if (!DEBUG) return;
    var s = panel.style;
    s.position = "fixed";
    s.left = "8px";
    s.top = "8px";
    s.zIndex = 9999;
    s.background = "rgba(0,0,0,.65)";
    s.color = "#fff";
    s.padding = "8px 10px";
    s.borderRadius = "8px";
    s.font =
      "12px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif";
    s.maxWidth = "48vw";
    s.maxHeight = "42vh";
    s.overflow = "auto";
    s.whiteSpace = "pre-wrap";
    pset("BUILD: v2.3 (production)");
  }
  function toggleDebugUI() {
    document.querySelectorAll(".debug-only").forEach((el) => {
      // CSSでdisplay:noneにしているが、ここでも念のため
      el.style.display = DEBUG ? "" : "none";
    });
  }
  window.onerror = function (msg, src, line, col, err) {
    if (DEBUG)
      pset(
        "ERROR: " +
          msg +
          "\n@" +
          src +
          ":" +
          line +
          ":" +
          col +
          (err && err.stack ? "\n" + err.stack : ""),
      );
  };

  // ---------- 1) UTIL / SCENES ----------
  function $(id) {
    return document.getElementById(id);
  }
  var scenes = {};
  var currentMode = "one"; // "one" or "two"

  // ---- SETTINGS (persisted) ----
  var SETTINGS = { metroVol: 0.4 }; // 既定音量
  var SETTINGS_KEY = "dojo_settings_v1";

  function loadSettings() {
    try {
      var s = localStorage.getItem(SETTINGS_KEY);
      if (s) {
        Object.assign(SETTINGS, JSON.parse(s));
      }
    } catch (e) {}
  }
  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS));
    } catch (e) {}
  }

  function setMode(m) {
    currentMode = m === "two" ? "two" : "one";
    document.querySelectorAll(".right-only").forEach((el) => {
      el.style.display = currentMode === "two" ? "flex" : "none";
    });
    var l1 = $("leftLabel");
    if (l1) l1.textContent = currentMode === "two" ? "左リズム" : "リズム";
    var l2 = $("leftLabel_game");
    if (l2) l2.textContent = currentMode === "two" ? "左リズム" : "リズム";

    document.querySelectorAll("[data-mode]").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-mode") === currentMode);
      b.setAttribute(
        "aria-pressed",
        b.classList.contains("active") ? "true" : "false",
      );
    });
    padd("MODE=" + currentMode);
  }

  function go(name) {
    Object.keys(scenes).forEach((k) => scenes[k].classList.add("hidden"));
    if (scenes[name]) scenes[name].classList.remove("hidden");
    padd("SCENE: " + name);

    if (name === "GAME") {
      setTimeout(initGameView, 0);
      attachInput();
    } else {
      detachInput();
      stopMetronome();
      running = false;
      paused = false;
    }

    if (name === "RECORDS") {
      renderRecords();
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    // 設定を読み込み
    loadSettings();
    makePanel();
    toggleDebugUI();
    document
      .querySelectorAll(".scene")
      .forEach((el) => (scenes[el.dataset.scene] = el));

    setupBpmUI();

    setupOptionsUI(); // ← 追加：音量スライダーとメトロノームを接続
    // リズムセレクトを初期化（MENUとGAME側）
    [
      "leftPattern",
      "leftPattern_game",
      "rightPattern",
      "rightPattern_game",
    ].forEach((id) => {
      var sel = $(id);
      if (!sel) return;
      if (!sel.options.length) {
        for (var k in RHYTHMS) {
          var o = document.createElement("option");
          o.value = k;
          o.textContent = RHYTHMS[k].label;
          sel.appendChild(o);
        }
      }
      if (id.indexOf("right") >= 0) sel.value = "eighth";
      else sel.value = "quarter";
    });

    // 難易度
    ["difficulty", "difficulty_game"].forEach((id) => {
      var sel = $(id);
      if (!sel) return;
      if (!sel.options.length) {
        for (var k in DIFFS) {
          var o = document.createElement("option");
          o.value = k;
          o.textContent = DIFFS[k].label;
          sel.appendChild(o);
        }
      }
      sel.value = "shokyu";
    });

    // 時間（MENU側はHTMLで10/30/60の初期値10）
    fillDurationPreset($("duration"));

    // MODEボタン
    document.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () =>
        setMode(btn.getAttribute("data-mode")),
      );
    });
    setMode("one");

    $("toMenu")?.addEventListener("click", () => go("MENU"));
    $("toRecords")?.addEventListener("click", () => {
      renderRecords();
      go("RECORDS");
    });
    $("toOptions")?.addEventListener("click", () => go("OPTIONS"));

    // ▼▼ Hotfix: タイトルへ遷移の堅牢化（直バインド）
    $("recordsToTitle")?.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      go("TITLE");
    });
    $("optionsToTitle")?.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      go("TITLE");
    });

    // ▼ 既存の戻る系（委譲）＋ toTitleSmall クラスを拾う保険も追加
    document.addEventListener("click", function (e) {
      var id = e.target && e.target.id;
      if (id === "backTitle") return go("TITLE");
      if (id === "backMenu" || id === "again" || id === "backFromGame")
        return go("MENU");
      if (e.target.closest && e.target.closest(".toTitleSmall"))
        return go("TITLE");
    });

    // ▼ さらにキャプチャ段階でも拾う保険（被り要素があっても確実に発火）
    document.addEventListener(
      "click",
      function (e) {
        if (
          e.target.closest &&
          (e.target.closest("#recordsToTitle") ||
            e.target.closest("#optionsToTitle"))
        ) {
          e.preventDefault();
          e.stopPropagation();
          go("TITLE");
        }
      },
      true,
    );
    // ▲▲ Hotfix ここまで

    // ゲーム開始
    $("startGame")?.addEventListener("click", () => {
      mirrorMenuToGame();
      go("GAME");
      requestAnimationFrame(() =>
        requestAnimationFrame(() => prepareAndStart()),
      );
    });

    // 一時停止/再開/やり直し
    $("pauseBtn")?.addEventListener("click", doPause);
    $("resumeBtn")?.addEventListener("click", doResume);
    $("retryBtn")?.addEventListener("click", doRetry);

    go("TITLE");
    padd("DOM ready");
  });

  // ---------- 2) BPM UI ----------
  function setupBpmUI() {
    // MENU 側
    var s = $("bpm"),
      v = $("bpmVal");
    if (s && v) {
      v.textContent = s.value;
      s.addEventListener("input", function () {
        v.textContent = s.value;
      });
    }
    // GAME 側（デバッグ用だが本番は非表示）
    var sg = $("bpm_game"),
      vg = $("bpmVal_game");
    if (sg && vg) {
      vg.textContent = sg.value;
      sg.addEventListener("input", function () {
        vg.textContent = sg.value;
        if (!scenes["GAME"]?.classList.contains("hidden")) {
          bpm = Number(sg.value) || bpm;
          beatMs = 60000 / bpm;
          restartMetronome();
          padd("metro bpm updated in-game → " + bpm);
        }
      });
    }
  }
  function restartMetronome() {
    stopMetronome();
    startMetronome();
  }
  // OPTIONS 画面の「クリック音量」をメトロノーム音量に割当
  function setupOptionsUI() {
    var vol = $("volume");
    if (!vol) return;

    // 初期値の反映（保存値 or 既定値）
    var init = typeof SETTINGS.metroVol === "number" ? SETTINGS.metroVol : 0.4;
    vol.value = String(init);

    // スライダー操作で即反映＆保存
    vol.addEventListener("input", function () {
      var v = Number(vol.value);
      SETTINGS.metroVol = isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.4;
      // 既にAudioContextがあるなら即反映
      if (masterGain) {
        masterGain.gain.value = SETTINGS.metroVol;
      }
      saveSettings();
    });
  }

  // ---------- 3) CANVAS ----------
  var notesCv = null,
    nctx = null,
    fxCv = null;
  var judgeYRatio = 0.82,
    noteRadius = 12;
  var lastTapAtL = 0,
    lastTapAtR = 0;

  function ensureCanvas() {
    if (!notesCv) notesCv = $("notesCanvas");
    if (notesCv && !nctx) nctx = notesCv.getContext("2d");
    if (!fxCv) fxCv = $("fxCanvas");
    return !!(notesCv && nctx);
  }
  function resizeCanvas() {
    if (!ensureCanvas()) return;
    var rect = notesCv.getBoundingClientRect();
    var dpr = Math.max(1, window.devicePixelRatio || 1);
    notesCv.width = Math.max(1, Math.round(rect.width * dpr));
    notesCv.height = Math.max(1, Math.round(rect.height * dpr));
    var ctx = notesCv.getContext("2d");
    if (ctx.resetTransform) ctx.resetTransform();
    ctx.scale(dpr, dpr);
    padd(
      "CV: " +
        Math.round(rect.width) +
        "x" +
        Math.round(rect.height) +
        " dpr:" +
        dpr,
    );
  }
  function initGameView() {
    resizeCanvas();
    requestAnimationFrame(() => {
      resizeCanvas();
      requestAnimationFrame(resizeCanvas);
    });
    window.addEventListener("resize", resizeCanvas);
    // 本番では紫ピンを描画しない
    if (DEBUG) drawPing();
  }
  function drawPing() {
    if (!ensureCanvas()) return;
    var rect = notesCv.getBoundingClientRect(),
      w = rect.width,
      h = rect.height;
    nctx.clearRect(0, 0, w, h);
    nctx.fillStyle = "purple";
    nctx.beginPath();
    nctx.arc(w / 2, h * 0.2, 10, 0, Math.PI * 2);
    nctx.fill();
    var judgeY = h * judgeYRatio;
    nctx.strokeStyle = "rgba(199,58,47,.95)";
    nctx.lineWidth = 3;
    nctx.beginPath();
    nctx.moveTo(0, judgeY);
    nctx.lineTo(w, judgeY);
    nctx.stroke();
    padd("ping drawn");
  }

  // ---------- 4) DATA ----------
  // 拍=1.0 基準
  var RHYTHMS = {
    quarter: { label: "四分音符", perBeat: 1 },
    eighth: { label: "八分音符", perBeat: 2 },
    triplet: { label: "三連符", perBeat: 3 },
    sixteenth: { label: "十六分音符", perBeat: 4 },
    quintuplet: { label: "五連符", perBeat: 5 },
    sextuplet: { label: "六連符", perBeat: 6 },
    septuplet: { label: "七連符", perBeat: 7 },
    dotted8_16: { label: "付点八分+十六分", patternInBeat: [0, 0.75] },
    // 例：0拍/0.75拍 と 2拍/2.75拍、四分は1拍位置（必要なら3に変更可）
    dotted8_16_q: {
      label: "付点八分+十六分+四分",
      patternInBar: [0, 0.75, 2, 2.75, 1],
    },
  };

  var DIFFS = {
    shokyu: { label: "初級", win: { perfect: 40, great: 100, good: 180 } },
    chukyu: { label: "中級", win: { perfect: 30, great: 80, good: 150 } },
    jokyu: { label: "上級", win: { perfect: 20, great: 60, good: 120 } },
    shihan: { label: "師範", win: { perfect: 10, great: 30, good: 50 } },
  };

  function fillDurationPreset(sel) {
    if (!sel || sel.options.length) return;
    [10, 30, 60].forEach(function (sec) {
      var o = document.createElement("option");
      o.value = String(sec);
      o.textContent = sec + "秒";
      sel.appendChild(o);
    });
    sel.value = "10";
  }

  function mirrorMenuToGame() {
    var map = [
      ["bpm", "bpm_game"],
      ["leftPattern", "leftPattern_game"],
      ["rightPattern", "rightPattern_game"],
      ["duration", "duration_game"],
      ["difficulty", "difficulty_game"],
    ];
    map.forEach(function (ids) {
      var src = $(ids[0]),
        dst = $(ids[1]);
      if (src && dst) {
        dst.value = src.value;
      }
    });
    var bpg = $("bpm_game"),
      bvl = $("bpmVal_game");
    if (bpg && bvl) bvl.textContent = bpg.value;
    var diffG = $("difficulty_game"),
      dval = $("difficulty_game_val");
    if (diffG && dval) {
      dval.textContent = DIFFS[diffG.value] ? DIFFS[diffG.value].label : "";
    }
  }

  // ---------- 5) PARAMS ----------
  var WINDOW = { perfect: 40, great: 100, good: 180 };
  var bpm = 60,
    beatMs = 60000 / 60;
  var durationMs = 10000;
  var leadInBeats = 4,
    _leadInMs = leadInBeats * beatMs;

  // ---------- 6) STATE ----------
  var running = false,
    paused = false;
  var startTime = 0,
    elapsed = 0;
  var pauseStartedAt = 0,
    totalPausedMs = 0;

  var scheduleL = [],
    scheduleR = [];
  var usedL = [],
    usedR = [];
  var nextIdxL = 0,
    nextIdxR = 0;

  var combo = 0,
    score = 0;
  var comboEl, scoreEl, judgeEl, finalScoreEl, metricsEl;

  var stat = { perfect: 0, great: 0, good: 0, miss: 0, total: 0 };

  function readNumber(el, def) {
    return el ? Number(el.value) : def;
  }
  function readSelectValue(id, def) {
    var el = $(id);
    return el ? el.value : def;
  }

  function applyDifficulty(key) {
    var d = (DIFFS[key] && DIFFS[key].win) || DIFFS.shokyu.win;
    WINDOW = { perfect: d.perfect, great: d.great, good: d.good };
    padd(
      "DIFF: " +
        (DIFFS[key] ? DIFFS[key].label : "初級") +
        " → " +
        JSON.stringify(WINDOW),
    );
  }

  function buildSchedule(bpm, key, playMs, offsetMs) {
    var r = RHYTHMS[key] || RHYTHMS.quarter;
    var times = [],
      beat = 60000 / bpm,
      t = 0;
    if (r.patternInBar) {
      // patternInBar は小節内の拍位置（0..4）を直接指定
      while (t < playMs) {
        for (var i = 0; i < r.patternInBar.length; i++) {
          var when = offsetMs + (t + r.patternInBar[i] * beat);
          if (when - offsetMs < playMs + 1) times.push(when);
        }
        t += 1 * beat; // 1拍ずつ進める（連続小節を網羅）
      }
    } else if (r.perBeat) {
      while (t < playMs) {
        for (var k = 0; k < r.perBeat; k++) {
          var when = offsetMs + (t + k * (beat / r.perBeat));
          if (when - offsetMs < playMs + 1) times.push(when);
        }
        t += beat;
      }
    } else if (r.patternInBeat) {
      while (t < playMs) {
        for (var j = 0; j < r.patternInBeat.length; j++) {
          var when = offsetMs + (t + r.patternInBeat[j] * beat);
          if (when - offsetMs < playMs + 1) times.push(when);
        }
        t += beat;
      }
    }
    return times;
  }

  function prepareAndStart() {
    comboEl = $("combo");
    scoreEl = $("score");
    judgeEl = $("judge");
    finalScoreEl = $("finalScore");
    metricsEl = $("metrics");

    // UI読み取り
    var bpmUI = readNumber($("bpm_game") || $("bpm"), 60);
    bpm = bpmUI > 0 ? bpmUI : 60;

    var durUI = String(readNumber($("duration_game") || $("duration"), 10));
    if (durUI !== "10" && durUI !== "30" && durUI !== "60") durUI = "10";
    durationMs = Number(durUI) * 1000;

    var leftKey =
      readSelectValue("leftPattern_game", null) ||
      readSelectValue("leftPattern", "quarter");
    var rightKey =
      readSelectValue("rightPattern_game", null) ||
      readSelectValue("rightPattern", "quarter");
    var diffKey =
      readSelectValue("difficulty_game", null) ||
      readSelectValue("difficulty", "shokyu");
    applyDifficulty(diffKey);

    beatMs = 60000 / bpm;
    _leadInMs = leadInBeats * beatMs;

    running = true;
    paused = false;
    startTime = performance.now();
    elapsed = 0;
    pauseStartedAt = 0;
    totalPausedMs = 0;

    combo = 0;
    score = 0;
    lastTapAtL = 0;
    lastTapAtR = 0;
    if (comboEl) comboEl.textContent = "0";
    if (scoreEl) scoreEl.textContent = "0";
    if (judgeEl) judgeEl.textContent = "Ready";
    stat = { perfect: 0, great: 0, good: 0, miss: 0, total: 0 };

    // 譜面生成
    if (currentMode === "two") {
      scheduleL = buildSchedule(bpm, leftKey, durationMs, _leadInMs);
      scheduleR = buildSchedule(bpm, rightKey, durationMs, _leadInMs);
    } else {
      scheduleL = buildSchedule(bpm, leftKey, durationMs, _leadInMs);
      scheduleR = [];
    }
    usedL = Array(scheduleL.length).fill(false);
    usedR = Array(scheduleR.length).fill(false);
    stat.total = scheduleL.length + scheduleR.length;

    ensureCanvas();
    resizeCanvas();
    requestAnimationFrame(() => {
      resizeCanvas();
      requestAnimationFrame(resizeCanvas);
    });

    restartMetronome();
    loop();

    // Pause/Resumeボタン表示初期化
    var pb = $("pauseBtn"),
      rb = $("resumeBtn");
    if (pb) pb.classList.remove("hidden");
    if (rb) rb.classList.add("hidden");
  }

  // ---------- 7) 判定 ----------
  function pickNearestFrom(schedule, used, t, tol) {
    var best = -1,
      bestAbs = Infinity;
    for (var i = 0; i < schedule.length; i++) {
      if (used[i]) continue;
      var a = Math.abs(t - schedule[i]);
      if (a <= tol && a < bestAbs) {
        bestAbs = a;
        best = i;
      }
    }
    if (best >= 0) {
      used[best] = true;
      return { found: true, absErr: bestAbs, idx: best };
    }
    return { found: false, absErr: Infinity, idx: -1 };
  }
  function recomputeNextIdx() {
    var i = 0;
    while (i < usedL.length && usedL[i]) i++;
    nextIdxL = i;
    var j = 0;
    while (j < usedR.length && usedR[j]) j++;
    nextIdxR = j;
  }
  function sweepOverdueSide(schedule, used, nowMs) {
    var tol = WINDOW.good,
      miss = 0;
    for (var i = 0; i < schedule.length; i++) {
      if (used[i]) continue;
      if (schedule[i] + tol < nowMs) {
        used[i] = true;
        miss++;
      }
    }
    return miss;
  }
  function sweepOverdue(nowMs) {
    stat.miss += sweepOverdueSide(scheduleL, usedL, nowMs);
    stat.miss += sweepOverdueSide(scheduleR, usedR, nowMs);
  }

  var boundPointer = null,
    boundKey = null;
  function attachInput() {
    if (boundPointer || boundKey) return;

    boundPointer = function (ev) {
      if (!running || paused || scenes["GAME"].classList.contains("hidden"))
        return;
      var t = performance.now() - startTime - totalPausedMs;

      var targetSide = "left";
      if (currentMode === "two" && notesCv) {
        var rect = notesCv.getBoundingClientRect();
        var clientX =
          ev.clientX != null
            ? ev.clientX
            : ev.touches && ev.touches[0]
              ? ev.touches[0].clientX
              : rect.left;
        var x = clientX - rect.left;
        targetSide = x < rect.width / 2 ? "left" : "right";
      }
      handleHit(targetSide, t);
    };
    document.addEventListener("pointerdown", boundPointer, false);

    boundKey = function (e) {
      if (!running || paused || scenes["GAME"].classList.contains("hidden"))
        return;
      var t = performance.now() - startTime - totalPausedMs;
      if (e.key === "f" || e.key === "F" || e.key === "ArrowLeft") {
        handleHit("left", t);
      } else if (e.key === "j" || e.key === "J" || e.key === "ArrowRight") {
        handleHit("right", t);
      } else if (e.key === "p" || e.key === "P") {
        if (paused) doResume();
        else doPause();
      } else if (e.key === "r" || e.key === "R") {
        doRetry();
      }
    };
    document.addEventListener("keydown", boundKey, false);
  }
  function detachInput() {
    if (boundPointer) {
      document.removeEventListener("pointerdown", boundPointer, false);
      boundPointer = null;
    }
    if (boundKey) {
      document.removeEventListener("keydown", boundKey, false);
      boundKey = null;
    }
  }

  function handleHit(side, tms) {
    var res;
    if (side === "right" && currentMode === "two") {
      lastTapAtR = performance.now();
      res = pickNearestFrom(scheduleR, usedR, tms, WINDOW.good);
    } else {
      lastTapAtL = performance.now();
      res = pickNearestFrom(scheduleL, usedL, tms, WINDOW.good);
    }

    if (res.found) {
      applyJudge(res.absErr);
      recomputeNextIdx();
    } else {
      combo = 0;
      if (comboEl) comboEl.textContent = "0";
      if (judgeEl) judgeEl.textContent = "Miss";
    }
  }

  function applyJudge(absErr) {
    var label = "Miss",
      base = 0;
    if (absErr <= WINDOW.perfect) {
      label = "Perfect";
      base = 100;
      stat.perfect++;
    } else if (absErr <= WINDOW.great) {
      label = "Great";
      base = 70;
      stat.great++;
    } else if (absErr <= WINDOW.good) {
      label = "Good";
      base = 40;
      stat.good++;
    }
    if (base > 0) {
      combo++;
      score += base;
      if (judgeEl)
        judgeEl.textContent = label + " (" + absErr.toFixed(0) + "ms)";
      if (comboEl) comboEl.textContent = combo;
      if (scoreEl) scoreEl.textContent = score;
    } else {
      combo = 0;
      if (judgeEl) judgeEl.textContent = "Miss (" + absErr.toFixed(0) + "ms)";
      if (comboEl) comboEl.textContent = "0";
    }
  }

  // ---------- 8) PAUSE/RESUME/RETRY ----------
  function doPause() {
    if (!running || paused) return;
    paused = true;
    pauseStartedAt = performance.now();
    stopMetronome();
    if (judgeEl) judgeEl.textContent = "Paused";
    var pb = $("pauseBtn"),
      rb = $("resumeBtn");
    if (pb) pb.classList.add("hidden");
    if (rb) rb.classList.remove("hidden");
  }
  function doResume() {
    if (!running || !paused) return;
    var now = performance.now();
    totalPausedMs += now - pauseStartedAt;
    paused = false;
    restartMetronome();
    if (judgeEl) judgeEl.textContent = "Ready";
    var pb = $("pauseBtn"),
      rb = $("resumeBtn");
    if (pb) pb.classList.remove("hidden");
    if (rb) rb.classList.add("hidden");
  }
  function doRetry() {
    if (!scenes["GAME"] || scenes["GAME"].classList.contains("hidden")) return;
    stopMetronome();
    running = false;
    paused = false;
    requestAnimationFrame(() => requestAnimationFrame(() => prepareAndStart()));
  }

  // ---------- 9) LOOP ----------
  function loop() {
    if (!running || scenes["GAME"].classList.contains("hidden")) return;
    if (paused) {
      requestAnimationFrame(loop);
      return;
    }

    elapsed = performance.now() - startTime - totalPausedMs;

    sweepOverdue(elapsed);
    recomputeNextIdx();
    drawNotes();

    if (elapsed >= _leadInMs + durationMs) {
      sweepOverdue(elapsed + 99999);
      finish();
      return;
    }
    requestAnimationFrame(loop);
  }
  function finish() {
    running = false;
    stopMetronome();
    if (finalScoreEl) finalScoreEl.textContent = score + " pts";

    // 記録保存
    saveRecord({
      at: new Date().toISOString(),
      mode: currentMode,
      bpm: bpm,
      durationSec: Math.round(durationMs / 1000),
      left: getRhLabel($("leftPattern_game")?.value || $("leftPattern")?.value),
      right:
        currentMode === "two"
          ? getRhLabel(
              $("rightPattern_game")?.value || $("rightPattern")?.value,
            )
          : null,
      difficulty: getDiffLabel(
        ($("difficulty_game") || $("difficulty"))?.value,
      ),
      score: score,
      breakdown: { ...stat },
    });

    if (metricsEl) {
      var t = stat.total || 1;
      var pct = (x) => Math.round((x / t) * 100);
      metricsEl.innerHTML = `<div class="result-breakdown">
          <div>ノーツ総数: <b>${stat.total}</b>（モード: ${currentMode === "two" ? "二刀流" : "一刀流"}）</div>
          <ul>
            <li>Perfect: <b>${stat.perfect}</b>（${pct(stat.perfect)}%）</li>
            <li>Great: <b>${stat.great}</b>（${pct(stat.great)}%）</li>
            <li>Good: <b>${stat.good}</b>（${pct(stat.good)}%）</li>
            <li>Miss: <b>${stat.miss}</b>（${pct(stat.miss)}%）</li>
          </ul>
        </div>`;
    }

    var pb = $("pauseBtn"),
      rb = $("resumeBtn");
    if (pb) pb.classList.remove("hidden");
    if (rb) rb.classList.add("hidden");

    go("RESULT");
  }

  // ---------- 10) DRAW ----------
  function drawNotes() {
    if (!ensureCanvas()) return;
    var rect = notesCv.getBoundingClientRect(),
      w = rect.width,
      h = rect.height;
    nctx.clearRect(0, 0, w, h);

    var judgeY = h * judgeYRatio;
    var beatsToTop = 2.0;
    var ppb = Math.max(10, (judgeY - noteRadius - 4) / beatsToTop);
    var anchor = elapsed;

    var xL = currentMode === "two" ? w * 0.35 : w * 0.5;
    var xR = currentMode === "two" ? w * 0.65 : w * 0.5;

    // 左
    for (var i = 0; i < scheduleL.length; i++) {
      var dt = scheduleL[i] - anchor;
      var y = judgeY - (dt / beatMs) * ppb;
      if (y < -noteRadius || y > h + noteRadius) continue;
      nctx.beginPath();
      nctx.arc(xL, y, noteRadius, 0, Math.PI * 2);
      nctx.fillStyle = usedL[i] ? "rgba(139,90,43,0.35)" : "#8b5a2b";
      nctx.fill();
      nctx.lineWidth = 2;
      nctx.strokeStyle = "#221a0f";
      nctx.stroke();
    }
    // 右
    if (currentMode === "two") {
      for (var j = 0; j < scheduleR.length; j++) {
        var dt2 = scheduleR[j] - anchor;
        var y2 = judgeY - (dt2 / beatMs) * ppb;
        if (y2 < -noteRadius || y2 > h + noteRadius) continue;
        nctx.beginPath();
        nctx.arc(xR, y2, noteRadius, 0, Math.PI * 2);
        nctx.fillStyle = usedR[j] ? "rgba(43,90,139,0.35)" : "#2b5a8b";
        nctx.fill();
        nctx.lineWidth = 2;
        nctx.strokeStyle = "#0f1a22";
        nctx.stroke();
      }
    }

    // 判定ライン
    nctx.strokeStyle = "rgba(199,58,47,.95)";
    nctx.lineWidth = 3;
    nctx.beginPath();
    nctx.moveTo(0, judgeY);
    nctx.lineTo(w, judgeY);
    nctx.stroke();

    // タップフラッシュ
    var now = performance.now();
    var aL = 1 - Math.min(1, (now - lastTapAtL) / 300);
    if (aL > 0) {
      nctx.save();
      nctx.globalAlpha = aL;
      nctx.lineWidth = 4;
      nctx.strokeStyle = "#fff";
      nctx.beginPath();
      nctx.arc(xL, judgeY, 18, 0, Math.PI * 2);
      nctx.stroke();
      nctx.restore();
    }
    if (currentMode === "two") {
      var aR = 1 - Math.min(1, (now - lastTapAtR) / 300);
      if (aR > 0) {
        nctx.save();
        nctx.globalAlpha = aR;
        nctx.lineWidth = 4;
        nctx.strokeStyle = "#fff";
        nctx.beginPath();
        nctx.arc(xR, judgeY, 18, 0, Math.PI * 2);
        nctx.stroke();
        nctx.restore();
      }
    }
  }

  // ---------- 11) METRONOME ----------
  var AC = null,
    masterGain = null,
    metroTimer = null,
    beatCount = 0;
  function initAudio() {
    if (AC) return;
    AC = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = AC.createGain();
    masterGain.gain.value = Math.max(0, Math.min(1, SETTINGS.metroVol));
    masterGain.connect(AC.destination);
  }
  function clickOnce(isDownbeat) {
    var osc = AC.createOscillator();
    var env = AC.createGain();
    var freq = isDownbeat ? 1200 : 900;
    osc.frequency.value = freq;
    env.gain.value = 0;
    var t = AC.currentTime;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1.0, t + 0.001);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(env);
    env.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }
  function startMetronome() {
    if (!METRO_ENABLED) return;
    initAudio();
    if (AC.state === "suspended") {
      AC.resume();
    }
    stopMetronome();
    beatCount = 0;
    var periodMs = beatMs;
    // リードイン開始時からクリック
    clickOnce(true);
    metroTimer = setInterval(function () {
      beatCount = (beatCount + 1) % 4;
      clickOnce(beatCount === 0);
    }, periodMs);
  }
  function stopMetronome() {
    if (metroTimer) {
      clearInterval(metroTimer);
      metroTimer = null;
    }
  }

  // ---------- 12) RECORDS (30日/50件) ----------
  var LS_KEY = "dojo_records_v1";
  var RETENTION_MAX = 50; // 最大件数
  var RETENTION_DAYS = 30; // 最大保持日数

  function getRhLabel(key) {
    return RHYTHMS[key]?.label || "-";
  }
  function getDiffLabel(key) {
    return DIFFS[key]?.label || "-";
  }

  function loadRecords() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      console.warn(e);
      return [];
    }
  }
  function saveRecords(arr) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(arr));
    } catch (e) {
      console.warn(e);
    }
  }
  function pruneByAge(list) {
    if (!RETENTION_DAYS) return list;
    var now = Date.now();
    var cutoff = now - RETENTION_DAYS * 24 * 60 * 60 * 1000;
    return list.filter((r) => {
      var t = Date.parse(r.at);
      return isFinite(t) ? t >= cutoff : true;
    });
  }
  function saveRecord(rec) {
    var list = loadRecords();
    list.unshift(rec);
    list = pruneByAge(list);
    if (list.length > RETENTION_MAX) list.length = RETENTION_MAX;
    saveRecords(list);
  }

  async function showRecordsInfo() {
    var infoBox = $("recordsInfo");
    if (!infoBox) return;
    try {
      if (navigator.storage && navigator.storage.estimate) {
        var est = await navigator.storage.estimate();
        var used = est.usage || 0;
        var quota = est.quota || 0;
        var pct = quota ? Math.round((used / quota) * 100) : 0;
        infoBox.innerHTML = `保存件数: <b>${loadRecords().length}</b>　
          使用量目安: <b>${(used / 1024).toFixed(1)}KB</b>　
          <br><small>古い記録は <b>${RETENTION_DAYS}</b> 日で自動整理・最大 <b>${RETENTION_MAX}</b> 件を保持</small>`;
      } else {
        infoBox.innerHTML = `保存件数: <b>${loadRecords().length}</b>
          <br><small>古い記録は <b>${RETENTION_DAYS}</b> 日で自動整理・最大 <b>${RETENTION_MAX}</b> 件を保持</small>`;
      }
    } catch (e) {
      infoBox.textContent = `保存件数: ${loadRecords().length}`;
    }
  }

  function renderRecords() {
    var box = $("recordsList");
    if (!box) return;
    var list = pruneByAge(loadRecords());
    if (list.length > RETENTION_MAX) list.length = RETENTION_MAX;
    saveRecords(list);

    if (!list.length) {
      box.innerHTML = `<div>記録がありません。プレイしてみましょう。</div>`;
    } else {
      var html = list
        .map(function (r) {
          var when = new Date(r.at);
          var dateStr = when.toLocaleString();
          var modeStr = r.mode === "two" ? "二刀流" : "一刀流";
          var rhStr =
            r.mode === "two" ? `L:${r.left} / R:${r.right || "-"}` : r.left;
          var bd = r.breakdown || {};
          return `
          <div>
            <b>${dateStr}</b><br/>
            モード: ${modeStr} / BPM: ${r.bpm} / 時間: ${r.durationSec}s / 難易度: ${r.difficulty}<br/>
            リズム: ${rhStr}<br/>
            スコア: <b>${r.score}</b><br/>
            内訳: P:${bd.perfect || 0} Gt:${bd.great || 0} Gd:${bd.good || 0} Ms:${bd.miss || 0}（全${bd.total || 0}）
          </div>
        `;
        })
        .join("");
      box.innerHTML = html;
    }
    showRecordsInfo();
  }

  // 記録館ボタン（全削除のみ。※エクスポートは削除）
  document.addEventListener("DOMContentLoaded", function () {
    var clearBtn = $("clearRecords");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (confirm("本当にすべての記録を削除しますか？")) {
          localStorage.removeItem(LS_KEY);
          renderRecords();
        }
      });
    }
    // ※ exportRecords は削除しました
  });
})();
