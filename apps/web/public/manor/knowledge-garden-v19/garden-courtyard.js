/* 海边庭院：海面落点与起竿位置。钓获仍交给 GardenModel。 */
const GardenCourtyard = (() => {
  let root = null;
  const mobile = () => document.documentElement.classList.contains("light-note-mobile-rendering");
  function fishingGeometry(isMobile) {
    // 种田底图：码头位置来自标定（舞台按当前端型换算）
    const staged = typeof FarmStage !== "undefined" ? FarmStage.pier() : null;
    if (staged) return staged;
    return isMobile
      ? { origin: [740, 750], tip: [650, 100], center: [680, 300], radius: [290, 130] }
      : { origin: [650, 260], tip: [420, 120], center: [430, 750], radius: [400, 210] };
  }
  // 可抛竿水面（多边形）：点在里面就落在原处；点在外面取轮廓上最近的点，再往默认落点收进水里
  function inside(x, y, poly) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }
  function nearest(x, y, poly) {
    let best = poly[0], bd = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const px = ax + dx * t, py = ay + dy * t, dd = (px - x) ** 2 + (py - y) ** 2;
      if (dd < bd) { bd = dd; best = [px, py]; }
    }
    return best;
  }
  function landing(x, y, geometry) {
    const { center, radius, region } = geometry;
    const avoid=point=>{
      const blocked=p=>geometry.obstacles?.some(poly=>inside(...p,poly));
      const valid=p=>!blocked(p)&&(!region||inside(...p,region));
      if(valid(point))return point;
      let [px,py]=point;
      for(let i=0;i<32&&!valid([px,py]);i++){px+=(center[0]-px)*.12;py+=(center[1]-py)*.12;}
      return valid([px,py])?[px,py]:[...center];
    };
    if (region) {
      if (inside(x, y, region)) return avoid([x, y]);
      let [px, py] = nearest(x, y, region);
      for (let i = 0; i < 12 && !inside(px, py, region); i++) { px += (center[0] - px) * .08; py += (center[1] - py) * .08; }
      return avoid(inside(px, py, region) ? [px, py] : [...center]);
    }
    const dx = (x - center[0]) / radius[0], dy = (y - center[1]) / radius[1];
    const k = Math.max(1, Math.hypot(dx, dy) / .88);
    return avoid([center[0] + dx * radius[0] / k, center[1] + dy * radius[1] / k]);
  }
  // 抛竿、收线时逐帧共用同一套竿、线、漂坐标。
  let swingFrame = 0;
  function swing(pond, phase, ox, oy, tip, x, y, sx, sy) {
    const rod = pond.querySelector(".rod-body"), line = pond.querySelector(".fishing-line");
    const bob = pond.querySelector(".sea-float");
    const cast = phase === "cast", start = performance.now(), duration = cast ? 790 : 780;
    const dx = (tip[0]-ox)*sx, dy = (tip[1]-oy)*sy;
    const lift = Math.min(70, Math.abs(y-tip[1])*sy*.42);
    function frame(now) {
      const t = Math.min(1, Math.max(0,(now-start)/duration));
      if (!pond.isConnected || pond.dataset.phase!==phase) return;
      // 浮漂收回后再让竿身缓落，避免切回待机时突然复位。
      const progress = cast ? t : Math.max(0,1-t*duration/480);
      const settle = cast ? 0 : Math.max(0,(t*duration-480)/300);
      const k = progress*progress*(3-2*progress);
      const angle = Math.sign(dx || 1)*(.32*(k-1)+.1*Math.sin(k*Math.PI))*(1-settle*settle*(3-2*settle));
      const c=Math.cos(angle),s=Math.sin(angle);
      const tx=ox+(dx*c-dy*s)/sx,ty=oy+(dx*s+dy*c)/sy;
      const bx=tx+(x-tx)*k,by=ty+(y-ty)*k+(24*(1-k)-lift*4*k*(1-k))/sy;
      rod.style.transform=`translate(${ox}px,${oy}px) scale(${1/sx},${1/sy}) rotate(${angle}rad) scale(${sx},${sy}) translate(${-ox}px,${-oy}px)`;
      bob.setAttribute("transform",`translate(${bx} ${by})`);
      line.setAttribute("d",`M${tx} ${ty}Q${(tx+bx)/2} ${(ty+by)/2+(lift*k*(1-k)+(cast?Math.min(16,Math.abs(tx-bx)*sx*.15):0)-8)/sy} ${bx} ${by-16/sy}`);
      if (t<1 && !document.hidden) swingFrame=requestAnimationFrame(frame);
      else if (cast && !document.hidden) GardenFX.bite(pond);
    }
    rod.style.transformOrigin="0 0";
    frame(start);
  }
  // 竿梢和线头共用一个坐标。只在咬钩的一小段时间内改变曲率，不旋转整根竿和底座。
  function strike(pond, origin, control, tip, x, y, sx, sy) {
    const rod = pond.querySelector(".sea-rod"), shine = pond.querySelector(".sea-rod-highlight");
    const line = pond.querySelector(".fishing-line"), bob = pond.querySelector(".sea-float");
    const dx = (x-tip[0])*sx, dy = (y-tip[1])*sy;
    const length = Math.hypot(dx,dy) || 1, force = Math.min(13,length*.16);
    const start = performance.now();
    function frame(now) {
      if (!pond.isConnected || pond.dataset.phase !== "bite") return;
      const t = Math.min(1, Math.max(0,(now-start)/760));
      const pull = Math.sin(t*Math.PI*2)**2*(1-t*.45);
      const tx = tip[0]+dx/length*force*pull/sx, ty = tip[1]+dy/length*force*pull/sy;
      const by = y+pull*5/sy;
      const curve = `M${origin.join(" ")}Q${control.join(" ")} ${tx} ${ty}`;
      rod.setAttribute("d",curve);
      shine.setAttribute("d",curve);
      bob.setAttribute("transform",`translate(${x} ${by})`);
      line.setAttribute("d",`M${tx} ${ty}L${x} ${by-16/sy}`);
      if (t<1 && !document.hidden) swingFrame=requestAnimationFrame(frame);
    }
    frame(start);
  }
  function drawAim(pond, g, sx, sy, x, y, phase, bend = 0) {
    const [ox, oy] = g.origin;
    const isMobile = mobile(), dx = x - g.tip[0], dy = y - g.center[1];
    const tip = [g.tip[0] + dx * (isMobile ? .4 : .2), g.tip[1] + (isMobile ? dy * .16 : 0)];
    const control = g.rodControl ? [g.rodControl[0] + (isMobile ? dx * .16 : 0), g.rodControl[1] + (isMobile ? dy * .08 : 0)] : [(ox+tip[0])/2,tip[1]-90];
    const curve=`M${ox} ${oy}Q${control[0]} ${control[1]} ${tip[0]} ${tip[1]}`;
    pond.querySelector(".rod-hit")?.setAttribute("d",curve);
    pond.querySelector(".sea-rod").setAttribute("d",curve);
    pond.querySelector(".sea-rod-highlight").setAttribute("d",curve);
    const length=Math.hypot((control[0]-ox)*sx,(control[1]-oy)*sy)||1;
    const grip=[ox+(control[0]-ox)*22/length,oy+(control[1]-oy)*22/length];
    pond.querySelector(".rod-grip").setAttribute("d",`M${ox} ${oy}L${grip[0]} ${grip[1]}`);
    pond.querySelector(".rod-reel").setAttribute("transform",`translate(${ox+(grip[0]-ox)*.7+4/sx} ${oy+(grip[1]-oy)*.7}) scale(${1/sx} ${1/sy})`);
    const slack = phase === "bite" ? 0 : Math.min(16,Math.abs(tip[0]-x)*sx*.15);
    pond.querySelector(".fishing-line").setAttribute("d", `M${tip[0]} ${tip[1]}Q${(tip[0]+x)/2-bend/sx} ${(tip[1]+y)/2+(slack+Math.abs(bend)*.4-8)/sy} ${x} ${y-16/sy}`);
    pond.querySelector(".sea-float").setAttribute("transform", `translate(${x} ${y})`);
    pond.querySelector(".sea-ripples").setAttribute("transform", `translate(${x} ${y})`);
    const ring = pond.querySelector(".aim-ring");
    ring.setAttribute("cx", x); ring.setAttribute("cy", y);
    return { tip, control };
  }
  function paintAim(pond, point, phase = "idle", animate = false) {
    stopTracking();
    if (swingFrame) {
      cancelAnimationFrame(swingFrame);swingFrame=0;
      const rod=pond.querySelector(".rod-body");
      rod.style.removeProperty("transform");rod.style.removeProperty("transform-origin");
    }
    const g = fishingGeometry(mobile());
    const matrix = pond.querySelector(".pond-art").getScreenCTM();
    const sx = Math.hypot(matrix?.a || 1, matrix?.b || 0), sy = Math.hypot(matrix?.c || 0, matrix?.d || 1);
    const [ox,oy] = g.origin, ring = pond.querySelector(".aim-ring");
    pond.querySelector(".rod-mount").setAttribute("transform",`translate(${ox} ${oy}) scale(${g.mountScale||1/sx} ${g.mountScale||1/sy})`);
    ring.setAttribute("rx", 15 / sx); ring.setAttribute("ry", 4.5 / sy);
    // 内层一单位对应一个屏幕像素，避免视口放大或非等比舞台让浮漂变胖。
    pond.querySelector(".float-size").setAttribute("transform", `scale(${1 / sx} ${1 / sy})`);
    pond.querySelector(".ripples-size").setAttribute("transform", `scale(${1 / sx} ${1 / sy})`);
    // 待机时让浮漂垂在竿尖正下方。手动瞄准仍按真实水面落点牵动竿尖。
    const [x, y] = landing(...(point || [g.tip[0], g.center[1]]), g);
    pond.dataset.landing = `${x},${y}`;
    const { tip, control } = drawAim(pond, g, sx, sy, x, y, phase);
    if (phase === "bite") {
      const cue = pond.querySelector(".reel-cue");
      if (cue && matrix) {
        const bounds = pond.getBoundingClientRect();
        const floatX = matrix.a*x+matrix.e;
        const left = Math.min(innerWidth-40,Math.max(40,floatX));
        cue.style.setProperty("--cue-offset", (floatX-left)+"px");
        cue.style.left = (left-bounds.left)+"px";
        cue.style.top = (matrix.d*y+matrix.f-bounds.top)+"px";
      }
      if (animate && GardenFX.enabled()) strike(pond,g.origin,control,tip,x,y,sx,sy);
    }
    if (animate && (phase==="cast" || phase==="retrieve") && GardenFX.enabled()) swing(pond,phase,ox,oy,tip,x,y,sx,sy);
  }
  // 一次跟随只读取一次舞台矩阵。重排、锁定落点或进入垂钓阶段时由 paintAim 接管。
  let tracking = null, ripple = null;
  function stopTracking() {
    if (tracking) cancelAnimationFrame(tracking.frame);
    tracking = null;
    ripple?.cancel();
    ripple = null;
  }
  function followPointer(now) {
    const a = tracking;
    if (!a || !a.pond.isConnected || a.pond.classList.contains("casting")) return stopTracking();
    const { pond, g, sx, sy, target } = a;
    const dt = Math.max(0, Math.min(48, now-a.last));
    a.last = now;
    // 临界阻尼让长距离移入有起步和刹车，接近指针后缩短延迟。速度按屏幕像素/毫秒计。
    const dx = (a.x-target[0])*sx, dy = (a.y-target[1])*sy;
    const distance = Math.hypot(dx,dy);
    const tau = 18 + Math.min(16, distance / 5);
    const decay = Math.exp(-dt/tau);
    const ax = a.vx + dx/tau, ay = a.vy + dy/tau;
    a.x = target[0] + (dx+ax*dt)*decay/sx;
    a.y = target[1] + (dy+ay*dt)*decay/sy;
    a.vx = (a.vx-ax*dt/tau)*decay;
    a.vy = (a.vy-ay*dt/tau)*decay;
    const speed = Math.hypot(a.vx, a.vy);
    // 停稳前让浮漂轻沉再浮起一次，与线尾共用位置。
    const settle = (now-a.changed-90)/110;
    const dip = settle > 0 && settle < 1 ? Math.min(1.6, a.travel/40)*Math.sin(Math.PI*settle)**2 : 0;
    const enabled = GardenFX.enabled();
    if ((distance < .4 && speed < .02 && dip < .1) || !enabled) {
      tracking = null;
      drawAim(pond,g,sx,sy,...target,"idle");
      if (a.travel > 8 && enabled) {
        ripple = pond.querySelector(".cast-ring").animate([
          {opacity:.7,transform:"scale(.55)"}, {opacity:0,transform:"scale(1.65)"}
        ], {duration:380,easing:"ease-out"});
      }
      return;
    }
    a.travel += speed*dt;
    const lift = Math.min(9, speed*5) - dip;
    const bend = Math.max(-14,Math.min(14,a.vx*9));
    const [x,y] = landing(a.x,a.y-lift/sy,g);
    drawAim(pond,g,sx,sy,x,y,"idle",bend);
    a.frame = requestAnimationFrame(followPointer);
  }
  function aimAtPointer(event) {
    const pond = document.querySelector("#pondSpot"), svg = pond?.querySelector(".pond-art");
    if (!svg || pond.classList.contains("casting")) return;
    if (tracking && tracking.pond !== pond) stopTracking();
    const matrix = tracking?.matrix || svg.getScreenCTM();
    if (!matrix) return;
    const point = svg.createSVGPoint();
    point.x = event.clientX; point.y = event.clientY;
    const inverse = tracking?.inverse || matrix.inverse();
    const local = point.matrixTransform(inverse);
    // 始终存真实落点，触屏拖动后即使没有 click 也能平滑停下。点击抛竿时立即锁定。
    if (event.type === "click" || !pond.dataset.landing || !GardenFX.enabled()) {
      paintAim(pond, [local.x, local.y]);
      return;
    }
    const g = tracking?.g || fishingGeometry(mobile());
    const target = landing(local.x, local.y, g);
    if (!tracking) {
      const [x,y] = pond.dataset.landing.split(",").map(Number);
      if (x === target[0] && y === target[1]) return;
      stopTracking();
      tracking = {
        pond,g,matrix,inverse,sx:Math.hypot(matrix.a,matrix.b),sy:Math.hypot(matrix.c,matrix.d),
        x,y,vx:0,vy:0,travel:0,last:performance.now(),frame:requestAnimationFrame(followPointer)
      };
    }
    tracking.changed = performance.now();
    tracking.target = target;
    pond.dataset.landing = target.join(",");
  }
  function bindAim(hit, canAim, move) {
    let pointer = null;
    const down = e => {
      if (!canAim() || e.isPrimary === false) return;
      pointer = e.pointerId;
      hit.setPointerCapture?.(pointer);
      move(e);
    };
    const drag = e => {
      if (!canAim() || (pointer !== null ? e.pointerId !== pointer : e.pointerType !== "mouse")) return;
      move(e);
    };
    const release = e => {
      if (e.pointerId !== pointer) return;
      if (e.type === "pointerup" && canAim()) move(e);
      pointer = null;
      if (hit.hasPointerCapture?.(e.pointerId)) hit.releasePointerCapture(e.pointerId);
    };
    const listeners = [["pointerdown",down],["pointermove",drag],["pointerup",release],["pointercancel",release],["lostpointercapture",release]];
    listeners.forEach(([name, listener]) => hit.addEventListener(name,listener));
    return () => {pointer = null;listeners.forEach(([name, listener]) => hit.removeEventListener(name,listener));};
  }
  function mount() {
    const scene = document.querySelector(".garden-scene");
    if (scene !== root) stopTracking();
    if (!scene) { root = null; GardenEnvironment.mount(null); GardenLife.mount(null); return; }
    const pond = scene.querySelector("#pondSpot");
    const img = scene.querySelector(".garden-backdrop");
    // 种田底图（含出血）与水域遮罩；舞台负责缩放居中与各区域定位
    const cal = FarmStage.cal();
    const path = `knowledge-garden-v19/${cal.asset}`;
    const source = typeof GardenStartup!=="undefined"&&GardenStartup.url?GardenStartup.url(path):path;
    const srcset=FarmStage.sourceSet(cal);
    if(srcset){if(img.srcset!==srcset)img.srcset=srcset;img.sizes="100vw";}
    else {img.removeAttribute("srcset");img.removeAttribute("sizes");}
    if (img.getAttribute("src") !== source) img.src = source;
    img.dataset.water = `knowledge-garden-v19/${cal.water}`;
    img.dataset.smooth = `knowledge-garden-v19/${cal.smooth}`;
    img.dataset.fishingWater = String(cal.area!=="garden");
    FarmStage.mount(scene);
    const nextProfile = mobile() ? "mobile" : "desktop";
    if (pond.dataset.profile !== nextProfile && FarmStage.pier()) {
      pond.dataset.profile = nextProfile;
      paintAim(pond);
    }
    GardenEnvironment.mount(scene);
    GardenLife.mount(scene);
    if (root === scene) return;
    root = scene;
    const hit = pond.querySelector(".pond-hit");
    // 点击抛竿后到结算返回前，禁止鼠标移动覆盖已锁定的落点。
    bindAim(hit, () => !pond.classList.contains("casting") && !window.GardenLive?.busy, aimAtPointer);
    hit.addEventListener("focus", () => {
      // 指针按下后浏览器才派发 focus；不能在这里覆盖刚选好的落点。
      if (document.documentElement.classList.contains("kbd-nav") && !pond.classList.contains("casting")) paintAim(pond);
    });
  }
  function refreshAim() {
    const pond = document.querySelector("#pondSpot");
    if (pond) paintAim(pond, pond.dataset.landing?.split(",").map(Number), pond.dataset.phase || "idle");
  }
  function updateFishing(phase) {
    const pond = document.querySelector("#pondSpot");
    if (!pond) return;
    paintAim(pond, pond.dataset.landing?.split(",").map(Number), phase, true);
  }
  return { refreshAim, mount, updateFishing, fishingGeometry, landing, aimAtPointer, bindAim };
})();
if (typeof module !== "undefined") module.exports = GardenCourtyard;
