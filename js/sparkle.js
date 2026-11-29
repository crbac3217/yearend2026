// 배경 금빛 sparkle (canvas). 내용 뒤에 고정, 클릭/입력 방해 없음.
(function () {
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cv = document.createElement("canvas");
  cv.id = "sparkle";
  document.body.prepend(cv);
  const ctx = cv.getContext("2d");
  let W = 0, H = 0, dpr = 1, stars = [];

  const rnd = (a, b) => a + Math.random() * (b - a);
  const make = (init) => ({
    x: rnd(0, W), y: init ? rnd(0, H) : H + 10,
    r: rnd(0.8, 3.2),
    vy: rnd(-0.35, -0.08), vx: rnd(-0.08, 0.08),
    ph: rnd(0, Math.PI * 2), sp: rnd(0.8, 2.6),
    cross: Math.random() < 0.35, // 일부는 ✦ 모양으로 반짝
  });

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(90, (W * H) / 14000));
    while (stars.length < n) stars.push(make(true));
    stars.length = n;
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      s.x += s.vx; s.y += s.vy;
      if (s.y < -10) Object.assign(s, make(false), { x: rnd(0, W) });
      const a = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t / 1000 * s.sp + s.ph), 3);
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 4);
      g.addColorStop(0, `rgba(255,226,140,${a})`);
      g.addColorStop(0.4, `rgba(242,199,92,${a * 0.35})`);
      g.addColorStop(1, "rgba(242,199,92,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 4, 0, Math.PI * 2); ctx.fill();
      if (s.cross) {
        const L = s.r * 5 * a;
        ctx.strokeStyle = `rgba(255,240,190,${a})`; ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(s.x - L, s.y); ctx.lineTo(s.x + L, s.y);
        ctx.moveTo(s.x, s.y - L); ctx.lineTo(s.x, s.y + L);
        ctx.stroke();
      }
    }
    if (!reduce) requestAnimationFrame(draw);
  }

  addEventListener("resize", resize);
  resize();
  requestAnimationFrame(draw);
})();
