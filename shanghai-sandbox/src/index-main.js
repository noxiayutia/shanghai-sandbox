/**
 * 上海精细化建筑单体库 · 总览页
 * ---------------------------------------------------------------------------
 * 卡片数据全部来自 config/shanghai-layout.js + references/manifest.json：
 * 新增一栋楼只需要在两处登记，总览页自动出现，不在这里手写卡片。
 */

import './index.css';
import { PAVILIONS, SITE } from '../config/shanghai-layout.js';
import manifest from '../references/manifest.json';

const GROUPS = [
  { label: '浦西 · 外滩', hint: '中山东一路历史建筑立面', ids: ['customs', 'hsbc', 'peace'] },
  { label: '浦西 · 苏州河北岸', hint: '河口转角近代建筑群', ids: ['broadway', 'monument', 'waibaidu'] },
  { label: '浦东 · 陆家嘴', hint: '滨江天际线与超高层', ids: ['oriental-pearl', 'jin-mao', 'swfc', 'shanghai-tower'] },
  { label: '浦东 · 世博', hint: '2010 世博会核心场馆', ids: ['art-palace', 'arena'] },
];

const byId = new Map(PAVILIONS.map((p) => [p.id, p]));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function card(p) {
  const refs = manifest[p.refs.dir];
  const cover = refs && refs.files[0] ? `references/${p.refs.dir}/${encodeURIComponent(refs.files[0].file)}` : '';
  const gradeClass = p.grade === 'A' ? 'grade a' : 'grade';
  const gradeText = p.grade === 'A' ? '精修级' : '精模级';
  const refCount = refs ? refs.count : 0;
  return `
    <article class="card">
      <a class="cover" href="./${p.page}" title="打开 3D 预览">
        ${cover ? `<img src="${cover}" alt="${esc(p.name)} 参考图" loading="lazy" />` : ''}
        <span class="${gradeClass}">${gradeText}</span>
      </a>
      <div class="body">
        <h3>${esc(p.name)}<small>${esc(p.nameEn)}</small></h3>
        <div class="meta">
          ${esc(p.alias)}<br />
          <b>${p.height}</b> m 高 · 占地 <b>${p.footprint[0]} × ${p.footprint[1]}</b> m · ${p.built}<br />
          ${esc(p.style)}
        </div>
        <div class="actions">
          <a class="primary" href="./${p.page}">3D 预览</a>
          <a href="./${cover}" target="_blank" rel="noreferrer">参考图 ${refCount}</a>
        </div>
      </div>
    </article>
  `;
}

const totalRefs = PAVILIONS.reduce((sum, p) => {
  const refs = manifest[p.refs.dir];
  return sum + (refs ? refs.count : 0);
}, 0);

const gallery = document.querySelector('#gallery');

gallery.innerHTML = GROUPS.map((group) => {
  const cards = group.ids.map((id) => byId.get(id)).filter(Boolean).map(card).join('');
  return `
    <section class="group">
      <div class="group-head">
        <h2>${esc(group.label)}</h2>
        <span>${esc(group.hint)} · ${group.ids.length} 项</span>
      </div>
      <div class="grid">${cards}</div>
    </section>
  `;
}).join('');

document.querySelector('#stats').innerHTML = `
  <div><b>${PAVILIONS.length}</b><span>精细建筑</span></div>
  <div><b>${PAVILIONS.filter((p) => p.grade === 'A').length}</b><span>精修级</span></div>
  <div><b>${totalRefs}</b><span>参考图</span></div>
`;

document.querySelector('#site-note').textContent = `${SITE.unit} · 原点 ${SITE.origin} · 总沙盘跨度 ${SITE.extent.x} × ${SITE.extent.z} m`;
