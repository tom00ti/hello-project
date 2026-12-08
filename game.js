(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const highScoreEl = document.getElementById("highScore");
  const stageEl = document.getElementById("stage");
  const livesEl = document.getElementById("lives");
  const pauseBtn = document.getElementById("pauseBtn");
  const soundBtn = document.getElementById("soundBtn");
  const overlay = document.getElementById("overlay");
  const overlayEyebrow = document.getElementById("overlayEyebrow");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayDesc = document.getElementById("overlayDesc");
  const startBtn = document.getElementById("startBtn");

  const W = canvas.width;
  const H = canvas.height;
  const STORAGE_KEY = "neon_breaker_high_score";

  const COLORS = [
    { fill: "#fb7185", glow: "rgba(251, 113, 133, 0.45)" },
    { fill: "#fb923c", glow: "rgba(251, 146, 60, 0.45)" },
    { fill: "#facc15", glow: "rgba(250, 204, 21, 0.45)" },
    { fill: "#34d399", glow: "rgba(52, 211, 153, 0.45)" },
    { fill: "#38bdf8", glow: "rgba(56, 189, 248, 0.45)" },
    { fill: "#a855f7", glow: "rgba(168, 85, 247, 0.45)" },
  ];

  const POWERUP_TYPES = [
    { type: "wide", label: "W", color: "#38bdf8" },
    { type: "multi", label: "M", color: "#a855f7" },
    { type: "slow", label: "S", color: "#34d399" },
    { type: "life", label: "+", color: "#fb7185" },
  ];

  // --- Simple Web Audio Synthesizer ---
  let audioCtx = null;
  let soundEnabled = true;

  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, duration = 0.08, type = "sine", volume = 0.08) {
    if (!soundEnabled) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  // --- Game State ---
  const state = {
    mode: "title", // title | playing | paused | stageClear | gameOver | victory
    score: 0,
    highScore: Number(localStorage.getItem(STORAGE_KEY) || 0),
    stage: 1,
    lives: 3,
    combo: 0,
    wideTimer: 0,
    slowTimer: 0,
    keys: { left: false, right: false },
    paddle: {
      w: 116,
      baseW: 116,
      h: 14,
      x: W / 2 - 58,
      y: H - 36,
      speed: 560,
    },
    balls: [],
    blocks: [],
    powerups: [],
    particles: [],
  };

  // --- Stage Layouts ---
  function buildStage(stageNum) {
    const blocks = [];
    const cols = 10;
    const padX = 40;
    const gap = 8;
    const blockW = (W - padX * 2 - gap * (cols - 1)) / cols;
    const blockH = 24;
    const topOffset = 68;

    const rows = stageNum === 1 ? 5 : stageNum === 2 ? 6 : 7;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let hp = 1;
        if (stageNum === 2) {
          if (r === 0 || (r === 3 && (c === 2 || c === 7))) hp = 2;
        } else if (stageNum === 3) {
          const distCenter = Math.abs(c - 4.5) + Math.abs(r - 3);
          if (distCenter > 5.5) continue;
          if (r === 3 && (c === 4 || c === 5)) hp = 3;
          else if ((r + c) % 2 === 0) hp = 2;
        }

        const color = COLORS[(r + stageNum - 1) % COLORS.length];
        blocks.push({
          x: padX + c * (blockW + gap),
          y: topOffset + r * (blockH + gap),
          w: blockW,
          h: blockH,
          hp,
          maxHp: hp,
          color: color.fill,
          glow: color.glow,
          flash: 0,
        });
      }
    }
    return blocks;
  }

  function baseBallSpeed() {
    return 370 + (state.stage - 1) * 45;
  }

  function createBall(stuck = true, x = null, y = null, angle = null) {
    const speed = baseBallSpeed() * (state.slowTimer > 0 ? 0.72 : 1);
    const launchAngle = angle !== null ? angle : (-Math.PI / 2) + (Math.random() * 0.5 - 0.25);
    return {
      x: x !== null ? x : state.paddle.x + state.paddle.w / 2,
      y: y !== null ? y : state.paddle.y - 9,
      r: 8,
      vx: Math.cos(launchAngle) * speed,
      vy: Math.sin(launchAngle) * speed,
      stuck,
      trail: [],
    };
  }

  function resetPaddleAndBall() {
    state.wideTimer = 0;
    state.slowTimer = 0;
    state.paddle.w = state.paddle.baseW;
    state.paddle.x = W / 2 - state.paddle.w / 2;
    state.balls = [createBall(true)];
    state.powerups = [];
    state.combo = 0;
  }

  function startNewGame() {
    state.score = 0;
    state.stage = 1;
    state.lives = 3;
    state.blocks = buildStage(1);
    state.particles = [];
    resetPaddleAndBall();
    state.mode = "playing";
    hideOverlay();
    updateHUD();
  }

  function startNextStage() {
    state.stage += 1;
    state.blocks = buildStage(state.stage);
    state.particles = [];
    resetPaddleAndBall();
    state.mode = "playing";
    hideOverlay();
    updateHUD();
  }

  function launchStuckBalls() {
    if (state.mode !== "playing") return;
    let launched = false;
    for (const ball of state.balls) {
      if (ball.stuck) {
        ball.stuck = false;
        launched = true;
      }
    }
    if (launched) playTone(520, 0.07, "triangle", 0.07);
  }

  // --- HUD & Overlays ---
  function updateHUD() {
    if (state.score > state.highScore) {
      state.highScore = state.score;
      localStorage.setItem(STORAGE_KEY, String(state.highScore));
    }
    scoreEl.textContent = String(state.score);
    highScoreEl.textContent = String(state.highScore);
    stageEl.textContent = String(state.stage);
    livesEl.textContent = "●".repeat(Math.max(0, state.lives)) || "—";
    pauseBtn.textContent = state.mode === "paused" ? "▶" : "⏸";
  }

  function showOverlay(eyebrow, title, desc, btnText) {
    overlayEyebrow.textContent = eyebrow;
    overlayTitle.textContent = title;
    overlayDesc.innerHTML = desc;
    startBtn.textContent = btnText;
    overlay.classList.add("visible");
  }

  function hideOverlay() {
    overlay.classList.remove("visible");
  }

  function togglePause() {
    if (state.mode === "playing") {
      state.mode = "paused";
      showOverlay("PAUSED", "一時停止中", "<strong>P</strong> キーまたはボタンで再開します", "再開する");
      updateHUD();
    } else if (state.mode === "paused") {
      state.mode = "playing";
      hideOverlay();
      updateHUD();
    }
  }

  // --- Particles & Powerups ---
  function spawnParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 190;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 3,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color,
      });
    }
  }

  function maybeSpawnPowerup(block) {
    if (Math.random() > 0.22) return;
    const def = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
    state.powerups.push({
      x: block.x + block.w / 2,
      y: block.y + block.h / 2,
      w: 28,
      h: 16,
      vy: 145,
      ...def,
    });
  }

  function applyPowerup(p) {
    playTone(740, 0.12, "sine", 0.09);
    if (p.type === "wide") {
      state.wideTimer = 12;
      const center = state.paddle.x + state.paddle.w / 2;
      state.paddle.w = 168;
      state.paddle.x = Math.max(8, Math.min(W - state.paddle.w - 8, center - state.paddle.w / 2));
    } else if (p.type === "slow") {
      state.slowTimer = 10;
      for (const b of state.balls) {
        const mag = Math.hypot(b.vx, b.vy) || 1;
        const target = baseBallSpeed() * 0.72;
        b.vx = (b.vx / mag) * target;
        b.vy = (b.vy / mag) * target;
      }
    } else if (p.type === "multi") {
      const src = state.balls[0];
      if (src && state.balls.length < 6) {
        const b1 = createBall(false, src.x, src.y, -Math.PI / 3);
        const b2 = createBall(false, src.x, src.y, (-2 * Math.PI) / 3);
        state.balls.push(b1, b2);
      }
    } else if (p.type === "life") {
      state.lives = Math.min(5, state.lives + 1);
      updateHUD();
    }
  }

  // --- Physics Update ---
  function update(dt) {
    if (state.mode !== "playing") return;

    // Powerup timers
    if (state.wideTimer > 0) {
      state.wideTimer -= dt;
      if (state.wideTimer <= 0) {
        const center = state.paddle.x + state.paddle.w / 2;
        state.paddle.w = state.paddle.baseW;
        state.paddle.x = Math.max(8, Math.min(W - state.paddle.w - 8, center - state.paddle.w / 2));
      }
    }
    if (state.slowTimer > 0) {
      state.slowTimer -= dt;
      if (state.slowTimer <= 0) {
        for (const b of state.balls) {
          const mag = Math.hypot(b.vx, b.vy) || 1;
          const target = baseBallSpeed();
          b.vx = (b.vx / mag) * target;
          b.vy = (b.vy / mag) * target;
        }
      }
    }

    // Keyboard paddle movement
    if (state.keys.left) state.paddle.x -= state.paddle.speed * dt;
    if (state.keys.right) state.paddle.x += state.paddle.speed * dt;
    state.paddle.x = Math.max(8, Math.min(W - state.paddle.w - 8, state.paddle.x));

    // Update blocks flash
    for (const blk of state.blocks) {
      if (blk.flash > 0) blk.flash = Math.max(0, blk.flash - dt * 5);
    }

    // Update balls
    for (let i = state.balls.length - 1; i >= 0; i--) {
      const ball = state.balls[i];
      if (ball.stuck) {
        ball.x = state.paddle.x + state.paddle.w / 2;
        ball.y = state.paddle.y - ball.r - 1;
        continue;
      }

      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 8) ball.trail.shift();

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Wall collisions
      if (ball.x - ball.r < 0) {
        ball.x = ball.r;
        ball.vx = Math.abs(ball.vx);
        playTone(300, 0.04, "sine", 0.04);
      } else if (ball.x + ball.r > W) {
        ball.x = W - ball.r;
        ball.vx = -Math.abs(ball.vx);
        playTone(300, 0.04, "sine", 0.04);
      }
      if (ball.y - ball.r < 0) {
        ball.y = ball.r;
        ball.vy = Math.abs(ball.vy);
        playTone(300, 0.04, "sine", 0.04);
      }

      // Bottom out
      if (ball.y - ball.r > H) {
        state.balls.splice(i, 1);
        continue;
      }

      // Paddle collision
      const p = state.paddle;
      if (
        ball.vy > 0 &&
        ball.x + ball.r >= p.x &&
        ball.x - ball.r <= p.x + p.w &&
        ball.y + ball.r >= p.y &&
        ball.y - ball.r <= p.y + p.h
      ) {
        const hitRatio = ((ball.x - (p.x + p.w / 2)) / (p.w / 2));
        const clamped = Math.max(-1, Math.min(1, hitRatio));
        const bounceAngle = clamped * (Math.PI / 3); // max 60 deg
        const speed = Math.hypot(ball.vx, ball.vy);
        ball.vx = Math.sin(bounceAngle) * speed;
        ball.vy = -Math.cos(bounceAngle) * speed;
        ball.y = p.y - ball.r - 0.5;
        state.combo = 0;
        playTone(440, 0.06, "triangle", 0.07);
      }

      // Block collisions
      for (let j = state.blocks.length - 1; j >= 0; j--) {
        const b = state.blocks[j];
        const closestX = Math.max(b.x, Math.min(ball.x, b.x + b.w));
        const closestY = Math.max(b.y, Math.min(ball.y, b.y + b.h));
        const dx = ball.x - closestX;
        const dy = ball.y - closestY;

        if (dx * dx + dy * dy <= ball.r * ball.r) {
          // Determine bounce axis via overlap
          const overlapLeft = ball.x + ball.r - b.x;
          const overlapRight = b.x + b.w - (ball.x - ball.r);
          const overlapTop = ball.y + ball.r - b.y;
          const overlapBottom = b.y + b.h - (ball.y - ball.r);
          const minX = Math.min(overlapLeft, overlapRight);
          const minY = Math.min(overlapTop, overlapBottom);

          if (minX < minY) {
            ball.vx = -ball.vx;
          } else {
            ball.vy = -ball.vy;
          }

          b.hp -= 1;
          b.flash = 1;
          state.combo += 1;
          const points = 100 + Math.min(state.combo - 1, 8) * 20;

          if (b.hp <= 0) {
            state.score += points;
            spawnParticles(b.x + b.w / 2, b.y + b.h / 2, b.color, 14);
            maybeSpawnPowerup(b);
            state.blocks.splice(j, 1);
            playTone(580 + Math.min(state.combo * 30, 300), 0.07, "square", 0.05);
          } else {
            state.score += 40;
            spawnParticles(closestX, closestY, "#e2e8f0", 5);
            playTone(360, 0.05, "triangle", 0.06);
          }
          updateHUD();
          break;
        }
      }
    }

    // Lose life if all balls gone
    if (state.balls.length === 0) {
      state.lives -= 1;
      playTone(180, 0.25, "sawtooth", 0.08);
      updateHUD();
      if (state.lives <= 0) {
        state.mode = "gameOver";
        showOverlay(
          "GAME OVER",
          "ゲームオーバー",
          `最終スコア: <strong>${state.score}</strong><br />ハイスコア: <strong>${state.highScore}</strong>`,
          "もう一度プレイ"
        );
      } else {
        resetPaddleAndBall();
      }
      return;
    }

    // Stage clear check
    if (state.blocks.length === 0) {
      playTone(880, 0.22, "sine", 0.09);
      if (state.stage >= 3) {
        state.mode = "victory";
        showOverlay(
          "ALL STAGES CLEAR!",
          "完全クリア！",
          `おめでとうございます！全ステージを制覇しました！<br />最終スコア: <strong>${state.score}</strong>`,
          "最初からプレイ"
        );
      } else {
        state.mode = "stageClear";
        showOverlay(
          `STAGE ${state.stage} CLEAR`,
          "ステージクリア！",
          `現在のスコア: <strong>${state.score}</strong><br />次のステージへ進みましょう！`,
          `ステージ ${state.stage + 1} へ`
        );
      }
      return;
    }

    // Powerups update
    for (let i = state.powerups.length - 1; i >= 0; i--) {
      const pu = state.powerups[i];
      pu.y += pu.vy * dt;
      const p = state.paddle;
      if (
        pu.x + pu.w / 2 >= p.x &&
        pu.x - pu.w / 2 <= p.x + p.w &&
        pu.y + pu.h / 2 >= p.y &&
        pu.y - pu.h / 2 <= p.y + p.h
      ) {
        applyPowerup(pu);
        state.powerups.splice(i, 1);
      } else if (pu.y - pu.h > H) {
        state.powerups.splice(i, 1);
      }
    }

    // Particles update
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  // --- Rendering ---
  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Subtle background grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.05)";
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Blocks
    for (const b of state.blocks) {
      ctx.save();
      ctx.shadowColor = b.glow;
      ctx.shadowBlur = 10;
      ctx.fillStyle = b.flash > 0 ? "#ffffff" : b.color;
      roundRect(ctx, b.x, b.y, b.w, b.h, 6);
      ctx.fill();

      // Armor border for multi-hit blocks
      if (b.hp > 1) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = b.hp === 3 ? "#fef08a" : "#f8fafc";
        ctx.lineWidth = 2;
        roundRect(ctx, b.x + 1, b.y + 1, b.w - 2, b.h - 2, 5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Powerups
    for (const pu of state.powerups) {
      ctx.save();
      ctx.fillStyle = pu.color;
      ctx.shadowColor = pu.color;
      ctx.shadowBlur = 10;
      roundRect(ctx, pu.x - pu.w / 2, pu.y - pu.h / 2, pu.w, pu.h, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#030712";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pu.label, pu.x, pu.y + 0.5);
      ctx.restore();
    }

    // Paddle
    const p = state.paddle;
    ctx.save();
    const grad = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y);
    grad.addColorStop(0, "#38bdf8");
    grad.addColorStop(1, "#a855f7");
    ctx.shadowColor = "rgba(56, 189, 248, 0.55)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = grad;
    roundRect(ctx, p.x, p.y, p.w, p.h, 7);
    ctx.fill();
    ctx.restore();

    // Balls + trails
    for (const ball of state.balls) {
      for (let i = 0; i < ball.trail.length; i++) {
        const t = ball.trail[i];
        const alpha = ((i + 1) / ball.trail.length) * 0.25;
        ctx.fillStyle = `rgba(125, 211, 252, ${alpha})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y, ball.r * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.shadowColor = "rgba(248, 250, 252, 0.85)";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Particles
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  function roundRect(context, x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  // --- Loop ---
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // --- Input Handlers ---
  function movePaddleToClientX(clientX) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width;
    const targetX = (clientX - rect.left) * scaleX - state.paddle.w / 2;
    state.paddle.x = Math.max(8, Math.min(W - state.paddle.w - 8, targetX));
  }

  canvas.addEventListener("mousemove", (e) => {
    if (state.mode === "playing") movePaddleToClientX(e.clientX);
  });

  canvas.addEventListener("mousedown", () => {
    ensureAudio();
    launchStuckBalls();
  });

  canvas.addEventListener(
    "touchmove",
    (e) => {
      if (state.mode === "playing" && e.touches[0]) {
        e.preventDefault();
        movePaddleToClientX(e.touches[0].clientX);
      }
    },
    { passive: false }
  );

  canvas.addEventListener("touchstart", (e) => {
    ensureAudio();
    if (state.mode === "playing" && e.touches[0]) {
      movePaddleToClientX(e.touches[0].clientX);
      launchStuckBalls();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") state.keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") state.keys.right = true;
    if (e.key === " ") {
      e.preventDefault();
      ensureAudio();
      if (state.mode === "playing") launchStuckBalls();
      else if (state.mode === "title" || state.mode === "gameOver" || state.mode === "victory") startNewGame();
      else if (state.mode === "stageClear") startNextStage();
    }
    if (e.key === "p" || e.key === "P") togglePause();
    if (e.key === "r" || e.key === "R") startNewGame();
    if (e.key === "m" || e.key === "M") toggleSound();
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") state.keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") state.keys.right = false;
  });

  function toggleSound() {
    soundEnabled = !soundEnabled;
    soundBtn.textContent = soundEnabled ? "🔊" : "🔇";
  }

  pauseBtn.addEventListener("click", togglePause);
  soundBtn.addEventListener("click", toggleSound);

  startBtn.addEventListener("click", () => {
    ensureAudio();
    if (state.mode === "paused") togglePause();
    else if (state.mode === "stageClear") startNextStage();
    else startNewGame();
  });

  // Initialize
  state.blocks = buildStage(1);
  resetPaddleAndBall();
  updateHUD();
  requestAnimationFrame(loop);
})();
