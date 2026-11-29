// 연말 시상식 설문 — 순수 JS + Firebase(Firestore). 로그인은 운동회 앱과 동일(이름 + 4자리 PIN).

firebase.initializeApp(FIREBASE_CONFIG);
const db = firebase.firestore();
const auth = firebase.auth();
const LS_KEY = "yearend_user";

const authReady = auth.signInAnonymously().catch((e) => console.error("익명 로그인 실패", e));
const $app = document.getElementById("app");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- 데이터 ----------
let people = []; // [{name, partner}]

async function loadPeople() {
  await authReady;
  const snap = await db.collection("participants").get();
  people = snap.docs.map((d) => ({ name: d.id, partner: d.data().partner || "" }));
}

// 한 바퀴(A>B>C>...>A)를 만든다. 조건: 자기/파트너는 지목 불가, FIXED_EDGES는 반드시 포함.
// 명단이 같으면 누구에게나 항상 같은 결과(이름 순 탐색, 백트래킹).
function buildRing() {
  if (typeof RING_ORDER !== "undefined" && RING_ORDER && RING_ORDER.length) return [...RING_ORDER];
  const names = people.map((p) => p.name).filter((x) => !RING_EXCLUDE.includes(x)).sort((a, b) => a.localeCompare(b, "ko"));
  const n = names.length;
  if (n < 2) return names;
  const partner = Object.fromEntries(people.map((p) => [p.name, p.partner]));
  const fixed = {};
  for (const [a, b] of Object.entries(FIXED_EDGES)) if (names.includes(a) && names.includes(b)) fixed[a] = b;
  const fixedPred = Object.fromEntries(Object.entries(fixed).map(([a, b]) => [b, a]));
  const ok = (a, b) => a !== b && partner[a] !== b && partner[b] !== a
    && (fixed[a] === undefined || fixed[a] === b)
    && (fixedPred[b] === undefined || fixedPred[b] === a);
  const path = [names[0]];
  const used = new Set(path);
  const dfs = () => {
    const cur = path[path.length - 1];
    if (path.length === n) return ok(cur, path[0]);
    const cands = fixed[cur] !== undefined ? [fixed[cur]] : names;
    for (const c of cands) {
      if (used.has(c) || !ok(cur, c)) continue;
      path.push(c); used.add(c);
      if (dfs()) return true;
      path.pop(); used.delete(c);
    }
    return false;
  };
  return dfs() ? path : names; // 조건을 만족하는 고리가 없으면(고정이 모순) 이름순 폴백
}

function targetOf(me) {
  const ring = buildRing();
  const i = ring.indexOf(me);
  return i < 0 || ring.length < 2 ? null : ring[(i + 1) % ring.length];
}

const CHUNK = 3 * 512 * 1024; // 1.5MB (3의 배수 → base64 이어붙이기 가능)
function blobToB64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] || "");
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}
async function post(payload) {
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(UPLOAD_URL, { method: "POST", body: JSON.stringify(payload) }); // text/plain → CORS preflight 없음
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "upload failed");
      return j;
    } catch (e) {
      if (t === 2) throw e;
      await new Promise((r) => setTimeout(r, 800 * (t + 1)));
    }
  }
}
async function uploadMedia(name, file, onProgress) {
  const uploadId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const total = Math.ceil(file.size / CHUNK);
  for (let i = 0; i < total; i++) {
    const data = await blobToB64(file.slice(i * CHUNK, (i + 1) * CHUNK));
    await post({ action: "chunk", uploadId, index: i, data });
    onProgress && onProgress(Math.round(((i + 1) / (total + 1)) * 100));
  }
  const r = await post({ action: "finish", uploadId, total, who: name, name: file.name, mime: file.type });
  onProgress && onProgress(100);
  return { id: r.id, type: file.type };
}

const respRef = (name) => db.collection(RESPONSES_COLLECTION).doc(name);

// ---------- 라우팅 ----------
async function start() {
  try {
    await loadPeople();
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<div class="card"><h1>⚠️ 불러오기 실패</h1><p class="sub">네트워크를 확인하고 새로고침 해주세요.</p></div>`;
    return;
  }
  const saved = localStorage.getItem(LS_KEY);
  if (saved && people.some((p) => p.name === saved)) renderForm(saved);
  else renderLogin();
}

// ---------- 로그인 ----------
function renderLogin() {
  $app.innerHTML = `
    <div class="hero"><div class="emoji">🏆</div><h1>연말 시상식 설문</h1>
    <p class="sub">이름과 PIN을 입력해주세요</p></div>
    <div class="card">
      <label class="field" for="name">이름</label>
      <input type="text" id="name" list="names" autocomplete="off" placeholder="이름" />
      <datalist id="names">${people.map((p) => `<option value="${esc(p.name)}">`).join("")}</datalist>
      <button class="primary" id="next">다음</button>
      <div class="err" id="err"></div>
    </div>`;
  const $name = document.getElementById("name");
  const $err = document.getElementById("err");
  const go = async () => {
    const name = $name.value.trim();
    if (!people.some((p) => p.name === name)) { $err.textContent = "명단에 없는 이름이에요."; return; }
    $err.textContent = "";
    const snap = await db.doc(`logins/${name}`).get();
    renderPin(name, !(snap.exists && snap.data().pinHash));
  };
  document.getElementById("next").onclick = go;
  $name.onkeydown = (e) => { if (e.key === "Enter") go(); };
}

function renderPin(name, isNew) {
  $app.innerHTML = `
    <div class="hero"><div class="emoji">🔐</div><h1>${esc(name)}</h1>
    <p class="sub">${isNew ? "처음이시네요! 사용할 4자리 PIN을 정해주세요" : "4자리 PIN을 입력해주세요"}</p></div>
    <div class="card">
      <label class="field" for="pin">PIN (숫자 4자리)</label>
      <input type="text" id="pin" class="pin" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" autocapitalize="off" spellcheck="false" />
      ${isNew ? `<label class="field" for="pin2">PIN 확인</label>
      <input type="text" id="pin2" class="pin" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" autocapitalize="off" spellcheck="false" />
      <p class="sub" style="margin-top:10px">⚠️ 실제로 쓰는 비밀번호와 겹치지 않게 해주세요. (운동회 앱에서 이미 정했다면 그 PIN이 그대로 적용돼요)</p>` : ""}
      <button class="primary" id="ok">${isNew ? "PIN 설정하고 입장" : "입장"}</button>
      <button class="ghost small" id="back" style="margin-top:8px">← 이름 다시 입력</button>
      <div class="err" id="err"></div>
    </div>`;
  const $err = document.getElementById("err");
  document.getElementById("back").onclick = renderLogin;
  document.querySelectorAll(".pin").forEach((el) => {
    el.oninput = () => { el.value = el.value.replace(/\D/g, "").slice(0, 4); }; // 숫자만
  });
  const submit = async () => {
    const pin = document.getElementById("pin").value;
    if (!/^\d{4}$/.test(pin)) { $err.textContent = "숫자 4자리를 입력해주세요."; return; }
    await authReady;
    const ref = db.doc(`logins/${name}`);
    if (isNew) {
      if (pin !== document.getElementById("pin2").value) { $err.textContent = "PIN이 서로 달라요."; return; }
      const cur = await ref.get();
      if (cur.exists && cur.data().pinHash) { renderPin(name, false); return; }
      const salt = crypto.randomUUID();
      try { await ref.set({ name, pinHash: await sha256Hex(pin + salt), salt }, { merge: true }); }
      catch (e) { $err.textContent = "저장에 실패했어요. 잠시 후 다시 시도해주세요."; return; }
    } else {
      const s = await ref.get();
      const { pinHash, salt } = s.data() || {};
      if (!pinHash || (await sha256Hex(pin + salt)) !== pinHash) { $err.textContent = "PIN이 맞지 않아요."; return; }
    }
    localStorage.setItem(LS_KEY, name);
    renderForm(name);
  };
  document.getElementById("ok").onclick = submit;
  document.getElementById("pin").onkeydown = (e) => { if (e.key === "Enter" && !isNew) submit(); };
}

// ---------- 설문 폼 ----------
async function renderForm(me) {
  $app.innerHTML = `<p class="loading">불러오는 중…</p>`;
  await authReady;
  const target = targetOf(me);
  let prev = {};
  try { const s = await respRef(me).get(); if (s.exists) prev = s.data(); } catch (e) { console.warn(e); }

  const state = {
    shares: (prev.shares && prev.shares.length ? prev.shares : [{ text: "", date: "" }]).map((s) => ({ ...s })),
    awardTitle: prev.award?.title || "",
    awardBody: prev.award?.body || "",
    top: Array.isArray(prev.top) ? [...prev.top] : [],
  };

  $app.innerHTML = `
    <div class="topbar"><span>👤 ${esc(me)}</span><button class="ghost small" id="logout">로그아웃</button></div>
    <div class="hero" style="padding-top:8px"><div class="emoji">🏆</div><h1>연말 시상식 설문</h1>
    <p class="sub">답변은 언제든 다시 들어와서 수정할 수 있어요.</p></div>

    <div class="card" id="q1">
      <h2>Q1. 올해 있었던 일들 중 가장 나누고 싶은 일은?</h2>
      <p class="sub">짧게 적고 날짜를 골라주세요. 여러 개 추가할 수 있어요.</p>
      <div id="shares"></div>
      <button class="small" id="addShare">＋ 추가</button>
    </div>

    <div class="card" id="q2">
      <h2>Q2. ${target ? `<b>${esc(target)}</b>님에게 올해 상을 하나 준다면?` : "이번 시상 대상은 없어요 😌 Q1, Q3만 답해주세요"}</h2>
      ${target ? `
      <p class="sub">아래 상장을 채워주세요.</p>
      <div class="cert">
        <div class="award-title"><input type="text" id="awardTitle" maxlength="30" placeholder="상 이름" /><span>상</span></div>
        <div class="to">위 인물은,<br><b>${esc(target)}</b></div>
        <textarea id="awardBody" maxlength="300" placeholder="상 내용 (예: 올 한 해 누구보다 열심히 웃겨준…)"></textarea>
        <div class="to">이 상을 수여합니다.</div>
        <div class="date">${esc(CEREMONY_DATE)}</div>
        <div class="from">${esc(me)}</div>
      </div>` : ""}
    </div>

    <div class="card" id="q3">
      <h2>Q3. 올 한 해 내 마음속 대상 ${TOP_PICK_COUNT}명<span class="pick-count" id="pickCount"></span></h2>
      <p class="sub">${TOP_PICK_COUNT}명을 골라주세요. 누른 순서가 순위로 표시돼요.</p>
      <div class="chips" id="chips"></div>
    </div>

    <button class="primary" id="save">제출하기</button>
    <div class="err" id="err" style="text-align:center"></div>
    <div class="saved-note" id="saved"></div>`;

  if (target) {
    document.getElementById("awardTitle").value = state.awardTitle;
    document.getElementById("awardBody").value = state.awardBody;
  }

  const $err = document.getElementById("err");
  // Q1
  const $shares = document.getElementById("shares");
  const mediaPreview = (s) => {
    let tag = "";
    if (s.file) {
      const u = (s._obj ||= URL.createObjectURL(s.file));
      tag = s.file.type.startsWith("video") ? `<video src="${esc(u)}" controls playsinline preload="metadata"></video>` : `<img src="${esc(u)}" alt="" />`;
    } else if (s.media) {
      tag = (s.media.type || "").startsWith("video")
        ? `<iframe src="${esc(drivePreview(s.media.id))}" allow="autoplay" allowfullscreen></iframe>`
        : `<img src="${esc(driveImg(s.media.id))}" alt="" />`;
    }
    return tag ? `<div class="media">${tag}</div>` : "";
  };
  const renderShares = () => {
    $shares.innerHTML = state.shares.map((s, i) => `
      <div class="share">
        <input type="text" data-i="${i}" data-k="text" maxlength="100" placeholder="나누고 싶은 일" value="${esc(s.text)}" />
        <div class="row">
          <input type="date" data-i="${i}" data-k="date" value="${esc(s.date)}" />
          ${state.shares.length > 1 ? `<button class="small ghost" data-del="${i}">삭제</button>` : ""}
        </div>
        ${mediaPreview(s)}
        ${!UPLOAD_URL ? "" : `<div class="row">
          <label class="small filebtn">${s.file || s.media ? "🔁 사진/영상 바꾸기" : "📎 사진/영상 추가"}
            <input type="file" accept="image/*,video/*" data-file="${i}" hidden /></label>
          ${s.file || s.media ? `<button class="small ghost" data-rmfile="${i}">첨부 삭제</button>` : ""}
        </div>`}
      </div>`).join("");
  };
  renderShares();
  $shares.oninput = (e) => {
    const t = e.target;
    if (t.dataset.k) state.shares[+t.dataset.i][t.dataset.k] = t.value;
  };
  $shares.onchange = (e) => {
    const t = e.target;
    if (t.dataset.file === undefined) return;
    const f = t.files[0];
    if (!f) return;
    const isImg = f.type.startsWith("image/"), isVid = f.type.startsWith("video/");
    const limit = isVid ? MAX_VIDEO_MB : MAX_IMAGE_MB;
    if (!isImg && !isVid) { $err.textContent = "사진이나 영상 파일만 올릴 수 있어요."; return; }
    if (f.size > limit * 1024 * 1024) { $err.textContent = `${isVid ? "영상" : "사진"}은 ${limit}MB 이하만 가능해요.`; return; }
    $err.textContent = "";
    const s = state.shares[+t.dataset.file];
    if (s._obj) URL.revokeObjectURL(s._obj);
    s.file = f; s._obj = null;
    renderShares();
  };
  $shares.onclick = (e) => {
    const i = e.target.dataset.del;
    const r = e.target.dataset.rmfile;
    if (i !== undefined) { state.shares.splice(+i, 1); renderShares(); }
    if (r !== undefined) { const s = state.shares[+r]; s.file = null; s._obj = null; s.media = null; renderShares(); }
  };
  document.getElementById("addShare").onclick = () => { state.shares.push({ text: "", date: "" }); renderShares(); };

  // Q3
  const names = people.map((p) => p.name).sort((a, b) => a.localeCompare(b, "ko"));
  state.top = state.top.filter((n) => names.includes(n));
  const $chips = document.getElementById("chips");
  const renderChips = () => {
    const full = state.top.length >= TOP_PICK_COUNT;
    $chips.innerHTML = names.map((n) => {
      const r = state.top.indexOf(n);
      const on = r >= 0;
      return `<div class="chip ${on ? "on" : ""} ${!on && full ? "disabled" : ""}" data-n="${esc(n)}">
        <span>${esc(n)}</span>${on ? `<span class="rank">${r + 1}</span>` : ""}</div>`;
    }).join("");
    const pc = document.getElementById("pickCount");
    pc.textContent = `${state.top.length} / ${TOP_PICK_COUNT}`;
    pc.className = "pick-count" + (full ? " full" : "");
  };
  renderChips();
  $chips.onclick = (e) => {
    const c = e.target.closest(".chip");
    if (!c) return;
    const n = c.dataset.n;
    const i = state.top.indexOf(n);
    if (i >= 0) state.top.splice(i, 1);
    else if (state.top.length < TOP_PICK_COUNT) state.top.push(n);
    renderChips();
  };

  document.getElementById("logout").onclick = () => { localStorage.removeItem(LS_KEY); renderLogin(); };

  // 저장
  const $saved = document.getElementById("saved");
  document.getElementById("save").onclick = async (ev) => {
    $err.textContent = ""; $saved.textContent = "";
    const kept = state.shares.filter((s) => s.text.trim());
    const title = target ? document.getElementById("awardTitle").value.trim() : "";
    const body = target ? document.getElementById("awardBody").value.trim() : "";
    if (kept.length === 0) { $err.textContent = "Q1: 하나 이상 적어주세요."; return; }
    if (kept.some((s) => !s.date)) { $err.textContent = "Q1: 날짜를 골라주세요."; return; }
    if (target && (!title || !body)) { $err.textContent = "Q2: 상 이름과 상 내용을 모두 적어주세요."; return; }
    if (state.top.length !== TOP_PICK_COUNT) { $err.textContent = `Q3: ${TOP_PICK_COUNT}명을 골라주세요.`; return; }
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const shares = [];
      for (let i = 0; i < kept.length; i++) {
        const s = kept[i];
        let media = s.media || null;
        if (s.file) {
          $saved.textContent = `⏫ 업로드 중… (${i + 1}/${kept.length})`;
          media = await uploadMedia(me, s.file, (pct) => { $saved.textContent = `⏫ 업로드 중… ${pct}%`; });
        }
        const item = { text: s.text.trim(), date: s.date };
        if (media) item.media = media;
        shares.push(item);
      }
      $saved.textContent = "";
      await respRef(me).set({
        name: me,
        shares,
        award: target ? { to: target, title, body, date: CEREMONY_DATE, from: me } : null,
        top: state.top,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      $saved.textContent = "✅ 제출됐어요! 수정하려면 다시 들어와서 제출하면 덮어써져요.";
    } catch (e) {
      console.error(e);
      $saved.textContent = "";
      $err.textContent = kept.some((x) => x.file)
        ? "사진/영상 업로드에 실패했어요. 파일을 줄이거나 잠시 후 다시 시도해주세요."
        : "제출에 실패했어요. 잠시 후 다시 시도해주세요.";
    }
    btn.disabled = false;
  };
}

start();
