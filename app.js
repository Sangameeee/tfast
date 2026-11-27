/* TOEFL Study Hub: all interactive behaviour + practice data */
(function () {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const el = (tag, attrs = {}, html) => {
    const n = document.createElement(tag);
    for (const k in attrs) {
      if (k === "class") n.className = attrs[k];
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    if (html !== undefined) n.innerHTML = html;
    return n;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("toefl." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("toefl." + k, JSON.stringify(v)); } catch (e) {} },
  };
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  /* ================= ROUTER ================= */
  const pages = $$("section.page").map((s) => s.id);
  function route() {
    // "#page" or "#page/subtab" (deep link to one tab inside a page)
    const [id, sub] = (location.hash || "#home").slice(1).split("/");
    const target = pages.includes(id) ? id : "home";
    $$("section.page").forEach((s) => s.classList.toggle("active", s.id === target));
    $$("#tabs a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + target));
    window.scrollTo({ top: 0 });
    stopSpeech();
    if (sub) {
      const btn = document.querySelector(`#${target} [data-sub="${CSS.escape(sub)}"]`);
      if (btn) setTimeout(() => { btn.click(); window.scrollTo({ top: 0 }); }, 0);
    }
  }
  window.addEventListener("hashchange", route);
  // keep sticky sub-tabs exactly under the main nav
  const setNavH = () => { const n = $("nav.tabs"); if (n) document.documentElement.style.setProperty("--nav-h", n.offsetHeight + "px"); };
  window.addEventListener("resize", setNavH);
  setNavH();

  /* ================= FOCUS MODE ================= */
  const focusBtn = document.getElementById("focusBtn");
  function setFocus(on) {
    document.body.classList.toggle("focus", on);
    if (focusBtn) focusBtn.textContent = on ? "✕ Exit full page" : "⛶ Full page";
    if (on) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }
  if (focusBtn) focusBtn.addEventListener("click", () => setFocus(!document.body.classList.contains("focus")));
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    const typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if ((e.key === "f" || e.key === "F") && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      setFocus(!document.body.classList.contains("focus"));
    } else if (e.key === "Escape" && document.body.classList.contains("focus")) {
      setFocus(false);
    }
  });
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && document.body.classList.contains("focus")) setFocus(false);
  });

  /* ================= COUNTDOWN ================= */
  function countdown() {
    const test = new Date(2026, 10, 25); // Wed Nov 25 2026
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const days = Math.round((test - today) / 86400000);
    const c = $("#countdown");
    if (!c) return;
    if (days > 1) c.textContent = `${days} days until test day (Wed)`;
    else if (days === 1) c.textContent = "Test is TOMORROW · sleep early!";
    else if (days === 0) c.textContent = "Test day! You've got this 💪";
    else { c.textContent = "Test done"; }
  }

  /* ================= PROGRESS ================= */
  function renderDone() {
    const done = store.get("done", {});
    $$("[data-done]").forEach((box) => {
      const id = box.dataset.done;
      box.innerHTML = "";
      const b = el("button", { class: "btn " + (done[id] ? "" : "primary") }, done[id] ? "✓ Reviewed (click to undo)" : "Mark section reviewed");
      b.addEventListener("click", () => { const d = store.get("done", {}); d[id] = !d[id]; store.set("done", d); renderDone(); });
      box.appendChild(b);
    });
    const n = Object.values(done).filter(Boolean).length;
    $("#progressPill").textContent = `${n} / ${pages.length} reviewed`;
  }

  /* ================= SUB NAV ================= */
  function initSubnav() {
    $$("[data-subnav]").forEach((nav) => {
      const key = "sub." + nav.dataset.subnav;
      const btns = $$("button", nav);
      const show = (id) => {
        btns.forEach((b) => b.classList.toggle("active", b.dataset.sub === id));
        btns.forEach((b) => { const p = document.getElementById(b.dataset.sub); if (p) p.classList.toggle("active", b.dataset.sub === id); });
        store.set(key, id);
      };
      btns.forEach((b) => b.addEventListener("click", () => {
        stopSpeech(); show(b.dataset.sub);
        b.scrollIntoView({ block: "nearest", inline: "nearest" });
        // if you were scrolled down inside the old tab, jump back to the start of the new one
        const navBottom = nav.getBoundingClientRect().bottom;
        const p = document.getElementById(b.dataset.sub);
        if (p && p.getBoundingClientRect().top < navBottom) window.scrollTo({ top: window.scrollY + p.getBoundingClientRect().top - navBottom - 12 });
      }));
      const saved = store.get(key, null);
      if (saved && document.getElementById(saved)) show(saved);
    });
  }

  /* ================= SPEECH (TTS) ================= */
  const synth = window.speechSynthesis;
  let voices = [];
  function loadVoices() { voices = synth ? synth.getVoices().filter((v) => /^en/i.test(v.lang)) : []; }
  if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; }
  const FEMALE = ["Samantha", "Allison", "Ava", "Susan", "Karen", "Moira", "Tessa", "Victoria", "Zoe", "Serena", "Kate", "Female"];
  const MALE = ["Alex", "Tom", "Aaron", "Daniel", "Fred", "Oliver", "Arthur", "Rishi", "Evan", "Nathan", "Male"];
  function pickVoice(kind) {
    if (!voices.length) loadVoices();
    const us = voices.filter((v) => /en[-_]US/i.test(v.lang));
    const pool = us.length ? us : voices;
    const names = kind === "m" ? MALE : FEMALE;
    for (const n of names) { const v = pool.find((x) => x.name.includes(n)) || voices.find((x) => x.name.includes(n)); if (v) return v; }
    return kind === "m" ? pool[1] || pool[0] : pool[0];
  }
  function roleKind(role) {
    role = (role || "").toLowerCase();
    if (/woman|professor|librarian|manager|she/.test(role)) return "f";
    if (/man|interviewer|narrator|guide/.test(role)) return "m";
    return "f";
  }
  function stopSpeech() { if (synth) synth.cancel(); }
  // text may contain "Role: line" lines; speaks sequentially; resolves when done
  function speak(text, opts = {}) {
    return new Promise((resolve) => {
      if (!synth) { alert("Your browser does not support text-to-speech."); return resolve(); }
      synth.cancel();
      const lines = String(text).split(/\n+/).map((l) => l.trim()).filter(Boolean);
      let i = 0;
      const next = () => {
        if (i >= lines.length) return resolve();
        let line = lines[i++];
        let kind = opts.voice || "f";
        const m = line.match(/^([A-Z][A-Za-z .]{1,20}):\s*(.*)$/);
        if (m) { kind = roleKind(m[1]); line = m[2]; }
        const u = new SpeechSynthesisUtterance(line);
        const v = pickVoice(kind);
        if (v) u.voice = v;
        u.lang = "en-US";
        u.rate = opts.rate || 0.95;
        if (!v || kind === "m") u.pitch = kind === "m" ? 0.85 : 1.1;
        u.onend = () => setTimeout(next, 280);
        u.onerror = () => resolve();
        synth.speak(u);
      };
      // small delay helps Firefox after cancel()
      setTimeout(next, 120);
    });
  }
  function initSayButtons() {
    $$("[data-say]").forEach((b) => b.addEventListener("click", () => speak(b.dataset.say, { voice: "f" })));
  }

  /* ================= TIMERS ================= */
  function makeTimer(display, seconds, onDone) {
    let left = seconds, id = null;
    const paint = () => {
      display.textContent = fmt(left);
      display.classList.toggle("warn", left <= Math.max(10, seconds * 0.15) && left > 0);
      display.classList.toggle("done", left === 0);
    };
    paint();
    return {
      start() { if (id) return; id = setInterval(() => { left = Math.max(0, left - 1); paint(); if (left === 0) { this.stop(); onDone && onDone(); } }, 1000); },
      stop() { clearInterval(id); id = null; },
      reset(s) { this.stop(); left = s || seconds; paint(); },
      get running() { return !!id; },
      get left() { return left; },
    };
  }
  function initStaticTimers() {
    $$("[data-timer]").forEach((d) => {
      const t = makeTimer(d, +d.dataset.timer, () => beep());
      const row = d.parentElement;
      const s = $("[data-timer-start]", row), r = $("[data-timer-reset]", row);
      s && s.addEventListener("click", () => { if (t.running) { t.stop(); s.textContent = "Resume"; } else { t.start(); s.textContent = "Pause"; } });
      r && r.addEventListener("click", () => { t.reset(); s.textContent = "Start"; });
    });
  }
  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination); o.frequency.value = 660; g.gain.value = 0.08;
      o.start(); setTimeout(() => { o.stop(); ctx.close(); }, 350);
    } catch (e) {}
  }

  /* ================= RECORDER ================= */
  // Recordings live only in RAM as blob URLs. They are freed (revoked) as soon as they are
  // replaced, when you switch sets, and when the page closes, so memory never piles up.
  // The microphone is opened per recording and released right after.
  const liveUrls = new Set();
  function freeUrl(u) { if (u && liveUrls.has(u)) { URL.revokeObjectURL(u); liveUrls.delete(u); } }
  function freeUrls(list) { list.splice(0).forEach(freeUrl); }
  window.addEventListener("pagehide", () => { liveUrls.forEach((u) => URL.revokeObjectURL(u)); liveUrls.clear(); });
  async function startRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("Recording isn't supported here. Open the site via the .command launcher (http://localhost).");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream);
    let chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((res) => {
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop()); // release the mic
        const url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || "audio/ogg" }));
        chunks = [];
        liveUrls.add(url);
        res(url);
      };
    });
    rec.start();
    return { stop() { if (rec.state !== "inactive") rec.stop(); return done; } };
  }

  /* ================= QUIZ ================= */
  function renderQuiz(host, items) {
    host.innerHTML = "";
    let answered = 0, right = 0;
    const scoreLine = el("p", { class: "score-line" });
    const upd = () => { scoreLine.textContent = answered ? `Score: ${right} / ${answered} answered (of ${items.length})` : ""; };
    items.forEach((it, idx) => {
      const box = el("div", { class: "quiz-item" });
      if (it.title) box.appendChild(el("h4", { style: "margin-top:0" }, it.title));
      if (it.text) box.appendChild(el("div", { class: "model", style: "white-space:pre-wrap;border-left-color:var(--blue)" }, esc(it.text)));
      if (it.audio) {
        const row = el("div", { class: "row" });
        const play = el("button", { class: "btn primary small" }, "▶ Listen");
        const stop = el("button", { class: "btn small" }, "■ Stop");
        const show = el("button", { class: "btn small" }, "Show script");
        const script = el("div", { class: "quiz-script" }, esc(it.audio));
        play.addEventListener("click", () => speak(it.audio, { voice: it.voice || "f" }));
        stop.addEventListener("click", stopSpeech);
        show.addEventListener("click", () => { script.classList.toggle("show"); show.textContent = script.classList.contains("show") ? "Hide script" : "Show script"; });
        row.append(play, stop, show);
        box.append(row, script);
      }
      box.appendChild(el("div", { class: "quiz-q" }, `${idx + 1}. ${esc(it.q)}`));
      const why = el("div", { class: "why" }, it.why || "");
      const btns = it.choices.map((c, ci) => {
        const b = el("button", { class: "choice" }, `<b>${"ABCD"[ci]}.</b> ${esc(c)}`);
        b.addEventListener("click", () => {
          if (box.dataset.done) return;
          box.dataset.done = "1"; answered++;
          if (ci === it.a) right++;
          btns.forEach((x, xi) => { x.disabled = true; if (xi === it.a) x.classList.add("right"); else if (xi === ci) x.classList.add("wrong"); });
          why.innerHTML = (ci === it.a ? "✅ <b>Correct.</b> " : "❌ <b>Not quite.</b> ") + (it.why || "");
          why.classList.add("show");
          upd();
        });
        return b;
      });
      btns.forEach((b) => box.appendChild(b));
      box.appendChild(why);
      host.appendChild(box);
    });
    const reset = el("button", { class: "btn small" }, "↺ Reset quiz");
    reset.addEventListener("click", () => renderQuiz(host, items));
    const foot = el("div", { class: "row" });
    foot.append(scoreLine, reset);
    host.appendChild(foot);
  }

  /* ================= COMPLETE THE WORDS ================= */
  function renderCTW(host, text) {
    host.innerHTML = "";
    const p = el("div", { class: "ctw" });
    // one small box per missing letter, like the real test
    const html = esc(text).replace(/([A-Za-z]+)\[([a-z]+)\]/g, (m, pre, miss) =>
      `<span class="ctw-word" data-ans="${miss}">${pre}${Array.from(miss, () => `<input class="ctw-l" maxlength="1" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="missing letter">`).join("")}</span>`);
    p.innerHTML = html;
    host.appendChild(p);
    const words = $$(".ctw-word", p);
    const boxes = $$("input.ctw-l", p);
    const go = (k) => { const t = boxes[k]; if (t) { t.focus(); t.select(); } };
    const mark = (w, state) => { w.classList.toggle("right", state === "right"); w.classList.toggle("wrong", state === "wrong"); };
    boxes.forEach((inp, k) => {
      inp.addEventListener("input", () => {
        inp.value = inp.value.replace(/[^a-z]/gi, "").slice(-1).toLowerCase();
        mark(inp.closest(".ctw-word"), null);
        if (inp.value) go(k + 1);
      });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Backspace" && !inp.value) { e.preventDefault(); if (boxes[k - 1]) { boxes[k - 1].value = ""; go(k - 1); } }
        else if (e.key === "ArrowLeft") { e.preventDefault(); go(k - 1); }
        else if (e.key === "ArrowRight") { e.preventDefault(); go(k + 1); }
        else if (e.key === "Enter") { e.preventDefault(); const w = inp.closest(".ctw-word"); const next = words[words.indexOf(w) + 1] || words[0]; go(boxes.indexOf($("input", next))); }
      });
      inp.addEventListener("focus", () => inp.select());
    });
    const res = el("span", { class: "score-line" });
    const check = el("button", { class: "btn primary small" }, "Check");
    const show = el("button", { class: "btn small" }, "Show answers");
    const clear = el("button", { class: "btn small" }, "Clear");
    const typed = (w) => $$("input", w).map((i) => i.value.toLowerCase()).join("");
    check.addEventListener("click", () => {
      let ok = 0;
      words.forEach((w) => { const good = typed(w) === w.dataset.ans; mark(w, good ? "right" : "wrong"); if (good) ok++; });
      res.textContent = `${ok} / ${words.length} words correct`;
    });
    show.addEventListener("click", () => words.forEach((w) => { $$("input", w).forEach((i, n) => (i.value = w.dataset.ans[n])); mark(w, "right"); }));
    clear.addEventListener("click", () => { boxes.forEach((i) => (i.value = "")); words.forEach((w) => mark(w, null)); res.textContent = ""; });
    const row = el("div", { class: "row" });
    row.append(check, show, clear, res);
    host.appendChild(row);
  }

  /* ================= BUILD A SENTENCE ================= */
  function renderBAS(host) {
    host.innerHTML = "";
    let solved = 0;
    const total = BAS.length;
    const tally = el("p", { class: "score-line" });
    const paint = () => (tally.textContent = `Solved: ${solved} / ${total}`);
    BAS.forEach((item, n) => {
      const box = el("div", { class: "bas" });
      box.appendChild(el("div", { class: "ctx" }, `${n + 1}. “${esc(item.ctx)}”`));
      const slots = el("div", { class: "slots" });
      const bank = el("div", { class: "bank" });
      const chosen = [];
      const pre = (item.pre || []).map((w) => el("span", { class: "chip fixed" }, esc(w)));
      const post = (item.post || []).map((w) => el("span", { class: "chip fixed" }, esc(w)));
      const drawSlots = () => {
        slots.innerHTML = "";
        pre.forEach((c) => slots.appendChild(c));
        chosen.forEach((c) => slots.appendChild(c));
        if (!chosen.length) slots.appendChild(el("span", { style: "color:var(--muted);font-size:.9rem" }, "click the words below…"));
        post.forEach((c) => slots.appendChild(c));
        if (item.end) slots.appendChild(el("span", { style: "font-weight:700" }, item.end));
      };
      const all = shuffle(item.words.concat(item.extra ? [item.extra] : []));
      all.forEach((w) => {
        const chip = el("button", { class: "chip" }, esc(w));
        chip.dataset.w = w;
        chip.addEventListener("click", () => {
          box.classList.remove("ok", "no");
          if (chip.parentElement === bank) { chosen.push(chip); }
          else { chosen.splice(chosen.indexOf(chip), 1); bank.appendChild(chip); }
          drawSlots();
        });
        bank.appendChild(chip);
      });
      drawSlots();
      const fb = el("span", { style: "font-size:.92rem" });
      const check = el("button", { class: "btn primary small" }, "Check");
      const show = el("button", { class: "btn small" }, "Show answer");
      check.addEventListener("click", () => {
        const got = chosen.map((c) => c.dataset.w).join(" ");
        const good = got === item.words.join(" ");
        box.classList.toggle("ok", good); box.classList.toggle("no", !good);
        if (good && !box.dataset.solved) { box.dataset.solved = 1; solved++; paint(); }
        fb.innerHTML = good ? `✅ ${esc(item.tip || "Correct!")}` : "❌ Not yet. Check the end punctuation and find the subject + verb.";
      });
      show.addEventListener("click", () => { fb.innerHTML = `<b>${esc(item.full)}</b>${item.tip ? " · " + esc(item.tip) : ""}${item.extra ? ` · Unused: <i>${esc(item.extra)}</i>` : ""}`; });
      const row = el("div", { class: "row" });
      row.append(check, show, fb);
      box.append(slots, bank, row);
      host.appendChild(box);
    });
    paint();
    const again = el("button", { class: "btn small" }, "↺ Shuffle & restart");
    again.addEventListener("click", () => renderBAS(host));
    const foot = el("div", { class: "row" });
    foot.append(tally, again);
    host.appendChild(foot);
  }

  /* ================= WRITING PAD + LINTER ================= */
  const LINT = [
    { re: /(^|[\s(])i(?=[\s,.'’!?]|$)/g, msg: `Lowercase “i”: always write capital <b>I</b>.` },
    { re: /[a-z][.,!?;:](?=[A-Za-z])/g, test: (m, s, i) => { const w = s.slice(Math.max(0, i - 3), i + 4); const tok = (s.slice(0, i + 1).split(/\s/).pop() + s.slice(i + 1).split(/\s/)[0]); return !/(e\.g|i\.e|a\.m|p\.m|U\.S)/i.test(w) && !/[@\/]|www|\.(com|org|edu|net)/i.test(tok); }, msg: `Missing space after punctuation (e.g. “possible.In” → “possible. In”).` },
    { re: /\b(Mr|Mrs|Ms|Dr)\.(?=[A-Z])/g, msg: `Add a space after the title: “Ms. Thornton”, “Dr. Lin”.` },
    { re: /\bu\b/g, msg: `“u” is text-speak. Write <b>you</b>.` },
    { re: /\bur\b/gi, msg: `“ur” is text-speak. Write <b>your / you’re</b>.` },
    { re: /\bRespected\b/g, msg: `Use <b>Dear</b> instead of “Respected”.` },
    { re: /\b(doesn't|doesn’t|does not|didn't|didn’t|did not|don't|don’t|do not)\s+(seems|works|needs|wants|knows|has|goes|does|makes|takes|looks|loads)\b/gi, msg: `After do/does/did use the <b>base verb</b>: “doesn’t seem”, not “doesn’t seems”.` },
    { re: /\b(needs?|has|have|had|must|will|should|can|could)\s+to\s+(fixed|repaired|solved|done|completed|changed|replaced|cleaned)\b/gi, msg: `Passive needs “be”: “needs <b>to be</b> fixed”.` },
    { re: /\b(needs?|must|will|should|can|could)\s+(fixed|repaired|solved|completed|replaced)\b/gi, msg: `Passive needs “be”: “should <b>be</b> repaired”.` },
    { re: /\btwo\s+(juggle|do|be|go|make|help|see|meet|finish|manage|handle|attend|work)\b/gi, msg: `“two” is the number. Infinitive is <b>to</b> + verb.` },
    { re: /\bThank You\b/g, msg: `Write “Thank <b>y</b>ou” (lowercase y).` },
    { re: /\b(wont|dont|cant|didnt|doesnt|isnt|wasnt|arent|couldnt|wouldnt|shouldnt|Im|ive)\b/g, msg: `Missing apostrophe (won’t, don’t, can’t, I’m…).` },
    { re: /\b(Since|While|Although|Because|Moreover|So),(?=\S)/g, msg: `Comma + no space (“While,I”). Usually: no comma after Since/While/Although/Because.` },
    { re: /^(Since|While|Although|Because),/gm, msg: `No comma right after “Since / While / Although / Because”.` },
    { re: /[.!?]\s+[a-z]/g, test: (m, s, i) => !/[ap]\.m\.?$/i.test(s.slice(Math.max(0, i - 4), i + 1)), msg: `A new sentence should start with a capital letter.` },
    { re: /,[ \t]+(The|It|So|Social|Online|This|These|Some|Especially|Additionally|Moreover)\b/g, msg: `Capital letter after a comma (e.g. “In my opinion, Online…”). Use lowercase unless it’s a name.` },
    { re: /\bout weighs?\b/gi, msg: `“outweigh” is one word, and plural subject → “outweigh”.` },
    { re: /\balot\b/gi, msg: `“alot” → <b>a lot</b>.` },
    { re: /\b(recieve|recieved|benefical|sucessfully|sucessful|engageing|definately|seperate|untill|occured|wich|alwasy|becuase|beleive|accomodate|recomend|adress)\b/gi, msg: `Spelling: check this word (receive, beneficial, successfully, definitely, separate, until, believe, recommend, address…).` },
    { re: /\bso much (insights|ideas|things|people|problems|books|videos)\b/gi, msg: `Countable noun → “so <b>many</b> …”.` },
    { re: /\ba (mass unemployment|advice|information|homework|research|feedback)\b/gi, msg: `Uncountable noun: no “a”.` },
    { re: /\bsocially reclined\b/gi, msg: `“reclined” = leaning back. You mean <b>socially withdrawn</b>.` },
    { re: /\b(gonna|wanna|gotta|kinda|thx|pls|plz)\b/gi, msg: `Too informal for writing.` },
    { re: /\b(While|Although|Though)\b[^.!?]*,\s*but\b/g, msg: `Double connector: “While/Although …, <b>but</b> …”. Delete “but”.` },
    { re: /(^|[.!?]\s+)(As|Because|Since)\s[^.!?,]{3,90}[.!?]/gm, msg: `Possible fragment: a sentence that starts with As / Because / Since needs a second half after a comma (“As costs rise, companies…”).` },
  ];
  const NAMES = ["alice", "tom", "juan", "allison", "ben", "lena", "jordan", "claire", "andrew", "sam", "maya", "leo", "kevin", "priya", "daniel", "sarah", "emma", "noah", "mia", "omar"];
  function lint(text, kind) {
    const out = [];
    LINT.forEach((r) => {
      r.re.lastIndex = 0;
      let m, hits = [];
      while ((m = r.re.exec(text))) {
        if (!r.test || r.test(m[0].trim(), text, m.index)) hits.push(text.slice(Math.max(0, m.index - 4), m.index + m[0].length + 4).replace(/\s+/g, " ").trim());
        if (m.index === r.re.lastIndex) r.re.lastIndex++;
      }
      if (hits.length) out.push(`${r.msg} <span class="mono">(${esc([...new Set(hits)].slice(0, 3).map((h) => "…" + h + "…").join("  "))})</span>`);
    });
    const lowNames = NAMES.filter((n) => new RegExp(`\\b${n}\\b(?![.@]\\w)`).test(text));
    if (lowNames.length) out.push(`Capitalize names: <b>${lowNames.map((n) => n[0].toUpperCase() + n.slice(1)).join(", ")}</b>.`);
    const words = (text.match(/[A-Za-z’'-]+/g) || []).length;
    const paras = text.split(/\n\s*\n/).filter((p) => p.trim()).length;
    if (kind === "email") {
      if (words > 30 && !/^\s*(Dear|Hi|Hello)\b/.test(text)) out.push(`Start with a greeting: <b>Dear …,</b> or <b>Hi …,</b>`);
      if (words > 60 && !/(regards|sincerely|best,|take care|thank you,|thanks,|all the best)/i.test(text)) out.push(`Add a sign-off (Best regards, / Sincerely,) and your name.`);
      if (words > 60 && !/\?|would it be possible|i was wondering|i would appreciate|could you|would you/i.test(text)) out.push(`No polite request found. Bullet 3 usually needs “Would it be possible to…?” / “Could you…?”`);
    }
    if (kind === "ad" || kind === "adb") {
      if (words > 40 && !/\b(I think|I believe|In my opinion|In my view|From my perspective|I would argue)\b/i.test(text)) out.push(`State your opinion clearly (“In my opinion, …”).`);
      if (words > 40 && !/(for example|for instance|to illustrate)/i.test(text)) out.push(`Add a specific example (“For example, …”).`);
    }
    if (words > 70 && paras < 2) out.push(`It’s one big block. Split into 3–4 short paragraphs.`);
    return out;
  }
  function renderPad(host) {
    const kind = host.dataset.pad, time = +host.dataset.time, min = +host.dataset.min, target = +host.dataset.target;
    host.innerHTML = "";
    const bar = el("div", { class: "pad-bar" });
    const tdisp = el("span", { class: "timer" });
    const t = makeTimer(tdisp, time, () => { beep(); ta.classList.add("timeup"); note.textContent = "⏰ Time! Finish your sentence and proofread."; });
    const start = el("button", { class: "btn primary small" }, "Start timer");
    const reset = el("button", { class: "btn small" }, "Reset");
    const wc = el("span", { class: "wc" }, "0 words");
    const note = el("span", { style: "color:var(--warm);font-weight:700" });
    start.addEventListener("click", () => { if (t.running) { t.stop(); start.textContent = "Resume"; } else { t.start(); start.textContent = "Pause"; ta.focus(); } });
    reset.addEventListener("click", () => { t.reset(); start.textContent = "Start timer"; note.textContent = ""; });
    const left = el("div", { class: "row", style: "margin:0" }); left.append(tdisp, start, reset, note);
    bar.append(left, wc);
    const ta = el("textarea", { spellcheck: "false", placeholder: kind === "email" ? "Dear …,\n\nI hope you are doing well. I am writing to you about …" : "In my opinion, …" });
    ta.value = store.get("draft." + kind, "");
    const lintBox = el("ul", { class: "lint" });
    const actions = el("div", { class: "row" });
    const model = el("button", { class: "btn small" }, "Show model answer");
    const clear = el("button", { class: "btn small" }, "Clear text");
    const modelBox = el("div");
    actions.append(model, clear);
    const update = () => {
      const words = (ta.value.match(/[A-Za-z’'-]+/g) || []).length;
      wc.textContent = `${words} words` + (words < min ? ` (min ${min})` : words < target ? ` (aim ${target}+)` : " ✓");
      wc.className = "wc " + (words < min ? "low" : "ok");
      const issues = ta.value.trim() ? lint(ta.value, kind) : [];
      lintBox.innerHTML = issues.length ? issues.map((i) => `<li>⚠️ ${i}</li>`).join("") : ta.value.trim().length > 40 ? `<li class="good">✅ No repeat mistakes found. Still proofread articles (a/the) and verb tenses yourself.</li>` : "";
      store.set("draft." + kind, ta.value);
    };
    let deb; ta.addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(update, 250); });
    clear.addEventListener("click", () => { if (confirm("Clear your text?")) { ta.value = ""; update(); } });
    model.addEventListener("click", () => {
      const p = currentPrompt[kind];
      if (!modelBox.innerHTML && p && p.model) { modelBox.innerHTML = `<div class="model">${esc(p.model)}</div>`; model.textContent = "Hide model answer"; }
      else { modelBox.innerHTML = ""; model.textContent = "Show model answer"; }
    });
    host.append(bar, ta, lintBox, actions, modelBox);
    host._resetModel = () => { modelBox.innerHTML = ""; model.textContent = "Show model answer"; };
    update();
  }

  /* ================= PROMPT PICKERS ================= */
  const currentPrompt = { email: null, ad: null, adb: null };
  function setupPrompts() {
    const pick = (kind, list, boxId, btnId, render) => {
      let i = store.get("prompt." + kind, 0) % list.length;
      const show = () => {
        currentPrompt[kind] = list[i];
        $(boxId).innerHTML = render(list[i]);
        const pad = $(`[data-pad="${kind}"]`); pad && pad._resetModel && pad._resetModel();
        store.set("prompt." + kind, i);
      };
      $(btnId).addEventListener("click", () => { i = (i + 1) % list.length; show(); });
      show();
    };
    pick("email", EMAIL_PROMPTS, "#emailPrompt", "#newEmailPrompt", (p) =>
      `<span class="who">${esc(p.type)}</span><br>${esc(p.scenario)}<br><br><b>Write an email to ${esc(p.to)}. In your email, do the following:</b><ul style="margin:6px 0 0">${p.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`);
    const adRender = (p) =>
      `<span class="who">${esc(p.prof)}</span><br>${esc(p.q)}<br><br><span class="who">${esc(p.s1[0])}:</span> ${esc(p.s1[1])}<br><span class="who">${esc(p.s2[0])}:</span> ${esc(p.s2[1])}`;
    pick("ad", AD_PROMPTS, "#adPrompt", "#newAdPrompt", adRender);
    if ($("#adbPrompt")) pick("adb", BOOK_AD, "#adbPrompt", "#newAdbPrompt", adRender);
  }

  /* ================= EMAIL TYPES ================= */
  function setupEmailTypes() {
    const btns = $("#emailTypeBtns"), out = $("#emailTypeOut");
    const show = (k) => {
      const t = EMAIL_TYPES[k];
      $$("button", btns).forEach((b, i) => b.classList.toggle("primary", i === k));
      out.innerHTML = `
        <p><b>Recognize it:</b> ${esc(t.when)}</p>
        <div class="tpl">
          <span class="slot">Bullet 1: ${esc(t.b[0][0])}</span>${esc(t.b[0][1])}
          <span class="slot">Bullet 2: ${esc(t.b[1][0])}</span>${esc(t.b[1][1])}
          <span class="slot">Bullet 3: ${esc(t.b[2][0])}</span>${esc(t.b[2][1])}
          <span class="slot">Handy transition</span>${esc(t.tr)}
        </div>
        <p class="callout green"><b>Tip:</b> ${esc(t.tip)}</p>`;
    };
    EMAIL_TYPES.forEach((t, i) => { const b = el("button", { class: "btn small" }, t.name); b.addEventListener("click", () => show(i)); btns.appendChild(b); });
    show(0);
  }

  /* ================= INTERVIEW SIMULATOR ================= */
  function renderInterview(host) {
    host.innerHTML = "";
    let setIdx = store.get("iv.set", 0) % INTERVIEWS.length;
    const head = el("div", { class: "row" });
    const sel = el("select", { class: "btn small" });
    INTERVIEWS.forEach((s, i) => sel.appendChild(el("option", { value: i }, `Set ${i + 1}: ${esc(s.topic)}`)));
    sel.value = setIdx;
    const hide = el("label", { style: "font-size:.9rem;display:flex;gap:6px;align-items:center" }, `<input type="checkbox"> Hard mode: hide question text`);
    head.append(sel, hide);
    const stage = el("div");
    host.append(head, stage);
    sel.addEventListener("change", () => { setIdx = +sel.value; store.set("iv.set", setIdx); draw(); });
    let q = 0, timer = null, rec = null, busy = false;
    const ivUrls = []; // only the current question's recording is kept
    const cleanup = () => { timer && timer.stop(); stopSpeech(); if (rec) { rec.stop().then(freeUrl); rec = null; } busy = false; freeUrls(ivUrls); };
    function draw() {
      cleanup(); q = 0;
      const s = INTERVIEWS[setIdx];
      stage.innerHTML = `<div class="prompt-box"><span class="who">Scenario</span><br>${esc(s.intro)}</div>`;
      const b = el("button", { class: "btn primary" }, "▶ Start interview");
      b.addEventListener("click", () => ask());
      stage.appendChild(b);
      const list = el("details", {}, `<summary>Preview all 4 questions</summary><ol>${s.qs.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>`);
      stage.appendChild(list);
    }
    async function ask() {
      cleanup();
      const s = INTERVIEWS[setIdx];
      const hard = $("input", hide).checked;
      stage.innerHTML = "";
      stage.appendChild(el("div", { class: "eyebrow" }, `Question ${q + 1} of 4 · ${["personal", "preference", "opinion / society", "future / importance"][q] || ""}`));
      const qbox = el("div", { class: "prompt-box" }, `<span class="who">Interviewer</span><br>${hard ? "<i>(listening…)</i>" : esc(s.qs[q])}`);
      stage.appendChild(qbox);
      const row = el("div", { class: "row" });
      const tdisp = el("span", { class: "timer" }, "0:45");
      const status = el("span", { style: "font-weight:700" }, "🔊 Listen to the question…");
      row.append(tdisp, status);
      stage.appendChild(row);
      const helper = el("div", { class: "tpl", style: "font-size:.95rem" }, `<span class="slot">Say it like this</span>Honestly, I’d say… → The biggest reason is that… → For example / Just last week… → So that’s my take.`);
      stage.appendChild(helper);
      const ctrl = el("div", { class: "row" });
      const stopBtn = el("button", { class: "btn small" }, "■ Stop early");
      const replay = el("button", { class: "btn small" }, "↻ Re-hear question");
      ctrl.append(replay, stopBtn);
      stage.appendChild(ctrl);
      const results = el("div");
      stage.appendChild(results);
      busy = true;
      replay.addEventListener("click", () => speak("Interviewer: " + s.qs[q]));
      const finish = async () => {
        if (!busy) return;
        busy = false;
        timer && timer.stop();
        status.textContent = "✓ Time’s up";
        stopBtn.disabled = true;
        if (rec) {
          const url = await rec.stop(); rec = null; ivUrls.push(url);
          results.appendChild(el("div", { class: "row" }, `<b>Your answer:</b> <audio controls src="${url}"></audio>`));
        }
        if (hard) qbox.innerHTML = `<span class="who">Interviewer</span><br>${esc(s.qs[q])}`;
        results.appendChild(el("p", { style: "color:var(--muted);font-size:.92rem" }, "Listen back: Did you commit in the first sentence? One clear reason? A specific example? Any long pauses?"));
        const nx = el("button", { class: "btn primary" }, q < 3 ? "Next question →" : "↺ Restart set");
        nx.addEventListener("click", () => { if (q < 3) { q++; ask(); } else draw(); });
        results.appendChild(nx);
      };
      stopBtn.addEventListener("click", finish);
      await speak("Interviewer: " + s.qs[q]);
      if (!busy) return;
      beep();
      try { rec = await startRecording(); status.innerHTML = `<span class="rec-dot"></span> Recording, speak now!`; }
      catch (e) { status.textContent = "🎙 Speak now (mic unavailable: " + (e.message || "permission denied") + ")"; }
      timer = makeTimer(tdisp, 45, finish);
      timer.start();
    }
    draw();
  }

  /* ================= LISTEN & REPEAT ================= */
  const repeatUrls = [];
  // lines may contain " | " chunk markers: never spoken, shown as bars when revealed
  function renderRepeat(host, set, setKey, onScore) {
    freeUrls(repeatUrls); // drop recordings from the previous set
    host.innerHTML = "";
    host.appendChild(el("div", { class: "prompt-box" }, `<span class="who">Scenario</span><br>${esc(set.intro)}`));
    const scores = {};
    const avgLine = el("p", { class: "score-line" });
    const updAvg = () => {
      const v = Object.values(scores);
      if (!v.length) { avgLine.textContent = ""; return; }
      const avg = v.reduce((x, y) => x + y, 0) / v.length;
      avgLine.textContent = `Your self-score: ${avg.toFixed(1)} / 5 average on ${v.length} of ${set.lines.length} sentences` + (v.length === set.lines.length ? (avg >= 4 ? " ✓ stable 4+" : " → redo the long ones") : "");
      if (onScore) onScore(setKey, avg, v.length);
    };
    set.lines.forEach((line, i) => {
      const spoken = line.replace(/\s*\|\s*/g, " ");
      const n = spoken.split(" ").length;
      const box = el("div", { class: "quiz-item" });
      const row = el("div", { class: "row" });
      const secs = n > 11 ? 12 : n > 7 ? 10 : 8;
      const play = el("button", { class: "btn primary small" }, `▶ Play sentence ${i + 1}`);
      const tdisp = el("span", { class: "timer", style: "font-size:1rem;min-width:70px" }, fmt(secs));
      const reveal = el("button", { class: "btn small" }, "Reveal text");
      const status = el("span", { style: "font-size:.92rem;font-weight:600" });
      const text = el("div", { class: "quiz-script" }, esc(line).replace(/\s*\|\s*/g, ' <span class="chunk-bar">|</span> '));
      const audio = el("div");
      const rate = el("div", { class: "row score-btns", style: "margin:6px 0 0" }, `<small>Self-score:</small>`);
      [[5, "5 exact"], [4, "4 small slip"], [3, "3 meaning changed"], [2, "2 big part missing"]].forEach(([v, lbl]) => {
        const b = el("button", { class: "btn small" }, lbl);
        b.addEventListener("click", () => { scores[i] = v; $$("button", rate).forEach((x) => x.classList.toggle("primary", x === b)); updAvg(); });
        rate.appendChild(b);
      });
      let lastUrl = null;
      reveal.addEventListener("click", () => text.classList.toggle("show"));
      play.addEventListener("click", async () => {
        play.disabled = true; audio.innerHTML = ""; freeUrl(lastUrl); lastUrl = null; status.textContent = "🔊 Listen…";
        await speak("Woman: " + spoken);
        beep();
        let rec = null;
        try { rec = await startRecording(); status.innerHTML = `<span class="rec-dot"></span> Repeat now`; }
        catch (e) { status.textContent = "🎙 Repeat out loud now (mic unavailable)"; }
        const t = makeTimer(tdisp, secs, async () => {
          status.textContent = "Done. Compare with the text.";
          if (rec) { const url = await rec.stop(); lastUrl = url; repeatUrls.push(url); audio.innerHTML = `<audio controls src="${url}"></audio>`; }
          text.classList.add("show"); play.disabled = false; t.reset();
        });
        t.start();
      });
      row.append(play, tdisp, reveal, status);
      box.append(row, text, audio, rate);
      host.appendChild(box);
    });
    host.appendChild(avgLine);
  }
  function setupRepeat(hostSel, btnsSel, data, track) {
    const host = $(hostSel), btns = $(btnsSel);
    if (!host || !btns) return;
    const keys = Object.keys(data);
    const label = (k) => { const s = track && store.get("rscore." + k, null); return data[k].name + (s ? ` · ${s.avg.toFixed(1)}` : ""); };
    const onScore = track ? (k, avg, n) => {
      if (n !== data[k].lines.length) return;
      store.set("rscore." + k, { avg });
      const b = $$("button", btns).find((x) => x.dataset.k === k);
      if (b) b.textContent = label(k);
    } : null;
    const show = (k) => { $$("button", btns).forEach((b) => b.classList.toggle("primary", b.dataset.k === k)); renderRepeat(host, data[k], k, onScore); };
    keys.forEach((k) => { const b = el("button", { class: "btn small" }, label(k)); b.dataset.k = k; b.addEventListener("click", () => show(k)); btns.appendChild(b); });
    show(keys[0]);
  }

  /* ================= FLIP CARDS ================= */
  function renderFlips(host, items) {
    items.forEach(([front, back]) => {
      const c = el("div", { class: "flip" }, `<div class="flip-inner"><div class="flip-face"><b>“${esc(front)}”</b><small>tap to see meaning</small></div><div class="flip-face back">${esc(back)}</div></div>`);
      c.addEventListener("click", () => { c.classList.toggle("on"); if (c.classList.contains("on")) speak(front); });
      host.appendChild(c);
    });
  }

  /* ================= VOCAB LISTS ================= */
  function renderVocab(host) {
    const groups = Object.keys(VOCAB);
    const total = groups.reduce((n, g) => n + VOCAB[g].length, 0);
    let cur = store.get("vocab.group", groups[0]);
    if (!VOCAB[cur]) cur = groups[0];
    let test = false, hideKnown = false;
    host.innerHTML = "";
    const bar = el("div", { class: "vocab-groups" });
    const tools = el("div", { class: "vocab-tools" });
    const list = el("div", { class: "vocab-list" });
    const count = el("span", { class: "vocab-count" });
    const tTest = el("label", {}, `<input type="checkbox"> Test me`);
    const tHide = el("label", {}, `<input type="checkbox"> Hide known`);
    tools.append(tTest, tHide, count);
    host.append(bar, tools, list);
    const known = () => store.get("vocab.known", {});
    const updCount = () => { const k = known(); const n = Object.keys(k).filter((w) => k[w]).length; count.textContent = `${n} / ${total} known`; };
    const draw = () => {
      $$("button", bar).forEach((b) => b.classList.toggle("active", b.dataset.g === cur));
      list.innerHTML = "";
      const k = known();
      VOCAB[cur].forEach(([word, syn, ex]) => {
        if (hideKnown && k[word]) return;
        const row = el("div", { class: "vocab-row" + (test ? " hidden" : "") + (k[word] ? " known" : "") },
          `<button class="vocab-say" title="Hear it">🔊</button><div class="vocab-main"><b>${esc(word)}</b><span class="vocab-syn">= ${esc(syn)}</span><div class="vocab-ex">${esc(ex)}</div></div><label class="vocab-known"><input type="checkbox" ${k[word] ? "checked" : ""}> Known</label>`);
        $(".vocab-say", row).addEventListener("click", (e) => { e.stopPropagation(); speak(word); });
        $(".vocab-main", row).addEventListener("click", () => row.classList.toggle("hidden"));
        $("input", row).addEventListener("change", (e) => { const s = known(); s[word] = e.target.checked; store.set("vocab.known", s); row.classList.toggle("known", e.target.checked); updCount(); });
        list.appendChild(row);
      });
      if (!list.children.length) list.appendChild(el("p", { class: "vocab-ex" }, "All words in this list are marked known. 🎉"));
    };
    groups.forEach((g) => { const b = el("button", { class: "chip" }, `${esc(g)} <small>${VOCAB[g].length}</small>`); b.dataset.g = g; b.addEventListener("click", () => { cur = g; store.set("vocab.group", g); draw(); }); bar.appendChild(b); });
    $("input", tTest).addEventListener("change", (e) => { test = e.target.checked; draw(); });
    $("input", tHide).addEventListener("change", (e) => { hideKnown = e.target.checked; draw(); });
    updCount();
    draw();
  }

  /* ================= TRICKY PRONUNCIATION ================= */
  function renderTricky(host) {
    const groups = Object.keys(TRICKY);
    const total = groups.reduce((n, g) => n + TRICKY[g].length, 0);
    let cur = store.get("tricky.group", groups[0]);
    if (!TRICKY[cur]) cur = groups[0];
    host.innerHTML = "";
    const bar = el("div", { class: "vocab-groups" });
    const tools = el("div", { class: "vocab-tools" });
    const count = el("span", { class: "vocab-count" });
    const tip = el("span", { class: "tricky-gtip" });
    tools.append(tip, count);
    const list = el("div", { class: "vocab-list" });
    host.append(bar, tools, list);
    const got = () => store.get("tricky.got", {});
    const updCount = () => { const k = got(); count.textContent = `${Object.keys(k).filter((w) => k[w]).length} / ${total} got it`; };
    const draw = () => {
      $$("button", bar).forEach((b) => b.classList.toggle("active", b.dataset.g === cur));
      tip.textContent = TRICKY_TIPS[cur] || "";
      list.innerHTML = "";
      const k = got();
      TRICKY[cur].forEach(([word, wrong, right, note, sent]) => {
        const row = el("div", { class: "vocab-row" + (k[word] ? " known" : "") },
          `<div class="tricky-btns"><button class="vocab-say" title="Hear it">🔊</button><button class="vocab-say" title="Slow">🐢</button></div>
           <div class="vocab-main"><b>${esc(word)}</b><span class="tricky-bad">✗ ${esc(wrong)}</span><span class="tricky-good">✓ ${esc(right)}</span>
           <div class="vocab-ex">${esc(note)}</div>
           <div class="tricky-sent"><button class="btn small">▶ sentence</button> <span>${esc(sent)}</span></div></div>
           <label class="vocab-known"><input type="checkbox" ${k[word] ? "checked" : ""}> Got it</label>`);
        const [b1, b2] = $$(".vocab-say", row);
        const said = word.split(" / ")[0];
        b1.addEventListener("click", () => speak(said, { rate: 0.9 }));
        b2.addEventListener("click", () => speak(said, { rate: 0.55 }));
        $(".tricky-sent button", row).addEventListener("click", () => speak(sent, { rate: 0.9 }));
        $("input", row).addEventListener("change", (e) => { const s = got(); s[word] = e.target.checked; store.set("tricky.got", s); row.classList.toggle("known", e.target.checked); updCount(); });
        list.appendChild(row);
      });
    };
    groups.forEach((g) => { const b = el("button", { class: "chip" }, `${esc(g)} <small>${TRICKY[g].length}</small>`); b.dataset.g = g; b.addEventListener("click", () => { cur = g; store.set("tricky.group", g); draw(); }); bar.appendChild(b); });
    updCount();
    draw();
  }

  /* ================= CHECKLISTS ================= */
  function renderChecklist(host, key) {
    const items = CHECKLISTS[key];
    const state = store.get("check." + key, {});
    host.innerHTML = "";
    items.forEach((txt, i) => {
      const lab = el("label", { class: "check" + (state[i] ? " done" : "") }, `<input type="checkbox" ${state[i] ? "checked" : ""}><span>${txt}</span>`);
      $("input", lab).addEventListener("change", (e) => { const s = store.get("check." + key, {}); s[i] = e.target.checked; store.set("check." + key, s); lab.classList.toggle("done", e.target.checked); });
      host.appendChild(lab);
    });
  }

  /* =====================================================================
     DATA
     ===================================================================== */

  const CTW = {
    dance: "We know from drawings that have been preserved in caves for over 10,000 years that early humans performed dances as a group activity. We mi[ght] think th[at] prehistoric peo[ple] concentrated on[ly] on ba[sic] survival. How[ever], it i[s] clear fr[om] the rec[ord] that dan[cing] was important to them. They recorded more drawings of dances than any other group activity.",
    sleep: "Sleep is one of the most important parts of a healthy life. Most adu[lts] need se[ven] to ni[ne] hours ea[ch] night. Dur[ing] sleep, t[he] brain orga[nizes] information fr[om] the d[ay] and sto[res] new memories. People who sleep well are often better at solving problems.",
    bees: "Honeybees play a key role in agriculture. Th[ey] pollinate ma[ny] of t[he] crops th[at] humans e[at], including app[les] and alm[onds]. Without th[em], farmers wo[uld] need t[o] pollinate many plants by hand, which would be slow and expensive.",
  };

  const TRICKY_TIPS = {
    "Vowel traps": "Same consonants, different vowel = different word. Keep short vowels short and long vowels long.",
    "Silent letters": "Some letters are written but never said. Don’t pronounce them.",
    "Swallowed syllables": "Native speakers skip a syllable in these. Saying every letter sounds unnatural.",
    "Word stress": "Put the weight on the BIG part. The other syllables get softer and shorter.",
    "Campus & tour words": "Words that show up again and again in campus and tour sentences.",
    "V / W, TH, Z": "Sounds that get mixed up. Watch your lips and tongue.",
    "Endings -ed / -s": "Endings carry grammar. A missing -ed or -s loses points in Listen & Repeat.",
  };

  const TRICKY = {
    "Vowel traps": [
      ["small", "smool / smaal", "smawl (like “all”)", "Mouth round and open, like “ball, tall, call”. Not the “oo” in “school”.", "There's a small café next to the library."],
      ["school", "iskool / sakool", "skool", "Start straight on the S. No vowel before or between S and K.", "The school is closed on Monday."],
      ["walk / work", "walk = work", "walk = WAWK (no L) · work = WURK", "Walk has an open “aw” and a silent L. Work has the “ur” sound like “bird”.", "I usually walk to work."],
      ["ship / sheep", "both “sheep”", "ship (short i) · sheep (long ee)", "Short i is quick and relaxed. Long ee is stretched with a smile.", "The sheep were carried on a ship."],
      ["live / leave", "both “leev”", "liv (short) · leev (long)", "“I live here” vs “I leave at five”.", "I live near campus, so I leave at eight."],
      ["full / fool", "both “fool”", "fʊl (short) · fool (long)", "Full is short and relaxed, like “book, good, put”.", "The bus was full, so I waited."],
      ["bad / bed", "both “bed”", "bad (mouth wide open) · bed", "For “a” in bad, cat, map: drop your jaw wide.", "The weather was bad, so I stayed in bed."],
      ["coffee", "kofee / kaafi", "KAW-fee", "Open “aw” sound, stress the first part.", "Let's grab a coffee after class."],
      ["law / low", "both “lo”", "law (aw) · low (oh)", "Law is open with no lip movement; low ends with rounded lips.", "The fees are low at the law school."],
      ["food / foot", "both “food”", "food (long oo) · foot (short ʊ)", "Foot, book, look, good, could, would, should = short ʊ.", "The food court is a short walk on foot."],
    ],
    "Silent letters": [
      ["walk / talk", "wolk / tolk", "wawk · tawk", "The L is silent. Same with chalk, calm, half, could, would, should.", "Can we talk while we walk?"],
      ["island", "is-land", "EYE-lund", "The S is silent.", "The island has its own museum."],
      ["listen", "lis-ten", "LIS-un", "The T is silent. Same in often (OFF-un), castle, fasten.", "Please listen to the instructions."],
      ["receipt", "re-sipt", "ri-SEET", "The P is silent.", "Keep your receipt for a refund."],
      ["Wednesday", "wed-nes-day", "WENZ-day", "The first D and the second E are silent. Two syllables.", "The lab meets every Wednesday."],
      ["know / knowledge", "k-now / k-nowledge", "noh · NOL-ij", "Silent K. Same in knee, knife, knock.", "I know the answer."],
      ["honest / hour", "honest with H", "ON-ist · OW-er", "Silent H. So it's “an hour”, “an honest answer”.", "I'll be honest, it took an hour."],
      ["debt / doubt", "debt with B", "det · dowt", "Silent B. Same in climb, thumb, comb.", "I doubt the debt is that big."],
      ["foreign", "for-eg-n", "FOR-in", "The G is silent. Same in sign, design, campaign.", "She studies foreign languages."],
      ["salmon", "sal-mon", "SAM-un", "The L is silent.", "The cafeteria serves salmon on Fridays."],
    ],
    "Swallowed syllables": [
      ["comfortable", "com-for-TAY-ble", "KUMF-tuh-bul", "Three syllables, stress at the start.", "The new chairs are very comfortable."],
      ["vegetable", "ve-ge-TAY-ble", "VEJ-tuh-bul", "Three syllables, not four.", "Fresh vegetables are sold here on weekends."],
      ["interesting", "in-ter-EST-ing", "IN-tris-ting", "Stress the first syllable; the “te” almost disappears.", "That was a really interesting lecture."],
      ["different", "dif-fer-ent", "DIF-rent", "Two syllables in normal speech.", "Each building has a different entrance."],
      ["chocolate", "cho-co-late", "CHOK-lit", "Two syllables. The end is “lit”, not “late”.", "The café sells hot chocolate."],
      ["every", "ev-er-y", "EV-ree", "Two syllables. Same in everyone, everything.", "The shuttle comes every ten minutes."],
      ["family", "fa-mi-ly", "FAM-lee (or FAM-uh-lee)", "Stress the first part, the middle is very light.", "My family visited last weekend."],
      ["camera", "ka-ME-ra", "KAM-ruh", "Stress the first syllable.", "You can't use a camera in the gallery."],
      ["business", "bi-zi-ness", "BIZ-nis", "Two syllables. The “i” after S is silent.", "She's a business major."],
      ["temperature", "tem-pe-ra-ture", "TEM-pruh-chur", "Three syllables; “ture” = chur.", "The temperature will drop tonight."],
    ],
    "Word stress": [
      ["photograph / photography", "same stress", "PHO-to-graph · pho-TOG-ra-phy", "Stress moves when the word grows.", "Photography isn't allowed in this room."],
      ["develop", "DE-ve-lop", "di-VEL-up", "Stress the middle.", "The course helps students develop new skills."],
      ["event", "EE-vent", "i-VENT", "Stress the second part.", "The event starts at seven."],
      ["hotel", "HO-tel", "hoh-TEL", "Stress the end.", "Our hotel is near the station."],
      ["museum", "MEW-zee-um", "mew-ZEE-um", "Stress the middle.", "The museum is closed for repairs."],
      ["economy / economic", "same stress", "i-KON-uh-mee · ek-uh-NOM-ik", "Stress moves.", "The economy grew last year."],
      ["record (noun / verb)", "same stress", "REC-ord (a thing) · re-CORD (to do)", "Nouns stress the front, verbs stress the back. Same: present, project, increase.", "Please record your answer now."],
      ["percent", "PER-cent", "per-SENT", "Stress the second part.", "Ninety percent of students live on campus."],
      ["engineer", "en-JI-neer", "en-juh-NEER", "Stress the end. Same with volunteer, career.", "My brother is a civil engineer."],
      ["advertisement", "ad-ver-TIZE-ment", "ad-VER-tis-ment (US also ad-ver-TIZE-ment)", "Either is fine. Just pick one and say it clearly.", "I saw an advertisement for the job."],
    ],
    "Campus & tour words": [
      ["library", "li-berry / lai-bre-ry", "LY-brer-ee", "Say both Rs: li-BRA-ry, not li-BE-rry.", "The library is open until midnight."],
      ["schedule", "she-dule", "SKEJ-ool (US)", "Starts with SK in American English.", "Check the schedule for your class time."],
      ["professor", "PRO-fes-sor", "pruh-FES-er", "Stress the middle.", "The professor posted the slides online."],
      ["semester", "se-mes-ter (flat)", "suh-MES-ter", "Stress the middle.", "Registration for next semester opens today."],
      ["campus", "kaam-pus", "KAM-pus", "Short open “a” like cat.", "The campus tour starts at ten."],
      ["auditorium", "au-di-to-rium", "aw-dih-TOR-ee-um", "Stress the TOR.", "The talk is in the main auditorium."],
      ["cafeteria", "ca-fe-te-ria", "kaf-uh-TEER-ee-uh", "Stress TEER.", "Lunch is served in the cafeteria."],
      ["laboratory", "la-bo-ra-to-ry", "LAB-ruh-tor-ee", "Most people just say “lab”.", "Safety glasses are required in the laboratory."],
      ["exhibit", "eks-hi-bit", "ig-ZIB-it", "The X sounds like GZ; the H is silent.", "The new exhibit opens on Friday."],
      ["entrance", "en-TRANCE", "EN-truns", "Stress the first part.", "Please use the side entrance."],
      ["February", "feb-ru-ary", "FEB-roo-air-ee (FEB-yoo-air-ee is fine)", "Four syllables.", "The program begins in February."],
      ["area", "a-ree-a / air-ya", "AIR-ee-uh", "Three syllables.", "This area is for quiet study."],
    ],
    "V / W, TH, Z": [
      ["very / wary", "very = wery", "VER-ee (top teeth on lower lip)", "V: teeth touch lip and buzz. W: round lips, no teeth.", "The view is very nice."],
      ["west / vest", "both the same", "west (round lips) · vest (teeth on lip)", "Practice: “We visit the west wing.”", "The west wing has a new vending machine."],
      ["volunteer", "wo-lun-teer", "vol-un-TEER", "Start with V, stress the end.", "We need volunteers for Saturday."],
      ["three / tree", "tree", "three (tongue between teeth)", "TH: put the tip of the tongue between your teeth and blow.", "There are three trees by the gate."],
      ["think / sink", "tink / sink", "think", "Tongue out a little for TH.", "I think the store is open."],
      ["the / these / that", "da / dese / dat", "voiced TH (tongue out + buzz)", "Light and quick in sentences, but still TH.", "These are the books that I need."],
      ["clothes", "clo-thes / close-iz", "klohz (or klohðz)", "One syllable. Saying “close” is fine.", "Bring warm clothes for the trip."],
      ["zoo / zero", "joo / jero", "zoo · ZEER-oh", "Z buzzes like a bee, it is not J.", "The zoo is free for children under ten."],
      ["busy", "bu-ssy", "BIZ-ee", "The S sounds like Z and the U like “i”.", "The office is busy in the morning."],
      ["usually", "u-su-al-ly", "YOO-zhoo-uh-lee", "The S is “zh” as in measure.", "I usually study in the evening."],
    ],
    "Endings -ed / -s": [
      ["asked", "ask / as-ked", "askt", "-ed after k, p, s, sh, ch, f = /t/. One syllable.", "She asked about the deadline."],
      ["walked / stopped", "walk-ed / stop", "wawkt · stopt", "/t/ ending, one syllable.", "We stopped and walked to the museum."],
      ["planned / opened", "plan / o-pen-ed", "pland · OH-pund", "-ed after voiced sounds = /d/.", "The store opened early as planned."],
      ["wanted / needed", "want / need", "WON-tid · NEE-did", "Only after T or D, -ed is an extra syllable “id”.", "We needed more chairs than we wanted."],
      ["students", "student", "STOO-dunts", "Say the final -ts.", "All students must show their ID."],
      ["classes / buses", "class / bus", "KLASS-iz · BUS-iz", "After s, sh, ch, x, z: -es adds a syllable “iz”.", "Some classes take the campus buses."],
      ["months", "mons / month", "munths", "Hard cluster: say “mun” + “ths”. “Munts” is OK if TH is hard.", "The program lasts six months."],
      ["clothes / texts", "clo / tex", "klohz · teksts", "Don't drop the end consonants.", "I sent you two texts."],
      ["helped", "help / hel-ped", "helpt", "One syllable, ends with /t/.", "The librarian helped me find the book."],
      ["dogs / cats", "dog / cat", "dogz · kats", "-s after voiced = /z/, after voiceless = /s/.", "Dogs and cats are not allowed inside."],
    ],
  };

  const VOCAB = {
    "Academic verbs": [
      ["acquire", "get, gain", "Children acquire language quickly."],
      ["alter", "change", "Farming altered the landscape."],
      ["attribute (to)", "say it is caused by", "Scientists attribute the decline to climate change."],
      ["accumulate", "build up, collect", "Sediment accumulates on the sea floor."],
      ["comprise", "be made up of", "The colony comprises thousands of ants."],
      ["contribute (to)", "help cause", "Pollution contributes to the problem."],
      ["decline", "decrease, go down", "The population declined after the drought."],
      ["derive (from)", "come from, get from", "Many English words derive from Latin."],
      ["diminish", "reduce, become smaller", "The river's flow diminished in summer."],
      ["emerge", "appear, come out", "New species emerged after the ice age."],
      ["enhance", "improve, increase", "Irrigation enhanced crop yields."],
      ["exhibit", "show, display", "The fossils exhibit features of both birds and reptiles."],
      ["facilitate", "make easier", "Rivers facilitated trade between cities."],
      ["hinder", "block, slow down", "Cold weather hinders plant growth."],
      ["indicate", "show, suggest", "The data indicate a rise in temperature."],
      ["persist", "continue, last", "The tradition persisted for centuries."],
      ["undergo", "experience, go through", "Caterpillars undergo a complete change."],
      ["yield", "produce, give", "The experiment yielded surprising results."],
    ],
    "Adjectives": [
      ["abundant", "plentiful, a lot of", "Fish were abundant in the lake."],
      ["adequate", "enough", "The plants did not get adequate water."],
      ["arbitrary", "random, without reason", "The border was drawn in an arbitrary way."],
      ["comparable", "similar", "The two sites are comparable in size."],
      ["crucial", "very important, essential", "Water is crucial for early growth."],
      ["distinct", "clearly different, separate", "The islands have distinct bird species."],
      ["dominant", "most powerful, main", "Oak became the dominant tree."],
      ["feasible", "possible, practical", "The plan was not economically feasible."],
      ["inevitable", "certain to happen", "Erosion of the cliff is inevitable."],
      ["notable", "important, worth noticing", "A notable exception is the platypus."],
      ["primary", "main, first", "The primary cause was overhunting."],
      ["rudimentary", "basic, simple", "Early tools were rudimentary."],
      ["scarce", "rare, not enough", "Food becomes scarce in winter."],
      ["subsequent", "later, following", "Subsequent studies confirmed the result."],
      ["substantial", "large, considerable", "There was a substantial increase in trade."],
      ["vast", "very large", "Vast forests once covered the region."],
      ["vulnerable", "easily harmed", "Young birds are vulnerable to predators."],
    ],
    "Science & nature": [
      ["adapt", "change to fit", "Desert plants adapt to dry conditions."],
      ["predator / prey", "hunter / hunted animal", "Wolves are predators; deer are their prey."],
      ["habitat", "natural home", "Wetland habitats are disappearing."],
      ["species", "type of animal or plant", "Over 300 species live on the reef."],
      ["organism", "living thing", "Bacteria are single-celled organisms."],
      ["extinct", "no longer existing", "Mammoths became extinct about 4,000 years ago."],
      ["fertile", "good for growing", "Volcanic soil is very fertile."],
      ["erosion", "slow wearing away", "Wind erosion shaped the rocks."],
      ["sediment", "sand, mud that settles", "Layers of sediment formed the rock."],
      ["evaporation", "liquid turning into gas", "Evaporation cools the air."],
      ["climate", "long-term weather pattern", "The climate became drier."],
      ["mammal", "warm-blooded animal that feeds milk", "Whales are mammals, not fish."],
      ["migrate", "move to another area (seasonally)", "Many birds migrate south in autumn."],
      ["pollinate", "carry pollen between flowers", "Bees pollinate fruit trees."],
      ["hypothesis", "proposed explanation", "The data supported the hypothesis."],
      ["phenomenon", "event, occurrence", "Northern lights are a natural phenomenon."],
    ],
    "History & society": [
      ["ancient", "very old", "Ancient Egyptians built pyramids."],
      ["civilization", "advanced society", "The Maya civilization had a writing system."],
      ["settlement", "place where people live", "Early settlements grew near rivers."],
      ["agriculture", "farming", "Agriculture allowed people to stay in one place."],
      ["artifact", "object made by people long ago", "Archaeologists found tools and other artifacts."],
      ["empire", "group of lands under one ruler", "The empire stretched across Asia."],
      ["colony", "land controlled by another country", "The colony traded with Europe."],
      ["trade", "buying and selling", "Salt was a valuable trade good."],
      ["innovation", "new idea or invention", "The printing press was a key innovation."],
      ["urban / rural", "city / countryside", "People moved from rural to urban areas."],
      ["prosperity", "wealth, success", "Trade brought prosperity to the port."],
      ["decline (of a society)", "fall, weakening", "Drought may explain the city's decline."],
      ["labor", "work, workers", "Factories needed cheap labor."],
      ["immigrant", "person who moves to a new country", "Immigrants brought new customs."],
    ],
    "Daily life texts": [
      ["due", "must be done / paid by", "The assignment is due Friday."],
      ["deadline", "last possible time", "The deadline to register is May 1."],
      ["enroll", "sign up, register", "Enroll in the course online."],
      ["postpone", "move to a later time", "The meeting has been postponed."],
      ["cancel", "stop, call off", "Tonight's event is cancelled."],
      ["resume", "start again", "Regular hours resume Monday."],
      ["refund", "money given back", "Bring your receipt for a full refund."],
      ["valid", "acceptable, still usable", "Your ID must be valid."],
      ["expire", "stop being valid", "The coupon expires on June 30."],
      ["complimentary", "free", "Complimentary coffee is available."],
      ["mandatory", "required", "Attendance is mandatory for all staff."],
      ["optional", "not required", "The review session is optional."],
      ["available", "free to use / can be gotten", "Rooms are available on the 2nd floor."],
      ["reminder", "message to help you remember", "This is a reminder about tomorrow's quiz."],
      ["notify", "tell, inform", "Please notify the front desk of any changes."],
      ["reschedule", "change the time of", "Can we reschedule for Thursday?"],
      ["maintenance", "repairs, upkeep", "The elevator is closed for maintenance."],
      ["submit", "hand in, send", "Submit your form by email."],
    ],
    "Signal words": [
      ["however / nevertheless", "but (contrast)", "The plan was cheap. However, it was slow."],
      ["whereas / while", "but in contrast", "Cities are warm, whereas the countryside is cool."],
      ["in contrast / by contrast", "showing a difference", "By contrast, rural areas cool quickly."],
      ["therefore / thus", "so (result)", "The soil was poor; thus, crops failed."],
      ["consequently / as a result", "because of this", "Prices rose. Consequently, sales fell."],
      ["due to / owing to", "because of", "The game was delayed due to rain."],
      ["moreover / furthermore", "also, in addition", "It is cheap. Moreover, it is fast."],
      ["for instance", "for example", "Some animals, for instance bats, use echoes."],
      ["similarly / likewise", "in the same way", "Likewise, birds return to the same nest."],
      ["although / even though", "despite the fact that", "Although it was cold, they continued."],
      ["despite / in spite of", "without being stopped by", "Despite the drought, the tree survived."],
      ["namely", "that is, specifically", "One factor, namely cost, was ignored."],
      ["initially", "at first", "Initially, the idea was rejected."],
      ["eventually", "in the end, finally", "Eventually, the species recovered."],
    ],
  };

  const QUIZ = {
    vocab: [
      { text: "The new irrigation system greatly enhanced the region's harvests.", q: "The word “enhanced” is closest in meaning to:", choices: ["improved", "measured", "replaced", "delayed"], a: 0, why: "Irrigation + greatly → something good happened. Improved fits: “greatly improved the harvests”." },
      { text: "Food becomes scarce in winter, so many animals migrate or hibernate.", q: "The word “scarce” is closest in meaning to:", choices: ["expensive", "frozen", "hard to find", "unhealthy"], a: 2, why: "Animals leave or sleep → not enough food. “Expensive” is a real-life meaning trap." },
      { text: "Many scholars attribute the city's decline to a long period of drought.", q: "The phrase “attribute … to” is closest in meaning to:", choices: ["compare with", "explain as caused by", "protect from", "describe as unrelated to"], a: 1, why: "Attribute X to Y = say Y caused X." },
      { text: "The early tools were rudimentary, made from a single stone with one sharp edge.", q: "The word “rudimentary” is closest in meaning to:", choices: ["basic", "decorative", "heavy", "valuable"], a: 0, why: "“A single stone with one sharp edge” describes something simple → basic." },
      { text: "Rivers facilitated trade by allowing heavy goods to travel long distances cheaply.", q: "The word “facilitated” is closest in meaning to:", choices: ["prevented", "made easier", "taxed", "followed"], a: 1, why: "“Allowing heavy goods to travel cheaply” → made trade easier. “Prevented” is the opposite." },
      { text: "Despite repeated attempts to remove it, the plant persisted along the riverbanks.", q: "The word “persisted” is closest in meaning to:", choices: ["disappeared", "spread quickly", "continued to exist", "changed color"], a: 2, why: "“Despite attempts to remove it” → it stayed. B adds information (“quickly”) not in the sentence." },
      { text: "Fossils of sea creatures are abundant in the desert rocks, showing the area was once underwater.", q: "The word “abundant” is closest in meaning to:", choices: ["rare", "plentiful", "damaged", "hidden"], a: 1, why: "Many fossils are the evidence → plentiful. Rare is the opposite trap." },
      { text: "Subsequent studies confirmed the original findings.", q: "The word “subsequent” is closest in meaning to:", choices: ["earlier", "later", "smaller", "official"], a: 1, why: "Studies that confirm the original ones must come after → later." },
    ],
    daily: [
      { title: "Text 1: Notice", text: "Municipal Charter\nSign up for paperless billing statements today.\nSafe, convenient, easy. Enroll in paperless billing to receive monthly savings account statements in an electronic PDF document. Access your Municipal Charter account through the mobile app and select account preferences in the upper right-hand corner to enroll.",
        q: "What type of business issued the notice?", choices: ["An Internet provider", "A computer company", "A paper company", "A bank"], a: 3, why: "“Savings account statements” = a bank. “Paperless” and “PDF” are keyword traps for paper / computer companies." },
      { q: "How can customers sign up?", choices: ["By visiting a branch office", "Through account preferences in the mobile app", "By mailing a paper form", "By calling customer service"], a: 1, why: "Scan for “enroll”: the last sentence says to use the mobile app → account preferences." },
      { title: "Text 2: Text messages", text: "Maya (4:12 pm): Still on for the study session at 6?\nLeo (4:15 pm): Yes, but the library closes early today 😩\nMaya (4:16 pm): Ugh. My place then? I'll order pizza.\nLeo (4:17 pm): Perfect. I'll bring the practice exams.",
        q: "Why does Maya suggest meeting at her place?", choices: ["She wants to cook dinner for Leo", "The library will close before they finish", "Leo forgot the practice exams", "Her apartment is closer to campus"], a: 1, why: "Leo says the library closes early → “My place then?” is the solution. The other choices are not in the text." },
      { q: "What will Leo most likely bring?", choices: ["Pizza", "Library books", "Practice exams", "His laptop"], a: 2, why: "Detail question: “I’ll bring the practice exams.” Pizza is what Maya will order (wrong-person trap)." },
      { title: "Text 3: Café sign", text: "Campus Café: Holiday Hours\nFrom Dec 20 to Jan 3 the café will be open 9 a.m. – 2 p.m. Hot food will not be available; sandwiches and drinks only. Meal-plan cards can still be used. Regular hours resume Jan 4.",
        q: "What is the main purpose of the sign?", choices: ["To advertise a new sandwich menu", "To announce that the café is closing permanently", "To inform customers about temporary changes", "To explain how to buy a meal plan"], a: 2, why: "Purpose = the big picture: holiday hours, limited food, back to normal Jan 4 → temporary changes." },
      { q: "What is true about the holiday period?", choices: ["Students can still pay with meal-plan cards", "The café will serve hot breakfasts", "The café will be open in the evening", "Drinks will not be sold"], a: 0, why: "“Meal-plan cards can still be used.” Each wrong choice contradicts the sign." },
    ],
    academic: [
      { q: "What is the passage mainly about?", choices: ["Why asphalt is a poor building material", "The causes and effects of urban heat islands and ways cities respond", "How plants and soil hold water in rural areas", "Why elderly people are in danger during heat waves"], a: 1, why: "Main idea covers all 3 paragraphs: cause → effects → responses. A, C and D are single details (too narrow)." },
      { q: "According to the passage, why do cities stay warm after sunset?", choices: ["Air conditioners release hot air at night", "Building materials release stored heat slowly", "There is less wind in cities at night", "Cities have fewer clouds than the countryside"], a: 1, why: "Scan for “sunset”: materials “release that heat slowly at night”. A is distorted (AC is linked to energy use, not night heat). C and D are not in the text." },
      { q: "The word “release” in the passage is closest in meaning to:", choices: ["give off", "hold back", "measure", "reduce"], a: 0, why: "Absorb during the day → release at night = give off. Plug it back in: “give off that heat slowly”." },
      { q: "What can be inferred from the passage about areas with many plants?", choices: ["They never experience heat waves", "They tend to be cooler than areas covered in concrete", "They use more air conditioning than cities", "They have completely solved air pollution"], a: 1, why: "Evaporation from plants and soil cools the air → small, safe inference. A and D are too extreme (never, completely)." },
      { q: "Why does the author mention white rooftops?", choices: ["To give an example of how cities are responding", "To explain the main cause of the heat island effect", "To argue that all buildings should be painted white", "To contrast rural and urban architecture"], a: 0, why: "Purpose question: paragraph 3 starts “Several cities have begun to respond. Some paint rooftops white…” → an example of a response. C is too strong." },
    ],
    readingTraps: [
      { text: "Many early bicycles had a very large front wheel. This design allowed riders to travel faster, because each turn of the pedals moved the bike farther. However, the high seat made falls common and sometimes dangerous.",
        q: "Why did early bicycles have a large front wheel?", choices: ["Because falls were common", "To let riders travel faster", "Because large wheels were cheaper to build", "Because all riders preferred high seats"], a: 1, why: "A = wrong detail (true, but it’s a result, not the reason). C = not in the text. D = too extreme (“all”)." },
      { q: "Which statement is supported by the passage?", choices: ["Riding these bicycles could be risky", "Riders were always injured", "Modern bicycles are much safer", "The high seat allowed faster travel"], a: 0, why: "“Sometimes dangerous” → could be risky. B extreme (“always”). C true in real life but not in the text. D distorted: speed came from the wheel, not the seat." },
      { text: "Some studies suggest that drinking coffee in moderation may lower the risk of certain diseases. However, researchers warn that these results do not prove that coffee itself is the cause.",
        q: "What can be inferred about the studies?", choices: ["They prove that coffee prevents disease", "Everyone should drink more coffee", "Their findings are not completely certain", "Coffee is harmful to most people"], a: 2, why: "“May lower” + “do not prove” → not certain. A = too strong. B = extreme advice. D = not in text and opposite in tone." },
    ],
    car: [
      { audio: "Woman: Didn't I just see you in the library an hour ago?", q: "Choose the best response.", choices: ["As a matter of fact, I was returning a book.", "Yes, you can find it in the reference section.", "I don't think I'll have enough time to do that.", "Actually, I think I can get there a little earlier."], a: 0, why: "Yes/no question answered indirectly. “I was returning a book” = yes, and explains why. B repeats the library topic but answers a different question." },
      { audio: "Man: When is the biology assignment due?", q: "Choose the best response.", choices: ["In the science building.", "Not until next Friday.", "Yes, I already finished it.", "Professor Lane assigned it."], a: 1, why: "“When” → a time. A = where, C = yes/no, D = who." },
      { audio: "Woman: Why don't we grab lunch after class?", q: "Choose the best response.", choices: ["Because I was hungry.", "Sounds good. How about the new café?", "I had lunch at noon yesterday.", "The class is in Room 4."], a: 1, why: "“Why don’t we…?” is a suggestion, not a real why-question. Trap: A answers “why” literally." },
      { audio: "Man: Who's giving the talk on Thursday?", q: "Choose the best response.", choices: ["It starts at three o'clock.", "In the main auditorium.", "A visiting professor from Chicago, I think.", "I really enjoyed it."], a: 2, why: "“Who” → a person. D is the wrong tense (talk hasn’t happened yet)." },
      { audio: "Woman: Could you turn the music down a little?", q: "Choose the best response.", choices: ["Oh, sorry. Is this better?", "I bought it last week.", "Yes, it's my favorite band.", "I'll turn left at the corner."], a: 0, why: "A request → respond to the request. D reuses “turn” with a different meaning." },
      { audio: "Man: I can't believe how cold it is today.", q: "Choose the best response.", choices: ["I'll believe it when I see it.", "I know, I should have worn a heavier coat.", "It's colder in the library.", "No, I don't have a cold."], a: 1, why: "A statement/complaint → agree and react. D plays on “cold” (illness)." },
      { audio: "Woman: Have you decided which classes to take next semester?", q: "Choose the best response.", choices: ["I'm still choosing between chemistry and art history.", "The semester starts in January.", "Yes, the classroom is very big.", "I decided to take the bus."], a: 0, why: "Indirect “not yet” with extra information. That’s the typical correct style." },
      { audio: "Man: Where did you park your bike?", q: "Choose the best response.", choices: ["About ten minutes ago.", "It was a birthday present.", "Right next to the bookstore.", "I usually ride it to class."], a: 2, why: "“Where” → a place." },
    ],
    conv: [
      { audio: "Narrator: Listen to a conversation.\nWoman: Need anything from the supermarket?\nMan: Huh? Aren't we getting ready to go see that play in a few minutes?\nWoman: That's tomorrow.\nMan: Oh. Wow, I'd forget my head if it wasn't screwed on. Guess I don't need to change my clothes after all.\nWoman: So, you weren't planning to prepare dinner?\nMan: No, but I can. What do you want?\nWoman: Just something light and healthy. So, can you go shopping instead?\nMan: Yeah, sure. How about salmon and salad? Want anything else?\nWoman: No, that's good. Thanks!",
        q: "What does the woman imply that she was about to do?", choices: ["See a play", "Change her clothes", "Go shopping", "Eat dinner"], a: 2, why: "Her first line: “Need anything from the supermarket?” → she was going shopping. The play and clothes belong to the man’s confusion." },
      { q: "What will the man probably do next?", choices: ["Get ready for the play", "Buy food for dinner", "Change his clothes", "Call the theater"], a: 1, why: "Prediction: she asks him to go shopping instead, he agrees: salmon and salad." },
      { audio: "Narrator: Listen to a conversation in a bookstore.\nWoman: Hi, I'd like to return this textbook. I bought the wrong edition.\nMan: Sure. Do you have your receipt?\nWoman: Um, I think I threw it away. But I paid with my student card.\nMan: That's fine, I can look it up. Oh, but it looks like you wrote your name inside the cover.\nWoman: Just in pencil. I can erase it.\nMan: Okay, if you erase it, I can give you a full refund. The correct edition is on the shelf behind you.",
        q: "Why is the woman at the bookstore?", choices: ["To buy a new student card", "To return a book she bought by mistake", "To complain about the price of textbooks", "To find her lost receipt"], a: 1, why: "Purpose is said in her first sentence: return it, wrong edition." },
      { q: "What will the woman probably do next?", choices: ["Look for her receipt at home", "Pay with a credit card", "Erase her name from the book", "Ask for a different book"], a: 2, why: "The refund depends on erasing her name; she already said she can. (Getting the right edition comes after.)" },
    ],
    ann: [
      { audio: "Narrator: Listen to an announcement in a classroom.\nMan: Good afternoon, everyone. I am excited to inform you that Dr. Cynthia Palmer, a renowned expert in environmental science, will be giving a guest lecture next Monday at 2 P.M. in Waldman Auditorium. Dr. Palmer will discuss the latest advancements in sustainable energy solutions and their impact on global climate change. Due to her popularity and the high interest in her work, I highly recommend arriving early to secure a seat.",
        q: "What is the announcement about?", choices: ["A guest lecture", "A different location for a class", "Requirements for a class", "A new university science course"], a: 0, why: "Purpose in the first sentence: a guest lecture by Dr. Palmer." },
      { q: "What does the speaker recommend?", choices: ["Reading about climate change beforehand", "Arriving early", "Registering online", "Bringing questions for Dr. Palmer"], a: 1, why: "Suggestion at the end: “I highly recommend arriving early to secure a seat.”" },
      { audio: "Narrator: Listen to an announcement in a dormitory.\nWoman: Attention, residents of Maple Hall. Tomorrow morning, from eight to eleven, the water will be shut off on floors two and three while plumbers replace old pipes. If you need to shower, the first-floor bathrooms will stay open. We also suggest filling a water bottle tonight. We're sorry for the inconvenience, and thank you for your patience.",
        q: "What is the main purpose of the announcement?", choices: ["To introduce new plumbers", "To inform residents of a temporary water shut-off", "To ask residents to save water", "To announce that bathrooms are being renovated"], a: 1, why: "Purpose: water off tomorrow morning on two floors. C is a detail twisted into a general request." },
      { q: "Which floors will be affected?", choices: ["Only the first floor", "Floors one and two", "Floors two and three", "Every floor"], a: 2, why: "Wrong-detail trap: the first floor is mentioned, but it’s the one that stays open." },
      { q: "What does the speaker suggest doing tonight?", choices: ["Showering on the third floor", "Filling a water bottle", "Moving to another dorm", "Contacting the plumbers"], a: 1, why: "“We also suggest filling a water bottle tonight.”" },
    ],
    talk: [
      { audio: "Narrator: Listen to a talk on a podcast about psychology.\nWoman: Did you see that new thriller movie that came out last week? I did and loved it. The action, the plot twists. I was totally captivated. Time just flew by. Not a single thought occurred to me that was unrelated to the movie. What I experienced is what psychologists call hard fascination. Hard fascination means intense focus and concentration. Whether it's TV programs, video games, hard fascination is all too easy to come by in this modern world.\nWoman: There's another type of fascination: soft fascination. There's still effortless attention, meaning that no special effort is required for you to stay focused, but there's still room for other thoughts. When I take a walk in the park and look at the flowers and trees, for example, I might be thinking in the back of my mind about my dinner plans.\nWoman: Now, one thing to know is hard fascination causes mental fatigue. The mind is so intensely focused that it gets tired fast. What follows mental fatigue? You might find yourself easily distracted, irritable, and stressed. Soft fascination, in contrast, engages a different part of the brain, the Default Mode Network, which soothes the mind and helps combat mental fatigue. So next time you feel like your mind is on overload, turn off the TV, put down your phone. Take a walk, or simply sit and stare at the clouds.",
        q: "Why does the speaker mention a movie?", choices: ["To compare different types of movies", "To introduce a concept in psychology", "To explain how movies affect emotions", "To encourage listeners to watch more movies"], a: 1, why: "Function: the movie story leads straight into “What I experienced is what psychologists call hard fascination.”" },
      { q: "What is the talk mainly about?", choices: ["How thriller movies are made", "Two kinds of fascination and how they affect the mind", "Why video games are harmful", "The structure of the human brain"], a: 1, why: "Main idea = hard vs. soft fascination and their effects. C is too strong; D is too broad." },
      { q: "According to the speaker, what is a result of hard fascination?", choices: ["Mental fatigue", "Better sleep", "More creative thinking", "Stronger memory"], a: 0, why: "Detail + definition: “hard fascination causes mental fatigue.”" },
      { q: "What does the speaker suggest listeners do when their mind feels overloaded?", choices: ["Watch a relaxing movie", "Play a calm video game", "Take a walk or look at the clouds", "Concentrate harder on one task"], a: 2, why: "Advice at the end. A and B are hard-fascination activities, the opposite of the advice." },
    ],
  };

  const BAS = [
    { ctx: "What was the highlight of your trip?", pre: ["The"], words: ["tour guides", "who", "showed us around", "the", "old city", "were"], extra: "was", post: ["fantastic."], full: "The tour guides who showed us around the old city were fantastic.", tip: "Split pattern: the “who…” clause sits between the subject and the verb. Plural ‘guides’ → ‘were’." },
    { ctx: "Where is Professor Kim's office? I can't find it.", words: ["I", "can", "show you", "where", "her office", "is"], extra: "does", end: ".", full: "I can show you where her office is.", tip: "Embedded clause = normal order: where + subject + verb." },
    { ctx: "Did the guide tell you anything about the schedule?", words: ["He", "explained", "where", "we'd be", "stopping", "for lunch"], extra: "did", end: ".", full: "He explained where we'd be stopping for lunch.", tip: "You missed ‘where’ in your notes. ‘Explained’ needs an object, here a where-clause." },
    { ctx: "Have you heard anything about the system crash?", words: ["I emailed them", "to see", "if", "they knew", "what", "caused", "the crash"], extra: "did", end: ".", full: "I emailed them to see if they knew what caused the crash.", tip: "Two boundary words: if…, what… ‘What’ is the subject of ‘caused’." },
    { ctx: "How was the new restaurant last night?", words: ["I didn't", "enjoy", "the atmosphere", "because", "the music", "was", "too loud"], extra: "were", end: ".", full: "I didn't enjoy the atmosphere because the music was too loud.", tip: "‘Enjoy’ needs an object before ‘because’. Music (singular) → was." },
    { ctx: "I need to return these books today.", words: ["Do", "you know", "what time", "the library", "closes"], extra: "does", end: "?", full: "Do you know what time the library closes?", tip: "Question mark → helper first (Do). But inside: ‘what time the library closes’ (no ‘does’)." },
    { ctx: "Why did you decide to move out of the city?", words: ["I wanted", "to find", "a", "far quieter", "place", "to live"], extra: "living", end: ".", full: "I wanted to find a far quieter place to live.", tip: "‘a place to live’ = noun + infinitive." },
    { ctx: "Did the customer ever get her order?", words: ["I promised", "to send", "her", "a replacement", "by", "the end", "of the day"], end: ".", full: "I promised to send her a replacement by the end of the day.", tip: "promise + to + verb; ‘by the end of the day’ = time chunk at the end." },
    { ctx: "When did you all first meet?", words: ["It was", "the weekend", "when", "we all", "met", "at the café"], extra: "did", end: ".", full: "It was the weekend when we all met at the café.", tip: "‘When’ connects the time noun to its description." },
    { ctx: "Can you recommend a good place to study?", words: ["The café", "that", "we found", "last week", "is", "really quiet"], extra: "are", end: ".", full: "The café that we found last week is really quiet.", tip: "Describing ‘that’ after a noun. Main verb ‘is’ comes after the whole description." },
    { ctx: "I'm thinking about joining the photography club.", words: ["Have", "you", "asked", "when", "their next meeting", "is"], extra: "does", end: "?", full: "Have you asked when their next meeting is?", tip: "Statement → reply is a question. Helper ‘Have’ + subject, then embedded normal order." },
  ];

  const EMAIL_TYPES = [
    { name: "1 · Request help / action", when: "You need something: help with a course, information, a repair, an opportunity.",
      b: [["explain the situation", "I recently [situation], and I wanted to reach out for your help."], ["what you need", "Specifically, what I need help with is…"], ["make the request", "Would you be available to [action]? / I was wondering if you could [request]."]],
      tr: "Because of that, … / With that in mind, …", tip: "Requests are questions or conditionals (“Would you…?”, “I was wondering if…”). Never commands." },
    { name: "2 · Feedback / complaint", when: "You attended or used something (event, service, product) and share thoughts + a suggestion.",
      b: [["describe the experience", "I recently had the chance to [attend/visit/try] …, and I wanted to share my thoughts."], ["what needs improvement", "However, I did notice that…"], ["suggest a change", "One idea that might help is…"]],
      tr: "That said, … / Even so, …", tip: "Describe, don’t judge: “the sound could have been better”, not “the sound was terrible”." },
    { name: "3 · Give advice", when: "A friend has a decision or problem and asks for your opinion.",
      b: [["acknowledge", "I can see why you’re having a hard time deciding."], ["your perspective", "In my opinion, [option] would be a good choice because…"], ["next step / alternative", "Have you thought about [alternative]?"]],
      tr: "At the same time, … / Regardless of what you choose, …", tip: "Invent a quick personal story: “When I was choosing my major last year, I…”" },
    { name: "4 · Invite / recruit", when: "You’re organizing something and want the person to join or help.",
      b: [["explain the event", "I’m writing to let you know about…"], ["why them / what’s needed", "The reason I thought of you is that…"], ["invite", "Would you be interested in joining us? Please let me know by [day]."]],
      tr: "That’s why I’m reaching out. / So here’s what I’m thinking:", tip: "Make it sound like an opportunity, not a chore." },
    { name: "5 · Decline / disagree / constraint", when: "You must say no, explain a conflict, or propose a compromise.",
      b: [["acknowledge their position", "I understand how important this is to you, and I wish I could help."], ["explain the constraint", "Unfortunately, [reason] makes it difficult to…"], ["offer an alternative", "What I can do instead is… / Would it help if we…?"]],
      tr: "That said, I do want to find a solution.", tip: "Lead with the fact, not a long apology. Then move quickly to the solution, and make it active (you still help)." },
  ];

  const EMAIL_PROMPTS = [
    { type: "Type 2 + 1 · Feedback & request (official ETS sample)", to: "the editor of the magazine",
      scenario: "A new poetry magazine has asked its readers for submissions, and you decided to submit two of your poems. However, you had a problem using the online submission form, and you are not certain that your submissions were received.",
      bullets: ["Tell the editor what you like about the new magazine.", "Describe the problem you experienced.", "Ask about the status of your submissions."],
      model: "Dear Editor,\n\nI hope you are doing well. I recently read the first issue of Sunshine Poetry Magazine, and I really enjoyed it. I especially liked the variety of voices, from student writers to well-known poets, and the clean, simple layout.\n\nUnfortunately, I had a problem when I tried to submit two of my poems last night. After I uploaded the files and clicked “Submit,” the page kept loading for several minutes and never showed a confirmation message. Because of this, I am not sure whether my poems were received.\n\nCould you please let me know if my submissions arrived? If they did not, I would be happy to send them again by email as attachments.\n\nThank you for your time, and I look forward to hearing from you.\n\nBest regards,\nSam" },
    { type: "Type 1 · Report a problem & request (your Dr. Lin practice)", to: "Dr. Lin, the course coordinator",
      scenario: "You are taking an online digital marketing course. Several of the video lessons do not load properly, and you are worried about falling behind.",
      bullets: ["Describe the technical problems.", "Explain how they are affecting your learning.", "Ask how you can complete the course."],
      model: "Dear Dr. Lin,\n\nI hope you are doing well. I am enrolled in your Digital Marketing course, and I am writing to report a technical problem with some of the video lessons.\n\nSeveral videos in Week 3, especially the ones on SEO and paid advertising, do not load at all. Others stop halfway through, so I cannot watch the full lesson.\n\nThis is affecting my progress because these lessons are required before the next unit. As a result, I have not been able to complete the Week 3 quiz or start preparing for the group project.\n\nWould it be possible to re-upload the videos? If that is not possible right away, could you share the lecture slides or transcripts so that I can study the same content? I would also be happy to attend an office hour.\n\nThank you for your help.\n\nSincerely,\nSam" },
    { type: "Type 5 · Decline & suggest another time (Magoosh)", to: "your friend Mia",
      scenario: "Your friend Mia has invited you to her birthday dinner next weekend. You cannot attend because of another commitment.",
      bullets: ["Thank her for the invitation.", "Explain why you can't attend.", "Suggest another time to meet up."],
      model: "Hi Mia!\n\nHappy early birthday! Thank you so much for the invitation. I had a big smile on my face when I got your message, and I really wish I could be there.\n\nUnfortunately, I won't be able to come next weekend. My cousin is getting married, so I'll be flying home on Friday to be part of the wedding. I'm so sorry to miss your celebration.\n\nHowever, I really want to celebrate with you. Would it work for you to meet for lunch on the last Saturday of the month? I'd love to take you to that new Thai place downtown, my treat!\n\nI'm really hoping we can meet up soon!\n\nTake care,\nSam" },
    { type: "Type 1 / 4 · Ask for a donation (your supermarket practice)", to: "Mr. Drew, the manager of a local supermarket",
      scenario: "Your class is organizing a charity event to help homeless people in your city. You want to ask a local supermarket for support.",
      bullets: ["Describe the event.", "Explain what kind of help you need.", "Invite the manager to the event and ask for contact details."],
      model: "Dear Mr. Drew,\n\nMy name is Sam, and I am writing on behalf of my class at Riverside College. On December 12, we are holding a charity event at the community center to provide meals and warm supplies to homeless people in our city.\n\nWe were wondering if your supermarket would be willing to donate food items or supplies such as blankets, socks, or bottled water. Even a small donation would help us reach more families this winter. If a donation is not possible, we would also be grateful for a discount on a larger purchase.\n\nWe would be honored if you could join us at the event. Could you please share the best phone number or email to contact you so that we can follow up?\n\nThank you for your time and consideration.\n\nBest regards,\nSam" },
    { type: "Type 3 · Give advice", to: "your friend Kevin",
      scenario: "Your friend Kevin has been offered a job in another city. The salary is higher, but he would have to leave his family and friends. He has asked for your advice.",
      bullets: ["Show that you understand his situation.", "Give your opinion about the offer.", "Suggest something he could do before deciding."],
      model: "Hi Kevin,\n\nCongratulations on the job offer! I can see why you're having a hard time deciding. Leaving your family and friends is a big step, especially since you've lived in the same city your whole life.\n\nIn my opinion, you should seriously consider accepting it. A higher salary would let you save money, and the experience could open doors for your career. When my sister moved to Denver for work two years ago, she was nervous at first, but she made new friends within a few months.\n\nBefore you decide, have you thought about visiting the city for a weekend? You could look at apartments and talk to people who work at the company. That way, your decision will be based on real information.\n\nGood luck, and let me know what you decide!\n\nBest,\nSam" },
  ];

  const AD_PROMPTS = [
    { prof: "Dr. Morgan (Education)", q: "Many universities now offer fully online degree programs. Do you think online learning will eventually replace in-person education at universities? Why or why not?",
      s1: ["Alice", "I think it will, at least partly. Online classes are cheaper and more flexible, and I expect most universities will move to a hybrid system where many lectures are online."],
      s2: ["Tom", "I don't think so. Some subjects, like medicine and engineering, need hands-on lab work. Students also miss out on face-to-face discussion when everything is online."],
      model: "In my opinion, online learning will not replace in-person education at universities. I agree with Tom’s point that many fields depend on practical training. To build on that, it is not only medicine and engineering; even subjects like chemistry or art require students to work with real equipment under a teacher’s guidance. For example, my friend studied nursing, and she said that practicing on real patients in the hospital taught her far more than any video lecture.\n\nWhile Alice raises a fair point about the lower cost and flexibility of online classes, I believe these benefits are not enough to replace campus life. What this argument overlooks is that university is also where students build networks and learn teamwork, which is much harder through a screen.\n\nThis is why I believe online courses will support traditional education, but not replace it." },
    { prof: "Dr. Rivera (Economics)", q: "Automation and artificial intelligence are changing many industries. In the long run, do you think automation will help or harm workers?",
      s1: ["Juan", "I think it will help. Automation creates new jobs in fields like AI and robotics, and it removes dangerous and boring tasks from people's work."],
      s2: ["Allison", "I believe it will harm workers, especially people with low incomes. Machines will replace jobs in factories and stores, and those workers won't easily find new positions."],
      model: "I believe automation will ultimately harm workers, particularly those in low- and middle-income jobs. As companies try to reduce costs, they will increasingly replace human labor with machines, which could lead to widespread layoffs.\n\nWhile Juan raises a valid point about automation creating new jobs in AI and robotics, the number of these positions is much smaller than the number of jobs lost in manufacturing, retail, and service industries. What this argument overlooks is that most displaced workers do not have the time or money to retrain for highly technical roles.\n\nI agree with Allison’s point that low-income workers will suffer most. To build on that, when there are more workers than available jobs, wages fall. For example, in my city, a supermarket replaced half of its cashiers with self-checkout machines, and the remaining staff now cover longer shifts for the same pay.\n\nThis is why I believe automation will hurt most workers unless governments update labor policies." },
    { prof: "Dr. Chen (Sociology)", q: "Social media has changed the way people communicate. Overall, do you think social media has had a more positive or negative effect on society?",
      s1: ["Alice", "Mostly positive. It connects people with friends and family around the world, and it helps small businesses reach customers cheaply."],
      s2: ["Ben", "Mostly negative. Social media spreads misinformation very quickly, and it has been used to influence people's opinions with false stories."],
      model: "In my opinion, social media has had a mostly negative effect on society. I agree with Ben’s point that it spreads false information very quickly. To build on that, platforms often show users emotional and shocking posts because those posts get more clicks, so misleading stories reach far more people than accurate ones.\n\nWhile Alice raises a fair point about staying connected with friends and family, I believe this benefit has become smaller over time. What this argument overlooks is the effect on mental health. For example, my younger cousin spends almost four hours a day scrolling, and she says she often feels anxious when she compares her life with others online.\n\nThis is why I believe the harms of social media now outweigh its benefits." },
    { prof: "Dr. Okafor (Economics)", q: "The gig economy, where people take short-term jobs through apps like ride-sharing and delivery, is growing. Does it give workers valuable independence, or does it exploit them?",
      s1: ["Lena", "It gives workers a lot of freedom. People can choose when and how much they work, which helps students and parents."],
      s2: ["Jordan", "It takes advantage of workers. Most gig workers don't receive health insurance or paid time off, and companies avoid the responsibilities of normal employers."],
      model: "In my opinion, the gig economy is unfair to workers. I understand Lena’s argument that it offers valuable flexibility, but I think the costs outweigh the benefits. In practice, that flexibility often means unpredictable income, because hours and earnings change from week to week.\n\nI agree with Jordan’s point that companies use the “independent contractor” label to avoid providing basic benefits. To build on Jordan’s point, this means workers take on all the risk while companies keep most of the profit. For instance, a friend of mine drove for a delivery app for over a year and never received any health coverage or paid time off.\n\nThis is why I believe the gig economy, as it currently operates, needs stronger worker protections." },
    { prof: "Dr. Patel (Urban Planning)", q: "Some cities are considering making public transportation free for everyone. Do you think this is a good use of public money? Why or why not?",
      s1: ["Priya", "Yes. Free buses and trains would reduce traffic and pollution, because more people would leave their cars at home."],
      s2: ["Omar", "No. It would cost the city a lot of money, and that money could be used for schools or hospitals instead. People who can afford tickets should pay."],
      model: "In my opinion, free public transportation is a good use of public money. I agree with Priya’s point that it would reduce traffic and pollution. To build on that, it would also help low-income families, who often spend a large part of their budget on travel to work. For example, when my hometown made buses free on weekends, the number of riders almost doubled, and downtown shops reported more customers.\n\nWhile Omar raises a fair point about the high cost, I believe the city would save money in other ways. What this argument overlooks is that fewer cars mean less spending on road repairs and lower health costs from air pollution.\n\nThis is why I believe free public transportation benefits the whole city, not just its riders." },
    { prof: "Dr. Moreno (Media Psychology)", q: "We’ve been discussing the effects of screen time on children’s development. As digital devices become a central part of daily life, children are spending more time than ever in front of screens. Some child development experts argue that parents should set strict limits on screen time to protect their children’s physical and mental health. Others suggest that moderate, supervised screen use can be educational and beneficial. What is your position on this issue?",
      s1: ["Mia", "I think parents need to set firm limits on screen time. Too much time in front of devices can affect a child's sleep, attention span, and social skills. Kids should be spending more time playing outside, reading, and interacting face-to-face with others rather than staring at a screen all day."],
      s2: ["Jordan", "I believe screen time can actually be positive for children when it's managed well. There are many high-quality educational apps and programs that help kids learn new skills and explore their interests. Instead of banning screens entirely, parents should focus on guiding what their children watch and how long they use devices."],
      model: "In my opinion, screen time can be good for children if parents manage it well. I agree with Jordan’s point that there are many useful educational apps and programs. To build on that, screens also teach children skills they will need in the future, such as typing and searching for information. For example, my younger cousin learned basic English from a cartoon app before he started school, and now he is one of the best readers in his class.\n\nWhile Mia raises a fair point that too much screen time can hurt sleep and attention, I believe the problem is the amount, not the screen itself. Parents can set a simple rule, such as one hour a day and no devices before bed.\n\nThis is why I believe guided screen time is better than a strict ban." },
  ];

  const INTERVIEWS = [
    { topic: "Urban life study (ETS)", intro: "You have agreed to take part in a research study about urban life. You will have a short online interview with a researcher.",
      qs: ["Thank you for speaking with me today. Think back to the last time you visited a city in your country that you didn't live in. Why did you travel there, and what did you like about it?", "Would you rather live in a big city or a small town? Why?", "Some people think city centers should be closed to cars. Others say this would hurt local businesses. What is your opinion?", "In the future, do you think more people will move to cities or away from them? Why?"] },
    { topic: "Reading habits", intro: "You are taking part in a survey about reading habits. A researcher will ask you some questions.",
      qs: ["Tell me about something you read recently, like a book or an article. What was it about?", "Do you prefer reading on paper or on a screen? Why?", "Some people say schools should spend more time on long books, while others say short online texts are more useful today. Which view do you agree with?", "Do you think printed books will disappear in the next twenty years? Why or why not?"] },
    { topic: "Campus food", intro: "Your university is collecting opinions about campus dining. You will answer some questions from a staff member.",
      qs: ["Describe a typical lunch you eat on a busy day.", "Would you rather cook at home or eat at a restaurant? Why?", "Some people think university cafeterias should only serve healthy food. Do you agree or disagree?", "How do you think technology will change the way people eat in the future?"] },
    { topic: "Photography (Magoosh)", intro: "You are being interviewed for a study about how people take photos.",
      qs: ["When was the last time you took a photo? What was it of?", "Do you prefer taking photos with a phone or with a real camera? Why?", "Some people say it is better to take photos quickly and naturally, while others say it is better to plan each photo carefully. Which view do you agree with more?", "Some people believe AI-edited photos will soon replace real photography. Do you think that will happen?"] },
    { topic: "Travel scholarship", intro: "You are applying for a travel scholarship. A member of the committee will interview you.",
      qs: ["Tell me about a place you would really like to visit and why.", "Do you prefer traveling alone or with a group? Why?", "Some people think students should take a year off to travel before university. Others think it is a waste of time. What is your opinion?", "Do you think virtual reality will ever replace real travel? Why or why not?"] },
    { topic: "Study & technology", intro: "You are participating in a study about how students learn.",
      qs: ["How do you usually prepare for an important exam?", "Do you prefer studying alone or with friends? Why?", "Some people think phones should be banned in classrooms. Do you agree?", "In the future, do you think AI tutors will be more important than human teachers? Why?"] },
  ];

  const REPEAT = {
    zoo: { name: "Zoo (ETS sample)", intro: "You are learning to welcome visitors to the zoo. Listen to your manager and repeat what she says.",
      lines: ["We have a variety of wildlife.", "Bears, wolves, and large cats are to the right.", "You can find sea lions and elephants further down the path.", "Please, no outside food or drinks, and do not feed the animals.", "Avoid banging or tapping on the displays and enclosures.", "For those with children, we offer summer camps and educational opportunities.", "The visitor's center, located near the front entrance, can give you more information."] },
    library: { name: "Library", intro: "You are a new library assistant. Listen to the head librarian and repeat what she says.",
      lines: ["Welcome to the main library.", "Please scan your card at the entrance.", "Quiet study rooms are on the second floor.", "You can borrow up to ten books at a time.", "Before you leave, return any laptops to the front desk.", "If a book is not on the shelf, you can request it online.", "Students who need help with research can book a meeting with a librarian."] },
    campus: { name: "Campus tour", intro: "You are training as a campus tour guide. Listen to the senior guide and repeat what she says.",
      lines: ["This is the student center.", "The bookstore is next to the café.", "Science classes are held in the building on the left.", "Remember to bring your ID card to the gym.", "After the tour, you can sign up for clubs at the information desk.", "The dining hall, which opens at seven, serves breakfast, lunch, and dinner.", "If you have any questions about housing, the office near the main gate can help you."] },
    lab: { name: "Science lab", intro: "You are starting work as a lab assistant. Listen to the lab manager and repeat what she says.",
      lines: ["Wear your goggles at all times.", "Wash your hands before you leave.", "Chemicals are stored in the locked cabinet.", "Start by checking that the equipment is clean.", "Write down the date and time of every experiment.", "When you finish, turn off the gas and put the tools back.", "Anyone who spills a chemical should tell the manager immediately."] },
  };

  const IDIOMS = [
    ["I couldn't agree more.", "I completely agree."],
    ["You can say that again.", "Strong agreement: that's very true."],
    ["Tell me about it.", "I know exactly; I've experienced that too (agreement, not a request)."],
    ["That makes two of us.", "Me too / I feel the same."],
    ["I'm not so sure about that.", "Polite disagreement."],
    ["That's not what I meant.", "Correcting a misunderstanding."],
    ["It's up to you.", "You decide."],
    ["Count me in.", "I want to join."],
    ["I'll pass.", "No, thanks (declining)."],
    ["I wouldn't count on it.", "It probably won't happen."],
    ["It slipped my mind.", "I forgot."],
    ["I'd forget my head if it wasn't screwed on.", "I'm very forgetful (from the ETS sample)."],
    ["I'm swamped.", "I'm extremely busy."],
    ["No wonder…", "That explains it / not surprising."],
    ["Now that you mention it…", "I just realized / thought of it because you said it."],
    ["I'm on the fence.", "I haven't decided yet."],
    ["a grain of truth", "A small amount of truth (from your notes, not literal)."],
    ["Better late than never.", "It's good that it happened, even if late."],
    ["Don't mention it.", "You're welcome."],
    ["hit the books", "To study hard."],
  ];

  const CHECKLISTS = {
    proof: ["Did I answer <b>all 3 bullets</b> / mention <b>both students</b>?", "Capital <b>I</b> and capital <b>names</b> (Juan, Alice, Ms. Thornton)", "A <b>space</b> after every period and comma", "does / doesn’t / did + <b>base verb</b> (seem, work)", "<b>a / the</b> before singular nouns", "No “u”, no “Respected”, no text-speak", "Every sentence has a subject + verb (no fragments, no comma splices)", "Word count <b>120+</b>"],
    mon: ["Write 2 timed emails (7 min each) in the Writing tab", "Write 2 timed discussions (10 min each)", "Do 2 interview simulator sets and listen back", "Do all 4 Listen &amp; Repeat sets", "Build a Sentence: get 11 / 11", "Do every Reading and Listening quiz once", "Read the My Mistakes page"],
    tue: ["Re-read My Mistakes, out loud", "One email + one discussion, then stop writing", "One interview set out loud with the recorder", "Print the Cheat Sheet", "Check ID, start time, location (or home-test computer setup)", "Light dinner, no screens late, sleep 7–8 hours"],
    wed: ["Breakfast + water", "Arrive / log in at least 30 minutes early", "Read the Cheat Sheet once, then put it away", "Warm up your voice: say the 4 interview phrases out loud", "Remember: easiest side · specific details · polite, specific requests", "Breathe. One question at a time."],
  };


  /* ================= BOOST PAGES: DATA ================= */
  // Official Guide (6th ed.) Independent Writing topics, rewritten as Academic Discussion prompts
  const BOOK_AD = [
    { prof: "Dr. Alvarez (Education)", src: "Grades (marks) encourage students to learn.",
      q: "Some educators argue that grades motivate students to learn. Others believe grades make students focus on scores instead of understanding. What is your view, and why?",
      s1: ["Maya", "Grades give students clear goals. Without them, many students wouldn't know how well they are doing or would stop trying."],
      s2: ["Kevin", "Grades cause stress. Students memorize information the night before a test and forget it a week later."],
      model: "In my opinion, grades discourage real learning more than they encourage it. I agree with Kevin’s point that many students memorize information only to pass an exam. To build on that, grades also make students afraid of taking risks. When one mistake can lower their average, they choose easy courses instead of subjects that truly interest them. For example, my friend wanted to take advanced physics, but he chose a basic course because he was worried about his GPA.\n\nWhile Maya raises a fair point that grades give students clear goals, I believe written feedback does this better. A comment such as “Your argument needs more evidence” tells a student exactly what to improve, whereas a letter grade does not.\n\nThis is why I believe schools should rely less on grades and more on detailed feedback." },
    { prof: "Dr. Lewis (Sports Science)", src: "Practice and hard work are more important to an athlete’s success than natural ability and talent.",
      q: "Some people believe that an athlete’s success depends mostly on practice and hard work. Others think natural talent matters more. Which do you think is more important, and why?",
      s1: ["Emma", "Hard work matters most. Even talented players fail if they don't train, and many famous athletes were not the most gifted when they started."],
      s2: ["Noah", "Talent is more important. At the highest level, everyone trains hard, so the difference comes from natural ability, like height or speed."],
      model: "In my opinion, practice and hard work matter more than natural talent. I agree with Emma’s point that talent alone is not enough to succeed. To build on that, hard work also teaches athletes how to handle failure. Players who practice for years learn to stay calm after a loss, which is essential in professional competitions. For example, a cricket player from my town was rejected by the regional team twice, but he trained every morning for two more years and eventually became the team captain.\n\nWhile Noah raises a fair point that physical gifts like height can help, I believe they only give athletes a starting advantage. Without discipline and training, that advantage disappears quickly.\n\nThis is why I believe effort, not talent, is the main reason athletes succeed." },
    { prof: "Dr. Nguyen (Education Policy)", src: "Spend a donation on early childhood education (ages 4–7) or older children (ages 11–14)?",
      q: "Imagine a city receives a large donation to improve education. It can spend the money on young children (ages 4 to 7) or on older children (ages 11 to 14). Which option is better, and why?",
      s1: ["Priya", "Young children. This is when they learn basic reading and math, and problems at this age are much harder to fix later."],
      s2: ["Daniel", "Older children. Teenagers make important decisions about their future, and they need modern science labs and better career guidance."],
      model: "In my opinion, the city should spend the money on young children. I agree with Priya’s point that the early years build the foundation for all later learning. To build on that, investing early is also cheaper in the long run. If children learn to read well by age seven, schools spend less money on extra tutoring later. For example, my younger sister’s school started a free reading program for five-year-olds, and within two years far fewer students needed special classes.\n\nWhile Daniel raises a fair point about career guidance for teenagers, I believe that guidance helps most when students already have strong basic skills. A science lab is not useful to a student who struggles to read the instructions.\n\nThis is why I believe early education is the better investment." },
    { prof: "Dr. Garcia (Psychology)", src: "Children today would be happier if they had fewer possessions.",
      q: "Some people argue that children today would be happier if they had fewer possessions, such as toys and electronic devices. Do you agree or disagree? Why?",
      s1: ["Sarah", "I agree. Children with too many toys get bored quickly. With fewer things, they become more creative and play outside more."],
      s2: ["Leo", "I disagree. Devices and toys help children learn and stay connected with friends. Taking them away could make children feel left out."],
      model: "In my opinion, children would be happier with fewer possessions. I agree with Sarah’s point that fewer toys encourage creativity. To build on that, owning fewer things also teaches children to value what they have. When every new toy is quickly replaced, children expect constant excitement and feel disappointed more easily. For instance, my nephew received a tablet and dozens of games for his birthday, yet within a month he was complaining that he had nothing to do.\n\nWhile Leo raises a fair point about staying connected with friends, I believe children can do this without owning many devices. One shared family computer is enough for school projects and video calls.\n\nThis is why I believe fewer possessions help children become more creative and more satisfied." },
    { prof: "Dr. Hassan (Business Management)", src: "Which is more important for a leader: winning an argument or helping others reach agreement?",
      q: "Which is more important for a leader: the ability to win an argument about an issue, or the ability to help people reach an agreement? Explain your view.",
      s1: ["Omar", "Winning arguments is important. A leader needs to defend good ideas confidently, or the team will follow weaker plans."],
      s2: ["Mia", "Helping people agree is more important. If a leader always wins but people feel ignored, they won't work hard to support the decision."],
      model: "In my opinion, the ability to help people reach an agreement is more important for a leader. I agree with Mia’s point that people work harder when they feel heard. To build on that, discussion also produces better ideas. When a leader invites different opinions, team members often notice problems that the leader missed. For example, when I worked part-time at a café, our manager asked the staff how to reduce waiting times, and a new employee suggested a simple ordering system that cut the lines in half.\n\nWhile Omar raises a fair point that leaders must defend good ideas, I believe winning an argument does not guarantee support. A team that feels defeated may follow the plan without real effort.\n\nThis is why I believe building agreement is the key skill of a good leader." },
    { prof: "Dr. Kim (Psychology)", src: "Complete a large assignment gradually, or intensively in three or four days?",
      q: "When students have a large assignment due in one month, some work on it a little each day, while others complete it in three or four days of intensive work. Which approach is more effective, and why?",
      s1: ["Jordan", "Working a little each day is better. You have time to think, get feedback, and fix mistakes before the deadline."],
      s2: ["Lena", "Intensive work is better for me. When I focus for a few full days, I stay in the flow and don't waste time restarting every day."],
      model: "In my opinion, working on a large assignment a little each day is more effective. I agree with Jordan’s point that it leaves time to find and fix mistakes. To build on that, daily work also protects students from unexpected problems. If a student gets sick or has another exam in the final week, the project is already mostly finished. For example, last semester my roommate planned to write his research paper in the last four days, but he caught the flu and had to ask for an extension.\n\nWhile Lena raises a fair point about staying focused during long sessions, I believe students can still include a few longer workdays within a daily plan. Steady progress does not prevent deep focus.\n\nThis is why I believe working a little each day is the safer and more effective approach." },
    { prof: "Dr. Brooks (Sociology)", src: "Computers have made life easier and more convenient / more complex and stressful.",
      q: "Some people say computers and smartphones have made life easier and more convenient. Others say they have made life more complex and stressful. What is your opinion?",
      s1: ["Ben", "They have made life easier. We can bank, shop, and study from home, which saves hours every week."],
      s2: ["Claire", "They've made life more stressful. People are expected to answer work messages at night, and there's always another notification."],
      model: "In my opinion, computers and smartphones have made life more stressful overall. I agree with Claire’s point that people are now expected to be available all the time. To build on that, technology has also blurred the line between work and rest. Because employees can open their email anywhere, many of them never fully stop working, even on vacation. For example, my uncle, who works at a bank, checks his work phone during family dinners, and he says he feels tired even on weekends.\n\nWhile Ben raises a fair point about saving time on banking and shopping, I believe that saved time is often filled with more tasks. Faster communication usually means that people are given more work, not more free time.\n\nThis is why I believe digital devices have made modern life more stressful." },
    { prof: "Dr. Wright (Business)", src: "For students planning to work in business, learning about psychology is more important than learning about technology.",
      q: "For students who are planning to work in business, is it more important to study psychology or technology? Why?",
      s1: ["Sam", "Technology. Almost every company relies on data and software, so graduates who can use these tools are hired first."],
      s2: ["Maya", "Psychology. Business is about people: customers, employees, and partners. Understanding how they think is the key to success."],
      model: "In my opinion, psychology is more important for future business professionals. I agree with Maya’s point that business depends on understanding people. To build on that, technology changes very quickly, whereas human behavior stays mostly the same. A software program that students learn today may be outdated in five years, but skills like motivating a team will always be useful. For example, my cousin studied marketing, and she says that her course on consumer psychology has helped her far more than her coding class.\n\nWhile Sam raises a fair point that companies rely on data, I believe most businesses can hire technical specialists for that work. What they need from managers is the ability to lead people and understand customers.\n\nThis is why I believe psychology gives business students a longer-lasting advantage." },
    { prof: "Dr. Silva (Communications)", src: "Today’s media offer a lot of information, but people do not use it to learn something thoroughly and in depth.",
      q: "Today’s media, such as TV and online news, offers a huge amount of information. Some say people use it to learn a lot, while others say people rarely learn anything in depth. What do you think?",
      s1: ["Andrew", "People learn more than ever. Anyone can watch a documentary or read expert articles for free whenever they want."],
      s2: ["Emma", "Most people just scroll through headlines. They know a little about many topics but don't understand any of them deeply."],
      model: "In my opinion, people today rarely use the media to learn about topics in depth. I agree with Emma’s point that most people only read headlines. To build on that, news platforms are designed to keep users moving to the next story. Short videos and endless feeds reward quick clicks, so readers seldom stay long enough to understand a complex issue. For example, many of my classmates can name a recent economic crisis, but very few of them could explain what caused it.\n\nWhile Andrew raises a fair point that high-quality documentaries are freely available, I believe only a small group of motivated people actually watch them. Having access to information is not the same as using it.\n\nThis is why I believe modern media creates broad but shallow knowledge." },
  ];

  QUIZ.adErrors = [
    { q: "Which sentence is correct?", choices: ["As companies try to reduce costs. They replace workers with machines.", "As companies try to reduce costs, they replace workers with machines.", "As companies try to reduce costs, and they replace workers with machines.", "Companies try to reduce costs, they replace workers with machines."], a: 1, why: "An “As…” clause is only half a sentence. It needs a main clause after the comma. D is a comma splice." },
    { q: "Which sentence is correct?", choices: ["I agree with Kevin’s point that grades cause stress.", "I agree with kevin’s point that grades cause stress.", "I agree with Kevin’s point that Grades cause stress.", "I Agree with Kevin’s point that grades cause stress."], a: 0, why: "Names take a capital letter. Ordinary words in the middle of a sentence don’t." },
    { q: "Which sentence is correct?", choices: ["Maya raises a valid point, social media connects families.", "Maya raises a valid point, Social media connects families.", "Maya raises a valid point. Social media connects families.", "Maya raises a valid point social media connects families."], a: 2, why: "Two complete sentences need a period between them (or a connector like “because”). A and B are comma splices, and D is a run-on." },
    { q: "Which sentence is correct?", choices: ["While Leo makes a fair point, but I disagree.", "While Leo makes a fair point, I disagree with his conclusion.", "While, Leo makes a fair point, I disagree.", "Although Leo makes a fair point, but I disagree with him."], a: 1, why: "Use one connector only: While/Although … , I … Never add “but” as well." },
    { q: "Which sentence is correct?", choices: ["The benefits of online learning is clear.", "The benefit of online learning are clear.", "The benefits of online learning being clear.", "The benefits of online learning are clear."], a: 3, why: "The subject is “benefits” (plural), so the verb is “are”. Ignore “of online learning” when you check agreement." },
    { q: "Which wording would a rater understand on the first read?", choices: ["Heavy social media users often become socially withdrawn.", "Heavy social media users often become socially reclined.", "Heavy social media users often become a content machine.", "Heavy social media users often fall into a massive negative hole."], a: 0, why: "Literal academic words. “Reclined” means leaning back, and invented metaphors count as unclear word choice." },
    { q: "Which sentence is correct?", choices: ["Automation could cause a mass unemployment.", "Automation could cause a mass unemployments.", "Automation could cause mass unemployment.", "Automation could cause masses unemployment."], a: 2, why: "“Unemployment” is uncountable: no “a” and no plural -s." },
    { q: "Which sentence is correct?", choices: ["In my opinion, Online learning is effective.", "In my opinion, online learning is effective.", "In my opinion online, learning is effective.", "In My opinion, online learning is effective."], a: 1, why: "After a comma, keep lowercase unless the word is a name." },
    { q: "Which sentence is correct?", choices: ["This policy doesn’t helps students.", "This policy don’t help students.", "This policy doesn’t help students.", "This policy not helps students."], a: 2, why: "does / doesn’t + base verb (help, not helps). “Policy” is singular → doesn’t." },
    { q: "Which sentence is correct and academic?", choices: ["The costs are a thousand times larger than the benefits.", "The costs far out weighs the benefits.", "The costs is much bigger than benefits.", "The costs far outweigh the benefits."], a: 3, why: "“Outweigh” is one word, the plural subject takes no -s, and avoid exaggerations like “a thousand times”." },
    { q: "Which sentence is correct?", choices: ["Students today face so many problems.", "Students today face so much problems.", "Students today face so many problem.", "Students today faces so many problems."], a: 0, why: "many + plural countable noun. “Students” is plural → “face”." },
    { q: "Which version would score higher (clearer)?", choices: ["Grades only measure memory so they don’t help and schools should remove them because they cause stress and students forget everything.", "Grades mostly measure memory, not understanding. For this reason, schools should reduce their role.", "Grades mostly measures memory not understanding, for this reason schools should reduce their role.", "Grades mostly measure memory, Not understanding, so schools should reduce their role."], a: 1, why: "This is exactly what the Official Guide’s rater said about the 4-essay: two shorter sentences make the relationship between ideas clearer than one chained sentence." },
  ];

  CHECKLISTS.grammar = [
    "<b>Read backwards</b>: last sentence first, one sentence at a time. Catch typos.",
    "<b>Articles</b>: every singular countable noun has a / an / the / his / this, or is plural.",
    "<b>Plurals</b>: after many, most, students, problems, customers, is there an -s?",
    "<b>“which” count</b>: no more than one per sentence. Split long sentences.",
    "<b>While / Although + but</b>: never together.",
    "<b>Capitals and spaces</b>: names have capitals; a space after every comma and full stop.",
    "<b>Ending</b>: one short sentence that repeats my position. No new idea.",
    "<b>Classmates</b>: I used both names and answered each point.",
  ];
  CHECKLISTS.adproof = [
    "Every sentence has a subject + verb (no “As… / Because…” half-sentences)",
    "No comma between two full sentences (period instead)",
    "Names capitalized · capital <b>I</b> · lowercase after commas",
    "Only one connector per sentence (no “While…, but…”)",
    "Verbs agree: students <b>are</b> · it <b>doesn’t</b> + base verb",
    "a / the before singular nouns · many + plural · much + uncountable",
    "No metaphors or exaggeration · literal words only",
    "3 paragraphs · one NEW idea · one specific example · 120+ words",
  ];

  // Listen & Repeat sets. " | " marks chunk boundaries (not spoken).
  const REPEAT2 = {
    og1: { name: "📘 Official Guide campus · 1", intro: "Real sentences from conversations in the Official Guide’s listening scripts. Repeat each one exactly.",
      lines: ["Register early, as seats can fill up quickly.", "Most of the students have turned in their reports.", "Well, I worked in the university library last year.", "I'm hoping she'll let me in | even though the class is full.", "I told my roommate | I'd meet her at the library | at seven o'clock.", "We're asking for three or four hours per week, | depending on your schedule.", "I know your office hours are tomorrow, | but I was wondering | if you had a few minutes free now | to discuss something."] },
    og2: { name: "📘 Official Guide campus · 2", intro: "Real sentences from the Official Guide’s listening scripts: students, professors and campus staff.",
      lines: ["They won't be able to enter without their tickets.", "A lot of students aren't even here on the weekends.", "New students are invited to meet the dean in Room 226.", "I guess, but now I don't know | what course I should take instead.", "It's important to be on campus | to really take advantage of these things.", "Since I'm so busy now | at the end of the semester, | I'm getting pretty forgetful these days.", "I helped teach some of the basic computer classes | Northeastern offers for new users, | if that helps any."] },
    og3: { name: "📘 Official Guide campus · 3", intro: "Real sentences from the Official Guide’s listening scripts and campus announcements.",
      lines: ["You might be better off waiting until next semester.", "Many of the managers have moved into their new offices.", "The university's Dining Services Department has announced a change.", "Well, as you know, | we're studying the history of the campus this semester.", "I've asked for volunteers in all the classes I teach, | but no one's responded.", "Instead, students will be offered | a wide assortment of cold breakfast items | in the morning.", "I wouldn't expect volunteers to travel to a site, | especially in the middle of the semester."] },
    museum: { name: "Science museum", intro: "You are a new volunteer at a science museum. Listen to the volunteer coordinator and repeat what she says.",
      lines: ["Welcome to the science museum.", "Tickets are sold at the front desk.", "The dinosaur hall is on the first floor.", "Please do not touch the objects behind the glass.", "Guided tours start every hour | from the main lobby.", "Visitors who want to take photos | must turn off the flash | on their cameras.", "If a child gets lost, | bring them to the information desk | and call security right away."] },
    housing: { name: "Housing office", intro: "You are starting work at the student housing office. Listen to your supervisor and repeat what she says.",
      lines: ["Your room key is in this envelope.", "Laundry machines are in the basement.", "Quiet hours begin at ten every night.", "Please report any broken furniture to the front office.", "Students may have guests | until midnight on weekends.", "Before you move out, | clean your room | and return your key to this desk.", "Residents who lose their key card | will have to pay a small fee | for a replacement."] },
    gym: { name: "Fitness center", intro: "You are training to work at the campus fitness center. Listen to the manager and repeat what she says.",
      lines: ["The gym opens at six in the morning.", "Towels are available near the entrance.", "Please wipe down the machines after use.", "Swimming lessons are offered on Tuesday evenings.", "You need to book a court | at least one day in advance.", "Anyone using the weight room for the first time | must attend | a short safety session.", "Members who bring a friend | can get a free day pass | at the front desk."] },
    park: { name: "National park", intro: "You are training as a guide at a national park. Listen to the head ranger and repeat what she says.",
      lines: ["Stay on the marked trails.", "The lake is a short walk from here.", "Please take all your trash with you.", "Bears are sometimes seen near the river.", "The visitor center has maps | and information about the weather.", "Hikers should carry plenty of water, | especially during the hot summer months.", "If you plan to camp overnight, | you need a permit, | which you can get from a ranger."] },
    orient: { name: "Orientation", intro: "You are helping at new student orientation. Listen to the coordinator and repeat what she says.",
      lines: ["Welcome to orientation week.", "Your student ID is also your library card.", "Lunch will be served in the dining hall.", "Advisors can help you choose your first classes.", "The health center is open | twenty-four hours a day.", "Students who have not registered yet | should visit the office | before Friday afternoon.", "After the campus tour, | everyone is invited to a welcome party | on the main lawn."] },
  };

  const CHUNKS = [
    { src: "📘", line: "I know your office hours are tomorrow, | but I was wondering | if you had a few minutes free now | to discuss something.", tip: "Cue words: but · if · to. Four chunks: fact → but → if → purpose." },
    { src: "📘", line: "Since I'm so busy now | at the end of the semester, | I'm getting pretty forgetful | these days.", tip: "“Since…” = reason first, then the main idea. Don’t drop “pretty” or “now”." },
    { src: "📘", line: "I'd be happy to look over a draft version | before you hand in the final copy, | if you wish.", tip: "Endings to keep: draft versio<b>n</b> · han<b>d</b> in. “I’d” not “I”." },
    { src: "📘", line: "I wouldn't expect volunteers | to travel to a site, | especially in the middle | of the semester.", tip: "Small words: <b>to</b> travel · <b>a</b> site · <b>the</b> middle <b>of the</b> semester." },
    { src: "📘", line: "Instead, | students will be offered | a wide assortment | of cold breakfast items | in the morning.", tip: "Passive: “will <b>be</b> offered”. Plural: item<b>s</b>." },
    { src: "📘", line: "I've asked for volunteers | in all the classes I teach, | but no one's responded.", tip: "Contractions carry grammar: I<b>’ve</b> asked · no one<b>’s</b> respond<b>ed</b>." },
    { src: "ETS", line: "For those with children, | we offer summer camps | and educational opportunities.", tip: "From the official ETS sample. Plurals: camp<b>s</b>, opportunitie<b>s</b>." },
    { src: "ETS", line: "The visitor's center, | located near the front entrance, | can give you more information.", tip: "The middle chunk is extra information. Keep the frame: The visitor’s center … can give you…" },
    { src: "", line: "Students who need help with research | can book a meeting | with a librarian.", tip: "“who…” describes the subject. The main verb comes after: can book." },
    { src: "", line: "If a child gets lost, | bring them to the information desk | and call security right away.", tip: "If-clause → two commands joined by “and”. Keep the -s in get<b>s</b>." },
  ];

  /* ================= BOOST PAGES: RENDERERS ================= */
  const plainLine = (s) => String(s).replace(/\s*\|\s*/g, " ");
  const chunkHtml = (s) => esc(s).replace(/\s*\|\s*/g, ' <span class="chunk-bar">|</span> ');
  const wordCount = (s) => (String(s).match(/[A-Za-z’'-]+/g) || []).length;

  function renderAdModels(host) {
    BOOK_AD.forEach((p, i) => {
      const box = el("div", { class: "quiz-item" });
      box.appendChild(el("div", { class: "row", style: "margin:0 0 8px" }, `<span class="tag blue">Topic ${i + 1}</span><small>Official Guide topic: “${esc(p.src)}”</small>`));
      box.appendChild(el("div", { class: "prompt-box" }, `<span class="who">${esc(p.prof)}</span><br>${esc(p.q)}<br><br><span class="who">${esc(p.s1[0])}:</span> ${esc(p.s1[1])}<br><span class="who">${esc(p.s2[0])}:</span> ${esc(p.s2[1])}`));
      const d = el("details", {}, `<summary>Show model answer (${wordCount(p.model)} words)</summary><div class="model">${esc(p.model)}</div><p><small><b>Check the pattern:</b> opinion → agree with ${esc((p.model.match(/agree with (\w+)/) || [0, "one student"])[1])} → <b>new idea</b> (after “To build on that”) → example with a result → respond to the other student → short close.</small></p>`);
      box.appendChild(d);
      host.appendChild(box);
    });
  }

  function renderChunks(host) {
    CHUNKS.forEach((c, i) => {
      const box = el("div", { class: "quiz-item" });
      const row = el("div", { class: "row" });
      const play = el("button", { class: "btn primary small" }, `▶ Play ${i + 1}`);
      const slow = el("button", { class: "btn small" }, "▶ Slower");
      const show = el("button", { class: "btn small" }, "Show chunks");
      const label = c.src ? el("span", { class: "tag " + (c.src === "ETS" ? "gold" : "blue") }, c.src === "ETS" ? "official ETS sample" : "📘 Official Guide script") : el("span");
      const text = el("div", { class: "quiz-script" }, `<div style="font-size:1.08rem">${chunkHtml(c.line)}</div><div style="margin-top:6px;color:var(--muted)">💡 ${c.tip}</div>`);
      play.addEventListener("click", () => speak("Woman: " + plainLine(c.line)));
      slow.addEventListener("click", () => speak("Woman: " + plainLine(c.line), { rate: 0.78 }));
      show.addEventListener("click", () => { text.classList.toggle("show"); show.textContent = text.classList.contains("show") ? "Hide chunks" : "Show chunks"; });
      row.append(play, slow, show, label);
      box.append(row, text);
      host.appendChild(box);
    });
  }


  /* ================= TOPIC BANK ================= */
  // pick: which side is easier to write about. rep: theme reported by test-takers in 2026 (prep-site list, unverified)
  const TOPIC_CATS = { edu: "🎓 Education", soc: "👥 Society", econ: "💼 Economics & Business", tech: "🤖 Technology & AI", env: "🌱 Environment & Energy", gov: "🏛 Government & Policy", space: "🚀 Space & Science", cult: "🎭 Culture & Media", health: "🩺 Health" };
  const TOPICS = [
    // EDUCATION (most frequent)
    { c: "edu", q: "Should universities require all students to take courses outside their major?", a: ["Yes", "Students become more well-rounded and can solve problems from several angles.", "Many students discover a new interest or even change careers."], b: ["No", "Extra courses increase tuition costs and delay graduation.", "Students should focus on skills they will actually use at work."], pick: "a", ex: "An engineering student takes psychology and later designs products that are easier for people to use.", v: "well-rounded · interdisciplinary · broaden perspectives" },
    { c: "edu", q: "Are standardized tests a fair way to decide university admissions?", a: ["Yes, fair", "Everyone is measured by the same standard.", "School grades are inflated differently at different schools."], b: ["No, unfair", "Wealthy families can pay for expensive test preparation.", "One stressful day does not show years of effort."], pick: "b", ex: "A classmate whose family paid for private tutoring raised her score a lot, while others could not afford it.", v: "socioeconomic background · test-prep industry · holistic admissions" },
    { c: "edu", q: "Should universities offer more fully online courses?", a: ["Yes", "Working students and parents can study on their own schedule.", "Online courses lower costs for students and universities."], b: ["No", "Lab work and practical skills require being on campus.", "Students lose motivation and face-to-face discussion online."], pick: "a", ex: "My cousin works full-time at a hospital and could only finish her degree through evening online classes.", v: "flexible schedule · accessible · hybrid model" },
    { c: "edu", q: "Should smartphones be banned in school classrooms?", a: ["Ban them", "Notifications constantly break students’ concentration.", "Without phones, students talk to each other more during breaks."], b: ["Allow them", "Phones are useful tools for research and learning apps.", "Schools should teach responsible use instead of banning."], pick: "a", ex: "When my school collected phones at the start of class, quiz scores in our math class went up within a semester.", v: "distraction · attention span · digital self-control" },
    { c: "edu", q: "Should homework be reduced or eliminated in primary schools?", a: ["Reduce it", "Young children need time to play, rest, and be with family.", "Too much homework makes children dislike learning early."], b: ["Keep it", "Homework builds study habits and discipline.", "Practice at home helps children remember lessons."], pick: "a", ex: "My younger brother spends two hours on worksheets every evening and has no time for football.", v: "burnout · unstructured play · love of learning" },
    { c: "edu", q: "Is it a good idea for university students to work part-time while studying?", a: ["Yes", "Students learn time management and responsibility.", "Work experience makes graduates more attractive to employers."], b: ["No", "Working reduces study time and grades may fall.", "Students lose sleep and feel more stressed."], pick: "a", ex: "Working at a café taught me how to handle difficult customers, which helped me in my first internship.", v: "practical experience · financial independence · time management" },
    { c: "edu", q: "Should teachers’ salaries depend on their students’ test results?", a: ["Yes", "It rewards teachers who work harder.", "It gives schools a clear way to measure performance."], b: ["No", "Students’ results depend a lot on family background.", "Teachers would “teach to the test” instead of real understanding."], pick: "b", ex: "A teacher in a poor neighborhood may work twice as hard but still get lower scores than a teacher in a rich area.", v: "teach to the test · disadvantaged students · fair evaluation" },
    { c: "edu", q: "Should students be allowed to use AI tools like chatbots for school assignments?", a: ["Allow with rules", "Using AI is a real workplace skill students will need.", "AI can give instant feedback when teachers are busy."], b: ["Ban it", "Students may copy answers without thinking.", "Writing and problem-solving skills could weaken."], pick: "a", ex: "My professor lets us use AI to check grammar but requires us to explain our ideas in class.", v: "academic integrity · critical thinking · responsible use" },
    { c: "edu", q: "Is group work more effective than individual work for students?", a: ["Group work", "Employers value teamwork and communication.", "Students learn from each other’s strengths."], b: ["Individual work", "Some members do nothing and still get the same grade.", "Individual work shows what each student really knows."], pick: "a", ex: "In a group project on recycling, one teammate’s design skills and my research skills produced a much better poster.", v: "collaboration · free-rider problem · peer learning" },
    { c: "edu", q: "Should students evaluate their professors at the end of each course?", a: ["Yes", "Feedback helps professors improve their teaching.", "Students feel their opinions matter."], b: ["No", "Students may rate easy professors higher than good ones.", "Unfair comments could damage a teacher’s career."], pick: "a", ex: "After student feedback, one of my professors started posting lecture slides, and attendance actually improved.", v: "constructive feedback · accountability · teaching quality" },

    // SOCIETY
    { c: "soc", q: "Has technology made people’s friendships weaker than in the past?", a: ["Weaker", "Online chats replace deep face-to-face conversations.", "People have many contacts but fewer close friends."], b: ["Not weaker", "Technology helps people keep friends who live far away.", "Shy people can build friendships online."], pick: "a", ex: "At family dinners, my cousins look at their phones instead of talking to each other.", v: "superficial connections · face-to-face interaction · social isolation" },
    { c: "soc", q: "When choosing a job, is a high salary or job satisfaction more important?", a: ["Satisfaction", "People who enjoy their work stay motivated for years.", "High-paying but stressful jobs often lead to burnout."], b: ["Salary", "Money provides security for a family.", "A high salary allows people to enjoy life outside work."], pick: "a", ex: "My uncle left a well-paid banking job to become a teacher, and he says he has never been happier.", v: "burnout · long-term motivation · financial security" },
    { c: "soc", q: "Is working from home good for society overall?", a: ["Yes", "No commute saves time and reduces traffic and pollution.", "Parents can balance work and family more easily."], b: ["No", "Workers feel isolated and teamwork suffers.", "Restaurants and shops in city centers lose customers."], pick: "a", ex: "My sister saves almost two hours a day by working from home three days a week.", v: "commute · work-life balance · hybrid work" },
    { c: "soc", q: "Should young adults move out of their parents’ home as soon as possible?", a: ["Move out", "Living alone teaches independence and responsibility.", "Young people learn to manage money and housework."], b: ["Stay longer", "Rent is very expensive, so staying helps them save.", "Families can support each other."], pick: "b", ex: "My friend lived with his parents for three years after graduating and saved enough to buy his own car.", v: "financial independence · cost of living · family support" },
    { c: "soc", q: "Should people continue working after the traditional retirement age?", a: ["Yes", "Older workers have valuable experience to share.", "Staying active keeps people mentally and physically healthy."], b: ["No", "Older workers keep jobs that young people need.", "People deserve rest after decades of work."], pick: "a", ex: "My grandfather still teaches part-time at 68, and he trains young teachers at his school.", v: "experience · mentoring · active aging" },
    { c: "soc", q: "Should cities protect old buildings or replace them with modern housing?", a: ["Protect them", "Historic buildings give a city its identity.", "They attract tourists and bring money."], b: ["Replace them", "Cities have serious housing shortages.", "Old buildings can be unsafe and expensive to repair."], pick: "b", ex: "In my city, an empty old factory was turned into apartments for about 300 families.", v: "housing shortage · urban development · cultural heritage" },

    // ECONOMICS & BUSINESS
    { c: "econ", rep: 1, q: "Is artificial intelligence the main cause of rising youth unemployment?", a: ["Yes, mainly AI", "AI now does many entry-level tasks, like data entry and customer service.", "Companies hire fewer junior workers because AI is cheaper."], b: ["No, other causes", "Economic slowdowns and high interest rates reduce hiring.", "Many graduates lack the practical skills employers want."], pick: "a", ex: "A company where my friend applied replaced its junior customer-support team with a chatbot.", v: "entry-level jobs · automation · skills gap" },
    { c: "econ", rep: 1, q: "Is it acceptable for companies to replace workers after using those workers’ skills to train AI?", a: ["Unacceptable", "It is unfair to use people’s knowledge and then fire them.", "Companies should at least retrain these workers for new roles."], b: ["Acceptable", "Companies must stay competitive to survive.", "Workers are paid for their work, including training."], pick: "a", ex: "Translators who helped improve an AI translation system later lost their contracts to it.", v: "business ethics · retraining · loyalty" },
    { c: "econ", q: "Should companies adopt a four-day work week?", a: ["Yes", "Rested employees are more productive and make fewer mistakes.", "Companies can attract better workers."], b: ["No", "Some services, like hospitals, need staff every day.", "Costs may rise for small businesses."], pick: "a", ex: "A software company near my home switched to four days, and almost no employees quit that year.", v: "productivity · employee well-being · retention" },
    { c: "econ", q: "Should consumers pay more for environmentally friendly products?", a: ["Yes", "Buying green products pushes companies to change.", "The long-term cost of pollution is much higher."], b: ["No", "Low-income families cannot afford higher prices.", "Governments, not consumers, should make green products cheaper."], pick: "a", ex: "When customers chose reusable bottles, a local store stopped selling plastic ones.", v: "sustainable · consumer pressure · long-term cost" },
    { c: "econ", q: "Should companies be allowed to advertise directly to children?", a: ["No, ban it", "Children cannot judge advertising critically.", "Ads often promote unhealthy snacks and drinks."], b: ["Allow it", "Parents, not governments, should control what children buy.", "Advertising pays for free children’s content."], pick: "a", ex: "My nephew asks for the same sugary cereal every time he sees its cartoon ad.", v: "vulnerable · persuasive techniques · consumer protection" },
    { c: "econ", q: "Should governments support small local shops against large online retailers?", a: ["Yes", "Local shops create jobs and keep neighborhoods lively.", "Money spent locally stays in the community."], b: ["No", "The market should decide; customers want low prices.", "Shops should improve their own services."], pick: "a", ex: "When a bookstore in my area closed, the street became quiet and two nearby cafés also closed.", v: "local economy · competition · community" },
    { c: "econ", rep: 1, q: "Is expanding major sports events, like the World Cup, mainly driven by commercial interests?", a: ["Yes, money", "More matches mean more TV and sponsorship income.", "Fans and players get tired from extra games."], b: ["No, inclusion", "More countries get the chance to compete.", "Smaller nations gain pride and develop their sports."], pick: "a", ex: "Ticket prices for big tournaments keep rising, even though more matches are added.", v: "commercialization · sponsorship · broadcasting rights" },

    // TECHNOLOGY & AI
    { c: "tech", rep: 1, q: "Should governments allow AI to handle medical cases?", a: ["Yes, with doctors supervising", "AI can analyze scans quickly and catch early signs of disease.", "Patients in rural areas could get faster help."], b: ["No", "Mistakes could be dangerous, and it is unclear who is responsible.", "Patients need human empathy, not only data."], pick: "a", ex: "In a nearby hospital, an AI system checks X-rays first, so doctors can focus on the most urgent cases.", v: "diagnosis · oversight · accountability" },
    { c: "tech", rep: 1, q: "Will AI permanently reduce the number of jobs available?", a: ["Yes", "AI changes faster than workers can retrain.", "Even skilled jobs like writing and design are affected."], b: ["No", "Past technologies created more jobs than they destroyed.", "AI creates new roles, such as data and AI specialists."], pick: "b", ex: "When ATMs appeared, people expected bank jobs to disappear, but banks opened more branches and hired staff for other tasks.", v: "job displacement · new industries · retraining" },
    { c: "tech", q: "Should children under 16 be banned from social media?", a: ["Yes", "Social media harms teenagers’ sleep and mental health.", "Young teens compare themselves to unrealistic images."], b: ["No", "A ban is very hard to enforce.", "Teens need to learn digital skills with guidance."], pick: "a", ex: "My 13-year-old cousin stays up past midnight scrolling and is always tired at school.", v: "mental health · self-esteem · age verification" },
    { c: "tech", q: "Should social media platforms require users to verify their real identity?", a: ["Yes", "It would reduce harassment and fake accounts.", "People act more responsibly when they are not anonymous."], b: ["No", "It threatens users’ privacy.", "People in dangerous situations need to speak anonymously."], pick: "a", ex: "A classmate received hateful messages from accounts that were created just to attack her.", v: "anonymity · cyberbullying · privacy" },
    { c: "tech", q: "Are self-driving cars a good idea for cities?", a: ["Yes", "Most accidents are caused by human error.", "Elderly and disabled people could travel independently."], b: ["No", "Millions of drivers could lose their jobs.", "The systems could be hacked or fail."], pick: "a", ex: "My grandmother cannot drive anymore, so a self-driving car would let her visit us without help.", v: "human error · independence · reliability" },
    { c: "tech", rep: 1, q: "Are new military technologies, such as drones, changing the nature of warfare?", a: ["Yes, greatly", "Cheap drones let small groups attack from far away.", "Decisions happen faster, sometimes without humans."], b: ["Not fundamentally", "Wars are still won by soldiers, supplies, and strategy.", "New weapons have always appeared throughout history."], pick: "a", ex: "News reports show inexpensive drones destroying very expensive tanks.", v: "autonomous systems · low cost · ethical concerns" },

    // ENVIRONMENT & ENERGY
    { c: "env", rep: 1, q: "Should nuclear energy be considered clean energy?", a: ["Yes", "Nuclear plants produce almost no carbon emissions.", "They provide reliable power day and night, unlike solar."], b: ["No", "Radioactive waste remains dangerous for thousands of years.", "Accidents can be catastrophic."], pick: "a", ex: "France produces most of its electricity from nuclear power and has relatively low emissions from electricity.", v: "carbon emissions · reliable supply · radioactive waste" },
    { c: "env", rep: 1, q: "Do high oil prices speed up the development of clean energy?", a: ["Yes", "Expensive fuel makes solar and electric cars more competitive.", "Companies invest more in alternatives when oil is costly."], b: ["No", "Governments often reduce fuel taxes instead.", "Poor families suffer and have no money for new technology."], pick: "a", ex: "When petrol prices rose sharply, several of my neighbors bought electric scooters.", v: "competitive · incentive · alternatives" },
    { c: "env", rep: 1, q: "Are wind and solar power truly clean energy sources?", a: ["Yes, mostly", "Over their lifetime they produce far less pollution than coal or gas.", "Recycling of panels and blades is improving."], b: ["Not completely", "Mining materials for batteries and panels harms the environment.", "Solar and wind farms need large amounts of land."], pick: "a", ex: "A solar farm near my town now powers thousands of homes without burning any fuel.", v: "life-cycle emissions · mining · land use" },
    { c: "env", rep: 1, q: "Should environmental ethics limit energy development, such as new dams or mines?", a: ["Yes", "Destroyed ecosystems cannot be replaced.", "Local communities often lose their land and water."], b: ["No", "Growing populations need affordable energy.", "Strict limits slow down poorer countries’ development."], pick: "a", ex: "A dam project in a river valley forced villages to move and reduced fish for local farmers.", v: "ecosystems · displacement · sustainable development" },
    { c: "env", q: "Is government regulation more effective than individual action against climate change?", a: ["Government", "Laws affect millions of people and big companies at once.", "Individuals cannot change factories or power plants."], b: ["Individuals", "Consumer choices change what companies produce.", "Laws only succeed when people support them."], pick: "a", ex: "When my country banned plastic bags, shops changed in a week, which years of campaigns had not achieved.", v: "regulation · large scale · emissions standards" },
    { c: "env", rep: 1, q: "Should cities charge drivers a fee to enter the city center (congestion pricing)?", a: ["Yes", "Traffic and air pollution decrease.", "The money can improve buses and trains."], b: ["No", "It is unfair to workers who must drive.", "Shops in the center may lose customers."], pick: "a", ex: "After London introduced a charge, traffic in the center fell and bus services expanded.", v: "congestion · public transit funding · air quality" },
    { c: "env", rep: 1, q: "Should scientists try to bring back extinct species?", a: ["Yes", "It could restore damaged ecosystems.", "The research improves genetic science."], b: ["No", "The money should protect species that are endangered now.", "Returned animals may not survive in today’s environment."], pick: "b", ex: "The same money could protect the remaining tigers and rhinos whose habitats are disappearing today.", v: "de-extinction · endangered species · habitat loss" },

    // GOVERNMENT & POLICY
    { c: "gov", q: "Should governments spend more money on education or on environmental protection?", a: ["Education", "Educated citizens create solutions, including green technology.", "Education reduces poverty in the long term."], b: ["Environment", "Environmental damage cannot wait; it affects everyone now.", "Clean air and water are basic needs."], pick: "a", ex: "Scientists who develop cheaper solar panels were first trained in public schools and universities.", v: "long-term investment · public funding · priorities" },
    { c: "gov", q: "Should governments tax sugary drinks to improve public health?", a: ["Yes", "Higher prices reduce how much people drink.", "Tax money can fund health programs."], b: ["No", "People should be free to choose what they eat.", "The tax affects low-income families most."], pick: "a", ex: "After a tax was added in my city, the school cafeteria replaced soda with water and juice.", v: "public health · obesity · behavior change" },
    { c: "gov", rep: 1, q: "Do some governments tolerate illegal economic activity, such as unlicensed street vendors?", a: ["Yes, and it can be reasonable", "It provides income for poor people with no other jobs.", "Strict enforcement costs more than it gains."], b: ["They should not", "Legal businesses that pay taxes are treated unfairly.", "Unregulated activity can be unsafe for customers."], pick: "a", ex: "In my city, unlicensed food sellers near the bus station support their families and serve cheap meals to workers.", v: "informal economy · enforcement · livelihood" },
    { c: "gov", q: "Should countries compete to host huge events like the Olympics?", a: ["Yes", "Tourism and international attention increase.", "New transport and facilities remain after the event."], b: ["No", "Many hosts are left with huge debts.", "Expensive stadiums are often unused afterward."], pick: "b", ex: "Several stadiums built for past Olympics now stand empty and still cost money to maintain.", v: "public debt · infrastructure · cost overruns" },
    { c: "gov", rep: 1, q: "Should countries hold large national celebrations, like military parades, for major anniversaries?", a: ["Yes", "They build national pride and unity.", "Citizens learn about their history."], b: ["No", "They are very expensive.", "The money could fund schools or hospitals."], pick: "b", ex: "The cost of one large parade could pay for new equipment in several public hospitals.", v: "national identity · public spending · symbolism" },

    // SPACE & SCIENCE
    { c: "space", rep: 1, q: "Should space exploration become more profit-oriented, led by private companies?", a: ["Yes", "Competition has made rockets much cheaper, for example reusable rockets.", "Private companies innovate faster than governments."], b: ["No", "Profit may come before science and safety.", "Space could be controlled by a few rich companies."], pick: "a", ex: "Reusable rockets developed by private companies have reduced launch costs dramatically.", v: "commercialization · innovation · launch costs" },
    { c: "space", rep: 1, q: "Should governments restrict private companies’ space services?", a: ["Yes, some rules", "Thousands of satellites create dangerous space debris.", "Safety rules protect astronauts and passengers."], b: ["No", "Too many rules slow down innovation.", "Private services like satellite internet help remote areas."], pick: "a", ex: "Astronomers complain that bright satellites now appear in their telescope images.", v: "space debris · regulation · satellite internet" },
    { c: "space", q: "Is space exploration worth the money when there are serious problems on Earth?", a: ["Yes", "Space research gave us weather satellites and GPS.", "It inspires young people to study science."], b: ["No", "The money could fight poverty and disease.", "Earth’s climate problems are more urgent."], pick: "a", ex: "Farmers in my country use satellite weather forecasts to decide when to plant crops.", v: "spin-off technology · scientific progress · inspiration" },
    { c: "space", rep: 1, q: "Should humans actively try to contact extraterrestrial civilizations?", a: ["Yes", "Contact could bring enormous scientific knowledge.", "It would change how humans see themselves."], b: ["No, be careful", "We cannot know their intentions.", "Contact could be dangerous, like history’s encounters between civilizations."], pick: "b", ex: "In history, when a more powerful civilization met a weaker one, the weaker one often suffered.", v: "uncertainty · caution · unknown risks" },
    { c: "space", rep: 1, q: "Should other countries worry about one nation leading the return to the Moon?", a: ["Yes", "One country could claim valuable resources.", "Space should belong to all humanity."], b: ["No", "Missions produce knowledge that everyone can use.", "Cooperation is more useful than opposition."], pick: "b", ex: "The International Space Station shows that rival countries can work together in space.", v: "international cooperation · resources · shared knowledge" },

    // CULTURE & MEDIA
    { c: "cult", rep: 1, q: "Should social media influencers be held accountable for spreading misinformation?", a: ["Yes", "They reach millions of followers, more than many newspapers.", "They earn money from sponsored posts, so they have responsibility."], b: ["No", "Free speech must be protected.", "Platforms, not individuals, should check facts."], pick: "a", ex: "An influencer promoted a fake health product, and some followers stopped taking real medicine.", v: "accountability · misinformation · reach" },
    { c: "cult", q: "Should governments fund the arts, such as museums and theaters?", a: ["Yes", "Art preserves culture and history for future generations.", "Funding makes art accessible to poorer families."], b: ["No", "Hospitals and schools are more urgent.", "Popular art can survive through ticket sales."], pick: "a", ex: "Free museum days in my city let my family visit exhibitions we could never afford otherwise.", v: "cultural heritage · accessibility · public funding" },
    { c: "cult", q: "Should traditions be preserved exactly, or adapted to modern life?", a: ["Adapt them", "Traditions that change stay alive for younger generations.", "Some old customs are no longer fair or practical."], b: ["Preserve them", "Traditions give people identity and belonging.", "Changing them can make them lose their meaning."], pick: "a", ex: "My family now celebrates festivals with video calls so relatives abroad can join.", v: "cultural identity · younger generations · relevance" },
    { c: "cult", q: "Is news less trustworthy today than in the past?", a: ["Yes", "News sites compete for clicks, so headlines are exaggerated.", "Anyone can publish false stories online."], b: ["No", "Fact-checking tools are widely available.", "People can compare many sources easily."], pick: "a", ex: "A shocking headline I saw last week was corrected the next day, but the correction got far fewer views.", v: "clickbait · credibility · fact-checking" },

    // HEALTH
    { c: "health", q: "Should school cafeterias serve only healthy food?", a: ["Yes", "Eating habits formed in childhood last a lifetime.", "Healthy meals improve concentration in class."], b: ["No", "Students should learn to make their own choices.", "Students may throw food away or buy junk food elsewhere."], pick: "a", ex: "After my school removed fried snacks, more students started buying fruit at lunch.", v: "eating habits · concentration · obesity" },
    { c: "health", q: "Should employers give workers paid mental-health days?", a: ["Yes", "Rested workers are more productive.", "It reduces long sick leaves caused by burnout."], b: ["No", "Some workers may misuse them.", "Small businesses cannot afford extra paid days."], pick: "a", ex: "My friend’s company introduced two mental-health days a year, and fewer people quit.", v: "burnout · productivity · well-being" },
    { c: "soc", q: "Should parents set strict limits on children’s screen time, or allow guided, educational screen use?", a: ["Guided use", "Educational apps and videos teach real skills, like reading, languages, and typing.", "The problem is how much and what children watch, not the screen itself, so simple rules work better than a ban."], b: ["Strict limits", "Too much screen time hurts sleep, attention span, and social skills.", "Children should play outside and talk face-to-face instead."], pick: "a", ex: "My younger cousin learned basic English from a cartoon app before starting school and is now one of the best readers in his class. My neighbors allow one hour a day and no phones before bed, and their kids still sleep well and play outside.", v: "educational content · parental guidance · moderation · digital skills" },
  ];

  function renderTopicBank(host) {
    host.innerHTML = "";
    const bar = el("div", { class: "row" });
    const search = el("input", { type: "search", placeholder: "Search topics (e.g. AI, energy, school)…", style: "flex:1;min-width:220px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;font:inherit" });
    const repOnly = el("button", { class: "btn small" }, "⭐ Reported 2026 only");
    bar.append(search, repOnly);
    const chips = el("div", { class: "row" });
    let cat = "all", rep = false;
    const cats = [["all", "All"], ...Object.entries(TOPIC_CATS)];
    cats.forEach(([k, label]) => {
      const n = k === "all" ? TOPICS.length : TOPICS.filter((t) => t.c === k).length;
      const b = el("button", { class: "btn small" + (k === "all" ? " primary" : "") }, `${label} (${n})`);
      b.dataset.k = k;
      b.addEventListener("click", () => { cat = k; $$("button", chips).forEach((x) => x.classList.toggle("primary", x.dataset.k === k)); draw(); });
      chips.appendChild(b);
    });
    const count = el("p", { class: "score-line" });
    const list = el("div");
    const side = (s, isPick) => `<div class="card ${isPick ? "tone-green" : ""}" style="margin:0"><h4 style="margin:0 0 6px">${esc(s[0])}${isPick ? ' <span class="tag green">easier side</span>' : ""}</h4><ul style="margin:0;padding-left:18px"><li>${esc(s[1])}</li><li>${esc(s[2])}</li></ul></div>`;
    const draw = () => {
      const qy = search.value.trim().toLowerCase();
      const items = TOPICS.filter((t) => (cat === "all" || t.c === cat) && (!rep || t.rep) && (!qy || (t.q + t.v + t.a.join(" ") + t.b.join(" ")).toLowerCase().includes(qy)));
      count.textContent = `${items.length} topic${items.length === 1 ? "" : "s"}`;
      list.innerHTML = "";
      items.forEach((t) => {
        const d = el("details");
        d.innerHTML = `<summary>${t.rep ? "⭐ " : ""}${esc(t.q)} <span class="tag">${TOPIC_CATS[t.c]}</span></summary>
          <div class="grid g2" style="margin-top:8px">${side(t.a, t.pick === "a")}${side(t.b, t.pick === "b")}</div>
          <p style="margin:10px 0 4px"><b>Example seed:</b> ${esc(t.ex)}</p>
          <p style="margin:4px 0"><b>Useful words:</b> <i>${esc(t.v)}</i></p>
          <p style="margin:4px 0"><small>Use the side you can explain best. The other side’s reasons are what the opposing student will probably say, so you can respond to them.</small></p>`;
        list.appendChild(d);
      });
    };
    search.addEventListener("input", draw);
    repOnly.addEventListener("click", () => { rep = !rep; repOnly.classList.toggle("primary", rep); draw(); });
    host.append(bar, chips, count, list);
    draw();
  }

  /* ================= MAGOOSH ACADEMIC DISCUSSION QUESTIONS ================= */
  // s: classmates. why = one line on why you disagree (only for the classmate you don't side with)
  const MAGOOSH_AD = [
    { f: "Educational technology", p: "Dr. Achebe", q: "In what ways can technology be used thoughtfully to support, rather than detract from, the educational experience?",
      s: [["Paul", "Tech makes learning engaging and accessible.", ""], ["Kelly", "Tech is a distraction and hurts critical thinking.", "Distraction comes from having no rules, not from the technology itself."]],
      side: "Use tech mainly for quick feedback", idea: "Short online quizzes show the teacher right away what students did not understand.",
      ans: "In my opinion, the best way to use technology in class is to help teachers see what students do not understand. I agree with Paul that technology can make learning more engaging. However, I think its biggest benefit is quick feedback. For example, my chemistry teacher gave us a five-question online quiz at the end of every lesson. The results appeared on her screen right away, so she knew which topic to explain again the next day. Without this tool, she would have waited until the exam to discover our problems. I understand Kelly's worry about distractions, but this can be solved with simple rules, such as using devices only for short activities. When technology has a clear purpose, it supports learning instead of disrupting it." },

    { f: "Social sciences", p: "Dr. Achebe", q: "Do you think social media has too much influence on public opinion? Why or why not?",
      s: [["Kelly", "Positive: raises awareness and builds community.", "Raising awareness only helps when the information is true."], ["Paul", "Negative: people only hear opinions that match their own.", ""]],
      side: "Yes, too much influence", idea: "False information spreads faster than the correction.",
      ans: "In my view, social media has too much influence on public opinion because false information spreads faster than the truth. Paul makes a good point about people hearing only one side, but I think the bigger problem is speed. A shocking post can reach millions of people in a few hours, while a correction usually gets far less attention. For example, last year a video claimed that a popular brand of instant noodles in my country contained plastic. It was shared thousands of times in one day, and my mother threw away every packet in our kitchen. A week later, food scientists proved the claim was false, but their report got only a few hundred shares, and many people still avoid that brand today. Kelly is right that social media can raise awareness, but awareness is only useful when the information is accurate. Until platforms check facts more carefully, I believe their influence on public opinion is too strong." },

    { f: "Psychology", p: "Dr. Gupta", q: "What do you think is the best way to manage stress? Why?",
      s: [["Kelly", "Physical exercise improves mood and health.", "Exercise helps later, but you cannot go for a run in the middle of an exam."], ["Andrew", "Mindfulness and meditation calm you and need no equipment.", ""]],
      side: "Mindfulness and meditation", idea: "It works at the exact moment stress hits, like during an exam, when exercise is impossible.",
      ans: "In my opinion, mindfulness and meditation are the best way to manage stress. Andrew is right that meditation needs no equipment, and I want to add that it works at the exact moment stress appears. Exercise is healthy, but we cannot go for a run in the middle of an exam or a job interview. However, we can always close our eyes and breathe slowly for one minute. For example, during my final math exam last year, my mind went blank on the first question and my hands started shaking. I remembered a breathing exercise from a meditation app I used every morning, so I breathed in for four seconds and out for four seconds, five times. My heart slowed down, the formula came back to me, and I finished the exam with a good score. Kelly says exercise improves our mood, but it only helps after the stressful moment is over. That is why I believe meditation is the most effective way to handle stress." },

    { f: "Sociology", p: "Dr. Diaz", q: "Does urbanization weaken close-knit communities, or do cities create new forms of community? What is your perspective?",
      s: [["Claire", "City life is busy, so people feel isolated.", "Busy people still connect when they have a natural place to meet."], ["Paul", "Cities offer clubs, events and diverse groups.", ""]],
      side: "Cities build community, if they are well designed", idea: "Shared public spaces (parks, markets, gardens) make neighbors meet every day.",
      ans: "I believe urbanization can build strong communities, but only when cities are designed with shared public spaces. Paul mentions clubs and events, but I think the physical design of a neighborhood matters even more. When people walk to the same park, market, or library every day, they start recognizing each other and talking. For example, my apartment building has a small garden on the roof. Residents grow vegetables there, and now we share food and help each other's children with homework. Before the garden opened, I did not know my neighbors' names. Claire is right that city life is busy, but busy people still connect when they have a natural place to meet. Therefore, I think the problem is not cities themselves but poor planning." },

    { f: "Marketing", p: "Dr. Gupta", q: "Which type of advertising appeal do you think is more effective, emotional or logical? Why?",
      s: [["Kelly", "Emotional ads are remembered, shared and build loyalty.", "Remembering an ad is not the same as buying the product."], ["Andrew", "Logical ads are honest and clear for rational buyers.", ""]],
      side: "Logical and factual appeals", idea: "Buyers check reviews and prices online, so claims must be backed by facts.",
      ans: "In my opinion, logical and factual appeals are more effective today because consumers can easily check information online. Before buying something, most people read reviews and compare prices on their phones in a few minutes. If an advertisement only creates a nice feeling but the product has poor reviews, customers will not buy it. For example, when I was choosing a new laptop, I saw a very emotional advertisement with music and a happy family. However, I bought a different model because its ad clearly listed the battery life and price, and online reviews confirmed those facts. Kelly says emotional ads are remembered, but remembering an ad is not the same as buying the product. For these reasons, I believe facts persuade modern consumers better than feelings." },

    { f: "Economics", p: "Dr. Gupta", q: "What are your thoughts on implementing universal basic income? Would it be beneficial or harmful?",
      s: [["Claire", "Beneficial: financial security, less poverty, freedom to study.", ""], ["Paul", "Harmful: less reason to work, and higher taxes.", "Most people want more than a basic income, so they will keep working."]],
      side: "Beneficial", idea: "UBI is a safety net for workers who lose jobs to robots and AI while they retrain.",
      ans: "I think universal basic income would be beneficial, mainly because many jobs may disappear because of automation and artificial intelligence. Claire focuses on poverty, but I believe UBI is also a safety net for the future. As machines take over tasks like driving and customer service, millions of workers will need time to learn new skills. A regular income would let them take training courses instead of accepting any low-paid job just to survive. For example, my uncle lost his job at a factory when it installed robots. It took him almost a year to retrain as an electrician, and his family struggled during that time. Paul worries that people will stop working, but most people want more than a basic income, so they will keep working. Therefore, UBI would be a smart investment." },

    { f: "Environmental studies", p: "Dr. Okafor", q: "Which is more important for environmental challenges: individual actions or government policies? Why?",
      s: [["Mia", "Individual habits add up and send a message.", "Most people only change their habits when there is a clear reason, such as cost."], ["Sam", "Government rules for companies are needed at this scale.", ""]],
      side: "Government policies", idea: "Laws change individual behavior by making green choices cheaper and easier (e.g. cheap buses with their own lanes).",
      ans: "In my opinion, government policies are more important, because good laws also change individual behavior. Sam focuses on rules for companies, but I want to add that policies can make green choices easier and cheaper for ordinary people. For example, when my city cut bus fares in half and gave buses their own lane, my father stopped driving to work after twenty years, because the bus became faster and cheaper than his car. Many of his coworkers did the same, and within a year the morning traffic and smoke on the main road dropped a lot. No advertisement asking people to drive less had ever convinced him. Mia is right that everyday habits matter, but most people only change their habits when there is a clear reason, such as cost. That is why I believe government action is the key to protecting the environment." },

    { f: "Political science", p: "Dr. Sharma", q: "Should free speech be protected in almost all cases, or should governments limit speech that promotes hatred? Where do you stand?",
      s: [["Lena", "Protect speech broadly, or dissent may be silenced.", "A narrow rule about violence would not affect normal disagreement."], ["Jordan", "Limit hate speech because words cause real harm.", "“Hate speech” is too vague, and a broad rule could be misused by politicians."]],
      side: "Limit only speech that calls for violence", idea: "Independent courts, not politicians in power, should decide where the line is.",
      ans: "I believe free speech should be protected in most cases, and only speech that directly encourages violence should be limited. However, my main point is about who decides where the line is. I think this decision should be made by independent courts, not by the politicians in power. If politicians can decide which speech is hateful, they might use that power to silence their critics. For example, a journalist in a neighboring country was arrested for criticizing the government under a \"false news\" law. Only after an independent court reviewed the case was he freed. A clear rule judged by independent courts would protect people from real threats while still allowing criticism. Lena worries that limits will silence dissent, but a narrow rule about violence would not affect normal disagreement. Therefore, a narrow limit decided by courts is the best approach." },

    { f: "Philosophy", p: "Dr. Moreno", q: "Is surveillance necessary for public safety, or does it violate privacy and lead to abuse of power? What is your view?",
      s: [["Sam", "A necessary trade-off if it is regulated.", ""], ["Mia", "Privacy is a right; constant monitoring can be misused.", "Cameras in public streets do not watch us inside our homes."]],
      side: "Allow public cameras, with a time limit", idea: "Recordings should be deleted automatically after about 30 days.",
      ans: "In my view, surveillance is acceptable in public places, but the data should be deleted automatically after a short time. Sam says these tools need regulation, and I think the most important rule is a time limit. If cameras record a street, the videos could be kept for thirty days and then erased unless police need them for a specific crime. This way, cameras can still help solve crimes, but the government cannot build a permanent record of everyone's life. For example, when my neighbor's car was stolen, police used a street camera video from the same night to find the thief. They did not need months of old recordings. Mia is right that privacy matters, but cameras in public streets do not watch us inside our homes. Therefore, short storage periods are a fair solution." },

    { f: "Public health", p: "Dr. Okafor", q: "Are vaccination mandates essential for preventing disease, or do they infringe on personal autonomy? What is your position?",
      s: [["Jordan", "Mandates protect the whole community from outbreaks.", ""], ["Lena", "People should make their own medical decisions.", "One person's choice should not put a sick child's life at risk."]],
      side: "Support mandates, especially for schools", idea: "They protect people who cannot be vaccinated, like newborns and cancer patients.",
      ans: "I support vaccination mandates, especially for schools, because they protect people who cannot get vaccinated themselves. Jordan talks about protecting the community in general, but I want to focus on its most vulnerable members. Newborn babies and patients going through cancer treatment are often too weak to receive certain vaccines. Their only protection is that the people around them are vaccinated. For example, polio had been gone from the United States for decades. However, in 2022 a young man in New York who was never vaccinated as a child caught polio and was left partly paralyzed. His community had low vaccination rates, so the virus could spread. One decision his parents made when he was a baby changed his whole life. Lena values personal choice, but one person's choice should not put a sick child's life at risk. For this reason, I believe mandates are a fair and necessary policy." },

    { f: "Business management", p: "Dr. Diaz", q: "Which leadership style do you think is more effective, authoritarian or democratic? Why?",
      s: [["Andrew", "Authoritarian: clear roles and fewer mistakes under pressure.", "A democratic leader can still give clear orders after listening to the team."], ["Claire", "Democratic: more creativity and job satisfaction.", ""]],
      side: "Democratic leadership", idea: "Front-line workers notice practical problems that managers cannot see from the office.",
      ans: "In my opinion, democratic leadership is more effective because workers often know things that managers do not. Claire mentions creativity and motivation, but I think the biggest advantage is practical knowledge. Employees who do the job every day see small problems before their boss does. For example, at the supermarket where I worked part-time, the manager asked cashiers for ideas during a weekly meeting. One cashier suggested moving the bags closer to the registers, and the lines became much shorter. The manager would never have noticed this from his office. Andrew is right that clear direction is important in emergencies, but a democratic leader can still give clear orders after listening to the team. That is why I believe democratic leadership leads to better decisions." },

    { f: "Communications", p: "Dr. Sharma", q: "Which form of journalism do you think is more valuable to society, traditional or citizen journalism? Why?",
      s: [["Mia", "Traditional: trained reporters check facts.", ""], ["Jordan", "Citizen: local stories and real-time reports.", "Fast reporting cannot replace months of careful investigation."]],
      side: "Traditional journalism", idea: "Only big news organizations can pay for long investigations that take months.",
      ans: "I believe traditional journalism is more valuable because only large news organizations can do long investigations. Mia focuses on accuracy, and I want to add that some important stories take months of work. Reporters need salaries, lawyers, and time to study documents and interview many people. For example, my uncle is a reporter at a national newspaper. He spent eight months checking documents about a hospital that was charging poor patients for medicine that was supposed to be free. After his story came out, the hospital director was fired and the patients got their money back. An ordinary person with a phone could not have done this alone. Jordan is right that citizen journalists report events quickly, but speed is not enough when a story needs deep research. For this reason, I think traditional journalism does more for society." },

    { f: "Criminal justice", p: "Dr. Moreno", q: "Should the justice system focus on rehabilitation or on punishment and deterrence? Which is more effective?",
      s: [["Lena", "Rehabilitation: education and job skills reduce reoffending.", ""], ["Sam", "Punishment: strong penalties discourage crime.", "Desperate people rarely think about the punishment before they act."]],
      side: "Rehabilitation", idea: "It saves taxpayers money, because prison is expensive and repeat offenders cost even more.",
      ans: "In my opinion, rehabilitation is more effective, and one reason people often forget is cost. Keeping a person in prison for a year is very expensive for taxpayers. If that person leaves prison without any skills, they may commit another crime and return, so society pays again and again. However, job training programs cost much less than years of prison. For example, a prison near my city started a cooking course for inmates. The course cost about the same as three months in a cell, and most graduates found restaurant jobs instead of coming back. Sam believes strict punishment stops crime, but many criminals do not think about the punishment before they act, especially when they are desperate for money. Therefore, rehabilitation protects both public safety and public money." },

    { f: "Education", p: "Dr. Sharma", q: "Do you think standardized testing is beneficial or harmful? Why?",
      s: [["Sam", "Beneficial: clear picture of progress and a common benchmark.", "The picture is incomplete because tests show only one type of ability."], ["Mia", "Harmful: teaching to the test and too much stress.", ""]],
      side: "Harmful", idea: "Tests cannot measure teamwork, presentations or creativity, the skills employers want most.",
      ans: "I believe standardized testing does more harm than good because it cannot measure many important skills. Mia talks about stress, but I think another problem is what these tests leave out. A multiple-choice exam cannot show whether a student can work in a team, give a presentation, or create something new. Yet these are the skills employers need most. For example, my friend had average test scores, but she led our school's science club and won a regional robotics competition. Some universities rejected her only because of her test results. Sam says tests give a clear picture of progress, but the picture is incomplete when it shows only one type of ability. For this reason, I think schools should rely more on projects and portfolios." },

    { f: "Urban planning", p: "Dr. Okafor", q: "Does gentrification revitalize struggling neighborhoods, or does it displace long-time residents? What is your perspective?",
      s: [["Lena", "Positive: investment, safety and better schools.", "The new shops and services are made for the newcomers, not for the people who were already there."], ["Jordan", "Harmful: rising rents push residents out.", ""]],
      side: "Harmful", idea: "Even residents who are not pushed out lose their community: cheap local shops and old neighbors disappear.",
      ans: "In my view, gentrification is harmful, and the damage goes beyond rent. Jordan explains how rising rents push people out, and I want to add that even the residents who stay lose something important: their community. When a neighborhood becomes fashionable, the cheap local shops that served ordinary families are replaced by expensive cafes and boutiques, and the neighbors who helped each other for years slowly move away. For example, my grandmother has lived in the same old neighborhood for forty years and owns her small house, so she was never forced to leave. However, her favorite tailor and the vegetable market where she shopped every morning have been replaced by coffee shops she cannot afford. Most of her friends have moved away, and she says she now feels like a stranger on her own street. Lena says investment brings safety and better services, but these changes are made for the newcomers, not for the people who were already there. Therefore, I believe gentrification hurts long-time residents more than it helps them." },

    { f: "Ethics", p: "Dr. Sharma", q: "Do you believe animal testing is justified? Why or why not?",
      s: [["Mia", "Justified when it saves human lives and follows guidelines.", ""], ["Lena", "Always wrong; use simulations and lab-grown tissue.", "Simulations cannot yet show how a medicine affects a whole living body."]],
      side: "Justified for medicine only", idea: "Ban it for cosmetics; the purpose of the test matters.",
      ans: "I believe animal testing is justified for serious medical research, but it should be completely banned for products like cosmetics. Mia explains that animal research has saved human lives, and I agree. However, I want to add that the purpose of the test matters. Testing a new cancer drug on mice may save thousands of people, but testing a new lipstick on rabbits only makes a company more profitable. For example, my sister has diabetes, and the insulin that keeps her alive was first developed through experiments on dogs. On the other hand, my favorite shampoo brand stopped testing on animals years ago, and it still sells very well. Lena suggests computer simulations instead, but these tools cannot yet show how a medicine affects a whole living body. That is why I support animal testing only when human lives are at stake." },

    { f: "Cultural studies", p: "Dr. Okafor", q: "Does globalization promote cultural exchange, or does it replace local traditions with dominant global cultures?",
      s: [["Sam", "Positive: people learn about other traditions.", ""], ["Jordan", "Negative: small cultures lose languages and customs.", "When a tradition earns money, young people have a reason to keep it alive."]],
      side: "Mostly positive", idea: "Global buyers give traditional crafts real economic value, so young people learn them instead of leaving for city jobs.",
      ans: "In my opinion, globalization helps local traditions survive, mainly because it gives them economic value. Sam talks about cultural exchange, but I think money is the bigger factor. Traditions usually die when young people cannot earn a living from them and move to the city. Global markets change this, because a craft that only a few villagers wanted can now be sold to customers all over the world. For example, a village in my country is famous for handmade paper, but ten years ago only a few old men still made it. Then a small company started selling the paper online to buyers in Japan and Europe. Now my cousin earns more making paper than he did at his job in the city, and he is teaching the craft to his friends. Jordan worries that small cultures will disappear, but when a tradition earns money, young people have a reason to keep it alive. Therefore, I believe globalization protects cultures more than it destroys them." },

    { f: "Developmental psychology", p: "Dr. Moreno", q: "Do you think competitive sports are beneficial or harmful for young children?",
      s: [["Mia", "Beneficial: teamwork, handling setbacks, confidence.", ""], ["Lena", "Harmful: pressure to win causes anxiety.", "The solution is better coaching, not removing competition."]],
      side: "Beneficial, if adults praise effort", idea: "Coaches and parents decide whether kids learn the lessons or just feel pressure.",
      ans: "I think competitive sports are beneficial for young children, as long as coaches and parents praise effort instead of results. Mia lists many useful life lessons, but I believe the adults decide whether children actually learn them. If a coach shouts after every loss, children feel anxious. If the coach praises hard work, children learn to enjoy challenges. For example, my younger brother plays in a junior football league where the coach gives a prize to the player who tried the hardest, not the one who scored the most goals. Even though his team loses often, he is excited before every game. Lena is right that pressure can hurt children, but the solution is better coaching, not removing competition. Therefore, competition is healthy when adults guide it well." },

    { f: "Art history", p: "Dr. Achebe", q: "What purpose do you think art should serve in society: to inspire and uplift, or to confront and disrupt?",
      s: [["Claire", "Uplift: joy, hope and better mental health.", "Pleasant art is forgotten quickly, but art that disturbs us stays with us and pushes us to act."], ["Paul", "Confront: provoke thought and drive change.", ""]],
      side: "Confront and disrupt", idea: "Art disrupts our daily routine, so we cannot ignore an injustice and are pushed to stand up against it.",
      ans: "In my opinion, art should confront and disrupt, because people only stand up against injustice when they can no longer ignore it. Paul says art can drive change, and I think the key is disruption. Most of us follow the same routine every day and look away from problems that do not affect us directly. Art that breaks this routine and makes us uncomfortable forces us to stop and think. For example, in 1852 Harriet Beecher Stowe wrote the novel Uncle Tom's Cabin, which showed how cruelly enslaved families were treated in the American South. Many people in the North had never seen slavery, but the book made them feel the pain of mothers losing their children. It sold hundreds of thousands of copies in its first year, and it turned millions of Americans against slavery. Claire believes art should make people feel good, but pleasant art is forgotten quickly, while art that disturbs us stays with us and pushes us to act. Therefore, I believe art is most powerful when it confronts and disrupts." },

    { f: "Public policy", p: "Dr. Sharma", q: "Should the minimum wage be raised? What is your opinion on this issue?",
      s: [["Jordan", "Raise it: workers can cover rent and food with dignity.", ""], ["Sam", "Too high a wage makes small businesses cut jobs.", "Small businesses also gain customers when workers have more money."]],
      side: "Raise it", idea: "Low-income workers spend extra money locally, which helps small businesses.",
      ans: "I believe raising the minimum wage is a good idea because low-income workers spend their extra money in local businesses. Jordan focuses on fairness for workers, and I want to add that the whole local economy benefits. When cashiers earn a little more, they do not hide it in a bank. Instead, they spend it at the nearby grocery store, hair salon, or restaurant. For example, after my city raised its minimum wage, the owner of a small cafe near my home told me that his sales actually increased, because more workers could afford to eat out. Sam worries that small businesses will close, but these businesses also gain new customers when people have more money. Therefore, a reasonable raise helps both workers and businesses." },

    { f: "Linguistics", p: "Dr. Moreno", q: "Should significant resources be spent on preserving endangered languages? What is your view?",
      s: [["Lena", "Yes: each language carries culture and stories.", ""], ["Jordan", "Language loss is natural; spend money on more urgent needs.", "Recording a language today is cheap compared to what we could lose."]],
      side: "Preserve them", idea: "Endangered languages hold practical knowledge, like the uses of local plants for medicine.",
      ans: "In my view, we should preserve endangered languages because they often contain practical knowledge that science has not recorded yet. Lena talks about culture and stories, but I want to add that these languages can be useful for everyone. Indigenous communities have names and descriptions for local plants, animals, and weather patterns that outsiders do not know. For example, my grandmother speaks a small mountain dialect, and it has a special name for a leaf she uses when someone has a stomach ache. The national language has no word for it. If the dialect disappears, that knowledge may disappear with it. Jordan says the money could be spent on more urgent needs, but recording a language with modern technology is fairly cheap compared to what we could lose. For these reasons, I believe preservation is a smart investment." },

    { f: "Sociology", p: "Dr. Diaz", q: "Which is more important for social mobility: higher education or access to healthcare and social services? Why?",
      s: [["Andrew", "Higher education: a degree opens better jobs.", "A family cannot pay for a degree if medical bills take all its savings."], ["Kelly", "Healthcare: you need good health to study and work.", ""]],
      side: "Healthcare", idea: "One serious illness can wipe out a family's savings and years of progress.",
      ans: "In my opinion, access to healthcare is more important for social mobility, because one serious illness can destroy years of progress. Kelly explains that people need good health to study and work, and I want to add the financial side. Without affordable healthcare, a family that has slowly moved into the middle class can lose all its savings because of one hospital bill. For example, my neighbor worked hard for ten years to save money for his children's university fees. When his wife needed surgery, he had to spend all of it, and his son had to leave school to work. Andrew is right that a degree leads to better jobs, but a family cannot pay for a degree if medical bills take its savings. Therefore, healthcare is the foundation of social mobility." },

    { f: "Political philosophy", p: "Dr. Sharma", q: "Should voting be mandatory? Why or why not?",
      s: [["Jordan", "Yes: results reflect everyone and people stay informed.", "Removing barriers gets more people to vote without punishing anyone."], ["Mia", "No: freedom to choose; forced voters may vote randomly.", ""]],
      side: "No, make voting easier instead", idea: "Many people skip voting because it is inconvenient, so remove the barriers (holiday, mail voting).",
      ans: "I don't think voting should be mandatory. Instead, governments should make voting much easier. Mia argues that forced voters may not be informed, and I agree. However, I think many people skip elections not because they don't care, but because voting is inconvenient. Elections are often held on a working day, and polling stations can be far away with long lines. For example, in my country, election day is a public holiday, so people have time to travel home and vote, and turnout is usually high without any fines. Mail voting would help even more. Jordan wants every voice to be heard, which is a good goal, but removing barriers achieves it without punishing anyone. Therefore, I believe easier voting is better than mandatory voting." },

    { f: "Media psychology", p: "Dr. Moreno", q: "Should parents set strict limits on children's screen time, or allow moderate, supervised use? What is your position?",
      s: [["Mia", "Firm limits: screens hurt sleep, attention and social skills.", ""], ["Jordan", "Managed use: educational apps teach real skills.", "The educational app sits right next to games and videos, and children rarely choose it on their own."]],
      side: "Firm limits", idea: "Apps are designed by experts to be addictive (autoplay, endless scrolling), so children cannot stop by themselves.",
      ans: "In my opinion, parents should set firm limits on screen time, because apps and videos are designed to be addictive, and children cannot fight that design by themselves. Mia explains how screens hurt sleep and attention, and I want to add why moderate use rarely works. Companies hire experts to keep users watching as long as possible, with features like autoplay and endless scrolling. Even adults struggle to put their phones down, so it is unfair to expect a ten-year-old to stop after thirty minutes. For example, my younger cousin was allowed one hour of videos a day, but autoplay kept him watching for three hours almost every night. When his parents set a timer that locked the tablet after one hour, he complained for a week, but then he started playing football and reading comics again. Jordan says screens can be educational, but the educational app sits right next to games and videos, and children rarely choose it on their own. Therefore, firm limits are the only realistic solution." },

    { f: "Sociology of education", p: "Dr. Okafor", q: "Do you think a college degree is still necessary for career success? Why or why not?",
      s: [["Lena", "Yes: knowledge, critical thinking, networking, internships.", "Apprentices build their network inside the company from the first day."], ["Sam", "No: trades, online courses and effort can lead to success.", ""]],
      side: "Not always necessary", idea: "Companies now train high school graduates themselves through paid apprenticeships, teaching exactly the skills the job needs.",
      ans: "I don't think a college degree is always necessary anymore, because many companies now train high school graduates themselves. Sam mentions trade schools and online courses, and I want to add that employers are changing too. Large companies such as IBM and Accenture run paid apprenticeships where young people learn the exact skills the job requires while earning a salary. A university course often teaches general theory, but a company knows precisely what its workers need to do. For example, my friend joined a two-year apprenticeship at a telecom company right after high school. She was paid from the first month, and now she works there full time as a network technician. Meanwhile, many of our classmates are just finishing their degrees with large loans and are still looking for jobs. Lena is right that college offers networking, but apprentices build their network inside the company from the first day. For these reasons, I believe a degree is no longer the only path to success." },

    { f: "International relations", p: "Dr. Sharma", q: "Foreign aid: is it essential for reducing poverty and promoting stability, or does it create dependency and fail to reach the people who need it most? What are your thoughts?",
      s: [["Sam", "Aid is necessary: poverty, clean water and healthcare are too big to solve alone.", ""], ["Lena", "Aid is lost to corruption and creates dependency; trade is better.", "Corruption is a reason to change how aid is given, not to stop it."]],
      side: "Aid is necessary, if it trains local people", idea: "Spend aid on skills (training nurses, teachers, farmers) so the country can stop needing it.",
      ans: "In my opinion, foreign aid is necessary, but it works best when it trains local people instead of only giving money or goods. Sam is right that poor countries cannot solve problems like disease and dirty water alone. However, I think aid should have a clear end point. If a rich country sends medicine every year, the help never stops. If it trains local nurses and doctors, the country can take care of itself in ten or twenty years. For example, a foreign aid group trained my grandfather and other farmers in his village to use better seeds and drip irrigation. Within three years, his rice harvest doubled and the group left. Now he teaches these methods to younger farmers by himself. Lena worries about corruption, but that is a reason to change how aid is given, not to stop it. Therefore, aid that builds skills is the best solution." },

    { f: "Urban planning", p: "Dr. Okafor", q: "Should cities prioritize preserving historic buildings or making way for modern development? Why?",
      s: [["Jordan", "Preserve: old buildings tell the city's story, and once demolished they are gone forever.", ""], ["Mia", "Develop: cities need housing, offices and infrastructure; old buildings slow progress.", "Many old buildings can become modern housing and offices without being demolished."]],
      side: "Preserve, by giving old buildings new uses", idea: "Turn old factories, schools and warehouses into apartments, offices or cafes, so the city gets both history and space.",
      ans: "I believe cities should prioritize preserving historic buildings, but they should give these buildings new uses. Jordan explains that history disappears when a building is torn down, and I want to add that preservation and development do not have to compete. An old factory or school can be changed inside into apartments, offices, or a market while the outside stays the same. For example, in my city there was an empty textile factory from the 1920s. Instead of destroying it, the government turned it into small apartments and a food hall. Now it is one of the most popular places in the city, and young families live there. Mia says old buildings stand in the way of growth, but many of them can provide the housing she wants. Therefore, reusing old buildings is the smartest choice." },

    { f: "Education", p: "Dr. Moreno", q: "Does homework reinforce learning and build study habits, or does excessive homework cause burnout and take away free time children need? What is your view?",
      s: [["Sam", "Homework helps practice, builds responsibility, and shows teachers what students understand.", ""], ["Jordan", "Homework does more harm than good; kids need time to rest, play and be with family.", "The problem is too much homework, not homework itself."]],
      side: "Homework is useful, if it is short and focused", idea: "Fifteen or twenty minutes of practice on today's lesson helps more than hours of repeated work.",
      ans: "In my view, homework is useful, but only when it is short and focused on the day's lesson. Sam is right that practice helps students remember what they learned. However, I think the amount matters more than people realize. After a certain point, extra work does not add learning; it only makes students tired. For example, my math teacher in high school gave us only five problems every night, and they always matched that day's lesson. It took about twenty minutes, so I never skipped it, and my test scores improved a lot. My friend's teacher gave two hours of homework, and most students just copied answers from each other. Jordan is right that children need free time, but the problem is too much homework, not homework itself. Therefore, short daily homework is the best approach." },
  ];

  function renderMagooshAd(host) {
    host.innerHTML = "";
    const done = store.get("magoosh.done", {});
    let hide = store.get("magoosh.hide", false);
    const bar = el("div", { class: "mq-bar" });
    const search = el("input", { type: "search", placeholder: "Search (e.g. voting, AI, school)…" });
    const hideBtn = el("button", { class: "btn small" });
    const count = el("p", { class: "score-line" });
    bar.append(search, hideBtn);
    const list = el("div");
    const paint = () => {
      hideBtn.textContent = hide ? "👁 Show all answers" : "🙈 Hide answers (try first)";
      hideBtn.classList.toggle("primary", hide);
      const n = MAGOOSH_AD.filter((_, i) => done[i]).length;
      count.textContent = `${n} / ${MAGOOSH_AD.length} studied`;
    };
    MAGOOSH_AD.forEach((t, i) => {
      const words = t.ans.trim().split(/\s+/).length;
      const d = el("details", { class: "mq-item" + (done[i] ? " done" : "") });
      const studs = t.s.map(([n, v, why]) => `<li><b>${esc(n)}:</b> ${esc(v)}${why ? `<br><span class="tag warm">why I disagree</span> ${esc(why)}` : ' <span class="tag green">I build on this</span>'}</li>`).join("");
      d.innerHTML = `<summary><span class="mq-num">${i + 1}</span><span class="mq-q">${esc(t.q)}</span><span class="tag">${esc(t.f)}</span></summary>
        <div class="mq-prompt"><small>${esc(t.p)} asks · ${esc(t.f)}</small><ul>${studs}</ul></div>
        <div class="mq-plan"><div><b>My side</b>${esc(t.side)}</div><div><b>My new idea</b>${esc(t.idea)}</div></div>
        <div class="mq-ans"></div>
        <div class="mq-foot"><small>${words} words</small><label class="check" style="border:0;padding:4px 0"><input type="checkbox" ${done[i] ? "checked" : ""}><span>Studied</span></label></div>`;
      const ansBox = d.querySelector(".mq-ans");
      const drawAns = () => {
        if (!hide || d.dataset.reveal) { ansBox.innerHTML = `<div class="model">${esc(t.ans)}</div>`; return; }
        ansBox.innerHTML = `<div class="mq-hidden">Write your own answer first (10 minutes), then compare.<div class="row" style="justify-content:center;margin-bottom:0"><button class="btn small primary">Show model answer</button></div></div>`;
        ansBox.querySelector("button").addEventListener("click", () => { d.dataset.reveal = "1"; drawAns(); });
      };
      d._draw = drawAns;
      drawAns();
      d.querySelector("input[type=checkbox]").addEventListener("change", (ev) => {
        const m = store.get("magoosh.done", {}); m[i] = ev.target.checked; store.set("magoosh.done", m); done[i] = ev.target.checked;
        d.classList.toggle("done", ev.target.checked); paint();
      });
      d.dataset.text = (t.q + " " + t.f + " " + t.ans).toLowerCase();
      list.appendChild(d);
    });
    hideBtn.addEventListener("click", () => {
      hide = !hide; store.set("magoosh.hide", hide);
      $$(".mq-item", list).forEach((d) => { delete d.dataset.reveal; d._draw(); });
      paint();
    });
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      $$(".mq-item", list).forEach((d) => { d.style.display = !q || d.dataset.text.includes(q) ? "" : "none"; });
    });
    host.append(bar, count, list);
    paint();
  }


  function renderOpinionDrill(host) {
    host.innerHTML = "";
    const row = el("div", { class: "row" });
    const go = el("button", { class: "btn primary small" }, "🎲 New random topic");
    const tdisp = el("span", { class: "timer" }, "1:00");
    row.append(go, tdisp);
    const q = el("div", { class: "prompt-box" }, "Press the button. You get a random topic and 60 seconds to type your 3 notes, just like the planning minute on test day.");
    const notes = el("textarea", { placeholder: "SIDE: …\nNEW IDEA: …\nEXAMPLE: …", style: "min-height:110px;width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font:inherit" });
    const reveal = el("div");
    let t = null;
    go.addEventListener("click", () => {
      const topic = TOPICS[Math.floor(Math.random() * TOPICS.length)];
      q.innerHTML = `<span class="who">${TOPIC_CATS[topic.c]}</span><br>${esc(topic.q)}`;
      notes.value = ""; reveal.innerHTML = ""; notes.focus();
      if (t) t.stop();
      t = makeTimer(tdisp, 60, () => {
        beep();
        const pickS = topic.pick === "a" ? topic.a : topic.b, other = topic.pick === "a" ? topic.b : topic.a;
        reveal.innerHTML = `<div class="callout green"><b>⏰ Time.</b> Compare your notes with one possible plan:<br><b>SIDE:</b> ${esc(pickS[0])}<br><b>NEW IDEA:</b> ${esc(pickS[1])}<br><b>EXAMPLE:</b> ${esc(topic.ex)}<br><b>Respond to:</b> “${esc(other[1])}”</div>`;
      });
      t.reset(); t.start();
    });
    host.append(row, q, notes, reveal);
  }

  /* ================= INIT ================= */
  /* ================= TEMPLATES KIT ================= */
  const KIT_EMAIL = [
    { name: "Type 1 · Request help / action", keys: "“Ask if you can…”, “Ask for…”, “Request…”, “Ask about…”",
      when: "You need something: an extension, permission, information, a recommendation letter, a room, help.",
      tpl: [
        ["Opening", "I hope you are doing well. My name is Sam, and I am [a student in your ___ class / a member of ___]."],
        ["Bullet 1 · the situation", "I am writing because [situation]. Last [week / Monday], [one detail]."],
        ["Bullet 2 · why it matters", "This is important to me because [reason]. [One more detail: grade %, deadline, cost]."],
        ["Bullet 3 · the ask", "Would it be possible to [specific action] by [day]? If not, could I [smaller option]?"],
        ["Closing", "Thank you for your time and understanding."],
      ],
      tip: "The ask must be specific: what, when, how. “Can you help me?” is too vague.",
      ex: { to: "Professor Adams", scenario: "You are taking a biology class. You were sick and missed an important lab session.",
        bullets: ["Explain why you missed the lab.", "Describe how this affects you.", "Ask if you can make it up."],
        model: "Dear Professor Adams,\n\nI hope you are doing well. My name is Sam, and I am in your Tuesday biology class. Unfortunately, I missed last week’s lab session because I had a high fever, and my doctor told me to stay home for two days.\n\nI am worried because the lab report counts for 20 percent of our final grade, and I do not want to fall behind my classmates.\n\nWould it be possible for me to join the Thursday lab group this week to complete the experiment? If that is not possible, could I do a short written assignment instead?\n\nThank you for your time and understanding. I look forward to hearing from you.\n\nBest regards,\nSam" } },
    { name: "Type 2a · Feedback & suggestion", keys: "“Say what you liked / enjoyed”, “Describe what could be better”, “Suggest an idea / ask a question”",
      when: "You attended an event, used a service, or got help from someone. You thank them, give polite feedback, and suggest or ask something. (The official ETS poetry-magazine sample is this type: say what you like, describe the problem, ask a question.)",
      tpl: [
        ["Bullet 1 · what I liked", "I [attended / used / read] [thing] last [day], and I wanted to thank you. I especially enjoyed [one part] because [reason]."],
        ["Bullet 2 · what could be better", "However, I noticed that [small problem]. [Fix] might make it even better next time."],
        ["Bullet 3 · suggestion / question", "For the future, would it be possible to [idea]? Many of my classmates would also find this useful."],
        ["Closing", "Thank you again for your hard work."],
      ],
      tip: "Feedback = describe, don’t judge: “the room was a little small”, not “the room was bad”.",
      ex: { to: "Mr. Lopez, the career center organizer", scenario: "You attended a free career workshop organized by the university career center.",
        bullets: ["Say what you enjoyed about the workshop.", "Describe something that could be improved.", "Suggest a topic for a future workshop."],
        model: "Dear Mr. Lopez,\n\nI hope you are doing well. I attended the career workshop last Thursday, and I wanted to thank you for organizing it. I especially enjoyed the mock interview activity because it helped me feel much more confident about my upcoming interviews.\n\nHowever, I noticed that the room was a little too small for the number of students, and some people had to stand at the back. A larger room, such as the main hall, might make it more comfortable next time.\n\nFor a future workshop, would it be possible to cover how to write a strong cover letter? Many of my classmates said they would also find this very useful.\n\nThank you again for your hard work.\n\nBest regards,\nSam" } },
    { name: "Type 2b · Problem / complaint", keys: "“Describe the problem”, “Explain what happened”, “Suggest a solution”, “Tell them what you want”",
      when: "Something went wrong: a broken item, a website error, noise, a repair, a wrong charge. You explain and ask for a fix.",
      tpl: [
        ["Opening", "I hope you are doing well. I am writing about [my order / my apartment / the course website]."],
        ["Bullet 1 · the background", "On [date], I [ordered / moved in / signed up for] [thing] ([order number / room number])."],
        ["Bullet 2 · the problem", "Unfortunately, [problem]. I tried [what you did], but it still [did not work]."],
        ["Bullet 3 · the solution", "Could you please [replace / repair / refund / re-upload] [thing] by [day]? If that is not possible, I would appreciate [backup]."],
        ["Closing", "Thank you for your help. I look forward to your reply."],
      ],
      tip: "Stay calm and polite. Describe the facts; don’t use words like “terrible” or “unacceptable”.",
      ex: { to: "the customer service team of an online store", scenario: "You ordered a desk lamp online, but it arrived damaged.",
        bullets: ["Describe what you ordered.", "Explain the problem.", "Tell them what you would like them to do."],
        model: "Dear Customer Service Team,\n\nI hope you are doing well. On March 3, I ordered a white desk lamp from your website (order number 4821), and it arrived yesterday.\n\nUnfortunately, when I opened the box, the glass shade was cracked, and the lamp did not turn on. I tried a different outlet, but it still did not work.\n\nCould you please send me a replacement lamp as soon as possible? If the item is out of stock, I would appreciate a full refund to my credit card. I can also send photos of the damage if you need them.\n\nThank you for your help. I look forward to your reply.\n\nBest regards,\nSam" } },
    { name: "Type 3 · Advice / perspective", keys: "“Give your advice”, “Recommend…”, “Suggest…”, “Share your experience”",
      when: "A friend or classmate is deciding something, or someone asks you to recommend a place, course or plan.",
      tpl: [
        ["Opening (friend)", "Thanks for asking me! I can see why this is a hard choice."],
        ["Bullet 1 · show you understand", "[Both options have good points / It is a big decision], especially because [their situation]."],
        ["Bullet 2 · my recommendation", "In my opinion, you should [option]. [Reason 1], and [reason 2]."],
        ["Bullet 3 · my experience / next step", "When I [similar situation], I [what happened]. Before you decide, why don’t you [simple step]?"],
        ["Closing", "Good luck, and let me know what you choose!"],
      ],
      tip: "A tiny personal story (“When I chose my major…”) is the easiest way to add detail.",
      ex: { to: "your friend Alex", scenario: "Alex is deciding whether to live in a dorm or rent an apartment off campus next year.",
        bullets: ["Show that you understand the situation.", "Give your recommendation.", "Share a personal experience or suggest a next step."],
        model: "Hi Alex,\n\nThanks for asking me! I can see why this is a hard choice. Both options have good points, especially because it is your first year away from home.\n\nIn my opinion, you should live in the dorm for your first year. It is close to all your classes, so you can sleep a little longer, and it is much easier to make friends when everyone lives on the same floor.\n\nWhen I started college, I lived in the dorm, and I met my best friend there in the first week. Before you decide, why don’t you visit both places this weekend and compare the costs? I can come with you if you like.\n\nGood luck, and let me know what you choose!\n\nTake care,\nSam" } },
    { name: "Type 4 · Invite / recruit / recommend", keys: "“Describe the event”, “Invite…”, “Ask them to join / help / speak”, “Explain why you chose them”",
      when: "You are organizing an event, club, charity or project and want someone to come, speak, donate or volunteer.",
      tpl: [
        ["Opening", "I hope you are doing well. I am writing on behalf of [club / class / group]."],
        ["Bullet 1 · the event", "On [day, date], we are holding [event] at [place] from [time] to [time]. There will be [2 activities]."],
        ["Bullet 2 · why them / what we need", "We would love for you to [come / help] because [reason about them]. [What exactly you need]."],
        ["Bullet 3 · the invitation", "Would you be willing to [specific role]? Please let me know by [day] so that we can [plan / add you]."],
        ["Closing", "Thank you for considering our invitation."],
      ],
      tip: "Give the 3 Ws early: what, when, where. Then make the role small and clear (“a 5-minute speech”).",
      ex: { to: "Professor Kim", scenario: "You are organizing a Cultural Night for the international student club.",
        bullets: ["Describe the event.", "Explain why you want the professor to attend.", "Ask the professor to give a short speech."],
        model: "Dear Professor Kim,\n\nI hope you are doing well. I am writing on behalf of the International Student Club. On Friday, April 12, we are holding a Cultural Night in the student center from 6 to 9 p.m., with food, music, and short performances from more than ten countries.\n\nWe would love for you to join us because many club members have taken your history class, and they often say how much they enjoyed your lectures about world cultures.\n\nWould you be willing to give a short welcome speech of about five minutes at the start of the evening? Please let me know by next Wednesday so that we can add you to the program.\n\nThank you for considering our invitation.\n\nBest regards,\nSam" } },
    { name: "Type 5 · Decline / constraint", keys: "“Explain why you can’t…”, “Apologize”, “Suggest another time / option”",
      when: "Someone asks you to do something (extra shift, event, project) and you must say no, then offer another solution.",
      tpl: [
        ["Bullet 1 · thank / acknowledge", "Thank you for [inviting me / thinking of me for ___]. I know [why it matters to them]."],
        ["Bullet 2 · why I can’t", "Unfortunately, I will not be able to [do it]. [Clear reason: family event, exam, shift], and I [made these plans earlier]."],
        ["Bullet 3 · the alternative", "However, I would be happy to [option 1 + time]. I could also [option 2]."],
        ["Closing", "Thank you for understanding, and please let me know which option works best for you."],
      ],
      tip: "One short “sorry” is enough. Spend your words on the alternative, and make it active: you still help.",
      ex: { to: "Ms. Rivera, your manager", scenario: "Your manager asked you to work an extra shift this Saturday, but you can’t.",
        bullets: ["Respond to her request.", "Explain why you can’t work on Saturday.", "Suggest another way you can help."],
        model: "Dear Ms. Rivera,\n\nThank you for thinking of me for the extra shift on Saturday. I know the store is very busy this month, and I really want to help the team.\n\nUnfortunately, I will not be able to work this Saturday. My sister is graduating from university, and my whole family is traveling to her ceremony that morning. I made these plans two months ago.\n\nHowever, I would be happy to work an extra shift on Sunday afternoon or stay two hours later on Friday evening. I could also ask my coworker David if he is free on Saturday.\n\nThank you for understanding, and please let me know which option works best for you.\n\nBest regards,\nSam" } },
  ];

  const KIT_PRACTICE = [[{"to": "Professor Chen", "s": "A campus computer lab closure delayed your final project.", "b": ["Explain the situation with the computer lab and how it delayed your progress.", "Politely ask for a short extension on the deadline.", "Say exactly when you will submit the project if the extension is granted."], "src": "source: goarno.io"}, {"to": "Professor Lee", "s": "You found old letters in the library archives and want to write about them, but the topic is not on the approved list.", "b": ["Explain what you found and why you want to write about it.", "Ask for permission to use this topic.", "Request a short meeting during office hours."], "src": "source: goarno.io"}, {"to": "the university library", "s": "You need journals from the research library and are not sure undergraduates can use it.", "b": ["Describe your situation.", "Explain what access you need.", "Ask how to apply for access."], "src": "source: toeflpracticeapp.com"}, {"to": "Professor Thorne", "s": "Your professor mentioned a summer fieldwork job testing river water quality.", "b": ["Say why you are writing and mention the project from class.", "Explain why you are a good candidate.", "Ask how to apply and when the deadline is."], "src": "source: goarno.io"}], [{"to": "Ms. Nakamura, the workshop coordinator", "s": "You attended a public speaking workshop.", "b": ["Describe what was most useful.", "Explain what topics were missing.", "Suggest an idea for a future workshop."], "src": "source: magoosh.com"}, {"to": "the bank branch manager", "s": "A bank employee, Sunita, fixed your frozen card while you were traveling, but the phone support line was not helpful.", "b": ["Describe what happened when you called the support line.", "Describe how Sunita helped you.", "Suggest a change that would help traveling customers."], "src": "source: test-ninjas.com"}, {"to": "your instructor", "s": "Your instructor gave you detailed feedback on your essay.", "b": ["Thank the instructor for the feedback.", "Say how it helped you.", "Ask one clear follow-up question."], "src": "source: bettertoeflscores.com"}, {"to": "your classmate Jordan", "s": "Jordan missed a resume workshop that you attended.", "b": ["Summarize the main topics covered.", "Share one piece of advice you found most useful.", "Offer to meet and share the handouts."], "src": "source: goarno.io"}], [{"to": "the Housing Maintenance Office", "s": "The heater in your dorm room is broken, and you already reported it once.", "b": ["Explain the problem and mention your earlier request.", "Describe how it affects your daily life and studying.", "Ask for a specific time when a technician will come."], "src": "source: goarno.io"}, {"to": "Mr. Henderson, the campus garden coordinator", "s": "A leaking pipe has flooded your garden plot.", "b": ["Report the leak and how it affects your plot.", "Ask for the pipe to be repaired soon.", "Ask if you can move to another empty plot for now."], "src": "source: goarno.io"}, {"to": "Hiroshi, your roommate", "s": "Hiroshi upgraded the internet plan without asking and wants you to pay half the new price.", "b": ["Say what has worked well about sharing the bill.", "Explain why you don’t want to pay half of the new price.", "Propose a fair way to split the cost."], "src": "source: test-ninjas.com"}, {"to": "the bank’s customer service manager", "s": "Your deposit was held, and you were charged an overdraft fee.", "b": ["Describe what happened to your deposit.", "Ask the bank to reconsider the fee.", "Suggest how customers could be warned about holds."], "src": "source: test-ninjas.com"}], [{"to": "your friend Alex", "s": "Alex studies in the crowded main library. A new student lounge just opened.", "b": ["Describe the new lounge and its facilities.", "Explain why it is a better study spot than the library.", "Suggest a day and time to study there together."], "src": "source: goarno.io (very common pattern)"}, {"to": "your friend Sam", "s": "Sam’s bike is broken, and you have used the campus bike repair shop.", "b": ["Describe your experience at the repair shop.", "Explain why Sam should take the bike there.", "Suggest a day to go together."], "src": "source: goarno.io"}, {"to": "your friend Alex", "s": "Alex is stressed about midterms. The recreation center opened an indoor climbing wall.", "b": ["Describe the new climbing facility.", "Explain why this activity is good for Alex right now.", "Suggest a time to go together and offer to help."], "src": "source: goarno.io"}, {"to": "a friend who just moved to your city", "s": "Your friend asks what to do in their first weekend.", "b": ["Suggest two or three places or activities.", "Explain why each one suits your friend.", "Offer to help or ask a follow-up question."], "src": "source: adapted"}], [{"to": "your classmates", "s": "You reserved a room in the library for a study group before the exam.", "b": ["Give the room and time.", "Say which topics you will cover.", "Ask them to confirm and bring materials."], "src": "source: toeflpracticeapp.com"}, {"to": "Dr. Miller", "s": "You are starting a Campus Gardening Society and need a faculty sponsor.", "b": ["Explain the main goals of the society.", "Ask her to be the sponsor and say why she is a good choice.", "Propose a short meeting to discuss what it involves."], "src": "source: goarno.io"}, {"to": "a resort manager", "s": "You are organizing a team-building trip for your class.", "b": ["Explain who the group is and when you want to come.", "Ask about availability and food options.", "Ask what activities are offered."], "src": "source: adapted from lingoleap.ai"}, {"to": "club members", "s": "You are organizing a beach clean-up for charity.", "b": ["Describe the event, date and place.", "Explain why they should join and what they will do.", "Ask them to reply by a date and say what to bring."], "src": "source: adapted"}], [{"to": "Mr. Davis, the study-abroad coordinator", "s": "A required orientation is on the same day as a graded field trip.", "b": ["Explain the scheduling conflict.", "Propose another way to get the information.", "Say that you are still excited about the program."], "src": "source: goarno.io"}, {"to": "Dr. Lin, the club advisor", "s": "You got a new research job and can’t continue as club vice president.", "b": ["Explain your new job and why you must step down.", "Say you want to stay in the club as a member.", "Offer to help train your replacement."], "src": "source: goarno.io"}, {"to": "Professor Martinez", "s": "You need help with course material, but office hours clash with your lab.", "b": ["Explain what you need help with.", "Say why you can’t come to office hours.", "Propose two other times to meet."], "src": "source: goarno.io"}, {"to": "your instructor", "s": "You missed an assignment deadline.", "b": ["Apologize briefly and clearly.", "Take responsibility for the mistake.", "Ask how you can proceed."], "src": "source: bettertoeflscores.com"}]];

  const KIT_INVENTORY = [
    { t: "👤 People (names that are easy to spell)", rows: [
      ["Teachers / bosses", "Professor Adams · Dr. Lee · Ms. Garcia · Mr. Patel · Ms. Rivera · Mr. Brown"],
      ["Friends / family", "my friend Alex · my roommate David · my cousin Maya · my younger brother · my sister · my neighbor Mrs. Chen"],
      ["Me", "Sam, a second-year business student · a member of the photography club · a part-time cashier at a café"] ] },
    { t: "📅 Times & numbers", rows: [
      ["Days", "last Monday · this Friday · next Wednesday · on March 3 · the last Saturday of the month · two weeks ago"],
      ["Times", "from 6 to 9 p.m. · at 10 a.m. · for about two hours · within 24 hours · by the end of the week"],
      ["Numbers", "order number 4821 · Room 204 · $35 · 20 percent of the final grade · about 30 students · 15 minutes late"] ] },
    { t: "📍 Places", rows: [
      ["Campus", "the main library · the student center · the science building · Room 204 · the main hall · the career center · the campus café"],
      ["Town", "the community center · the new Thai restaurant downtown · the city park · the public library · the farmers’ market"] ] },
    { t: "🙅 Reasons I can’t (decline / missed it)", rows: [
      ["Family", "my cousin’s wedding · my sister’s graduation · flying home to visit my grandparents · helping my parents move"],
      ["School / work", "a final exam that day · a group presentation · my part-time shift · a job interview"],
      ["Health", "a high fever, and my doctor told me to stay home · a dentist appointment I booked a month ago"] ] },
    { t: "⚠️ Problems (complaint emails)", rows: [
      ["Online / tech", "the page kept loading and never showed a confirmation · I was charged twice · the link does not work · the videos will not play · I cannot log in"],
      ["Products", "it arrived cracked · the wrong size / color came · a part was missing · it stopped working after two days"],
      ["Housing / places", "the heater is not working · the Wi-Fi keeps disconnecting · loud noise after midnight · the kitchen sink is leaking · the room was too small and crowded"] ] },
    { t: "✅ Solutions & specific asks", rows: [
      ["Fix it", "send a replacement · send a technician this week · re-upload the files · reset my password · check whether my form was received"],
      ["Money", "a full refund to my credit card · a partial refund · a discount on my next order · cancel the second charge"],
      ["Time", "an extension until Friday · move the meeting to Monday · join the Thursday group instead · a 15-minute meeting during office hours"],
      ["Backup line", "If that is not possible, could I…? · I can send photos if you need them. · I am happy to come to your office."] ] },
    { t: "🎉 Events & things to invite to", rows: [
      ["Events", "a Cultural Night · a charity run for the children’s hospital · a book club · a study group before finals · a beach clean-up · a farewell party"],
      ["Roles to ask for", "give a 5-minute welcome speech · judge a competition · donate food or prizes · put up a poster · volunteer for two hours"] ] },
    { t: "👍 Things to praise (feedback emails)", rows: [
      ["Praise", "the clear explanations · the friendly staff · the hands-on activity · the variety of topics · the useful handouts · the guest speaker’s real examples"],
      ["Small fixes", "a bigger room · a microphone · more time for questions · sharing the slides afterward · starting on time · an online option"] ] },
    { t: "🔗 Glue sentences (use anywhere)", rows: [
      ["Feeling", "I really appreciate it. · I was so happy when I heard about it. · I am a little worried because…"],
      ["Linking", "However, … · In addition, … · Because of this, … · For example, … · That is why …"],
      ["Endings", "I look forward to hearing from you. · Please let me know if you need any more information. · Let me know what you think!"] ] },
  ];

  // KIT_ANS[i] matches TOPICS[i]: pos = unique position, ex, why (short justification), rebut, ans (full paragraph)
  const KIT_ANS = [
    {"pos": "Outside courses teach students to explain their ideas to people from other fields.", "ex": "My cousin studies engineering. In a required psychology class, he presented his app design to students who knew nothing about technology.", "why": "At work, engineers must explain ideas to colleagues who are not experts, and these courses give early practice.", "rebut": "Extra courses cost money, but a small requirement of two courses over four years adds little time or cost.", "ans": "I believe universities should require every student to take courses outside their major. Many people say this makes students more well-rounded, and I agree. I also think these courses teach students to explain their ideas to people from other fields. For example, my cousin studies engineering, and last year he had to take a psychology class. In one project, he presented a phone app design to students who knew nothing about technology. He learned to use simple words. Now he works with designers at his internship, and they understand him easily. Some people say extra courses cost money and delay graduation. That is a fair concern, but a school can keep the rule small, such as two courses in four years. Overall, I think every student should study something new, because it prepares them to talk with any colleague."},
    {"pos": "Even taking the test costs money and travel, which is hard for students in small towns.", "ex": "My neighbor lives in a village two hours from the nearest test center, and her fees and travel cost about 200 dollars.", "why": "If students must pay to reach the test, the exam already treats them differently before the first question.", "rebut": "The questions are the same for everyone, but the conditions before the test are very different.", "ans": "I think standardized tests are an unfair way to decide university admissions. Many people point out that wealthy families can pay for expensive test preparation, and that is true. Another problem is that simply taking the test costs money and time. Students must pay registration fees, and many have to travel to a test center. For example, my neighbor lives in a small village two hours from the nearest center. Her fees and travel cost about 200 dollars. Students in the city walked to a school nearby and paid almost nothing extra. Supporters say the tests give everyone the same standard. The questions are the same, but the conditions before the test are very different. A university that wants holistic admissions should look at grades, projects, and background together. One score on one day cannot describe a student fairly."},
    {"pos": "Recorded online lectures let students replay difficult parts as many times as they need.", "ex": "My classmate studies in her second language, and she replayed one statistics lecture three times at slower speed before she understood it.", "why": "In a live lecture the professor moves on, but a recording waits for the student.", "rebut": "Labs need campus, so universities can use a hybrid model with theory online and practical work in person.", "ans": "I think universities should offer more fully online courses. Many people say they give working students a flexible schedule, and that is a real benefit. I also like that recorded lectures can be replayed. In a classroom, the professor keeps moving even if some students are lost. For example, my classmate is studying in her second language. She watched one statistics lecture three times at a slower speed before she understood it. In a live class, she would have missed the explanation and felt too shy to ask. Some people worry that lab work and discussion need a campus. I agree for some subjects, so a hybrid model can keep labs in person and move lectures online. Therefore, I support more online courses, because they let each student learn at a personal pace."},
    {"pos": "Even a silent phone on the desk takes attention, so phones should stay out of the room.", "ex": "When my school collected phones at the start of class, our math quiz average rose from 68 to 75 in one semester.", "why": "A student who knows the phone is nearby keeps wondering about messages, so only removing it protects focus.", "rebut": "Students can use school computers and the library for research, so they do not need personal phones in class.", "ans": "I strongly support banning smartphones in school classrooms. Many people say notifications break students' concentration, and I agree. I would add that even a silent phone on the desk takes attention. Students keep thinking about possible messages, so a rule like \"keep it in your bag\" is too weak. For example, my school collected all phones at the start of math class. Our quiz average rose from 68 to 75 in one semester. Nobody had a new teacher or an easier test. Some people argue that phones are useful for research and learning apps. However, schools already have computers and a library for that purpose. Students can still use phones after class. Overall, I believe a full ban helps students protect their attention span and focus on the lesson in front of them."},
    {"pos": "Homework in primary school often causes daily arguments between parents and children.", "ex": "My younger brother spends two hours on worksheets every evening, and my mother argues with him about it almost every night.", "why": "Family time should be warm, and constant conflict about worksheets damages it.", "rebut": "Study habits can grow from fifteen minutes of reading a day, so children do not need hours of worksheets.", "ans": "I think primary schools should reduce homework. Many people say young children need time to play and rest, and I agree. Another problem is that homework often creates conflict at home. Parents become teachers and police at the same time. For example, my younger brother spends two hours on worksheets every evening. My mother argues with him almost every night, and he has no time left for football. Both of them end the day tired and angry. Some people believe homework builds discipline. I think discipline can also grow from a short daily task, such as fifteen minutes of reading. Children do not need two hours of worksheets for that. When homework is light, families have more peaceful evenings, and children keep their love of learning."},
    {"pos": "A part-time job helps students find out what career they like before they graduate.", "ex": "My friend worked as a receptionist at a clinic for a year and decided not to study medicine after seeing the long hours.", "why": "It is cheaper to learn that a job does not fit you during a part-time job than after you finish a degree.", "rebut": "Work can reduce study time, so students should limit it to about ten to fifteen hours per week.", "ans": "I believe university students should work part-time while they study. Many people say it teaches time management and responsibility, and I agree. I also think a part-time job helps students test their career choices. For example, my friend worked as a receptionist at a clinic for one year. She had planned to study medicine. After she saw the doctors' long hours and the stress, she changed her plan and chose public health. She learned this before she spent years on the wrong degree. Some people worry that work lowers grades and sleep. That can happen, so students should work only ten to fifteen hours a week. With a reasonable schedule, a job gives practical experience and a clearer future."},
    {"pos": "Pay linked to scores would push the best teachers away from the schools that need them most.", "ex": "A teacher in a poor neighborhood may work twice as hard as a teacher in a rich area and still get lower scores and lower pay.", "why": "If the pay is lower in difficult schools, good teachers will move to easier ones, and disadvantaged students lose the most.", "rebut": "Rewarding hard work is a good aim, but classroom visits and yearly progress show effort more fairly than one test score.", "ans": "I do not think teachers' salaries should depend on their students' test results. Many people say results depend a lot on family background, and that is true. This system would also push good teachers away from the schools that need them most. A teacher in a poor neighborhood may work twice as hard as a teacher in a rich area. Still, the first teacher would probably get lower scores and a lower salary. Over time, the best teachers would apply to easier schools, and disadvantaged students would lose the most. Some people say pay should reward effort. I agree with that idea, but classroom visits and each student's progress over a year show effort more fairly than one exam. Therefore, linking pay to test results would make education less fair."},
    {"pos": "Students must learn to check AI answers, because chatbots sometimes give wrong information.", "ex": "I asked a chatbot for the year of a battle for my history essay, and it gave the wrong date. My professor requires us to list sources we checked.", "why": "Rules that require checking teach students a habit they will need whenever they use AI in a job.", "rebut": "Copying is a real risk, so teachers can ask students to explain their ideas in class.", "ans": "I think students should be allowed to use AI tools for school assignments, with clear rules. Many people say AI is a workplace skill, and I agree. I also believe students must learn that chatbots make mistakes. For example, I once asked a chatbot for the year of a battle for my history essay. It gave me the wrong date with great confidence. My professor now allows AI but requires us to list the sources we checked. This rule taught me to verify every fact. Some people fear that students will copy answers without thinking. That risk is real, but teachers can ask students to explain their ideas in class. In my opinion, rules and responsible use teach students more than a ban."},
    {"pos": "Group work teaches students how to handle disagreement, which they cannot practice alone.", "ex": "In a recycling project, two teammates wanted different topics. We voted, then used one teammate's design skills and my research for a better poster.", "why": "Disagreement is normal at work, and students who practice solving it early are better prepared.", "rebut": "Free riders are a real problem, so each member should report their own task and receive a part of the grade individually.", "ans": "I believe group work is more effective than individual work. Many people say employers value teamwork, and that is true. I would add that group work teaches students to handle disagreement. They cannot practice this alone. For example, in a recycling project, two teammates wanted different topics. We talked, voted, and agreed to choose the more practical one. Then one teammate used her design skills and I used my research skills. Our poster was much better than anything I could have made alone. Some people worry about the free-rider problem. I agree that it exists, so each member should report a personal task, and the teacher should give part of the grade individually. With that rule, collaboration prepares students for real work."},
    {"pos": "When many students write the same comment, professors can trust that the problem is real.", "ex": "After many students wrote that the slides were hard to find, one of my professors began posting lecture slides, and attendance improved.", "why": "One angry comment may be unfair, but a pattern across a whole class is a reliable signal for improvement.", "rebut": "Easy professors may get higher ratings, so surveys should ask about clarity and workload, not only about enjoyment.", "ans": "I think students should evaluate their professors at the end of each course. Many people say feedback helps professors improve, and I agree. I also think evaluations are useful because they show patterns. One comment may be unfair, but the same comment from many students is a clear signal. For example, in one of my courses, many students wrote that the slides were hard to find. The professor then began posting lecture slides after each class. Attendance improved, and the students seemed happier. Some people worry that students will give high scores to easy professors. That is why the questions should ask about clarity and workload instead of only whether students enjoyed the course. With good questions, constructive feedback improves teaching quality for everyone."},
    {"pos": "Short text messages make friends share quick updates instead of real problems.", "ex": "At family dinners, my cousins look at their phones, and later they send each other short messages about things they could have said at the table.", "why": "Close friendship grows when people share worries and listen, and quick messages rarely leave room for that.", "rebut": "Technology helps people reach friends far away, but a quick message gives less support than a long talk.", "ans": "I think technology has made friendships weaker than in the past. Many people say online chats replace deep face-to-face conversations, and I agree. I also notice that short messages change what friends share. People send quick updates and pictures, but they rarely talk about real worries. For example, at family dinners, my cousins look at their phones. Later they send each other short messages about things they could have said at the table. They know each other's daily news but not each other's problems. Some people say technology helps friends who live far away. That is true, but a quick message gives less support than a long talk. Overall, I believe technology gives us more contacts and weaker friendships."},
    {"pos": "A higher salary makes people happy only for a short time, because they soon get used to it.", "ex": "My uncle left a well-paid banking job to become a teacher, and he says that after a year the extra money had stopped making him happy.", "why": "A job fills most of every day, so enjoying it matters more than a raise that quickly feels normal.", "rebut": "Money gives security, but after basic needs are met, more pay adds little to daily happiness.", "ans": "I believe job satisfaction is more important than a high salary. Many people say that high-paying but stressful jobs lead to burnout, and I agree. I also think a bigger salary makes people happy only for a short time. They soon get used to the money and want more. For example, my uncle left a well-paid banking job to become a teacher. He told me that after one year the extra money no longer made him happy. Now he enjoys his work every morning, even with a smaller income. Some people say money provides financial security for a family. That is true, but after basic needs are met, extra pay adds little. For these reasons, I would choose a job I enjoy."},
    {"pos": "Working from home lets people live outside expensive cities, which helps small towns.", "ex": "A colleague of my aunt moved to a town 90 kilometers away, pays half the rent, and spends money in local shops.", "why": "When workers spread out, big cities have less pressure on housing and smaller towns gain customers.", "rebut": "City center shops lose customers, but local shops near workers' homes gain them.", "ans": "I think working from home is good for society overall. Many people say that no commute saves time and reduces pollution, and I agree. I also think it helps small towns. When people do not need to go to an office every day, they can live in cheaper places. For example, a colleague of my aunt moved to a town 90 kilometers from the city. She pays half the rent and buys groceries and coffee in local shops. The town gets new customers, and the city has less pressure on housing. Some people worry that shops in city centers lose business. That is true, but shops near workers' homes gain customers. Overall, hybrid work can improve work-life balance and spread opportunity to more places."},
    {"pos": "Living at home lets young adults accept a low-paid internship that leads to a better career.", "ex": "My friend took a low-paid internship at a design studio while living with his parents, and the studio later hired him full time.", "why": "The first years after graduation shape a career, and family support gives young people the freedom to choose a good start over a high starting wage.", "rebut": "Independence can also grow at home if young adults pay part of the bills and cook for the family.", "ans": "I think young adults should stay with their parents longer. Many people say rent is expensive, so staying helps them save, and I agree. I also think living at home gives them freedom to choose a better career path. For example, my friend took a low-paid internship at a design studio after graduation. He lived with his parents, so he could afford it. After six months, the studio offered him a full-time job. Without family support, he would have taken any job that paid the rent. Some people say that living alone teaches independence. I believe young adults can learn this at home by paying part of the bills and cooking for the family. Given the cost of living, staying longer is a smart decision."},
    {"pos": "Older workers can fill shortages in fields like teaching and nursing.", "ex": "My grandfather teaches math part-time at 68 because his school could not find another math teacher, and he also trains young teachers.", "why": "If experienced people leave fields with too few workers, schools and hospitals suffer.", "rebut": "Young people need jobs, but these shortages mean older workers fill empty positions instead of taking them away.", "ans": "I believe people should be able to continue working after the traditional retirement age. Many people say older workers have experience to share, and that is true. I would add that they can fill shortages in fields like teaching and nursing. For example, my grandfather teaches math part-time at 68. His school could not find another math teacher. He also trains young teachers, so his experience passes to the next group. Some people argue that older workers keep jobs that young people need. In fields with too few workers, that is not the case, because the older workers fill empty positions. People who want rest can still retire. For these reasons, I think active aging with part-time work is good for both workers and society."},
    {"pos": "New buildings use much less energy for heating, so replacing old ones lowers bills and pollution.", "ex": "My aunt lives in an apartment from the 1960s, and her winter heating bill is about 40 percent higher than my friend's in a new building.", "why": "Modern housing gives families lower bills and the city less pollution, and old buildings cannot easily do this.", "rebut": "Heritage matters, so a city can protect a few famous buildings and replace the rest.", "ans": "I think cities should replace most old buildings with modern housing. Many people say cities have serious housing shortages, and I agree. I also think new buildings save energy. For example, my aunt lives in an apartment from the 1960s. Her winter heating bill is about 40 percent higher than my friend's bill in a new building. Old walls and windows lose heat, and repairs are expensive. In my city, a factory that stood empty for years became homes for about 300 families. Some people say old buildings give a city its identity and attract tourists. That is a fair point, so cities can protect a few famous buildings. The rest should be replaced, because families need affordable and efficient homes now."},
    {"pos": "AI removes the entry-level jobs where young people normally learn skills, so it also creates the skills gap.", "ex": "A company where my friend applied replaced its junior customer-support team with a chatbot, so there was no first job for her to learn from.", "why": "Young workers learn on simple tasks first, and when AI takes those tasks, they lose the way to gain experience.", "rebut": "Slowdowns hurt everyone, but the jobs AI does best are the ones young people usually start with.", "ans": "I think artificial intelligence is the main cause of rising youth unemployment. Many people say companies hire fewer junior workers because AI is cheaper, and I agree. I would add that AI also creates the skills gap. Young people usually learn on simple entry-level tasks. When AI does these tasks, they lose the place where they gain experience. For example, a company where my friend applied replaced its junior customer-support team with a chatbot. She had a good degree, but there was no first job for her to start with. Some people blame economic slowdowns and weak graduate skills. Slowdowns hurt workers of every age, but the jobs AI does best are the ones young people usually start with. Therefore, I believe automation is the main cause of the problem."},
    {"pos": "If companies do this, workers will stop sharing knowledge, and trust inside companies will break.", "ex": "After some translators helped improve an AI translation system and then lost their contracts, other translators in my city began refusing to share their word lists.", "why": "Companies depend on people sharing what they know, and unfair treatment teaches everyone to keep it secret.", "rebut": "Workers are paid for their work, but few of them agree to train their own replacement.", "ans": "I think it is unacceptable for companies to replace workers after using their skills to train AI. Many people say it is unfair to use people's knowledge and then fire them, and I agree. I would add that this damages trust inside the company. For example, some translators helped improve an AI translation system, and later they lost their contracts to it. After that, other translators in my city refused to share their word lists with clients. Companies depend on people sharing what they know. Some people say workers are paid for their work, including training. That is true, but few workers would agree to train their own replacement if they knew the plan. Companies should offer retraining for new roles, because workers gave the company their loyalty."},
    {"pos": "A four-day week saves money because workers stay longer and the company hires fewer replacements.", "ex": "A software company near my home switched to four days last year, and only one of its forty employees left, compared with about eight the year before.", "why": "Hiring and training a new worker is expensive and takes months, so keeping staff saves real money.", "rebut": "Hospitals can still run with shifts, so each worker has a shorter week while patients get care every day.", "ans": "I believe companies should adopt a four-day work week. Many people say rested employees make fewer mistakes, and I agree. I also think the schedule saves money because workers stay longer. Hiring and training a new person is expensive, and it takes months before that person works well. For example, a software company near my home switched to four days last year. Only one of its forty employees left, while about eight had left the year before. The managers told me that the savings on recruiting paid for the change. Some people say hospitals need staff every day. That is true, but they can use shifts, so each worker still has a shorter week. A four-day week improves productivity and keeps good employees, so companies should try it."},
    {"pos": "Early buyers pay more now, so green products become cheaper for everyone later.", "ex": "My uncle installed solar panels on our street in 2015 at a very high price, and today about ten houses there have them for roughly half that cost.", "why": "When more people buy a product, factories make more of it and each unit costs less.", "rebut": "Low-income families can wait for prices to fall, and they gain the most from the lower prices that early buyers make possible.", "ans": "I think consumers should pay more for environmentally friendly products. Buying them shows companies that people want change, and pollution costs society much more in the long term. My main reason is that early buyers help lower prices for everyone later. When more people buy a product, factories make more of it, and each unit becomes cheaper. For example, my uncle installed solar panels on our street in 2015 at a very high price. Today my neighbors pay about half of that, and ten houses on the street have panels. Some people say low-income families cannot afford higher prices. I understand that, but those families can wait for prices to fall, and they gain the most from them. Paying extra today is a sustainable choice that helps everyone tomorrow."},
    {"pos": "Food habits form in childhood and last for life, so early advertising shapes adult health.", "ex": "My seven-year-old nephew asks for the same sugary cereal every time he sees its cartoon ad, and he now refuses the plain oatmeal my sister cooks.", "why": "A child who learns to love one sugary brand at six may keep buying it at thirty.", "rebut": "Parents have the final say, but they cannot compete with a cartoon that children see every day on screens.", "ans": "I believe companies should not be allowed to advertise directly to children. Children cannot judge ads critically, and many ads promote sweet snacks and drinks. I think the biggest problem is that food habits formed in childhood often stay for life. A child who learns to love one sugary brand at six may keep buying it at thirty. For example, my nephew is seven, and he asks for the same sugary cereal every time he sees its cartoon ad. He now refuses the plain oatmeal that my sister cooks. Some people argue that parents should decide what children buy. Parents do have the final say, but they cannot compete with a cartoon that children watch every day. A ban on these ads is a simple way to protect vulnerable children while their tastes are still developing."},
    {"pos": "Local shops give customers a choice, so online giants cannot raise prices once competition is gone.", "ex": "When the only bookstore in my area closed, the street became quiet and two nearby cafes closed. Now my family orders books online, and the delivery fee rose twice in one year.", "why": "Without local competition, a large online retailer can raise prices and fees whenever it wants.", "rebut": "Customers do want low prices, but prices stay low only while shops compete, and support for local stores keeps that competition alive.", "ans": "I think governments should support small local shops. Local shops create jobs, and the money that people spend there stays in the community. I also believe they protect customers from higher prices in the future. If every small shop closes, a large online retailer faces no competition and can raise prices whenever it wants. For example, the only bookstore in my area closed two years ago. The street became quiet, and two nearby cafes closed soon after. Now my family orders books online, and the delivery fee has gone up twice in one year. Some people say the market should decide because customers want low prices. Low prices last only while shops compete, so a little support keeps that competition alive. In my view, helping local shops protects both the community and the customer."},
    {"pos": "Rising ticket prices show that money, not inclusion, drives the larger tournaments.", "ex": "My friend loves football, but he gave up on tickets for the next World Cup because the cheapest seat costs about three weeks of his salary.", "why": "If the goal were to include more people, tickets would become cheaper and more fans could attend.", "rebut": "More countries do get to play, but the same tournaments also add more matches for television, so inclusion is a useful side effect of the money.", "ans": "I agree that expanding major sports events is mainly about commercial interests. More matches bring more television and sponsorship income, and players get tired from the extra games. My strongest evidence is the price of tickets. If the goal were to include more people, tickets would become cheaper and more fans could attend. For example, my friend loves football, but he gave up on tickets for the next World Cup. The cheapest seat costs about three weeks of his salary. Some people say more countries now get the chance to compete. That is true, but the same tournaments also add more matches for broadcasting rights, so inclusion is a useful side effect of the money. Overall, I believe commercialization is the main reason these events keep growing."},
    {"pos": "AI works as a tireless second opinion, so doctors miss fewer early signs of disease.", "ex": "My neighbor's father had a tiny spot on his lung that a tired doctor might miss on a night shift, but the hospital's AI flagged the X-ray and a doctor confirmed it.", "why": "A doctor can get tired after twelve hours, while an AI system checks every image with the same attention.", "rebut": "With a doctor supervising, the doctor stays responsible for the final decision, so mistakes can be caught and blame is clear.", "ans": "I think governments should allow AI to handle medical cases if doctors supervise it. AI can analyze scans quickly, and patients in rural areas could get faster help. I would add that AI works as a tireless second opinion. A doctor can get tired after twelve hours, but an AI system checks every image with the same attention. For example, my neighbor's father had a tiny spot on his lung. The hospital's AI flagged his X-ray, and a doctor confirmed the problem and started treatment early. Some people worry that mistakes are dangerous and nobody is responsible. With supervision, the doctor makes the final decision and remains accountable, so errors can be caught. Using AI under a doctor's oversight makes medical care safer for patients."},
    {"pos": "New tools make services cheaper, so people buy more of them and companies hire more workers.", "ex": "When ATMs appeared, people expected bank jobs to disappear, but ATMs made each branch cheaper to run, so banks opened more branches and hired staff for other tasks.", "why": "Lower costs increase demand, and higher demand needs more people to serve customers.", "rebut": "Change is fast, but workers can retrain, and new industries have always appeared in places that nobody predicted.", "ans": "I do not think AI will permanently reduce the number of jobs. History shows that new technologies created more jobs than they destroyed, and AI is already creating roles for data specialists. I think the main reason is that new tools make services cheaper, so people buy more of them. Higher demand needs more workers. For example, when ATMs appeared, people expected bank jobs to disappear. However, ATMs made each branch cheaper to run, so banks opened more branches and hired staff for other tasks. Some people argue that AI changes faster than workers can retrain. I agree that the change is fast, but retraining programs can adjust, and new industries often appear where nobody expected them. I believe AI will change jobs instead of removing them."},
    {"pos": "A national ban removes peer pressure, because no teenager would be left out.", "ex": "My 13-year-old cousin stays up past midnight scrolling and says she cannot stop because her whole class group chat is on one app.", "why": "When every child is banned, nobody feels left out, and the pressure to stay online disappears.", "rebut": "Enforcement is not perfect, but age checks on phones and apps can work, just as laws about alcohol reduce drinking even though some teens still break them.", "ans": "I think children under 16 should be banned from social media. It harms teenagers' sleep and mental health, and young teens compare themselves with unrealistic images. I also believe that a ban removes peer pressure. When every child is banned, nobody feels left out. For example, my 13-year-old cousin stays up past midnight scrolling, and she is always tired at school. She told me she cannot stop because her whole class chats on one app. Some people say a ban is hard to enforce. That is true, but age verification on phones and apps can work, just as laws about alcohol reduce drinking even though some teens break them. A national ban would protect young teens and make their school life easier."},
    {"pos": "Verified accounts mean a banned harasser cannot simply come back under a new name.", "ex": "A classmate received hateful messages from accounts created just to attack her, and when she blocked one, a new one appeared within hours.", "why": "If each account belongs to one real person, a platform can ban that person for good.", "rebut": "Platforms can keep real names hidden from other users and show only a username, so privacy is protected while accountability remains.", "ans": "I believe social media platforms should require users to verify their real identity. It would reduce fake accounts, and people act more responsibly when they are not anonymous. My main point is that verification lets a platform ban a harasser for good. Today a banned person can open a new account in minutes. For example, a classmate of mine received hateful messages from accounts created just to attack her. When she blocked one account, a new one appeared within hours. Some people say verification threatens privacy. Platforms can keep real names hidden from other users and show only a username, so privacy is protected while accountability remains. Real identity checks would make cyberbullying much harder and the internet safer for everyone."},
    {"pos": "Self-driving cars can serve areas and hours where buses do not run.", "ex": "My grandmother cannot drive anymore, and in her suburb the last bus leaves at seven in the evening, so a self-driving car would let her visit us at night.", "why": "Self-driving taxis cost less than hiring a driver for each trip, so they can serve places that buses ignore.", "rebut": "The change will be gradual, so drivers can move into maintenance and remote monitoring, and the safety gains are worth the effort of retraining.", "ans": "I think self-driving cars are a good idea for cities. Most accidents are caused by human error, and elderly or disabled people could travel independently. I would add that these cars can serve places and hours where buses do not run. Self-driving taxis do not need a paid driver for each trip, so they can cost less. For example, my grandmother cannot drive anymore. In her suburb, the last bus leaves at seven in the evening, so she cannot visit us at night. A self-driving car would solve this. Some people worry that millions of drivers could lose their jobs. The change will be gradual, and drivers can move into maintenance and monitoring work. For these reasons, I believe self-driving cars would make our cities safer and fairer."},
    {"pos": "Drones change the cost of war, so rich armies lose their old advantage.", "ex": "News reports show drones that cost a few hundred dollars destroying tanks that cost millions.", "why": "When a cheap weapon can destroy an expensive one, armies must change how they plan and what they buy.", "rebut": "Soldiers, supplies, and strategy still matter, but drones now let small forces attack supply lines from far away, so these old factors work differently.", "ans": "I believe new military technologies like drones are greatly changing the nature of warfare. Cheap drones let small groups attack from far away, and decisions happen faster. My main point is that drones change the cost of war. Rich armies used to have a big advantage because they could buy powerful weapons. For example, news reports show drones that cost a few hundred dollars destroying tanks that cost millions. This forces armies to change what they buy and how they plan. Some people say wars are still won by soldiers, supplies, and strategy. That is true, but drones now allow small forces to hit supply lines from far away, so these old factors work differently. Therefore, I think drones have changed warfare in a deep way."},
    {"pos": "Nuclear plants make a small amount of solid waste that can be sealed and stored.", "ex": "France produces about 70 percent of its electricity from nuclear power, and its electricity has some of the lowest emissions in Europe.", "why": "Coal and gas plants release their waste into the air, while nuclear waste stays in sealed containers that workers can monitor.", "rebut": "Radioactive waste is dangerous for a very long time, which is why it must be stored carefully, but that is a problem we can manage, unlike global warming.", "ans": "I think nuclear energy should be considered clean energy. Nuclear plants produce almost no carbon emissions, and they give reliable power day and night. Another point is the waste. A nuclear plant makes a small amount of solid waste that workers can seal and store. Coal and gas plants release their waste into the air, where everyone breathes it. For example, France produces about 70 percent of its electricity from nuclear power. Its electricity has some of the lowest emissions in Europe, and the country has not faced a major disaster. Some people say radioactive waste stays dangerous for thousands of years. That is true, so it must be stored carefully, but this is a problem we can manage. Global warming is much harder to control. For these reasons, nuclear power deserves the name clean energy."},
    {"pos": "A price shock makes people try alternatives, and many keep using them after prices fall.", "ex": "When petrol prices rose sharply, several of my neighbors bought electric scooters, and most still use them today because charging costs so little.", "why": "Once people find that an alternative works well and costs less, they have no reason to go back.", "rebut": "Tax cuts only help for a short time, and a cheap alternative like a scooter helps poor families more than cheaper petrol does.", "ans": "I believe high oil prices speed up the development of clean energy. Expensive fuel makes solar power and electric vehicles more competitive, and companies invest more in alternatives. I also think a price shock changes people's habits. They try an alternative because they have to, and then they discover that it works well. For example, when petrol prices rose sharply, several of my neighbors bought electric scooters. Oil became cheaper later, but most of them still ride the scooters because charging costs so little. Some people say governments often cut fuel taxes instead. Tax cuts help for only a short time, and a cheap alternative helps poor families more than cheaper petrol does. In my view, expensive oil gives society the push it needs to move toward clean energy."},
    {"pos": "Farmers can still use the land under panels and turbines, so land use is a small problem.", "ex": "A solar farm near my town now powers thousands of homes without burning any fuel, and sheep graze between the panels.", "why": "Wind and solar farms can share land with grazing animals or crops, so they do not take land away from farmers.", "rebut": "Mining does cause harm, but coal and oil need mining and drilling every day, while panels and batteries are made once and used for decades.", "ans": "I think wind and solar power are mostly clean energy sources. Over their lifetime they produce far less pollution than coal or gas, and recycling of panels and blades is improving. I would also point out that land use is a small problem. Farmers can use the land around turbines and under panels. For example, a solar farm near my town now powers thousands of homes without burning any fuel. Sheep graze between the panels, so the field still has a use. Some people say mining for batteries and panels harms the environment. That is true, but coal and oil need mining and drilling every day, while panels and batteries are made once and used for decades. Overall, wind and solar are far cleaner than the alternatives."},
    {"pos": "Future generations inherit the damage, so decisions today must protect nature.", "ex": "A dam project in a river valley forced villages to move and reduced the fish that local farmers depended on, and young people there now have fewer ways to earn a living.", "why": "The people who choose a project do not live with its damage for long, but their grandchildren do.", "rebut": "Poorer countries do need energy, but solar and wind are now cheap enough that they can grow without destroying valleys.", "ans": "I believe environmental ethics should limit energy development, such as new dams or mines. Destroyed ecosystems cannot be replaced, and local communities often lose their land and water. I would add that future generations inherit the damage. The people who approve a project do not live with its results for long, but their grandchildren do. For example, a dam in a river valley forced several villages to move. It also reduced the fish that local farmers depended on, so young people there now have fewer ways to earn a living. Some people say poorer countries need affordable energy. That is true, but solar and wind are now cheap enough that these countries can grow without destroying valleys. Protecting nature today is a duty to the people who come after us."},
    {"pos": "Laws create equal rules, so responsible companies do not lose to cheaper polluters.", "ex": "When my country banned plastic bags, shops changed in a week, which years of campaigns had not achieved, and no store lost customers to a rival.", "why": "A company that cuts pollution alone pays more than its rivals, but a law makes every company pay the same.", "rebut": "Public support is helpful, but the plastic bag ban worked because it applied to everyone, even people who had not joined any campaign.", "ans": "I believe government regulation is more effective than individual action against climate change. Laws affect millions of people and large companies at once, and individuals cannot change factories or power plants. Regulation also creates equal rules. A company that cuts pollution by itself pays more than its rivals and may lose customers. A law makes every company follow the same standard. For example, when my country banned plastic bags, shops changed in a week. Years of campaigns had not achieved this, and no store lost customers to a rival. Some people say laws succeed only when people support them. Public support helps, but the ban worked because it applied to everyone, including people who had never joined a campaign. For these reasons, I think government rules matter more than personal choices."},
    {"pos": "Congestion pricing makes buses faster, which helps workers who cannot afford a car.", "ex": "My aunt works in central London, and she says her bus trip dropped from forty minutes to twenty-five after the charge began, while traffic in the center fell.", "why": "With fewer cars on the road, buses move faster and become the cheapest and quickest way to work.", "rebut": "A fee can include discounts for low-income drivers and local workers, and the money pays for cheaper, faster public transport that those workers can use.", "ans": "I think cities should charge drivers a fee to enter the city center. Traffic and air pollution decrease, and the money can improve buses and trains. A less obvious benefit is that buses become faster. With fewer cars on the road, buses stop getting stuck in jams. For example, my aunt works in central London. After the charge began, traffic in the center fell, and she says her bus trip dropped from forty minutes to twenty-five. Some people say the fee is unfair to workers who must drive. A city can offer discounts to low-income drivers, and the fee income pays for cheaper public transport that those workers can use. Congestion pricing makes the city cleaner and fairer for people without cars."},
    {"pos": "Bringing back lost animals could make people careless about saving the animals that are alive now.", "ex": "A classmate once told me we need not worry about tigers because scientists can clone them later, yet the same money could protect the remaining tigers and rhinos whose habitats are disappearing today.", "why": "If people believe extinction can be undone, they will protect living species less.", "rebut": "Restoring ecosystems and improving genetic science are good goals, but scientists can pursue them with living species that still need help.", "ans": "I do not think scientists should try to bring back extinct species. The money should protect species that are endangered now, and returned animals may not survive in today's environment. My main worry is that this research could make people careless. If people believe extinction can be undone, they will protect living animals less. For example, a classmate once told me we need not worry about tigers because scientists can clone them later. In fact, the same money could protect the remaining tigers and rhinos whose habitats are disappearing today. Some people say de-extinction could restore damaged ecosystems and improve genetic science. Those are good goals, but scientists can pursue them by studying living species that still need help. Saving animals that exist now is the wiser choice."},
    {"pos": "Education deserves more money because schools teach people to protect nature in daily life.", "ex": "My younger sister's school ran a recycling project, and her students taught their parents to sort waste at home.", "why": "Laws and green technology only work when ordinary citizens understand why they matter.", "rebut": "Environmental damage is urgent, but rules fail when citizens do not understand them, so schools also protect nature.", "ans": "In my opinion, governments should spend more money on education than on environmental protection. Educated citizens can create solutions, including green technology. However, I think the biggest benefit is that school teaches people to protect nature in daily life. For example, my younger sister's school ran a recycling project last year. The students learned to sort waste, and then they taught their parents at home. Our building went from one recycling bin to four, and my neighbors now sort their trash every week. No law could have changed their habits so easily. I understand that some people say environmental damage cannot wait. That is true, but a rule is weak when citizens do not understand it, and education makes every later environmental policy work better. Overall, I believe public funding for schools is the better long-term investment for the planet too."},
    {"pos": "A sugar tax also pushes companies to put less sugar in their drinks.", "ex": "After my city added the tax, my cousin's favorite orange drink dropped from 11 to 6 grams of sugar per 100 milliliters.", "why": "Recipe changes lower sugar intake for everyone, even people who do not change what they buy.", "rebut": "People still choose freely because the drinks remain on sale, and the tax simply makes the healthier version cheaper.", "ans": "I think governments should tax sugary drinks to improve public health. Higher prices make people drink less, and the tax money can pay for health programs. However, I believe another benefit is that companies change their recipes to avoid the tax. For example, my cousin has a favorite orange drink in a small bottle. After the new tax, the company reduced the sugar in it, and the label now says 6 grams per 100 milliliters instead of 11. My cousin did not change his habit at all, but he now takes in much less sugar every day. Some people say that people should be free to choose what they eat. They still have that freedom, because the drinks stay on the shelf and the healthier ones become cheaper. In short, a sugar tax helps public health by changing what people buy and what companies sell."},
    {"pos": "Tolerating street vendors can be a first step that leads small sellers into legal business.", "ex": "A woman sold breakfast from a cart near our bus station for five years, then rented a licensed shop last spring.", "why": "Vendors who earn steady income can save money and later pay taxes, which strict enforcement would prevent.", "rebut": "Legal shops do face unfair competition, so cities can charge vendors small fees instead of removing them.", "ans": "In my opinion, it can be reasonable for a government to tolerate unlicensed street vendors. They provide income for poor people who have no other jobs, and strict enforcement often costs more than it gains. I also think tolerance can be a first step toward a legal business. For example, a woman near the bus station in my city sold breakfast from a cart for five years. She saved money, and last spring she rented a small shop and registered it with the city. If the police had removed her cart every week, she would never have saved that money. Some people argue that legal businesses are treated unfairly. That is a fair concern, so cities can ask vendors for small fees. Allowing the informal economy to exist, with some guidance, protects livelihood and leads to legal work."},
    {"pos": "Hosting creates only temporary jobs, and workers lose them when the construction ends.", "ex": "My uncle built a stadium in a nearby city for two years and lost his job a month after the opening.", "why": "Short jobs do not justify years of public debt that citizens pay back.", "rebut": "Tourism and new transport are useful, but a country can build roads and trains directly at a much lower cost.", "ans": "I think countries should not compete to host huge events like the Olympics. Many hosts end up with huge public debt, and the expensive stadiums are often unused afterward. Another problem is that the jobs created are temporary. For example, my uncle worked on the construction of a large stadium in a nearby city for two years. When the project finished, he lost his job within a month, and the stadium now hosts only a few matches a year. Some people say that tourism and new transport remain after the event. That can be true, but a country can build roads and trains directly, at a much lower cost and with permanent benefits. Governments should spend that money on projects that serve citizens every day. For these reasons, I believe hosting the Olympics is usually a poor use of public money."},
    {"pos": "Local community festivals build unity better than parades that people only watch on television.", "ex": "Our town's fiftieth anniversary festival had free music and food, and about 3,000 residents took part.", "why": "People feel united when they join an event, and a festival costs far less than a parade.", "rebut": "A festival can teach history and build pride too, because residents take part instead of just watching.", "ans": "In my opinion, countries should not hold large military parades for major anniversaries. They are very expensive, and the money could fund schools or hospitals. I also think a parade is a weak way to build unity, because most people only watch it on television. For example, last year my town celebrated its fiftieth anniversary with a free community festival. Local bands played, families brought food, and older residents told stories about the town's history. About 3,000 people came, and the cost was a small part of what a parade would need. Many neighbors met for the first time. Some people say that celebrations build national pride and teach history. A festival can do that too, and citizens take part in it instead of just watching. So I believe governments should choose cheaper local events and spend the rest on public services."},
    {"pos": "Private companies take over routine launches, which leaves government agencies free to do pure science.", "ex": "My physics teacher showed us a private rocket landing itself, and she explained that agencies now buy cargo rides from companies.", "why": "When launches become a cheap service, public money can go to research missions that no company would pay for.", "rebut": "Profit and safety can both be protected if governments set safety rules and sign contracts with several companies.", "ans": "I think space exploration should become more profit-oriented and led by private companies. Competition has made rockets much cheaper, and private companies often innovate faster than governments. I also believe this change gives government agencies more freedom to do pure science. For example, my physics teacher showed us a video of a private rocket landing back on Earth. She explained that cheaper launch costs now allow agencies to send routine cargo on private rockets and use their own budgets for research missions far from Earth. Some people worry that profit may come before safety and that a few rich companies could control space. These risks are real, but governments can still set safety rules and sign contracts with several companies at once. Overall, commercialization is the best way to make space travel cheaper and to leave more public money for science."},
    {"pos": "Orbit is a shared space with limited room, so it needs traffic rules like the sky for airplanes.", "ex": "My uncle is an amateur astronomer, and many of his night photos have bright satellite lines across the stars.", "why": "Without traffic rules, crowded orbits lead to collisions and more debris that harms everyone.", "rebut": "Satellite internet is useful, and simple rules about debris and brightness would not stop it.", "ans": "In my opinion, governments should make some rules for private companies' space services. Thousands of satellites create dangerous space debris, and safety rules protect astronauts and passengers. I think orbit should be managed like air traffic, because it is a shared space with limited room. For example, my uncle is an amateur astronomer, and he showed me his photos of the night sky. Many of them have bright lines across the stars, and each line is a satellite passing in front of his camera. Airplanes must follow routes so satellites should follow similar rules. Some people say that too many rules slow down innovation and that satellite internet helps remote areas. I agree that the service is useful, but simple rules about debris and brightness would not stop it. Therefore, a few clear regulations will make space safer."},
    {"pos": "Satellites built for space programs also help solve Earth's problems directly, such as floods and bad harvests.", "ex": "My uncle's village lost less rice last year because a satellite forecast warned him of heavy rain a week early.", "why": "Space technology already protects food and lives, so the spending fights the same problems critics mention.", "rebut": "Poverty and disease are serious, but space budgets are small and spin-off technology helps fight them.", "ans": "I believe space exploration is worth the money, even when serious problems exist on Earth. Space research gave us weather satellites and GPS, and it inspires young people to study science. I also think satellites help solve Earth's problems directly. For example, farmers in my country use satellite weather forecasts to decide when to plant their crops. My uncle's village lost less rice last year because the forecast warned him about heavy rain a week earlier, and he harvested early. The same satellites also track storms and floods, so officials can warn people in time. Some people say the money could fight poverty and disease, and I agree those problems are serious. However, space budgets are small compared with health budgets, and spin-off technology often helps fight those same problems. Therefore, spending on space is a sensible long-term investment for life on Earth."},
    {"pos": "A message sent into space cannot be taken back, so humanity should not send one without great care.", "ex": "My cousin deleted an angry post after ten minutes, but his friends had already copied it.", "why": "A signal travels for thousands of years and affects all humans, so the risk is permanent and shared.", "rebut": "Humans can gain scientific knowledge by listening first, without telling others where we live.", "ans": "I think humans should be careful and should not actively try to contact extraterrestrial civilizations. We cannot know their intentions, and history shows that weaker civilizations often suffered after meeting stronger ones. I also believe a message to space cannot be taken back. Radio signals travel far and keep going for thousands of years. For example, my cousin once posted an angry message online and deleted it ten minutes later, but friends had already copied it. A signal to space works the same way, and the risk is much bigger because it affects all of humanity. Some people say contact could bring enormous scientific knowledge. That is possible, but humans can listen first and learn a lot without announcing where we live. For these reasons, caution is the wiser choice until we understand the unknown risks."},
    {"pos": "The leading country pays the highest cost and risk, so other nations get the knowledge for free.", "ex": "My cousin used free public photos from a lunar mission for his physics project, which his university could never have paid for.", "why": "Shared data helps smaller countries that cannot afford their own missions.", "rebut": "Existing space treaties already say no country can own the Moon, and nations can ask for stronger agreements.", "ans": "In my opinion, other countries should not worry about one nation leading the return to the Moon. Missions produce knowledge that everyone can use, and cooperation is more useful than opposition. I also think a leading country takes on the biggest cost and risk, so others can benefit without paying for it. For example, my cousin studies physics, and last semester he used free public photos from a lunar mission for his research project. His university could never afford its own mission. Some people fear that one country could claim valuable resources. I understand this concern, but existing space treaties already say that no country can own the Moon, and other nations can ask for stronger agreements. Overall, I believe shared knowledge and international cooperation are more likely than a conflict over the Moon."},
    {"pos": "Followers trust influencers like friends, so false claims from them are more convincing and more harmful.", "ex": "My neighbor's mother followed a health influencer, believed a fake diabetes cure, and spent a week in the hospital.", "why": "Trust makes an influencer's mistakes more dangerous than an ordinary advertisement.", "rebut": "Free speech still allows opinions, and rules for false medical claims do not limit them.", "ans": "I think social media influencers should be held accountable for spreading misinformation. They reach millions of followers, more than many newspapers, and they earn money from sponsored posts. I also believe their influence is stronger because followers trust them like friends. For example, my neighbor's mother followed a popular health influencer for two years. When the influencer promoted a herbal product as a cure for diabetes, she stopped taking her medicine for three weeks and ended up in the hospital. She believed the claim because she trusted the person who made it. Some people say that free speech must be protected. Free speech still allows opinions, and rules against false medical claims do not limit them. Platforms cannot check every video, so posters must share responsibility. In my view, accountability is a fair rule for anyone with that much reach."},
    {"pos": "Public arts spaces give children a safe, creative place to spend their free time.", "ex": "After a free museum day, my ten-year-old brother joined a free Saturday art class at the same museum.", "why": "Arts programs guide young people toward useful hobbies, which also helps families that cannot pay for private lessons.", "rebut": "Hospitals and schools matter most, but arts funding is a small part of a budget and these places also teach students.", "ans": "I think governments should fund the arts, such as museums and theaters. Art preserves culture and history for future generations, and public funding makes it accessible to poorer families. I also believe that cultural places give young people a good way to spend their free time. For example, my city has free museum days on the first Sunday of each month. My family visited an exhibition there, and my younger brother, who was ten, became interested in drawing. He now attends a free art class at the museum every Saturday instead of staying home with his phone. Some people say hospitals and schools are more urgent. I agree they are very important, but arts funding is a small part of a budget, and these places also teach students. Overall, supporting museums and theaters is a worthwhile use of public funding."},
    {"pos": "Adapting traditions lets families who live in different countries keep celebrating together.", "ex": "My aunt and cousins moved abroad, and now they cook along with my grandmother during our festival video call.", "why": "Without adaptation, migrant families lose the tradition completely.", "rebut": "The meaning of a tradition stays in its values, such as respect and family time, even when the way of celebrating changes.", "ans": "In my opinion, traditions should be adapted to modern life. Traditions that change stay alive for younger generations, and some old customs are no longer fair or practical. I also think adaptation lets families who live far apart keep celebrating together. For example, my aunt and two cousins moved abroad five years ago. Now my family celebrates festivals with a video call, and my grandmother cooks the same dishes while my cousins watch and cook along from their kitchen. Without this change, they would have lost the tradition completely. Some people say that traditions give people identity and that changing them destroys the meaning. I think the meaning stays in the values, such as respect for elders and time with family, and the way we celebrate can change. Therefore, adapting traditions is a good way to protect cultural identity."},
    {"pos": "News now moves so fast that sites publish first and check later, and corrections reach fewer people.", "ex": "A shocking headline I shared last week was corrected the next day, but the correction got far fewer views.", "why": "Speed rewards the first version of a story, so most readers never see the true one.", "rebut": "Fact-checking tools exist, but most people do not use them while scrolling quickly.", "ans": "I think news is less trustworthy today than in the past. News sites compete for clicks, so headlines are often exaggerated, and anyone can publish false stories online. Another reason is that news now moves so fast that sites publish first and check later. For example, last week I saw a shocking headline about a famous company, and I shared it with my friends. The next day the site corrected it, but the correction got far fewer views than the original story. Most of my friends never learned the truth. In the past, a newspaper had a full day for editors to check a story before printing it. Some people say fact-checking tools are widely available. These tools exist, but most readers do not use them while scrolling quickly. Because of this, I believe credibility has become weaker in the age of clickbait."},
    {"pos": "A fully healthy cafeteria makes the healthy choice the normal one, so no student feels different.", "ex": "After my school removed fried snacks, the cashier said about forty students bought fruit daily instead of ten.", "why": "When everyone around them eats healthy food, students copy their friends without pressure.", "rebut": "Students can still choose among several healthy meals, and they can eat anything they like at home.", "ans": "In my opinion, school cafeterias should serve only healthy food. Eating habits formed in childhood last a lifetime, and healthy meals improve concentration in class. I also think this rule makes the healthy choice the normal choice for everyone. For example, my school removed fried snacks two years ago. At first many students complained. After a month, more students started buying fruit at lunch, and the cashier told us that about forty students bought an apple each day instead of ten. Nobody felt strange about choosing fruit, because all their friends did the same. Some people say students should learn to make their own choices. They still can, because they choose among several healthy meals, and they can eat anything they like at home. Overall, a healthy cafeteria protects students' health and teaches good eating habits every day."},
    {"pos": "Paid mental-health days show workers that stress is a normal problem they can talk about.", "ex": "After my friend's company gave two days a year, his team began discussing workload and fewer people quit.", "why": "Open talk about burnout lets managers fix problems early.", "rebut": "A few workers may misuse the days, but the number is small and managers can see who is reliable.", "ans": "I think employers should give workers paid mental-health days. Rested workers are more productive, and these days reduce the long sick leaves caused by burnout. I also believe the policy shows workers that stress is a normal problem that people can talk about. For example, my friend's company introduced two mental-health days a year. Before that, my friend never told anyone at work when he felt exhausted. Now his team talks about workload openly, and his manager moves deadlines when people are overloaded. In the next year, fewer people quit, and the team did not lose any experienced worker. Some people say workers may misuse the days. That can happen, but the number of days is small, and managers can see from regular work whether someone is reliable. In conclusion, paid days for well-being help both workers and companies."},
    {"pos": "Guided screen use teaches children self-control, which they need when parents are not watching.", "ex": "My cousin learned English from a cartoon app with his mother beside him, and later turned off the tablet himself.", "why": "Children who only follow strict limits never practice stopping by themselves.", "rebut": "Too much screen time does hurt sleep, so parents can add simple rules such as no phones before bed.", "ans": "I think parents should allow guided, educational screen use. Educational apps and videos teach real skills, and simple rules work better than a complete ban. I also believe guided use helps children learn self-control, which they will need when parents are not around. For example, my younger cousin learned basic English from a cartoon app before starting school. His mother chose the app and sat with him for thirty minutes each evening. After a few months, he started to turn off the tablet by himself when the time was over. Today he is one of the best readers in his class. Some people say too much screen time hurts sleep and attention. I agree, and that is why parents should set clear rules, such as no phones before bed. With guidance and moderation, children gain digital skills and healthy habits."}
  ];

  function renderKitTopics(host) {
    host.innerHTML = "";
    const done = store.get("kittopics.done", {});
    let hide = store.get("kittopics.hide", false);
    const bar = el("div", { class: "mq-bar" });
    const search = el("input", { type: "search", placeholder: "Search (e.g. school, AI, screen)…" });
    const hideBtn = el("button", { class: "btn small" });
    const count = el("p", { class: "score-line" });
    bar.append(search, hideBtn);
    const list = el("div");
    const paint = () => {
      hideBtn.textContent = hide ? "👁 Show all answers" : "🙈 Hide answers (try first)";
      hideBtn.classList.toggle("primary", hide);
      const n = TOPICS.filter((_, i) => done[i]).length;
      count.textContent = `${n} / ${TOPICS.length} studied`;
    };
    TOPICS.forEach((t, i) => {
      const a = KIT_ANS[i] || {};
      const side = t.pick === "a" ? t.a : t.b, other = t.pick === "a" ? t.b : t.a;
      const words = a.ans ? a.ans.trim().split(/\s+/).length : 0;
      const d = el("details", { class: "mq-item" + (done[i] ? " done" : "") });
      d.innerHTML = `<summary><span class="mq-num">${i + 1}</span><span class="mq-q">${esc(t.q)}</span><span class="tag">${esc(TOPIC_CATS[t.c] || "")}</span></summary>
        <div class="mq-prompt"><small>Easy side</small> <span class="tag green">${esc(side[0])}</span>
          <ul><li><b>Common reason:</b> ${esc(side[1])}</li><li><span class="tag warm">other side says</span> ${esc(other[1])}</li></ul></div>
        <div class="mq-plan">
          <div><b>My unique position</b>${esc(a.pos || "")}</div>
          <div><b>Example</b>${esc(a.ex || t.ex)}</div>
          <div><b>Why (in short)</b>${esc(a.why || "")}</div>
          <div><b>Answer the other side</b>${esc(a.rebut || "")}</div>
        </div>
        <div class="mq-ans"></div>
        <div class="mq-foot"><small>${words ? words + " words · " : ""}Words: ${esc(t.v)}</small><label class="check" style="border:0;padding:4px 0"><input type="checkbox" ${done[i] ? "checked" : ""}><span>Studied</span></label></div>`;
      const ansBox = d.querySelector(".mq-ans");
      const drawAns = () => {
        if (!a.ans) { ansBox.innerHTML = ""; return; }
        if (!hide || d.dataset.reveal) { ansBox.innerHTML = `<div class="model">${esc(a.ans)}</div>`; return; }
        ansBox.innerHTML = `<div class="mq-hidden">Write your own paragraph first (10 minutes), then compare.<div class="row" style="justify-content:center;margin-bottom:0"><button class="btn small primary">Show full paragraph</button></div></div>`;
        ansBox.querySelector("button").addEventListener("click", () => { d.dataset.reveal = "1"; drawAns(); });
      };
      d._draw = drawAns;
      drawAns();
      d.querySelector("input[type=checkbox]").addEventListener("change", (ev) => {
        const m = store.get("kittopics.done", {}); m[i] = ev.target.checked; store.set("kittopics.done", m); done[i] = ev.target.checked;
        d.classList.toggle("done", ev.target.checked); paint();
      });
      d.dataset.text = (t.q + " " + t.ex + " " + t.v + " " + (a.pos || "") + " " + (a.ans || "")).toLowerCase();
      list.appendChild(d);
    });
    hideBtn.addEventListener("click", () => {
      hide = !hide; store.set("kittopics.hide", hide);
      $$(".mq-item", list).forEach((d) => { delete d.dataset.reveal; d._draw(); });
      paint();
    });
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      $$(".mq-item", list).forEach((d) => { d.style.display = !q || d.dataset.text.includes(q) ? "" : "none"; });
    });
    host.append(bar, count, list);
    paint();
  }

  function setupKitTypes() {
    const btns = $("#kitTypeBtns"), out = $("#kitTypeOut");
    if (!btns) return;
    const show = (k) => {
      const t = KIT_EMAIL[k];
      $$("button", btns).forEach((b, i) => b.classList.toggle("primary", i === k));
      out.innerHTML = `
        <p><b>Recognize it:</b> ${esc(t.when)}<br><small><b>Bullet words:</b> ${esc(t.keys)}</small></p>
        <div class="tpl">${t.tpl.map(([s, x]) => `<span class="slot">${esc(s)}</span>${esc(x).replace(/\[([^\]]+)\]/g, '<span class="hl">[$1]</span>')}`).join("\n")}</div>
        <p class="callout green"><b>Tip:</b> ${esc(t.tip)}</p>`;
    };
    KIT_EMAIL.forEach((t, i) => { const b = el("button", { class: "btn small" }, t.name); b.addEventListener("click", () => show(i)); btns.appendChild(b); });
    show(0);
  }

  function renderKitExamples(host) {
    KIT_EMAIL.forEach((t, i) => {
      const box = el("div", { class: "quiz-item" });
      box.appendChild(el("div", { class: "row", style: "margin:0 0 8px" }, `<span class="tag blue">${esc(t.name)}</span>`));
      box.appendChild(el("div", { class: "prompt-box" }, `${esc(t.ex.scenario)}<br><br>Write an email to <b>${esc(t.ex.to)}</b>. In your email, do the following:<ul style="margin:6px 0 0">${t.ex.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`));
      box.appendChild(el("details", {}, `<summary>Show simple model (${wordCount(t.ex.model)} words)</summary><div class="model">${esc(t.ex.model)}</div>`));
      const pr = KIT_PRACTICE[i] || [];
      if (pr.length) box.appendChild(el("details", {}, `<summary>More practice prompts of this type (${pr.length})</summary><ol>${pr.map((p) => `<li><b>To ${esc(p.to)}:</b> ${esc(p.s)}<ul>${p.b.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>${p.src ? `<small>${esc(p.src)}</small>` : ""}</li>`).join("")}</ol>`));
      host.appendChild(box);
    });
  }

  function renderKitInventory(host) {
    KIT_INVENTORY.forEach((g) => {
      host.appendChild(el("div", { class: "block" }, `<div class="block-title">${esc(g.t)}</div>
        <table class="inv"><tbody>${g.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>`));
    });
  }

  function init() {
    countdown();
    renderDone();
    initSubnav();
    initSayButtons();
    initStaticTimers();
    $$("[data-ctw]").forEach((h) => renderCTW(h, CTW[h.dataset.ctw]));
    $$("[data-quiz]").forEach((h) => renderQuiz(h, QUIZ[h.dataset.quiz]));
    $$("[data-bas]").forEach((h) => renderBAS(h));
    $$("[data-pad]").forEach((h) => renderPad(h));
    $$("[data-flip]").forEach((h) => renderFlips(h, IDIOMS));
    $$("[data-vocab]").forEach((h) => renderVocab(h));
    $$("[data-tricky]").forEach((h) => renderTricky(h));
    $$("[data-checklist]").forEach((h) => renderChecklist(h, h.dataset.checklist));
    $$("[data-interview]").forEach((h) => renderInterview(h));
    setupPrompts();
    setupEmailTypes();
    setupRepeat("[data-repeat]", "#repeatSetBtns", REPEAT, false);
    setupRepeat("[data-repeat2]", "#repeatSetBtns2", REPEAT2, true);
    $$("[data-admodels]").forEach((h) => renderAdModels(h));
    $$("[data-chunks]").forEach((h) => renderChunks(h));
    $$("[data-topicbank]").forEach((h) => renderTopicBank(h));
    $$("[data-magooshad]").forEach((h) => renderMagooshAd(h));
    $$("[data-opdrill]").forEach((h) => renderOpinionDrill(h));
    $$("[data-kittopics]").forEach((h) => renderKitTopics(h));
    setupKitTypes();
    $$("[data-kitexamples]").forEach((h) => renderKitExamples(h));
    $$("[data-kitinventory]").forEach((h) => renderKitInventory(h));
    $("#printCheat").addEventListener("click", () => {
      const p = $("#cheatsheet"); p.classList.add("print-me"); window.print(); setTimeout(() => p.classList.remove("print-me"), 500);
    });
    route();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
