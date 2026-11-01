// SideBro Dashboard — SVG charts + live polling
(function () {
  var pollSlider = document.getElementById("pollSlider");
  var pollValue = document.getElementById("pollValue");
  var liveInterval = document.getElementById("liveInterval");
  var pollPill = document.getElementById("pollPill");
  var liveToggle = document.getElementById("liveToggle");
  var pollTimer = null;
  var isLive = true;

  function getInterval() {
    return pollSlider ? parseInt(pollSlider.value, 10) : 5;
  }

  if (pollSlider) {
    pollSlider.addEventListener("input", function (e) {
      var v = parseInt(e.target.value, 10);
      if (pollValue) pollValue.textContent = v + " sec";
      if (window.SideBroLive) window.SideBroLive.setInterval(v);
      liveInterval = document.getElementById("liveInterval");
      restartTimer();
    });
  }

  // application.js owns the toggle button; we hook in via SideBroLive.onToggle
  if (window.SideBroLive) {
    window.SideBroLive.onToggle = function (live) {
      isLive = live;
      if (!isLive) {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      } else {
        liveInterval = document.getElementById("liveInterval");
        restartTimer();
      }
    };
  }

  var N = 60;
  var seriesProcessed = new Array(N).fill(0);
  var seriesFailed = new Array(N).fill(0);
  var prevProcessed = null;
  var prevFailed = null;

  // Draws in real pixels so text and lines are never stretched
  function sizeSvg(svg) {
    var W = Math.max(200, Math.round(svg.clientWidth));
    var H = Math.max(120, Math.round(svg.clientHeight));
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    return { W: W, H: H };
  }

  // Flat area chart: thin line over a translucent fill, four edge-aligned x labels
  var PAD_T = 8, PAD_B = 26;

  function drawAreaChart(svg, series, labels) {
    var size = sizeSvg(svg);
    var W = size.W, H = size.H, ch = H - PAD_T - PAD_B;
    var len = series[0].data.length;
    var all = [];
    series.forEach(function (s) { all = all.concat(s.data); });
    var maxY = Math.max(1, Math.max.apply(null, all)) * 1.15;
    var x = function (i) { return (i / Math.max(len - 1, 1)) * W; };
    var y = function (v) { return PAD_T + (1 - v / maxY) * ch; };
    var base = PAD_T + ch;

    var body = "";
    series.forEach(function (s) {
      var line = "";
      s.data.forEach(function (v, i) { line += (i === 0 ? "M" : "L") + x(i).toFixed(1) + "," + y(v).toFixed(1) + " "; });
      var area = line + "L" + W + "," + base + " L0," + base + " Z";
      body += "<path d=\"" + area + "\" fill=\"" + s.color + "\" fill-opacity=\"0.16\"/>";
      body += "<path d=\"" + line + "\" stroke=\"" + s.color + "\" stroke-width=\"1.5\" fill=\"none\" stroke-linejoin=\"round\"/>";
    });

    var text = "";
    labels.forEach(function (l, j) {
      var anchor = j === 0 ? "start" : (j === labels.length - 1 ? "end" : "middle");
      var xx = (j / (labels.length - 1)) * W;
      text += "<text x=\"" + xx + "\" y=\"" + (H - 6) + "\" font-size=\"10\" fill=\"#4f567c\" text-anchor=\"" + anchor + "\" font-family=\"Geist Mono\">" + l + "</text>";
    });

    svg.innerHTML = body + text;
  }

  function clock(d) {
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map(function (n) { return n < 10 ? "0" + n : n; }).join(":");
  }

  // ---- live chart ----
  function renderLiveChart() {
    var svg = document.getElementById("liveChart");
    if (!svg) return;
    var interval = getInterval();
    var totalSec = (N - 1) * interval;
    var chartWindow = document.getElementById("chartWindow");
    if (chartWindow) chartWindow.textContent = totalSec >= 60 ? Math.round(totalSec / 60) + " min" : totalSec + "s";

    var now = Date.now();
    var labels = [0, 1, 2, 3].map(function (j) { return clock(new Date(now - ((3 - j) / 3) * totalSec * 1000)); });
    drawAreaChart(svg, [
      { data: seriesFailed, color: "#f2708a" },
      { data: seriesProcessed, color: "#7c6cf6" }
    ], labels);

    var tip = document.getElementById("chartTip");
    svg.onmousemove = function (e) {
      var rect = svg.getBoundingClientRect();
      var idx = Math.max(0, Math.min(N - 1, Math.round(((e.clientX - rect.left) / rect.width) * (N - 1))));
      document.getElementById("tipProc").textContent = seriesProcessed[idx].toFixed(1);
      document.getElementById("tipFail").textContent = seriesFailed[idx].toFixed(1);
      var ageSec = (N - 1 - idx) * getInterval();
      document.getElementById("tipTime").textContent = ageSec === 0 ? "now" : ageSec + "s ago";
      tip.style.display = "block";
      var cursorX = e.clientX - rect.left;
      var tipW = tip.offsetWidth;
      var tipX = cursorX + tipW + 24 > rect.width ? cursorX - tipW - 12 : cursorX + 12;
      tip.style.left = tipX + "px";
      tip.style.top = (e.clientY - rect.top + 12) + "px";
    };
    svg.onmouseleave = function () { tip.style.display = "none"; };
  }

  // ---- history chart ----
  var currentRange = "month";

  function renderHistoryChart() {
    var svg = document.getElementById("historyChart");
    if (!svg) return;
    var histData = window.HISTORY_DATA;
    if (!histData) return;

    var total = histData.processed.length;
    var sliceLen = total;
    if (currentRange === "week") sliceLen = Math.min(7, total);
    else if (currentRange === "month") sliceLen = Math.min(30, total);
    else if (currentRange === "3m") sliceLen = Math.min(90, total);
    else if (currentRange === "6m") sliceLen = Math.min(180, total);

    var points = histData.processed.slice(0, sliceLen);
    var failed = histData.failed.slice(0, sliceLen);
    var labels = histData.labels.slice(0, sliceLen);
    if (points.length === 0) return;

    var last = labels.length - 1;
    var picked = [0, 1, 2, 3].map(function (j) { return labels[Math.round((j / 3) * last)]; });
    drawAreaChart(svg, [
      { data: failed, color: "#f2708a" },
      { data: points, color: "#7c6cf6" }
    ], picked);
  }

  // ---- live polling via fetch ----
  function fetchStats() {
    if (!isLive) return;
    var root = window.SIDE_BRO_ROOT || "/";
    fetch(root + "stats")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var proc = data.processed || 0;
        var fail = data.failed || 0;
        var deltaProc = prevProcessed === null ? 0 : Math.max(0, proc - prevProcessed);
        var deltaFail = prevFailed === null ? 0 : Math.max(0, fail - prevFailed);
        prevProcessed = proc;
        prevFailed = fail;
        seriesProcessed.shift(); seriesProcessed.push(deltaProc);
        seriesFailed.shift(); seriesFailed.push(deltaFail);
        renderLiveChart();
      })
      .catch(function () {
        renderLiveChart();
      });
  }

  function restartTimer() {
    if (pollTimer) clearInterval(pollTimer);
    if (!isLive) return;
    pollTimer = setInterval(fetchStats, getInterval() * 1000);
  }

  // ---- history tabs ----
  document.querySelectorAll("#historyTabs .chip").forEach(function (c) {
    c.addEventListener("click", function () {
      document.querySelectorAll("#historyTabs .chip").forEach(function (x) { x.classList.remove("active"); });
      c.classList.add("active");
      currentRange = c.dataset.range;
      renderHistoryChart();
    });
  });

  // ---- init ----
  var chartTime = document.getElementById("chartTime");
  if (chartTime) chartTime.textContent = new Date().toUTCString().replace(" GMT", "") + " UTC";

  renderLiveChart();
  renderHistoryChart();
  restartTimer();

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { renderLiveChart(); renderHistoryChart(); }, 100);
  });
})();
