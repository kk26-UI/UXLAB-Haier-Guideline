(() => {
  const isEn = document.documentElement.lang === 'en';
  const t = (zh, en) => isEn ? en : zh;
  const selected = { form: 'line', hardware: 'rgb' };
  const formNames = { dot: t('单点 LED', 'Single LED'), line: t('8 点 LED 灯带', '8-pixel LED strip'), matrix: t('50 × 50 LED 点阵屏', '50 × 50 LED matrix') };
  const groups = [
    ['power', t('开关机 / 人感', 'Power / Presence'), t('以海尔品牌主色反馈启动、唤醒与关机。', 'Haier brand color communicates start-up, wake-up, and shutdown.')],
    ['status', t('状态', 'Status'), t('表达功能运行、完成、监测与待机状态。', 'Communicate function operation, completion, monitoring, and standby.')],
    ['alert', t('提醒', 'Alerts'), t('以橙色区分一般警报，以红色表达故障与风险。', 'Orange indicates general warnings; red indicates faults and risks.')],
    ['ai', t('AI 与语音', 'AI & Voice'), t('以五色循环渐变表达信息获取、思考分析、结果输出与用户语音交互。', 'A repeating five-color gradient communicates input, analysis, result output, and user speech.')]
  ];
  let frame;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.getElementById('effects-root');
  function description(scene) {
    if (selected.hardware === 'single' && scene.scene === 'ai') return t('以单蓝色和本场景节奏反馈“' + scene.name + '”状态。', 'Solid blue and the scene rhythm communicate “' + scene.nameEn + '”.');
    return isEn ? scene.descriptionEn : scene.description;
  }
  const gradient = () => selected.hardware === 'rgb';
  const colorToken = scene => scene.color === 'BRAND' ? 'ICE_BLUE' : scene.color === 'AI_GRADIENT' && selected.hardware === 'single' ? 'ACTIVE' : scene.color;
  const colorValue = scene => colorToken(scene) === 'AI_GRADIENT' ? LIGHTING_AI_STOPS[0] : LIGHTING_COLORS[colorToken(scene)];
  const sceneParams = scene => selected.hardware === 'single' && scene.scene === 'ai' ? scene.params.split(',').filter(part => !/^gradient(Period|Direction):/.test(part)).join(',') : scene.params;
  const params = raw => Object.fromEntries((raw || '').split(',').map(part => { const i = part.indexOf(':'); const raw = part.slice(i + 1), number = Number(raw); return [part.slice(0, i), Number.isNaN(number) ? raw : number]; }));
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  // The reference site uses three distinct display palettes, separate from the
  // physical LED RGB definitions shown in the standard's color section.
  const referencePalettes = {
    line: [[255,65,54],[255,152,0],[0,217,126],[0,115,230],[128,0,255]],
    flow: [[239,68,68],[249,115,22],[34,197,94],[59,158,234],[168,85,247]],
    matrix: [[255,65,54],[255,165,32],[0,255,127],[0,191,255],[153,50,204]]
  };
  const previewPalette = scene => scene.display === 'matrix' ? referencePalettes.matrix : scene.rhythmType === 'gradient_flow' ? referencePalettes.flow : referencePalettes.line;
  function interpolateAI(phase, palette, loop = true) {
    const value = loop ? phase % 5 : Math.max(0, Math.min(4, phase));
    const index = Math.min(Math.floor(value), loop ? 4 : 3), mix = value - index;
    const a = palette[index], b = palette[(index + 1) % 5];
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * mix)).join(',')})`;
  }
  function aiFrame(scene, p, time, index, count) {
    const form = scene.display, center = (count - 1) / 2;
    let opacity, phase, loop = true;
    if (form === 'dot') {
      // The reference single-point renderer uses its common 2-second breath.
      opacity = .1 + .9 * wave(time, 2000);
      phase = time / (p.gradientPeriod || 250);
    } else if (form === 'line') {
      if (scene.rhythmType === 'gradient_flow') {
        const offset = (p.lineBiPhaseStep || 30) * Math.PI / 180 * Math.abs(index - center) * 2;
        opacity = (p.min ?? .1) + ((p.max ?? .8) - (p.min ?? .1)) * wave(time, p.lineBiPeriod || 2000, -offset);
        phase = (1 + Math.sin(time / (p.gradientPeriod || 500) * 2 * Math.PI * .2 * (2 * Math.PI / 5) - offset)) * 2;
        loop = false;
      } else {
        // The reference passes an angle into its hue interpolator, then scales it by .2.
        phase = index / Math.max(count - 1, 1) * 5 + time / (p.gradientPeriod || 500) * 2 * Math.PI * .2;
        if (scene.rhythmType === 'ai_thinking_pendulum') {
          const period = p.pendulumPeriod || 3000, q = time % period / period;
          const position = (q < .5 ? q * 2 : 2 - q * 2) * (count - 1);
          const width = Math.max(count / (p.pendulumWidth || 2.5), 4);
          opacity = (p.pendulumBrightMin || .2) + ((p.pendulumBrightMax || 1) - (p.pendulumBrightMin || .2)) * Math.max(0, 1 - Math.abs(index - position) / width);
        } else {
          const extent = (p.speakMin || .15) + ((p.speakMax || .85) - (p.speakMin || .15)) * wave(time, p.speakPeriod || 500);
          const distance = Math.abs(index - center) / (count / 2);
          opacity = distance <= extent ? .9 * (1 - distance / extent * .3) : .05;
        }
      }
    } else {
      let spatial = index / (count - 1) * 5;
      if (p.gradientDirection === 'center_to_edges') spatial = Math.abs(index - center) / center * 5;
      if (p.gradientDirection === 'edges_to_center') spatial = (1 - Math.abs(index - center) / center) * 5;
      phase = spatial + time / (p.gradientPeriod || 1500) * 5;
      if (scene.rhythmType === 'pendulum_wave') {
        const q = time % (p.pendulumCycle || 2500) / (p.pendulumCycle || 2500);
        const position = (q < .5 ? q * 2 : (1 - q) * 2) * count;
        const sigma = (p.pendulumWidth || 22) / 2;
        opacity = (p.pendulumBrightMin || .2) + ((p.pendulumBrightMax || 1) - (p.pendulumBrightMin || .2)) * Math.exp(-Math.pow(index - position, 2) / (2 * sigma * sigma));
      } else if (scene.rhythmType === 'gradient_speak') {
        const extent = (p.speakMin || .15) + ((p.speakMax || .85) - (p.speakMin || .15)) * wave(time, p.speakPeriod || 800);
        const distance = Math.abs(index - count / 2) / (count / 2);
        opacity = distance <= extent ? .9 * (1 - distance / extent * .3) : .05;
      } else {
        const period = p.colCycle || 2000;
        const offset = Math.abs(index - count / 2) * (p.colDelay || 20) / period * 2 * Math.PI;
        const sign = scene.rhythmType === 'matrix_ai_input' ? 1 : -1;
        const low = scene.rhythmType === 'matrix_ai_input' ? (p.min || .3) : 77 / 255;
        const high = scene.rhythmType === 'matrix_ai_input' ? (p.max || .9) : 1;
        const amount = wave(time, period, sign * offset + Math.PI / 2);
        opacity = scene.rhythmType === 'matrix_center_split' ? Math.floor(77 + (255 - 77) * amount) / 255 : low + (high - low) * amount;
      }
      // The matrix reference quantizes brightness to an 8-bit LED channel.
      if (scene.rhythmType !== 'matrix_center_split') opacity = Math.floor(opacity * 255) / 255;
    }
    return { opacity, color: gradient() ? interpolateAI(phase, previewPalette(scene), loop) : LIGHTING_COLORS.ACTIVE };
  }
  const wave = (time, period, phase = 0) => .5 + .5 * Math.sin(2 * Math.PI * time / period + phase);
  function brightness(scene, p, time, index, count, row = 0) {
    const distance = Math.abs(index - (count - 1) / 2) / Math.max((count - 1) / 2, 1);
    const min = p.min ?? .05, max = p.max ?? 1;
    switch (scene.rhythmType) {
      case 'dot_power_on': { const d = p.fadeInDuration || 1500; return Math.min(1, time % (d + (p.holdDuration || 1000)) / d); }
      case 'dot_power_off': { const d = p.fadeOutDuration || 1500; return 1 - Math.min(1, time % (d + (p.offDuration || 1000)) / d); }
      case 'center_split': case 'center_pulse': case 'center_circle_expand': {
        const duration = p.animationDuration || p.expandDuration || 1500;
        const q = Math.min(1, time % (duration + (p.loopPause || 500)) / duration);
        const d = scene.rhythmType === 'center_circle_expand' ? Math.hypot(index - (count - 1) / 2, row - (count - 1) / 2) / (count / Math.sqrt(2)) : distance;
        return Math.max(0, Math.min(1, (q - d * .7) / .3));
      }
      case 'center_merge': case 'shutdown_fade': {
        const duration = p.animationDuration || (p.totalDuration ? p.totalDuration - (p.blackoutPause || 0) : 1500);
        const q = time % (duration + (p.blackoutPause || p.loopPause || 500)) / duration;
        return Math.max(0, Math.min(1, 1 - (q - (1 - distance) * .6) / .4));
      }
      case 'sine': case 'matrix_sine': return min + (max - min) * wave(time, p.period || p.sinePeriod || 2000, (p.phaseStep || 0) * Math.PI / 180 * index);
      case 'slow_breath': case 'monitor_breath': case 'matrix_monitor_breath': return (p.breathBrightMin ?? p.min ?? .2) + ((p.breathBrightMax ?? p.max ?? 1) - (p.breathBrightMin ?? p.min ?? .2)) * wave(time, p.breathPeriod || p.period || 4000, -Math.PI / 2);
      case 'dflash': case 'completed_flash': { const on = p.on || 100, gap = p.gap || 150, inter = p.inter || 1200, q = time % (on * 2 + gap + inter); return q < on || q >= on + gap && q < on * 2 + gap ? max : min; }
      case 'square': case 'slow_flash': { const on = p.on || p.flashOnDuration || 500, off = p.off || p.flashOffDuration || 400; return time % (on + off) < on ? (p.flashBrightMax ?? max) : (p.flashBrightMin ?? min); }
      case 'line_bidirectional': case 'matrix_ai_input': case 'matrix_center_split': case 'wave_bidirectional': case 'gradient_flow': {
        const period = p.lineBiPeriod || p.colCycle || p.biWaveCycle || 2000;
        const phase = (p.lineBiPhaseStep ?? 45) * Math.PI / 180 * distance * 7;
        return min + (max - min) * wave(time, period, -phase);
      }
      case 'wave_sweep': return .3 + .7 * wave(time, p.colCycle || 2000, -index * (p.colDelay || 20) / (p.colCycle || 2000) * Math.PI * 2);
      case 'ai_thinking_pendulum': case 'gradient_ai_thinking_pendulum': case 'pendulum_wave': {
        const period = p.pendulumPeriod || p.pendulumCycle || 1600, q = time % period / period;
        const pos = (q < .5 ? q * 2 : 2 - q * 2) * (count - 1);
        const width = p.pendulumWidth || count / 3;
        return (p.pendulumBrightMin ?? .2) + ((p.pendulumBrightMax ?? 1) - (p.pendulumBrightMin ?? .2)) * Math.exp(-Math.pow((index - pos) / width, 2) * 2);
      }
      case 'speak': case 'gradient_speak': case 'voice_responding': {
        const amount = (p.speakMin ?? .15) + ((p.speakMax ?? .85) - (p.speakMin ?? .15)) * wave(time, p.speakPeriod || p.period || 500);
        return count === 1 ? min + (max - min) * amount : distance <= amount ? .9 * (1 - distance / amount * .3) : .05;
      }
      case 'dot_ventilation': { const rise = p.ventRiseTime || 800, q = time % (rise + (p.ventHoldTime || 400)); return q < rise ? min + (max - min) * q / rise : min; }
      case 'comet': case 'matrix_comet': case 'column_scan': { const pos = time / (p.step || p.matrixCometStep || p.scanStepDuration || 120) % count; const d = (pos - index + count) % count; return (p.base ?? .06) + ((p.peak ?? .9) - (p.base ?? .06)) * Math.exp(-d); }
      case 'charge_left': case 'matrix_charge_fill': { const total = p.chargeTotalDuration || 1500, step = p.chargeStepDelay || total / count, q = time % (total + 200); return Math.max(0, Math.min(1, (q - index * step) / step)); }
      case 'matrix_connecting_pulse': return (p.connectingPulseMin ?? .3) + ((p.connectingPulseMax ?? .8) - (p.connectingPulseMin ?? .3)) * wave(time, p.connectingPulsePeriod || 1500);
      case 'steady': return p.val ?? 1;
      default: return min + (max - min) * wave(time, p.period || 2000);
    }
  }
  function exportData(scene) {
    const isGradient = scene.color === 'AI_GRADIENT' && gradient();
    return JSON.stringify({ id: scene.id, name: isEn ? scene.nameEn : scene.name, scope: 'common', hardware: selected.hardware, brand: 'ICE_BLUE', display: { type: selected.form, pixels: selected.form === 'dot' ? 1 : selected.form === 'line' ? 8 : 2500 }, colorToken: colorToken(scene), colorValue: isGradient ? LIGHTING_AI_STOPS : colorValue(scene), colorRGB: isGradient ? LIGHTING_AI_STOPS.map(rgb) : rgb(colorValue(scene)), referencePreviewRGB: isGradient ? previewPalette(scene) : undefined, rhythm: scene.rhythm, rhythmType: scene.rhythmType, parameters: sceneParams(scene), description: description(scene), calibration: t('RGB 数值为参考，最终效果对比标准样件确定。', 'RGB values are references; calibrate against the standard sample.') }, null, 2);
  }
  function render() {
    cancelAnimationFrame(frame);
    const scenes = LIGHTING_SCENES.filter(s => s.display === selected.form);
    root.innerHTML = groups.map(([key, title, intro]) => {
      const list = scenes.filter(s => s.scene === key);
      return `<section class="glass-panel p-6 md:p-10 mb-8"><div class="flex justify-between items-start gap-4"><div><h2 class="text-2xl font-bold mb-3 text-gray-900">${title}</h2><p class="text-sm text-gray-600 leading-6">${key === 'ai' && selected.hardware === 'single' ? t('以单蓝色表达信息获取、思考分析、结果输出与用户语音交互。', 'Solid blue communicates input, analysis, result output, and user speech.') : intro}</p></div><span class="text-sm text-gray-500 whitespace-nowrap">${list.length} ${t('个场景','scenes')}</span></div><div class="effect-grid">${list.map(scene => {
        const id = `detail-${scene.id}`, base = colorValue(scene), isGradient = scene.color === 'AI_GRADIENT' && gradient();
        const color = isGradient ? 'linear-gradient(90deg,' + LIGHTING_AI_STOPS.join(',') + ')' : base;
        return `<article class="effect-card" data-id="${scene.id}"><div class="effect-preview ${scene.scene === 'ai' ? 'ai-preview ai-' + selected.form : ''}" role="img" aria-label="${isEn ? scene.nameEn : scene.name} · ${formNames[selected.form]}">${selected.form === 'matrix' ? '<canvas width="220" height="220" class="matrix-canvas" style="width:150px;height:150px"></canvas>' : `<div class="${selected.form === 'line' ? 'pixel-line' : ''}">${Array.from({ length: selected.form === 'dot' ? 1 : 8 }, () => `<i class="pixel on" style="background:${base}"></i>`).join('')}</div>`}</div><div class="effect-body"><div class="flex justify-between gap-3"><div><h3 class="text-base font-semibold leading-6 mb-2 text-gray-900">${isEn ? scene.nameEn : scene.name}</h3><p class="text-sm text-gray-600 leading-6">${description(scene)}</p></div><button class="expand" aria-controls="${id}" aria-expanded="false" aria-label="${t('展开详情','Expand details')} · ${isEn ? scene.nameEn : scene.name}"><svg class="expand-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg></button></div></div><div class="effect-detail" id="${id}"><div class="meta-grid"><div class="meta"><b>${t('LED 形态','LED Form')}</b><span>${formNames[selected.form]}</span></div><div class="meta"><b>${t('颜色 / RGB','Color / RGB')}</b><span><i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${color}"></i> ${isGradient ? t('红 → 橙 → 绿 → 蓝 → 紫','Red → Orange → Green → Blue → Purple') + '<br>' + LIGHTING_AI_STOPS.map(c => `<span class="rgb-value">RGB(${rgb(c).join(', ')})</span>`).join(' / ') : '<span class="rgb-value">' + base + ' · RGB(' + rgb(base).join(', ') + ')</span>'}</span></div><div class="meta"><b>${t('节奏','Rhythm')}</b><span>${scene.rhythm}</span></div><div class="meta"><b>${t('效果类型','Effect Type')}</b><span>${scene.rhythmType}</span></div><div class="meta"><b>${t('参数','Parameters')}</b><span>${sceneParams(scene)}</span></div></div><div class="action-row"><button class="action primary copy">${t('复制参数','Copy Parameters')}</button><button class="action download">${t('下载参数','Download Parameters')}</button></div></div></article>`;
      }).join('')}</div></section>`;
    }).join('');
    const previews = [...root.querySelectorAll('.effect-card')].map(card => ({ card, scene: scenes.find(s => s.id === card.dataset.id), leds: [...card.querySelectorAll('.pixel')], ctx: card.querySelector('canvas')?.getContext('2d') }));
    const start = performance.now();
    const tick = now => {
      const time = reduced.matches ? 400 : now - start;
      for (const { card, scene, leds, ctx } of previews) {
        const rect = card.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > innerHeight) continue;
        const p = params(scene.params), base = colorValue(scene);
        const isAI = scene.scene === 'ai';
        const frameAt = (i, count) => aiFrame(scene, p, time, i, count);
        if (ctx) {
          ctx.globalAlpha = 1; ctx.fillStyle = isAI ? '#000000' : '#05080E'; ctx.fillRect(0, 0, 220, 220);
          for (let col = 0; col < 50; col++) {
            const ai = isAI ? frameAt(col, 50) : null;
            ctx.fillStyle = ai ? ai.color : base;
            for (let row = 0; row < 50; row++) {
              ctx.globalAlpha = ai ? ai.opacity : brightness(scene, p, time, col, 50, row);
              const unit = 220 / 50, radius = isAI ? 4 * 220 / 750 : 1.15;
              const x = col * unit + (isAI ? radius : 2.2), y = row * unit + (isAI ? radius : 2.2);
              if (ai) {
                if (ai.opacity * 255 < 10) continue;
                const channels = ai.color.match(/\d+/g).map(Number);
                const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 1.5);
                glow.addColorStop(0, 'rgba(255,255,255,1)');
                glow.addColorStop(.4, `rgba(${channels.join(',')},1)`);
                glow.addColorStop(1, `rgba(${channels.map(v => v * .5).join(',')},.3)`);
                ctx.fillStyle = glow;
              }
              ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        } else leds.forEach((led, i) => { const ai = isAI ? frameAt(i, leds.length) : null; led.style.animation = 'none'; led.style.opacity = ai ? ai.opacity : brightness(scene, p, time, i, leds.length); led.style.backgroundColor = ai ? ai.color : base;
          if (ai) {
            const channels = ai.color.match(/\d+/g).join(','), level = ai.opacity;
            led.style.setProperty('--ai-glow', selected.form === 'dot' ? `0 0 12px rgba(${channels},${level * .8})` : level > .3 ? `0 0 ${Math.round(level * 8)}px rgba(${channels},${level * .6}),0 0 ${Math.round(level * 16)}px rgba(${channels},${level * .3})` : 'none');
          }
        });
      }
      if (!reduced.matches) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }
  document.querySelectorAll('[data-selector]').forEach(group => {
    group.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.classList.contains('active'))));
    group.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; group.querySelectorAll('button').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); }); selected[group.dataset.selector] = b.dataset.value; render(); });
  });
  root.addEventListener('click', async e => {
    const card = e.target.closest('.effect-card'); if (!card) return;
    const scene = LIGHTING_SCENES.find(s => s.id === card.dataset.id), expand = e.target.closest('.expand');
    if (expand) { card.classList.toggle('open'); expand.setAttribute('aria-expanded', String(card.classList.contains('open'))); }
    const copy = e.target.closest('.copy');
    if (copy) { try { await navigator.clipboard.writeText(exportData(scene)); copy.textContent = t('已复制','Copied'); } catch { copy.textContent = t('复制失败，请下载参数','Copy failed; download parameters'); } }
    if (e.target.closest('.download')) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportData(scene)], { type: 'application/json' })); a.download = `haier-light-${scene.id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
  });
  reduced.addEventListener('change', render);
  document.getElementById('main-content').addEventListener('scroll', () => { if (reduced.matches) render(); }, { passive: true });
  render();
})();
