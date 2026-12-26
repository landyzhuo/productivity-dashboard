(() => {
"use strict";
const SEED = window.SEED;
const KEY = "dash.v1";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);

// ── time (supports ?now=2027-02-24T10:00 for previewing) ──
const override = new URLSearchParams(location.search).get("now");
const offset = override && !isNaN(new Date(override)) ? new Date(override) - Date.now() : 0;
const now = () => new Date(Date.now() + offset);
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const dayDiff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5); // b - a in days
const todayStr = () => ymd(now());
const mins = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const dow = (d) => (d.getDay() + 6) % 7; // Mon = 0
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DOW_ZH = ["一", "二", "三", "四", "五", "六", "日"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (s) => { const d = parse(s); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };
const fmtLong = (s) => { const d = parse(s); return `${DOW[dow(d)]} · ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
const rel = (n) => n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? `in ${n}d` : `${-n}d ago`;
const KIND_NAME = { class: "课", build: "Build", hw: "作业", meal: "吃饭", shower: "洗澡", track: "Track", free: "自由/社交", sleep: "睡眠", meet: "会/课外", buffer: "缓冲" };

// ── state ──
function fresh() {
  return { todos: [], tasks: [], prep: [], notes: "", studyDone: {}, events: [], seen: [], theme: "auto" };
}
function load() {
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
  s = Object.assign(fresh(), s || {});
  // Merge any seed items not seen before (so editing data.js adds new things without wiping yours)
  const seen = new Set(s.seen);
  for (const t of SEED.todos) if (!seen.has(t.id)) { s.todos.push({ ...t, done: false }); seen.add(t.id); }
  for (const p of SEED.prep) if (!seen.has(p.id)) {
    s.prep.push({ id: p.id, title: p.title, due: p.due, items: p.items.map((text) => ({ id: uid(), text, done: false })) });
    seen.add(p.id);
  }
  // Drop seed items that were taken out of the plan (SEED.retired)
  const retired = new Set(SEED.retired || []);
  s.todos = s.todos.filter((t) => !retired.has(t.id));
  s.prep = s.prep.filter((p) => !retired.has(p.id));
  s.seen = [...seen];
  return s;
}
let state = load();
let saveTimer;
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(state)), 150); };
const commit = (...renders) => { save(); renders.forEach((r) => r()); };

// ── theme ──
function applyTheme() {
  const t = state.theme;
  if (t === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", t);
  $("#themeLabel").textContent = t[0].toUpperCase() + t.slice(1);
}
$("#themeBtn").onclick = () => {
  state.theme = { auto: "light", light: "dark", dark: "auto" }[state.theme] || "auto";
  commit(applyTheme);
};

// ── schedule helpers ──
// Which template applies on a date: "term" (class days), "break", or "exam"
const SEM = SEED.semester;
function modeFor(day) {
  if (!SEM) return { mode: "term", label: "Class day" };
  if (SEM.exams && day >= SEM.exams.from && day <= SEM.exams.to) return { mode: "exam", label: "Exam week" };
  if (day < SEM.classesStart) return { mode: "break", label: "Winter break", until: SEM.classesStart, untilLabel: "classes start" };
  if (day > SEM.classesEnd) return { mode: "break", label: "Classes over" };
  for (const b of SEM.breaks || []) if (day >= b.from && day <= b.to) return { mode: "break", label: b.name, until: addDays(b.to, 1), untilLabel: "classes resume" };
  return { mode: "term", label: "Class day" };
}
const MODE_NAME = { term: "Class days", break: "Break days", exam: "Exam week" };
function templateFor(mode, wd) {
  if (mode === "break") return SEED.breakDay || [];
  if (mode === "exam") return SEED.examDay || [];
  return SEED.week[wd];
}
function slotsFor(date) {
  return templateFor(modeFor(ymd(date)).mode, dow(date)).map(([s, e, t, k]) => ({ s, e, t, k, sm: mins(s), em: mins(e) }));
}
function nowSlot() {
  const d = now(), m = d.getHours() * 60 + d.getMinutes();
  const slots = slotsFor(d);
  const cur = slots.find((x) => m >= x.sm && m < x.em);
  let next = slots.find((x) => x.sm > m);
  if (!next) { const t = new Date(d); t.setDate(t.getDate() + 1); const f = slotsFor(t)[0]; next = f ? { ...f, tomorrow: true } : null; }
  return { cur, next, m };
}

// ── header ──
function renderHeader() {
  const d = now(), h = d.getHours();
  const g = h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  $("#term").textContent = SEED.term;
  $("#greeting").innerHTML = `${g}, <span>${esc(SEED.owner)}</span>`;
  $("#dateLine").textContent = `${fmtLong(ymd(d))} · 周${DOW_ZH[dow(d)]}`;
  $("#clock").textContent = `${pad(h)}:${pad(d.getMinutes())}`;
  const md = modeFor(ymd(d));
  $("#termStatus").textContent = md.until ? `${md.label} · ${md.untilLabel} in ${dayDiff(ymd(d), md.until)}d` : md.label;
}

// ── now card ──
function renderNow() {
  let { cur, next, m } = nowSlot();
  const el = $("#nowCard");
  let html, kind;
  const ts = sessionsOn(todayStr()).find((x) => m >= x.s && m < x.e && !x.done);
  const tn = sessionsOn(todayStr()).find((x) => x.s > m && !x.done);
  if (tn && (!next || next.tomorrow || tn.s <= next.sm)) next = { t: "◆ " + tn.task.title, s: hhmm(tn.s) };
  if (ts) {
    kind = "task";
    const pct = ((m - ts.s) / (ts.e - ts.s)) * 100, left = ts.e - m;
    html = `<div><div class="label">Now · Task${cur ? " · in " + esc(cur.t.split(" — ")[0]) : ""}</div>
      <div class="what">◆ ${esc(ts.task.title)}</div>
      <div class="when"><time>${hhmm(ts.s)}–${hhmm(ts.e)}</time> · ${left >= 60 ? Math.floor(left / 60) + "h " : ""}${left % 60}m left</div></div>
      <div><div class="bar"><i style="width:${pct}%"></i></div>`;
  } else if (cur) {
    kind = cur.k;
    const pct = Math.min(100, ((m - cur.sm) / (cur.em - cur.sm)) * 100);
    const left = cur.em - m;
    html = `<div><div class="label">Now · ${esc(KIND_NAME[cur.k] || cur.k)}</div>
      <div class="what">${esc(cur.t)}</div>
      <div class="when"><time>${cur.s}–${cur.e}</time> · ${left >= 60 ? Math.floor(left / 60) + "h " : ""}${left % 60}m left</div></div>
      <div><div class="bar"><i style="width:${pct}%"></i></div>`;
  } else if (!slotsFor(now()).length) {
    const md = modeFor(todayStr());
    kind = "gap";
    html = `<div><div class="label">Now · ${esc(md.label)}</div><div class="what">No timetable today</div>
      <div class="when">${md.until ? `${esc(md.untilLabel)} ${fmt(md.until)} · in ${dayDiff(todayStr(), md.until)}d` : "Your time is your own."}</div></div><div>`;
  } else {
    kind = "gap";
    html = `<div><div class="label">Now · open time</div><div class="what">Nothing scheduled</div>
      <div class="when">Unplanned gap — your call.</div></div><div>`;
  }
  html += next ? `<div class="next">Next: <b>${esc(next.t)}</b> at <time>${next.s}</time>${next.tomorrow ? " (tomorrow)" : ""}</div></div>` : `<div class="next">Add a task below to plan your day.</div></div>`;
  el.className = `card now k-${kind}`;
  el.innerHTML = html;
}

// ── events ──
function allEvents() {
  return [...SEED.events, ...state.events.map((e) => ({ ...e, custom: true }))];
}
function renderCountdowns() {
  const t = todayStr();
  const up = allEvents()
    .filter((e) => e.kind !== "study" && (e.kind !== "school" || ["g-start", "g-last", "g-exam"].includes(e.id)) && (e.end || e.date) >= t)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);
  $("#countdowns").innerHTML = up.map((e) => {
    const n = dayDiff(t, e.date);
    const ongoing = n < 0;
    return `<div class="cd k-${e.kind}" title="${esc(e.note || "")}">
      <div class="n">${ongoing ? "Now" : n === 0 ? "Today" : `${n}<small>day${n === 1 ? "" : "s"}</small>`}</div>
      <div class="t">${esc(e.title)}</div>
      <div class="d">${fmt(e.date)}${e.end ? " – " + fmt(e.end) : ""}${e.time ? " · " + esc(e.time) : ""}</div></div>`;
  }).join("") || `<div class="card empty">No upcoming deadlines 🎉</div>`;

  // Up next list: events + study milestones + todos with due date in the next 21 days
  const horizon = 21;
  const items = [];
  for (const e of allEvents()) {
    const n = dayDiff(t, e.date);
    if (n >= 0 && n <= horizon) items.push({ n, kind: e.kind, title: e.title, when: e.time || "" });
  }
  for (const s of SEED.study) if (s.start) {
    const a = dayDiff(t, s.start), b = s.end ? dayDiff(t, s.end) : -1;
    if (a >= 0 && a <= horizon) items.push({ n: a, kind: "study", title: "▶ " + s.name });
    if (b >= 0 && b <= horizon && !state.studyDone[s.id]) items.push({ n: b, kind: "study", title: "■ " + s.name + " ends" });
  }
  for (const td of state.todos) if (td.due && !td.done) {
    const n = dayDiff(t, td.due);
    if (n <= horizon) items.push({ n, kind: "todo", title: "☐ " + td.text });
  }
  for (const tk of state.tasks) if (!tk.done) {
    const n = dayDiff(t, tk.due);
    if (n <= horizon) items.push({ n, kind: "task", title: "◆ " + tk.title + " due" });
  }
  items.sort((a, b) => a.n - b.n);
  $("#upnext").innerHTML = items.slice(0, 10).map((i) => `<li class="k-${i.kind}"><span class="dot"></span>
    <span class="ttl">${esc(i.title)}</span><span class="when">${i.n < 0 ? `<b style="color:var(--red)">${rel(i.n)}</b>` : rel(i.n)}</span></li>`).join("")
    || `<li class="empty">Clear for the next 3 weeks.</li>`;
}

// ── today timeline ──
function slotHTML(x, m, isToday) {
  const cls = isToday ? (m >= x.em ? "past" : m >= x.sm ? "cur" : "") : "";
  return `<li class="slot k-${x.k} ${cls}"><time>${x.s}–${x.e === "24:00" ? "00:00" : x.e}</time><span>${esc(x.t)}</span></li>`;
}
function renderToday() {
  const d = now(), m = d.getHours() * 60 + d.getMinutes();
  const md = modeFor(ymd(d));
  $("#todayLabel").textContent = md.mode === "term" ? `周${DOW_ZH[dow(d)]} · class day` : md.label;
  const rows = slotsFor(d).map((x) => ({ ...x, html: slotHTML(x, m, true), o: 0 }));
  for (const x of sessionsOn(ymd(d))) {
    const cls = m >= x.e ? "past" : m >= x.s ? "cur" : "";
    rows.push({ sm: x.s, o: 1, html: `<li class="slot task-s k-task ${cls} ${x.done ? "done" : ""}"><time>${hhmm(x.s)}–${hhmm(x.e)}</time><span>◆ ${esc(x.task.title)}</span></li>` });
  }
  rows.sort((a, b) => a.sm - b.sm || a.o - b.o);
  $("#todayList").innerHTML = (rows.some((r) => !r.o) ? "" : `<li class="empty">No timetable — ${esc(md.label)}.${md.until ? `<br>${esc(md.untilLabel)} ${fmt(md.until)} (in ${dayDiff(ymd(d), md.until)}d).` : ""}</li>`) + rows.map((r) => r.html).join("");
  const cur = $("#todayList .cur:not(.task-s)") || $("#todayList .cur");
  if (cur && !renderToday.scrolled) { cur.parentElement.scrollTop = cur.offsetTop - cur.parentElement.offsetTop - 60; renderToday.scrolled = true; }
}

// ── todos ──
let todoFilter = "active", tagFilter = null;
const PRI = { high: 0, med: 1, low: 2 };
function renderTodos() {
  const t = todayStr();
  let list = state.todos.filter((x) => todoFilter === "all" || (todoFilter === "done" ? x.done : !x.done));
  if (tagFilter) list = list.filter((x) => x.tag === tagFilter);
  list.sort((a, b) => (a.done - b.done) || ((a.due || "9999") .localeCompare(b.due || "9999")) || (PRI[a.pri] - PRI[b.pri]));
  $("#todoList").innerHTML = list.map((x) => {
    let due = "";
    if (x.due) {
      const n = dayDiff(t, x.due);
      due = `<time class="${!x.done && n < 0 ? "overdue" : !x.done && n <= 3 ? "soon" : ""}">${fmt(x.due)} · ${rel(n)}</time>`;
    }
    return `<li data-id="${x.id}" class="${x.done ? "done" : ""}">
      <input type="checkbox" ${x.done ? "checked" : ""} aria-label="done">
      <span class="pri ${x.pri || "med"}" title="${x.pri} priority"></span>
      <div class="body"><div class="txt" title="Double-click to edit">${esc(x.text)}</div>
      <div class="meta">${due}${x.tag ? `<span class="tag">#${esc(x.tag)}</span>` : ""}</div></div>
      <button class="x" title="Delete">×</button></li>`;
  }).join("") || `<li class="empty">${tagFilter ? `Nothing tagged #${esc(tagFilter)}. <button class="link" id="clearTag">clear filter</button>` : todoFilter === "done" ? "Nothing done yet." : "All clear ✨"}</li>`;
  const open = state.todos.filter((x) => !x.done).length;
  $("#todoCount").innerHTML = `${open} open · ${state.todos.length - open} done${tagFilter ? ` · filtered #${esc(tagFilter)} <button class="link" id="clearTag2">×</button>` : ""}`;
  $("#tagList").innerHTML = [...new Set(state.todos.map((x) => x.tag).filter(Boolean))].map((g) => `<option value="${esc(g)}">`).join("");
}
$("#todoForm").onsubmit = (e) => {
  e.preventDefault();
  const text = $("#todoText").value.trim();
  if (!text) return;
  state.todos.push({ id: uid(), text, due: $("#todoDue").value || "", pri: $("#todoPri").value, tag: $("#todoTag").value.trim(), done: false });
  $("#todoText").value = ""; $("#todoDue").value = ""; $("#todoTag").value = "";
  commit(renderTodos, renderCountdowns, renderCal);
};
$("#todoFilter").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  todoFilter = b.dataset.f;
  $("#todoFilter").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  renderTodos();
};
$("#todos").addEventListener("click", (e) => {
  if (e.target.id === "clearTag" || e.target.id === "clearTag2") { tagFilter = null; return renderTodos(); }
  const li = e.target.closest("li[data-id]"); if (!li) return;
  const item = state.todos.find((x) => x.id === li.dataset.id);
  if (e.target.matches("input[type=checkbox]")) { item.done = e.target.checked; item.doneAt = item.done ? todayStr() : undefined; commit(renderTodos, renderCountdowns, renderCal); }
  else if (e.target.matches(".x")) { state.todos = state.todos.filter((x) => x !== item); commit(renderTodos, renderCountdowns, renderCal); }
  else if (e.target.matches(".tag")) { tagFilter = item.tag; renderTodos(); }
});
$("#todoList").addEventListener("dblclick", (e) => {
  const txt = e.target.closest(".txt"); if (!txt) return;
  const item = state.todos.find((x) => x.id === txt.closest("li").dataset.id);
  const inp = document.createElement("input");
  inp.className = "edit-in"; inp.value = item.text;
  txt.replaceWith(inp); inp.focus(); inp.select();
  const done = (ok) => { if (ok && inp.value.trim()) item.text = inp.value.trim(); commit(renderTodos, renderCountdowns); };
  inp.onkeydown = (k) => { if (k.key === "Enter") done(true); if (k.key === "Escape") done(false); };
  inp.onblur = () => done(true);
});
$("#clearDone").onclick = () => {
  const n = state.todos.filter((x) => x.done).length;
  if (n && confirm(`Remove ${n} completed todo${n > 1 ? "s" : ""}?`)) { state.todos = state.todos.filter((x) => !x.done); commit(renderTodos); }
};

// ── notes ──
$("#notes").value = state.notes;
$("#notes").oninput = (e) => { state.notes = e.target.value; save(); $("#notesSaved").textContent = "saved"; clearTimeout(renderNotes.t); renderNotes.t = setTimeout(() => ($("#notesSaved").textContent = ""), 1200); };
function renderNotes() {}

// ── prep checklists ──
function renderPrep() {
  const t = todayStr();
  const list = [...state.prep].sort((a, b) => {
    const ca = a.items.length && a.items.every((i) => i.done), cb = b.items.length && b.items.every((i) => i.done);
    return (ca - cb) || (a.due || "9999").localeCompare(b.due || "9999");
  });
  $("#prepGrid").innerHTML = list.map((p) => {
    const done = p.items.filter((i) => i.done).length, total = p.items.length;
    const n = p.due ? dayDiff(t, p.due) : null;
    const complete = total && done === total;
    return `<div class="card prep-card ${complete ? "complete" : ""}" data-id="${p.id}">
      <div class="ph"><h3>${esc(p.title)}</h3><button class="x top-x" data-act="del-list" title="Delete checklist">×</button></div>
      ${p.due ? `<div class="due ${!complete && n < 0 ? "overdue" : !complete && n <= 7 ? "soon" : ""}">${fmt(p.due)} · ${rel(n)}</div>` : ""}
      <div class="bar"><i style="width:${total ? (done / total) * 100 : 0}%;background:${complete ? "var(--green)" : "var(--teal)"}"></i></div>
      <div class="muted small">${done}/${total} ready</div>
      <ul class="checklist">${p.items.map((i) => `<li data-item="${i.id}" class="${i.done ? "done" : ""}">
        <input type="checkbox" ${i.done ? "checked" : ""}><span>${esc(i.text)}</span><button class="x" data-act="del-item" title="Remove">×</button></li>`).join("")}</ul>
      <form><input placeholder="+ add item" required></form></div>`;
  }).join("");
}
$("#prepGrid").addEventListener("click", (e) => {
  const card = e.target.closest(".prep-card"); if (!card) return;
  const p = state.prep.find((x) => x.id === card.dataset.id);
  const li = e.target.closest("li[data-item]");
  if (e.target.dataset.act === "del-list") {
    if (confirm(`Delete checklist "${p.title}"?`)) { state.prep = state.prep.filter((x) => x !== p); commit(renderPrep); }
  } else if (li) {
    const it = p.items.find((i) => i.id === li.dataset.item);
    if (e.target.dataset.act === "del-item") p.items = p.items.filter((i) => i !== it);
    else if (e.target.matches("input[type=checkbox]")) it.done = e.target.checked;
    else return;
    commit(renderPrep);
  }
});
$("#prepGrid").addEventListener("submit", (e) => {
  e.preventDefault();
  const card = e.target.closest(".prep-card");
  const p = state.prep.find((x) => x.id === card.dataset.id);
  const v = e.target.querySelector("input").value.trim();
  if (!v) return;
  p.items.push({ id: uid(), text: v, done: false });
  commit(renderPrep);
  $(`.prep-card[data-id="${p.id}"] form input`).focus();
});
$("#addPrepBtn").onclick = () => { $("#prepForm").classList.toggle("hidden"); $("#prepTitle").focus(); };
$("#prepForm").onsubmit = (e) => {
  e.preventDefault();
  state.prep.push({ id: uid(), title: $("#prepTitle").value.trim(), due: $("#prepDue").value, items: [] });
  $("#prepTitle").value = ""; $("#prepDue").value = ""; $("#prepForm").classList.add("hidden");
  commit(renderPrep);
};

// ── study gantt ──
function renderStudy() {
  const t = todayStr();
  const dated = SEED.study.filter((s) => s.start);
  const s0 = dated.reduce((a, s) => (s.start < a ? s.start : a), "9999");
  const s1 = dated.reduce((a, s) => ((s.end || s.start) > a ? (s.end || s.start) : a), "0000");
  const span = dayDiff(s0, s1) + 1;
  const pos = (d) => (dayDiff(s0, d) / span) * 100;
  // month ticks
  let ticks = "";
  const d = parse(s0); d.setDate(1);
  while (ymd(d) <= s1) {
    const k = ymd(d);
    if (k >= s0) ticks += `<span style="left:${pos(k)}%">${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}</span>`;
    else {
      // Partial first month: if it is too short to fit its label, end the label just before the next month's
      const next = ymd(new Date(d.getFullYear(), d.getMonth() + 1, 1));
      const at = next <= s1 && pos(next) < 12 ? `right:calc(${100 - pos(next)}% + 8px)` : "left:0";
      ticks += `<span style="${at}">${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}</span>`;
    }
    d.setMonth(d.getMonth() + 1);
  }
  let active = 0, doneN = 0, late = 0;
  const link = (u) => u ? ` <a class="g-link" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="Open course">↗</a>` : "";
  const subs = (s) => (s.items || s.note) ? `<div class="g-sub">
      ${s.note ? `<div class="g-note">${esc(s.note)}</div>` : ""}
      ${s.items ? `<ol>${s.items.map((it) => `<li><b>${esc(it.name)}</b>${it.dur ? ` <small>${esc(it.dur)}</small>` : ""}${it.note ? ` <span class="muted">— ${esc(it.note)}</span>` : ""}${link(it.url)}</li>`).join("")}</ol>` : ""}
    </div>` : "";
  const row = (s) => {
    const isDone = !!state.studyDone[s.id];
    if (!s.start) {
      if (isDone) doneN++;
      return `<div class="g-row ${isDone ? "done" : ""}" data-id="${s.id}" title="${esc(s.name)} · ${esc(s.dur)} · start date TBD">
      <label class="g-label"><input type="checkbox" ${isDone ? "checked" : ""}><span class="nm">${esc(s.name)}<small>${esc(s.dur)}</small></span>${isDone ? `<span class="g-status st-done">done</span>` : `<span class="g-status st-up">TBD</span>`}${link(s.url)}</label>
      <div class="g-track g-tbd">start date TBD</div></div>${subs(s)}`;
    }
    const a = dayDiff(s.start, t);
    if (!s.end) { // open-ended: bar runs to the chart edge
      let st;
      if (isDone) { st = `<span class="g-status st-done">done</span>`; doneN++; }
      else if (t >= s.start) { st = `<span class="g-status st-active">week ${Math.floor(a / 7) + 1}</span>`; active++; }
      else st = `<span class="g-status st-up">${rel(-a)}</span>`;
      return `<div class="g-row ${isDone ? "done" : ""}" data-id="${s.id}" title="${esc(s.name)} · ${esc(s.dur)} · from ${fmt(s.start)} · end TBD">
      <label class="g-label"><input type="checkbox" ${isDone ? "checked" : ""}><span class="nm">${esc(s.name)}<small>${esc(s.dur)}</small></span>${st}${link(s.url)}</label>
      <div class="g-track"><div class="g-bar g-open" style="left:${pos(s.start)}%;right:0"><i style="width:${isDone ? 100 : 0}%"></i><span>from ${fmt(s.start)} · end TBD</span></div></div></div>${subs(s)}`;
    }
    const len = dayDiff(s.start, s.end) + 1;
    let st, cls = "";
    if (isDone) { st = `<span class="g-status st-done">done</span>`; cls = "done"; doneN++; }
    else if (t > s.end) { st = `<span class="g-status st-late">overdue</span>`; cls = "late"; late++; }
    else if (t >= s.start) { st = `<span class="g-status st-active">day ${a + 1}/${len}</span>`; active++; }
    else st = `<span class="g-status st-up">${rel(-a)}</span>`;
    const elapsed = isDone ? 100 : Math.max(0, Math.min(100, ((a + 1) / len) * 100));
    return `<div class="g-row ${cls}" data-id="${s.id}" title="${esc(s.name)} · ${esc(s.dur)} · ${fmt(s.start)} – ${fmt(s.end)}">
      <label class="g-label"><input type="checkbox" ${isDone ? "checked" : ""}><span class="nm">${esc(s.name)}<small>${esc(s.dur)}</small></span>${st}${link(s.url)}</label>
      <div class="g-track"><div class="g-bar" style="left:${pos(s.start)}%;width:${Math.max(1.2, (len / span) * 100)}%"><i style="width:${elapsed}%"></i></div></div></div>${subs(s)}`;
  };
  const lines = [...new Set(SEED.study.map((s) => s.line))];
  const showToday = t >= s0 && t <= s1;
  $("#gantt").innerHTML = `<div class="g-inner">
    <div class="g-head"><span></span><div class="g-months">${ticks}</div></div>
    ${lines.map((l) => `<div class="g-group">${esc(l)}</div>${SEED.study.filter((s) => s.line === l).map(row).join("")}`).join("")}
    ${showToday ? `<div class="g-today" style="left:calc(330px + (100% - 364px) * ${pos(t) / 100})"></div>` : ""}
  </div>`;
  $("#studySummary").textContent = `${active} active · ${doneN}/${SEED.study.length} done${late ? ` · ${late} overdue` : ""}`;
}
$("#gantt").addEventListener("change", (e) => {
  const row = e.target.closest(".g-row"); if (!row) return;
  if (e.target.type !== "checkbox") return;
  if (e.target.checked) state.studyDone[row.dataset.id] = todayStr(); else delete state.studyDone[row.dataset.id];
  commit(renderStudy, renderCountdowns, renderCal);
});

// ── task scheduler ──
const CAT_KINDS = { build: ["build"], hw: ["hw"], any: ["build", "hw", "buffer", "gap"] };
const CAT_NAME = { build: "Build 块", hw: "作业块", any: "任意可用时间" };
const GAP_FROM = mins("07:00"), GAP_TO = mins("21:00"), MIN_SESSION = 20;
const hhmm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const nowMin = () => { const d = now(); return d.getHours() * 60 + d.getMinutes(); };
const taskDoneMins = (t) => t.sessions.filter((x) => x.done).reduce((a, x) => a + x.e - x.s, 0);
const isMissed = (x) => !x.done && (x.date < todayStr() || (x.date === todayStr() && x.e <= nowMin()));

// Usable windows for a category on a date: template blocks of the right kind (+ open gaps for "any")
function windowsFor(day, cat) {
  const slots = slotsFor(parse(day));
  if (!slots.length) return [[mins("08:00"), GAP_TO]]; // no timetable: the whole day is open
  const kinds = CAT_KINDS[cat];
  const out = slots.filter((x) => kinds.includes(x.k)).map((x) => [x.sm, x.em]);
  if (kinds.includes("gap")) {
    const busy = slots.map((x) => [x.sm, x.em]).sort((a, b) => a[0] - b[0]);
    let cur = GAP_FROM;
    for (const [s, e] of busy) {
      if (s > cur) out.push([cur, Math.min(s, GAP_TO)]);
      cur = Math.max(cur, e);
      if (cur >= GAP_TO) break;
    }
    if (cur < GAP_TO) out.push([cur, GAP_TO]);
  }
  return out.filter(([s, e]) => e - s >= MIN_SESSION).sort((a, b) => a[0] - b[0]);
}
// Subtract occupied intervals from windows
function freeWindows(day, cat, ignoreTask) {
  let wins = windowsFor(day, cat);
  if (day === todayStr()) { const n = Math.ceil((nowMin() + 1) / 5) * 5; wins = wins.map(([s, e]) => [Math.max(s, n), e]); }
  const occ = [];
  for (const t of state.tasks) if (t !== ignoreTask) for (const x of t.sessions) if (x.date === day && !isMissed(x)) occ.push([x.s, x.e]);
  for (const x of ignoreTask ? ignoreTask.sessions : []) if (x.date === day && !isMissed(x)) occ.push([x.s, x.e]);
  for (const [os, oe] of occ) {
    wins = wins.flatMap(([s, e]) => (oe <= s || os >= e) ? [[s, e]] : [[s, os], [oe, e]].filter(([a, b]) => b - a > 0));
  }
  return wins.filter(([s, e]) => e - s >= MIN_SESSION);
}
// Place remaining minutes of a task. Pass 1: ≤1 session/day (spread out). Pass 2: fill anything left.
function placeTask(t) {
  let remaining = t.mins - t.sessions.filter((x) => x.done || !isMissed(x)).reduce((a, x) => a + x.e - x.s, 0);
  const from = [todayStr(), t.start || ""].sort().pop();
  const days = [];
  for (let d = from; d <= t.due; d = addDays(d, 1)) days.push(d);
  for (const pass of [1, 2]) {
    for (const day of days) {
      if (remaining <= 0) break;
      if (pass === 1 && t.sessions.some((x) => x.date === day && !x.done)) continue;
      for (const [s, e] of freeWindows(day, t.cat, t)) {
        if (remaining <= 0) break;
        const len = Math.min(e - s, t.chunk, remaining);
        if (len < Math.min(MIN_SESSION, remaining)) continue;
        t.sessions.push({ id: uid(), date: day, s, e: s + len, done: false });
        remaining -= len;
        if (pass === 1) break;
      }
    }
  }
  t.sessions.sort((a, b) => a.date.localeCompare(b.date) || a.s - b.s);
  return Math.max(0, remaining);
}
const PRI_N = { high: 0, med: 1, low: 2 };
function reflowAll() {
  const open = state.tasks.filter((t) => !t.done);
  for (const t of open) t.sessions = t.sessions.filter((x) => x.done); // drop future plan + missed, then re-place
  open.sort((a, b) => a.due.localeCompare(b.due) || PRI_N[a.pri] - PRI_N[b.pri]);
  for (const t of open) t.short = placeTask(t);
}
const sessionsOn = (day) => state.tasks.flatMap((t) => t.sessions.filter((x) => x.date === day).map((x) => ({ ...x, task: t })));

$("#tkDue").value = addDays(todayStr(), 7);
$("#taskForm").onsubmit = (e) => {
  e.preventDefault();
  const t = {
    id: uid(), title: $("#tkTitle").value.trim(), mins: Math.round(parseFloat($("#tkHours").value) * 60),
    due: $("#tkDue").value, cat: $("#tkCat").value, pri: $("#tkPri").value, chunk: +$("#tkChunk").value,
    start: $("#tkStart").value || "", notes: $("#tkNotes").value.trim(), sessions: [], done: false, created: todayStr(),
  };
  if (!t.title || !t.mins || !t.due) return;
  t.short = placeTask(t);
  state.tasks.push(t);
  const placed = t.sessions.map((x) => `<li>${fmt(x.date)} 周${DOW_ZH[dow(parse(x.date))]} <time>${hhmm(x.s)}–${hhmm(x.e)}</time></li>`).join("");
  const r = $("#taskResult");
  r.className = "task-result" + (t.short ? " warn" : "");
  r.innerHTML = t.short
    ? `⚠ Only fit ${fmtDur(t.mins - t.short)} of ${fmtDur(t.mins)} before ${fmt(t.due)} in ${CAT_NAME[t.cat]}. Try “任意可用时间”, a later deadline, or ↻ Reschedule after finishing other tasks.${placed ? `<ul>${placed}</ul>` : ""}`
    : `✓ Scheduled ${t.sessions.length} session${t.sessions.length > 1 ? "s" : ""}:<ul>${placed}</ul>`;
  $("#tkTitle").value = ""; $("#tkNotes").value = "";
  commit(renderTasks, renderToday, renderNow, renderCal, renderCountdowns);
};
const fmtDur = (m) => (m >= 60 ? `${+(m / 60).toFixed(2)}h` : `${m}m`);

function renderTasks() {
  const list = [...state.tasks].sort((a, b) => a.done - b.done || a.due.localeCompare(b.due));
  const missed = state.tasks.filter((t) => !t.done).flatMap((t) => t.sessions.filter(isMissed)).length;
  const t0 = todayStr();
  $("#taskList").innerHTML = (missed ? `<div class="missed-bar">${missed} missed session${missed > 1 ? "s" : ""} — not checked off in time.<button class="btn" data-act="reflow">↻ Reschedule</button></div>` : "")
    + (list.map((t) => {
      const done = taskDoneMins(t), n = dayDiff(t0, t.due);
      return `<div class="task ${t.done ? "complete" : ""}" data-id="${t.id}">
        <div class="th"><input type="checkbox" data-act="done" ${t.done ? "checked" : ""} title="Mark whole task done"><h3>${esc(t.title)}</h3>
          <span class="acts"><button class="x" style="opacity:1" data-act="del" title="Delete task">×</button></span></div>
        <div class="tm">${fmtDur(done)} / ${fmtDur(t.mins)} · ${CAT_NAME[t.cat]} · due ${fmt(t.due)} (${rel(n)}) · <span class="pri ${t.pri}" style="display:inline-block;margin:0"></span> ${t.pri}
          ${t.short && !t.done ? ` · <span class="short">${fmtDur(t.short)} didn't fit</span>` : ""}${t.notes ? ` · ${esc(t.notes)}` : ""}</div>
        <div class="bar" style="margin:4px 0"><i style="width:${Math.min(100, (done / t.mins) * 100)}%;background:var(--rose)"></i></div>
        ${t.done ? "" : `<ul class="sessions">${t.sessions.map((x) => `<li data-s="${x.id}" class="${x.done ? "done" : isMissed(x) ? "missed" : x.date === t0 ? "today" : ""}">
          <input type="checkbox" ${x.done ? "checked" : ""}>${fmt(x.date)} 周${DOW_ZH[dow(parse(x.date))]} <time>${hhmm(x.s)}–${hhmm(x.e)}</time></li>`).join("")}</ul>`}
      </div>`;
    }).join("") || `<p class="empty">No tasks yet — add one on the left and it'll be slotted into your blocks.</p>`);
  const open = state.tasks.filter((t) => !t.done);
  const upcoming = open.reduce((a, t) => a + t.sessions.filter((x) => !x.done && !isMissed(x)).reduce((b, x) => b + x.e - x.s, 0), 0);
  $("#taskSummary").textContent = open.length ? `${open.length} open · ${fmtDur(upcoming)} planned` : "";
}
function toggleSession(sid, val) {
  for (const t of state.tasks) for (const x of t.sessions) if (x.id === sid) {
    x.done = val;
    if (taskDoneMins(t) >= t.mins) t.done = true;
  }
}
$("#taskList").addEventListener("click", (e) => {
  if (e.target.dataset.act === "reflow") { reflowAll(); return commit(renderTasks, renderToday, renderNow, renderCal); }
  const card = e.target.closest(".task"); if (!card) return;
  const t = state.tasks.find((x) => x.id === card.dataset.id);
  const li = e.target.closest("li[data-s]");
  if (e.target.dataset.act === "del") { if (!confirm(`Delete task "${t.title}" and its sessions?`)) return; state.tasks = state.tasks.filter((x) => x !== t); }
  else if (e.target.dataset.act === "done") { t.done = e.target.checked; if (!t.done) t.short = placeTask(t); }
  else if (li && e.target.matches("input")) toggleSession(li.dataset.s, e.target.checked);
  else return;
  commit(renderTasks, renderToday, renderNow, renderCal, renderCountdowns);
});
$("#reflowBtn").onclick = () => { reflowAll(); commit(renderTasks, renderToday, renderNow, renderCal); };

// ── calendar ──
let calY, calM, selDay;
function eventsOn(day) {
  const out = [];
  for (const e of allEvents()) {
    if (e.end ? day >= e.date && day <= e.end : day === e.date) out.push(e);
  }
  for (const s of SEED.study) if (s.start) {
    if (s.start === day) out.push({ kind: "study", title: "▶ " + s.name, note: `${s.dur} · ${fmt(s.start)} – ${s.end ? fmt(s.end) : "end TBD"}`, study: true });
    if (s.end === day) out.push({ kind: "study", title: "■ " + s.name + (state.studyDone[s.id] ? " ✓" : ""), note: "ends", study: true });
  }
  for (const t of state.todos) if (t.due === day) out.push({ kind: "todo", title: (t.done ? "☑ " : "☐ ") + t.text, todo: true });
  for (const x of sessionsOn(day)) out.push({ kind: "task", title: `◆ ${x.task.title} ${fmtDur(x.e - x.s)}`, time: `${hhmm(x.s)}–${hhmm(x.e)}`, sid: x.id, done: x.done, note: x.done ? "done ✓" : isMissed(x) ? "missed" : "" });
  for (const t of state.tasks) if (t.due === day && !t.done) out.push({ kind: "deadline", title: "⏰ Task due: " + t.title });
  return out;
}
function renderCal() {
  const t = todayStr();
  $("#calTitle").textContent = `${MONTHS[calM]} ${calY} · ${calM + 1}月`;
  const first = new Date(calY, calM, 1);
  const start = new Date(first); start.setDate(1 - dow(first));
  let html = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i === 35 && d.getMonth() !== calM) break;
    const k = ymd(d);
    const evs = eventsOn(k);
    const isStripe = (e) => e.end && ["long", "swift", "school"].includes(e.kind);
    const ranged = evs.filter(isStripe);
    const pills = evs.filter((e) => !isStripe(e) || e.date === k);
    const MAX = 3;
    html += `<div class="cell ${d.getMonth() !== calM ? "out" : ""} ${k === t ? "today" : ""} ${k === selDay ? "sel" : ""}" data-d="${k}">
      <span class="d">${d.getDate()}</span>
      ${pills.slice(0, MAX).map((e) => `<span class="pill k-${e.kind}" title="${esc(e.title)}">${esc(e.title)}</span>`).join("")}
      ${pills.length > MAX ? `<span class="more">+${pills.length - MAX} more</span>` : ""}
      ${ranged.length ? `<div class="stripes">${ranged.map((e) => `<i class="k-${e.kind}" title="${esc(e.title)}"></i>`).join("")}</div>` : ""}
    </div>`;
  }
  $("#calGrid").innerHTML = html;
  renderDayPanel();
}
function renderDayPanel() {
  const k = selDay, d = parse(k);
  const evs = eventsOn(k);
  const active = SEED.study.filter((s) => s.start && k >= s.start && (!s.end || k <= s.end) && !state.studyDone[s.id]);
  const md = modeFor(k);
  const classes = slotsFor(d).filter((x) => x.k === "class" || x.k === "meet").map((x) => [x.s, x.e, x.t, x.k]);
  $("#dayPanel").innerHTML = `<h3>${fmtLong(k)}</h3><div class="muted small">${rel(dayDiff(todayStr(), k))} · ${esc(md.label)}</div>
    ${evs.length ? evs.map((e) => `<div class="ev k-${e.kind}"><div class="b"><b>${esc(e.title)}${e.time ? ` · ${esc(e.time)}` : ""}</b>${e.note ? `<p>${esc(e.note)}</p>` : ""}</div>
      ${e.custom ? `<button class="x" data-del="${e.id}" title="Delete">×</button>` : ""}${e.sid ? `<input type="checkbox" data-sid="${e.sid}" ${e.done ? "checked" : ""} title="Session done">` : ""}</div>`).join("") : `<p class="muted small">No events.</p>`}
    ${active.length ? `<h4>Studying</h4>${active.map((s) => `<div class="small">· ${esc(s.name)}</div>`).join("")}` : ""}
    ${classes.length ? `<h4>Fixed (${md.mode === "term" ? "class-day template" : esc(md.label)})</h4>${classes.map((x) => `<div class="small"><time>${x[0]}</time> ${esc(x[2])}</div>`).join("")}` : ""}
    <form id="evForm" autocomplete="off">
      <input id="evTitle" placeholder="+ Add event on this day" required>
      <div class="add-row"><input id="evTime" placeholder="time (opt.)"><input type="date" id="evEnd" title="End date (optional)" min="${k}"><button class="btn">Add</button></div>
    </form>`;
  $("#evForm").onsubmit = (e) => {
    e.preventDefault();
    const end = $("#evEnd").value;
    state.events.push({ id: uid(), date: k, end: end && end > k ? end : undefined, time: $("#evTime").value.trim(), title: $("#evTitle").value.trim(), kind: "personal" });
    commit(renderCal, renderCountdowns);
  };
}
$("#calGrid").onclick = (e) => {
  const c = e.target.closest(".cell"); if (!c) return;
  selDay = c.dataset.d;
  const d = parse(selDay);
  if (d.getMonth() !== calM) { calY = d.getFullYear(); calM = d.getMonth(); }
  renderCal();
};
$("#dayPanel").onclick = (e) => {
  if (e.target.dataset.sid) { toggleSession(e.target.dataset.sid, e.target.checked); return commit(renderCal, renderTasks, renderToday, renderNow); }
  const id = e.target.dataset.del; if (!id) return;
  state.events = state.events.filter((x) => x.id !== id);
  commit(renderCal, renderCountdowns);
};
const shiftMonth = (n) => { const d = new Date(calY, calM + n, 1); calY = d.getFullYear(); calM = d.getMonth(); renderCal(); };
$("#calPrev").onclick = () => shiftMonth(-1);
$("#calNext").onclick = () => shiftMonth(1);
$("#calToday").onclick = () => { const d = now(); calY = d.getFullYear(); calM = d.getMonth(); selDay = ymd(d); renderCal(); };

// ── weekly template ──
let weekDay = dow(now()), weekMode = modeFor(todayStr()).mode;
function renderWeek() {
  const todayMode = modeFor(todayStr()).mode;
  $("#modeTabs").classList.toggle("hidden", !SEED.breakDay && !SEED.examDay);
  if (!SEED.breakDay && !SEED.examDay) weekMode = "term";
  $("#modeTabs").innerHTML = Object.entries(MODE_NAME).map(([k, n]) => `<button data-m="${k}" class="${k === weekMode ? "on" : ""}">${n}${k === todayMode ? " •" : ""}</button>`).join("");
  $("#weekTabs").classList.toggle("hidden", weekMode !== "term");
  $("#weekTabs").innerHTML = DOW.map((n, i) => `<button data-i="${i}" class="${i === weekDay ? "on" : ""}">${n} ${DOW_ZH[i]}${i === dow(now()) && todayMode === "term" ? " •" : ""}</button>`).join("");
  const d = now(), m = d.getHours() * 60 + d.getMinutes();
  const isToday = weekMode === todayMode && (weekMode !== "term" || weekDay === dow(d));
  const tpl = templateFor(weekMode, weekDay);
  $("#weekNote").textContent = weekMode === "term" ? `Applies on class days only: ${fmt(SEM.classesStart)} – ${fmt(SEM.classesEnd)}, except Spring Break. No timetable before classes start, on breaks, or in exam week.` : weekMode === "exam" ? `${fmt(SEM.exams.from)} – ${fmt(SEM.exams.to)} · same every day` : "Winter break, spring break, after classes end · same every day";
  $("#weekList").innerHTML = tpl.map(([s, e, t, k]) => slotHTML({ s, e, t, k, sm: mins(s), em: mins(e) }, m, isToday)).join("");
  // hours per kind for this day
  const tot = {};
  for (const [s, e, , k] of tpl) tot[k] = (tot[k] || 0) + (mins(e) - mins(s));
  $("#kindLegend").innerHTML = Object.entries(tot).map(([k, v]) => `<span class="k-${k}">${esc(KIND_NAME[k] || k)} ${+(v / 60).toFixed(1)}h</span>`).join("");
}
$("#weekTabs").onclick = (e) => { const b = e.target.closest("button"); if (b) { weekDay = +b.dataset.i; renderWeek(); } };
$("#modeTabs").onclick = (e) => { const b = e.target.closest("button"); if (b) { weekMode = b.dataset.m; renderWeek(); } };

// ── rules ──
$("#rules").innerHTML = SEED.rules.map((r) => `<li>${esc(r)}</li>`).join("");

// ── export / import / reset ──
$("#exportBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `dashboard-backup-${todayStr()}.json`;
  a.click(); URL.revokeObjectURL(a.href);
};
$("#importFile").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data.todos)) throw new Error("not a dashboard backup");
    if (!confirm("Replace current data with this backup?")) return;
    localStorage.setItem(KEY, JSON.stringify(data));
    location.reload();
  } catch (err) { alert("Import failed: " + err.message); }
  e.target.value = "";
};
$("#resetBtn").onclick = () => {
  if (confirm("Reset everything to data.js? Your todos, checks, notes and custom events in this browser will be erased. (Export first if unsure.)")) {
    localStorage.removeItem(KEY); location.reload();
  }
};

// ── keyboard ──
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input,textarea,select") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "n") { e.preventDefault(); $("#todoText").focus(); }
  if (e.key === "t") { $("#calToday").click(); }
});

// ── boot ──
{ const d = now(); calY = d.getFullYear(); calM = d.getMonth(); selDay = ymd(d); }
applyTheme();
const tick = () => { renderHeader(); renderNow(); renderToday(); };
setInterval(renderTasks, 60000);
tick(); renderTasks(); renderCountdowns(); renderTodos(); renderPrep(); renderStudy(); renderCal(); renderWeek();
let lastDay = todayStr();
setInterval(() => {
  tick();
  if (todayStr() !== lastDay) { lastDay = todayStr(); renderTasks(); renderCountdowns(); renderTodos(); renderPrep(); renderStudy(); renderCal(); renderWeek(); }
}, 20000);
// keep multiple tabs in sync
window.addEventListener("storage", (e) => { if (e.key === KEY) { state = load(); $("#notes").value = state.notes; renderTasks(); renderToday(); renderCountdowns(); renderTodos(); renderPrep(); renderStudy(); renderCal(); } });
})();
