/* 养鱼舱的水面、玻璃共用命中层。借用 GardenLife 的时钟和透明画布，空闲时不补帧。 */
const TankInteraction = (() => {
  const tau = Math.PI * 2;
  function inside(p, poly) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [x,y] = poly[i], [a,b] = poly[j];
      if ((y > p.y) !== (b > p.y) && p.x < x + (a-x)*(p.y-y)/(b-y)) hit = !hit;
    }
    return hit;
  }

  function mount(tank, reduced) {
    const button = tank.querySelector('.aquarium-hit');
    const events = new AbortController(), options = { signal: events.signal };
    let w, h, stage, glass, surface, columns;
    let down, previous, hover, suppress = false;
    let waveAt = 0, passUntil = 0, disturbed = 0, pauseUntil = 0;
    const foam = [], lines = [], waves = [], jets = [];
    const now = () => performance.now() / 1000;
    const distance = (a,b) => Math.hypot(a.x-b.x, (a.y-b.y)*h/w);
    function clear() {
      previous = hover = null;
      foam.length = lines.length = waves.length = jets.length = 0;
      waveAt = passUntil = pauseUntil = disturbed = 0;
    }
    function resize(width, height, habitat) {
      clear();
      w = width; h = height; stage = habitat;
      if (!stage) return;
      const path = points => {
        const shape = new Path2D();
        for (const [x,y] of points) shape.lineTo(x*w, y*h);
        shape.closePath();
        return shape;
      };
      columns = stage.glass.map(([x,y]) => [y,x]);
      glass = path(stage.glass);
      surface = path(stage.waterSurface);
    }
    function bubbles(p, t, count, lean) {
      for (let i = 0; i < count; i++) {
        const q = Math.random(), angle = Math.random()*tau;
        foam.push({ x:p.x + i*.006*Math.cos(angle), y:p.y + i*.008*Math.sin(angle),
          t:t+i*.026, angle, lean, life:.69+q*.54, rise:.042+.067*q,
          r:Math.max(1, (i ? .0016+.0026*q : .004+.0034*q) * Math.max(440,w)) });
      }
      if (foam.length > 52) foam.splice(0, foam.length - 52);
    }
    function jet(x, y, vx, vy) {
      if (!stage || !w || !h || reduced.matches) return;
      const t = now();
      jets.push({x,y,t,angle:Math.atan2(vy,vx)});
      if (jets.length > 42) jets.shift();
      if (Math.random() < .4) bubbles({x,y}, t, 1, -Math.sign(vx));
    }
    function disturb(p, kind, t) {
      if (t > passUntil) { passUntil = t + .98; disturbed = 0; }
      if (disturbed >= 2) return;
      const n = FishMotion.respond(p, kind, 2 - disturbed);
      if (n) { disturbed += n; pauseUntil = t + .92; }
    }
    function follow(e, drag) {
      if (!stage || !w || !h || reduced.matches || document.hidden || !document.getElementById('modal')?.hidden) return;
      const box = tank.getBoundingClientRect(), t = now();
      const p = {x:(e.clientX-box.left)/box.width, y:(e.clientY-box.top)/box.height};
      const top = inside(p, stage.waterSurface);
      if (!top && !inside(p, stage.glass)) { previous = hover = null; return; }
      const last = previous && t - previous.t < .19 ? previous : null;
      const len = last ? distance(last,p) : 0;
      if (last && !len) return;
      const travel = (last?.travel || 0) + len;
      const quick = last && travel > .025 && (drag || len > .56 * (t-last.t));
      const track = { ...p, t, top, travel, carry:last?.carry || 0 };
      previous = track;
      if (drag || top) hover = null;
      else if (!hover || distance(p,hover) > (hover.seen ? .046 : .012)) hover = { ...p, t };
      if (top) {
        if ((quick || drag) && t >= waveAt) {
          waveAt = t + .19;
          waves.push(track);
          // 水面上的手势传到同一列水线下方，距离按可见舱宽计算。
          const edge = GardenHabitat.bodyInterval(columns, p.x, 0, 0);
          if (edge) disturb({x:p.x, y:edge.left + .12}, 'surface', t);
        }
        return;
      }
      if (!last || last.top) {
        bubbles(p,t,3,0);
        disturb(p,'brush',t);
        if (!last) return;
      }
      // 按实际扫过的弧长采样，低帧率下直接从侧面进入也能碰到小住客。
      const dx = (p.x-last.x)/len, dy = (p.y-last.y)*h/(w*len);
      const steps = Math.min(36,Math.ceil(len/.024));
      for (let i = 1; i <= steps; i++) {
        const q = {x:last.x+(p.x-last.x)*i/steps, y:last.y+(p.y-last.y)*i/steps};
        if (!inside(q,stage.glass)) continue;
        track.carry += len/steps;
        if (track.carry > .034) {
          track.carry = 0;
          bubbles(q,t,Math.random() < .5 ? 1 : 2,dx);
        }
        disturb(q,quick ? 'dash' : 'brush',t);
      }
      lines.push({x:p.x,y:p.y,ax:last.x,ay:last.y,t,dx,dy,quick});
      if (lines.length > 58) lines.shift();
    }

    function move(e) {
      if (!e.isPrimary || (down && e.pointerId !== down.id)) return;
      if (down) {
        if (!suppress) {
          if (Math.hypot(e.clientX-down.clientX, e.clientY-down.clientY) <= (e.pointerType === 'touch' ? 9 : 6)) return;
          suppress = true;
          follow(down, true);
        }
      } else if (e.pointerType !== 'mouse' || e.buttons) return;
      follow(e, !!down);
    }
    button.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      suppress = false;
      down = { id:e.pointerId, clientX:e.clientX, clientY:e.clientY };
      previous = hover = null;
      button.setPointerCapture(e.pointerId);
    }, options);
    button.addEventListener('pointermove', move, options);
    button.addEventListener('pointerup', e => {
      if (down?.id !== e.pointerId) return;
      move(e);
      down = previous = null;
    }, options);
    button.addEventListener('lostpointercapture', e => {
      if (down?.id === e.pointerId) down = previous = hover = null;
    }, options);
    button.addEventListener('pointerleave', () => { previous = hover = null; }, options);
    button.addEventListener('click', e => {
      // 只吞掉本次拖动合成的点击，保留键盘和辅助技术的激活。
      if (suppress && e.detail) { e.preventDefault(); e.stopPropagation(); }
      suppress = false;
    }, options);
    document.addEventListener('visibilitychange', clear, options);

    function draw(ctx) {
      if (!stage) return;
      const t = now();
      if (hover && !hover.seen && t - hover.t > .48 && t > pauseUntil) {
        hover.seen = true;
        if (FishMotion.respond(hover, 'near', 1)) pauseUntil = t + 2.65;
      }
      if (!(foam.length || lines.length || waves.length || jets.length)) return;
      ctx.save();
      ctx.lineCap = 'round';
      const unit = Math.max(1,w/600);
      function ring(x,y,r,ratio,alpha,color,weight,start=0,end=tau) {
        ctx.beginPath();
        ctx.ellipse(x,y,r,r*ratio,0,start,end);
        ctx.strokeStyle = color; ctx.lineWidth = weight*unit; ctx.globalAlpha = alpha; ctx.stroke();
      }
      if (waves.length) {
        ctx.save(); ctx.clip(surface);
        while (waves.length && t - waves[0].t > 1.18) waves.shift();
        for (const a of waves) {
          for (let i=0; i<2; i++) {
            const age = (t-a.t)/1.18-i*.116;
            if (age < 0) continue;
            const radius = w * (.005+.084*(1-(1-age)**2));
            const fade = (1-age*age) * (1-.24*i) * Math.min(1,age/.08);
            ring(a.x*w,a.y*h+2,radius,.30,.36*fade,'#005991',1.8);
            ring(a.x*w,a.y*h,radius,.30,.58*fade,'#b2faff',1.2);
            ring(a.x*w,a.y*h,radius,.30,.85*fade,'white',1.7,.5+age,2.55+age);
          }
        }
        ctx.restore();
      }
      ctx.clip(glass);
      while (lines.length && t-lines[0].t > .38) lines.shift();
      for (const a of lines) {
        const age = (t-a.t)/.38;
        ctx.lineWidth = unit; ctx.globalAlpha = (1-age)*(a.quick ? .39 : .21);
        for (const sign of [-1,1]) {
          const off = w*sign*(.006+.016*age), x = -a.dy*off, y = a.dx*off-.009*age*w;
          ctx.beginPath(); ctx.moveTo(a.ax*w+x,a.ay*h+y); ctx.lineTo(a.x*w+x,a.y*h+y);
          ctx.strokeStyle = sign > 0 ? '#b2faff' : '#f1ffff'; ctx.stroke();
        }
      }
      while (jets.length && t-jets[0].t > .38) jets.shift();
      for (const j of jets) {
        const age = (t-j.t)/.38, len = w*.029*(1-age);
        ctx.save(); ctx.translate(j.x*w,j.y*h-.012*w*age*age); ctx.rotate(j.angle);
        ctx.translate(-.022*w*age,0);
        for (const sign of [-1,1]) {
          const offset = sign*w*(.003+.012*age), bend = w*.004*Math.cos(j.t*18);
          ctx.beginPath(); ctx.moveTo(0,offset);
          ctx.quadraticCurveTo(-len*.52,offset+bend,-len,offset*1.57+bend*.45);
          ctx.lineWidth = unit; ctx.strokeStyle = sign > 0 ? '#b0f9ff' : '#f3ffff';
          ctx.globalAlpha = .63*(1-age); ctx.stroke();
        }
        ctx.restore();
      }
      for (let i=foam.length-1; i>=0; i--) {
        const b = foam[i], age = (t-b.t)/b.life;
        if (age < 0) continue;
        if (age >= 1) { foam.splice(i,1); continue; }
        const x = w*(b.x+.006*(Math.sin(b.angle+age*5)-Math.sin(b.angle))+.01*b.lean*age);
        const y = h*b.y-w*b.rise*age*(.62+.38*age);
        const r = b.r*(.71+.29*Math.min(1,age*4)), fade = Math.min(1,(1-age)*2);
        ring(x,y,r,1,.32*fade,'#085691',1.6);
        ring(x,y,r,1,.83*fade,'#dcfcff',Math.min(r*.44,.95));
        ring(x,y,.81*r,1,.98*fade,'white',1,3.51,4.88);
        ctx.fillStyle = 'white'; ctx.beginPath(); ctx.arc(x-.33*r,y-.39*r,r*.28,0,tau); ctx.fill();
      }
      ctx.restore();
    }
    return {resize, draw, jet, clear, destroy: () => events.abort()};
  }
  return {mount};
})();
