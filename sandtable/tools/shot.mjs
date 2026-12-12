/**
 * 临时截图工具：无头 Chrome + CDP，等待 window.sandtable.ready 后截图。
 * 用法：node tools/shot.mjs <url> <out.png> [view] [mood] [waitMs]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const url = process.argv[2];
const out = process.argv[3];
const view = process.argv[4] || 'panorama';
const mood = process.argv[5] || 'day';
const waitMs = Number(process.argv[6] || 1200);
// 可选：先用一遍时段切换（如 "night,sunset"）再切到目标 mood，验证来回切换无残留
const sequence = (process.argv[7] || '').split(',').filter(Boolean);
// 可选：自定义机位 "px,py,pz,tx,ty,tz"，用于局部核查
const customCamera = (process.argv[8] || '').split(',').map(Number).filter((n) => Number.isFinite(n));
const PORT = 9333 + Math.floor(Math.random() * 400);
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-sandtable-'));

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1600,1000',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--enable-unsafe-swiftshader',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getVersion(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await sleep(300);
  }
  throw new Error('chrome devtools not reachable');
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.addEventListener('open', () => resolve(ws));
    ws.addEventListener('error', (e) => reject(e));
  });
}

let nextId = 1;
const pending = new Map();
let ws;
const consoleErrors = [];
const pageErrors = [];

function send(method, params = {}, sessionId) {
  const id = nextId++;
  const msg = { id, method, params };
  if (sessionId) msg.sessionId = sessionId;
  ws.send(JSON.stringify(msg));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout: ${method}`));
      }
    }, 180000);
    pending.set(id, {
      resolve: (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
  });
}

async function main() {
  const ver = await getVersion();
  ws = await connect(ver.webSocketDebuggerUrl);
  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
    } catch {
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params?.exceptionDetails;
      pageErrors.push(d?.exception?.description || d?.text || 'unknown exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      consoleErrors.push(
        (msg.params.args || [])
          .map((a) => a.value ?? a.description ?? a.type)
          .join(' ')
          .slice(0, 500),
      );
    }
    if (!msg.id) return;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false },
    sessionId,
  );

  await send('Page.navigate', { url }, sessionId);

  const deadline = Date.now() + 180000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const r = await send(
        'Runtime.evaluate',
        { expression: 'Boolean(window.sandtable && window.sandtable.ready)', returnByValue: true },
        sessionId,
      );
      if (r.result && r.result.value === true) {
        ready = true;
        break;
      }
    } catch {
      /* navigation in flight */
    }
    await sleep(800);
  }
  if (!ready) throw new Error('sandtable not ready in time');

  // 可选：先做一轮时段往返，再切到目标时段（验证 applyMode 多次切换无残留）
  for (const m of sequence) {
    await send(
      'Runtime.evaluate',
      { expression: `window.sandtable?.setMood?.(${JSON.stringify(m)})`, returnByValue: true },
      sessionId,
    );
    await sleep(1200);
  }

  // 切时段 + 视角，等动画稳定
  await send(
    'Runtime.evaluate',
    {
      expression: `(() => { const s = window.sandtable; if (!s) return 'no-sandtable'; if (s.setMood) s.setMood(${JSON.stringify(mood)}); if (s.setView) s.setView(${JSON.stringify(view)}); return [s.getMode ? s.getMode() : '?', ${JSON.stringify(view)}].join('/'); })()`,
      returnByValue: true,
      awaitPromise: true,
    },
    sessionId,
  );
  await sleep(waitMs);

  if (customCamera.length === 6) {
    // 连续 4 s 反复写入机位：夜间渲染慢时 setView 的补间可能仍在跑，单次 set 会被覆盖
    await send(
      'Runtime.evaluate',
      {
        expression: `(() => { const s = window.sandtable; if (!s) return false; const set = () => { s.camera.position.set(${customCamera[0]},${customCamera[1]},${customCamera[2]}); s.controls.target.set(${customCamera[3]},${customCamera[4]},${customCamera[5]}); s.controls.update(); }; set(); const timer = setInterval(set, 120); setTimeout(() => clearInterval(timer), 4200); return true; })()`,
        returnByValue: true,
      },
      sessionId,
    );
    await sleep(4600);
  }

  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }, sessionId);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  const probe = await send(
    'Runtime.evaluate',
    {
      expression: `(() => {
        const s = window.sandtable;
        const env = s?.environment;
        const hex = (c) => (c && c.getHexString ? '#' + c.getHexString() : null);
        return {
          mode: s?.getMode?.(),
          view: ${JSON.stringify(view)},
          cameraPos: s?.camera?.position?.toArray?.().map((v) => Math.round(v)),
          cameraTarget: s?.controls?.target?.toArray?.().map((v) => Math.round(v)),
          sun: hex(env?.sunLight?.color),
          sunIntensity: env?.sunLight?.intensity,
          hemiSky: hex(env?.hemiLight?.color),
          hemiGround: hex(env?.hemiLight?.groundColor),
          hemiIntensity: env?.hemiLight?.intensity,
          fog: hex(s?.scene?.fog?.color),
          fogNear: s?.scene?.fog?.near,
          envIntensity: s?.scene?.environmentIntensity,
          envIsTexture: Boolean(s?.scene?.environment?.isTexture),
          exposure: s?.renderer?.toneMappingExposure,
          toneMapping: s?.renderer?.toneMapping,
          render: s?.renderer?.info?.render
            ? {
                calls: s.renderer.info.render.calls,
                triangles: s.renderer.info.render.triangles,
                frame: s.renderer.info.render.frame,
              }
            : null,
          memory: s?.renderer?.info?.memory
            ? {
                geometries: s.renderer.info.memory.geometries,
                textures: s.renderer.info.memory.textures,
              }
            : null,
          cityContext: s?.report?.build?.cityContext || null,
          sceneObjects: (() => {
            let meshes = 0;
            s?.scene?.traverse?.((o) => {
              if (o.isMesh) meshes += 1;
            });
            return meshes;
          })(),
          consoleErrors: ${JSON.stringify(consoleErrors.slice(0, 8))},
          pageErrors: ${JSON.stringify(pageErrors.slice(0, 8))},
        };
      })()`,
      returnByValue: true,
    },
    sessionId,
  );
  console.log(JSON.stringify({ out, ...(probe.result?.value || {}) }));
}

main()
  .catch((err) => {
    console.error('FAILED', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      ws?.close();
    } catch {
      /* noop */
    }
    chrome.kill('SIGKILL');
    await sleep(300);
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      /* noop */
    }
  });
