// 실시간 결과 보기 — 관리자(RESULTS_ADMIN)로 index.html에서 로그인한 기기에서만 열림.
// (화면 잠금일 뿐 진짜 보안은 아님: Firestore 읽기 규칙은 로그인한 누구나 허용. 친구 행사 수준.)
firebase.initializeApp(FIREBASE_CONFIG);
const db = firebase.firestore();
const $app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

if (localStorage.getItem("yearend_user") !== RESULTS_ADMIN) {
  $app.innerHTML = `<div class="card"><h1>🔒 관리자 전용</h1>
    <p class="sub">${esc(RESULTS_ADMIN)} 님으로 <a href="index.html" style="color:var(--gold)">설문 페이지</a>에서 로그인한 뒤 다시 열어주세요.</p></div>`;
} else {
  let people = [];
  let responses = [];
  let tab = "status";
  let logins = {};       // 이름 → PIN 설정 여부
  let isAdmin = false;   // 이 기기가 PIN 초기화 권한(config/surveyAdmin)을 가졌는지
  let pinMsg = "";

  // 이 기기의 익명 UID를 설문 관리자로 등록(비어있을 때 1회). 이후 PIN 초기화는 이 UID만 가능.
  async function claimAdmin() {
    const uid = firebase.auth().currentUser.uid;
    const ref = db.doc("config/surveyAdmin");
    try {
      const s = await ref.get();
      if (!s.exists) await ref.set({ uid });
      else if (!s.data().uid) await ref.update({ uid });
      isAdmin = (await ref.get()).data().uid === uid;
    } catch (e) { console.warn("관리자 등록 실패", e); isAdmin = false; }
  }

  async function resetPin(name) {
    if (!confirm(`${name} 님의 PIN을 초기화할까요?\n다음 로그인 때 새 PIN을 정하게 돼요.`)) return;
    try {
      const D = firebase.firestore.FieldValue.delete();
      await db.doc(`logins/${name}`).update({ pinHash: D, salt: D });
      logins[name] = false;
      pinMsg = `✅ ${name} 님 PIN을 초기화했어요.`;
    } catch (e) {
      console.error(e);
      pinMsg = "❌ 초기화 실패: 이 기기에 관리자 권한이 없거나 Firestore 규칙이 아직 적용되지 않았어요.";
    }
    render();
  }

  const fmtDate = (d) => (d || "").replaceAll("-", ".");
  const tsOf = (r) => (r.updatedAt && r.updatedAt.toMillis ? r.updatedAt.toMillis() : 0);

  function render() {
    const names = people.map((p) => p.name).sort((a, b) => a.localeCompare(b, "ko"));
    const done = new Set(responses.map((r) => r.name));
    const tabs = [["status", "현황"], ["q1", "Q1 축하"], ["q2", "Q2 상장"], ["q3", "Q3 대상"], ["pin", "PIN 관리"]];
    let body = "";

    if (tab === "status") {
      body = `<div class="card"><h2>제출 ${done.size} / ${names.length}</h2>
        <div>${names.map((n) => `<span class="pill ${done.has(n) ? "done" : ""}">${done.has(n) ? "✓ " : ""}${esc(n)}</span>`).join("")}</div></div>`;
    } else if (tab === "q1") {
      const items = responses.flatMap((r) => (r.shares || []).map((s) => ({ ...s, who: r.name })))
        .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      body = `<div class="card"><h2>날짜순 (${items.length}개)</h2>` +
        (items.map((s) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row" style="border:0"><span>${esc(s.text)} <span class="who">— ${esc(s.who)}</span></span><span class="who">${esc(fmtDate(s.date))}</span></div>${s.media ? `<div class="media">${(s.media.type || "").startsWith("video") ? `<iframe src="${esc(drivePreview(s.media.id))}" allow="autoplay" allowfullscreen></iframe>` : `<a href="${esc(driveView(s.media.id))}" target="_blank" rel="noopener"><img src="${esc(driveImg(s.media.id))}" alt="" loading="lazy" /></a>`}</div>` : ""}</div>`).join("") || `<p class="sub">아직 없어요</p>`) + `</div>`;
    } else if (tab === "q2") {
      const items = responses.filter((r) => r.award).sort((a, b) => a.award.to.localeCompare(b.award.to, "ko"));
      body = items.map((r) => `<div class="card"><div class="cert">
        <div class="award-title">${esc(r.award.title)} 상</div>
        <div class="to">위 인물은,<br><b>${esc(r.award.to)}</b></div>
        <div style="white-space:pre-wrap">${esc(r.award.body)}</div>
        <div class="to">이 상을 수여합니다.</div>
        <div class="date">${esc(r.award.date || CEREMONY_DATE)}</div><div class="from">${esc(r.award.from || r.name)}</div>
      </div></div>`).join("") || `<div class="card"><p class="sub">아직 없어요</p></div>`;
    } else if (tab === "pin") {
      body = `<div class="card"><h2>PIN 관리</h2>
        <p class="sub">PIN을 잊어버린 사람의 PIN을 초기화해요. 초기화하면 다음 로그인 때 새로 정하게 돼요.</p>
        ${isAdmin ? "" : `<p class="err">이 기기는 초기화 권한이 없어요. (규칙 적용 전이거나, 다른 기기가 관리자로 등록됨)</p>`}
        ${pinMsg ? `<p class="${pinMsg.startsWith("✅") ? "ok" : "err"}">${esc(pinMsg)}</p>` : ""}
        ${names.map((n) => `<div class="row"><span>${esc(n)} <span class="who">${logins[n] ? "PIN 설정됨" : "PIN 없음"}</span></span>
          ${logins[n] ? `<button class="small" data-reset="${esc(n)}" ${isAdmin ? "" : "disabled"}>🔑 초기화</button>` : ""}</div>`).join("")}</div>`;
    } else {
      const tally = {};
      for (const r of responses) (r.top || []).forEach((n, i) => { (tally[n] ||= { n, c: 0, by: [] }).c++; tally[n].by.push(r.name); });
      const rows = Object.values(tally).sort((a, b) => b.c - a.c || a.n.localeCompare(b.n, "ko"));
      const max = rows[0]?.c || 1;
      body = `<div class="card"><h2>득표 (제출자 ${responses.length}명 × ${TOP_PICK_COUNT}표)</h2>` +
        (rows.map((t) => `<div style="margin:10px 0"><div class="row" style="border:0"><b>${esc(t.n)}</b><span>${t.c}표</span></div>
          <div class="bar" style="width:${(t.c / max) * 100}%"></div></div>`).join("") || `<p class="sub">아직 없어요</p>`) + `</div>`;
    }

    $app.innerHTML = `<div class="topbar"><span><span class="live"></span>실시간</span><a href="index.html" style="color:var(--muted)">설문으로</a></div>
      <h1>연말 시상식 결과</h1>
      <div class="tabs" style="margin-top:10px">${tabs.map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-t="${k}">${l}</button>`).join("")}</div>${body}`;
    $app.querySelector(".tabs").onclick = (e) => { if (e.target.dataset.t) { tab = e.target.dataset.t; pinMsg = ""; render(); } };
    $app.querySelectorAll("[data-reset]").forEach((b) => { b.onclick = () => resetPin(b.dataset.reset); });
  }

  firebase.auth().signInAnonymously().then(async () => {
    await claimAdmin();
    db.collection("logins").get().then((s) => { s.docs.forEach((d) => { logins[d.id] = !!d.data().pinHash; }); render(); });
    db.collection("participants").get().then((s) => { people = s.docs.map((d) => ({ name: d.id })); render(); });
    db.collection(RESPONSES_COLLECTION).onSnapshot((snap) => {
      responses = snap.docs.map((d) => d.data()).sort((a, b) => tsOf(b) - tsOf(a));
      render();
    }, (e) => { console.error(e); $app.innerHTML = `<div class="card"><h1>⚠️ 읽기 실패</h1><p class="sub">Firestore 규칙에 yearEndSurvey 블록이 추가됐는지 확인해주세요.</p></div>`; });
  });
}
