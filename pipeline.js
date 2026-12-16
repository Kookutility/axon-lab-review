const $ = id => document.getElementById(id);
let data = null, scaleFilter = '', query = '';

function render() {
  if (!data) return;
  $('updated').textContent = `최근 업데이트: ${new Date(data.updatedAtUtc).toLocaleString('ko-KR')} · 워커: ${data.workerId} · 공개 모델 ${data.publishedModels}건 · 공개 장면 ${data.publishedScenes}건`;
  const a = data.aggregates || {};
  const cards = [
    ['고유 프롬프트 수', a.uniquePrompts ?? 0],
    ['실제 실행 프롬프트 수', a.executedPrompts ?? 0],
    ['외부 CC0 자산 확보', a.externalAssetsAcquired ?? 0],
    ['Codex 자체 제작 대기', a.codexCustomBuildBacklog ?? 0, true],
    ['장면 생성 완료', a.scenesGenerated ?? 0],
    ['실브라우저 조작 확인', a.manipulableCount ?? 0],
    ['정량 물리 검증 완료', a.physicsVerifiedCount ?? 0],
    ['전체 무인 완주(승인 포함)', a.fullUnattendedComplete ?? 0, true],
    ['미지원 · 부분 · 실패', a.unsupportedOrFailed ?? 0, true],
  ];
  $('kpis').replaceChildren(...cards.map(([label, val, warn]) => {
    const d = document.createElement('div'); d.className = 'card' + (warn ? ' warn' : '');
    const s = document.createElement('small'); s.textContent = label;
    const b = document.createElement('strong'); b.textContent = String(val);
    d.append(s, b); return d;
  }));

  const bns = data.commonBottlenecks || [];
  $('bottlenecks').replaceChildren(...(bns.length ? bns : [{ code: '집계 대기', count: 0 }]).map(b => {
    const li = document.createElement('li');
    const sp = document.createElement('span'); sp.textContent = b.code;
    const st = document.createElement('strong'); st.textContent = `${b.count}건`;
    li.append(sp, st); return li;
  }));

  const items = (data.recentItems || []).filter(r =>
    (!scaleFilter || r.scale === scaleFilter) &&
    (!query || `${r.id} ${r.domain} ${r.title} ${r.prompt} ${r.firstFailurePoint || ''}`.toLowerCase().includes(query))
  );
  const scaleKo = { s: '소', m: '중', l: '대' };
  $('rows').replaceChildren(...items.slice(0, 350).map(r => {
    const tr = document.createElement('tr');
    const td = txt => { const el = document.createElement('td'); el.textContent = txt; return el; };
    tr.append(td(r.id), td(`${scaleKo[r.scale] || r.scale} · ${r.domain}`));
    const tCell = document.createElement('td');
    const strong = document.createElement('strong'); strong.textContent = r.title;
    const p = document.createElement('div'); p.style.color = '#9fb5ca'; p.style.fontSize = '12px'; p.textContent = r.prompt.slice(0, 110) + (r.prompt.length > 110 ? '…' : '');
    tCell.append(strong, p); tr.append(tCell);

    const aCell = document.createElement('td');
    if (r.externalAssetAcquired) {
      const sp = document.createElement('span'); sp.className = 'tag ok'; sp.textContent = 'CC0 확보(격리)'; aCell.append(sp);
    }
    if (r.customBuildRequired) {
      const sp = document.createElement('span'); sp.className = 'tag codex'; sp.textContent = 'Codex 제작대기'; aCell.append(sp);
    }
    if (!r.externalAssetAcquired && !r.customBuildRequired) {
      const sp = document.createElement('span'); sp.className = 'tag'; sp.textContent = r.status || '대기'; aCell.append(sp);
    }
    tr.append(aCell);

    const pCell = document.createElement('td');
    if (r.sceneGenerated) { const sp = document.createElement('span'); sp.className = 'tag ok'; sp.textContent = '렌더OK'; pCell.append(sp); }
    if (r.manipulable) { const sp = document.createElement('span'); sp.className = 'tag ok'; sp.textContent = '조작OK'; pCell.append(sp); }
    if (r.physicsVerified) { const sp = document.createElement('span'); sp.className = 'tag ok'; sp.textContent = '물리검증'; pCell.append(sp); }
    else if (r.sceneGenerated) { const sp = document.createElement('span'); sp.className = 'tag warn'; sp.textContent = '물리미구현'; pCell.append(sp); }
    tr.append(pCell);

    const lCell = document.createElement('td');
    if (r.publicSceneId) {
      const a1 = document.createElement('a'); a1.href = `./index.html#${r.publicSceneId}`; a1.textContent = '장면 열기 '; lCell.append(a1);
    }
    if (r.publicModelId) {
      const a2 = document.createElement('a'); a2.href = `./index.html#${r.publicModelId}`; a2.textContent = '모델 열기 '; lCell.append(a2);
    }
    if (r.firstFailurePoint) {
      const d = document.createElement('div'); d.style.color = '#ffd289'; d.style.fontSize = '11.5px'; d.textContent = r.firstFailurePoint; lCell.append(d);
    }
    tr.append(lCell);
    return tr;
  }));
}

for (const b of document.querySelectorAll('[data-scale]')) {
  b.onclick = () => {
    scaleFilter = b.dataset.scale;
    document.querySelectorAll('[data-scale]').forEach(x => x.classList.toggle('on', x === b));
    render();
  };
}
$('q').oninput = () => { query = $('q').value.trim().toLowerCase(); render(); };

async function refreshPipeline() {
  try {
    const r = await fetch('./pipeline-data.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw Error();
    data = await r.json();
    render();
  } catch {
    if (!data) $('updated').textContent = '실시간 집계 데이터를 아직 생성 중입니다. 잠시 후 새로고침해 주세요.';
  }
}
refreshPipeline();
setInterval(refreshPipeline, 30000);
