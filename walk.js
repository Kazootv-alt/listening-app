/* 散歩モード（2026-11-28 本人の要望：長い英文を、散歩中に画面を消して聞く）
   1 英文の音声が全部できたら、全文の音声1本と区切り（文）の位置を、この端末の中（IndexedDB）に自動で保存する
   2 「散歩で聞く」画面（walk.html）は、保存した英文を音声1本のまま流す。区切りは時刻で移動するので、画面を消しても止まらない
     （実験版で、画面オフのまま最後まで聞けたのと同じ方式）
   英文と音声は端末の外に出ない（著作物のPDFでも、公開の場所に置かない） */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var FULL = {}, PASS = {}, SAVED = {}, START = Date.now();
  /* ---- 保存先（端末内） ---- */
  function db() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('walk', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('items', { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function put(item) {
    return db().then(function (d) {
      return new Promise(function (res, rej) { var t = d.transaction('items', 'readwrite'); t.objectStore('items').put(item); t.oncomplete = function () { res(); }; t.onerror = function () { rej(t.error); }; });
    });
  }
  window.__walkPut = put; /* 試験用 */
  /* ---- 音声と英文の受け取り口をのぞく（元の動作は変えない） ---- */
  function wrap() {
    var c = window.__core, a = window.__app;
    if (c && c.add && !c.add.__walk) { var oa = c.add; c.add = function (k, b) { if (/_full$/.test(k)) FULL[k] = b; return oa.apply(this, arguments); }; c.add.__walk = 1; }
    if (a && a.addPassage && !a.addPassage.__walk) { var op = a.addPassage; a.addPassage = function (p) { if (p && p.id && Date.now() - START > 2000) PASS[p.id] = p; return op.apply(this, arguments); }; a.addPassage.__walk = 1; }
  }
  wrap(); setTimeout(wrap, 0); window.addEventListener('load', wrap);
  /* ---- 全部できた英文を保存 ---- */
  function complete(p) {
    var L = window.__long && window.__long();
    if (L && L.pid === p.id && (L.ok.some(function (x) { return !x; }) || L.ready < L.N)) return false;
    var b = FULL[p.id + '_full'];
    return !!(b && p.units && p.units.full && p.fullOffsets && p.units.full.length && p.fullOffsets.length === p.units.full.length);
  }
  function check() {
    Object.keys(PASS).forEach(function (id) {
      var p = PASS[id]; if (SAVED[id] || !complete(p)) return; SAVED[id] = 1;
      var item = { id: id, title: String(p.title || '英文').replace(/（長文）$/, ''), created: Date.now(), tracks: p.units.full.map(function (t, i) { return { t: String(t), o: p.fullOffsets[i] }; }), audio: FULL[id + '_full'] };
      put(item).then(function () { toast('散歩リストに保存しました（「🚶 散歩で聞く」から、画面を消して最後まで聞けます）'); badge(); })
        .catch(function (e) { SAVED[id] = 0; toast('散歩リストに保存できませんでした（' + (e && e.name || e) + '）'); });
    });
    progress();
  }
  setInterval(check, 2000);
  /* ---- 画面：入口のボタンと、作成中の案内 ---- */
  function toast(t) { var s = $('walkToast'); if (!s) return; s.textContent = t; s.hidden = false; clearTimeout(s.__t); s.__t = setTimeout(function () { s.hidden = true; }, 8000); }
  function badge() {
    db().then(function (d) { var r = d.transaction('items').objectStore('items').count(); r.onsuccess = function () { var b = $('walkGo'); if (b) b.textContent = '🚶 散歩で聞く（保存 ' + r.result + '件・画面オフOK）'; }; }).catch(function () { });
  }
  function eta(L) {
    var R = window.__ondevRes || [], s = 0, k = 0; R.forEach(function (x) { if (x.timing && x.timing.synth_sec) { s += x.timing.synth_sec; k++; } });
    var left = L.N - L.ok.filter(Boolean).length; return k ? Math.max(1, Math.round(s / k * left / 60)) : null;
  }
  function progress() {
    var n = $('walkNote'), L = window.__long && window.__long(); if (!n) return;
    if (L && L.running && L.ok.some(function (x) { return !x; })) {
      var m = eta(L); n.hidden = false;
      n.textContent = '散歩用の音声を作成中（' + L.ok.filter(Boolean).length + '/' + L.N + '）' + (m ? '・あと約' + m + '分' : '') + '。全部できると散歩リストに自動で入ります。作っている間は画面をつけたまま（充電しながらがおすすめ）';
    } else n.hidden = true;
  }
  function ui() {
    if ($('walkGo')) return;
    var css = document.createElement('style');
    css.textContent = '#walkBox{display:flex;flex-direction:column;gap:6px;margin:8px 16px}#walkGo{display:block;text-align:center;font-size:17px;font-weight:700;padding:14px 8px;border-radius:12px;background:#1f6feb;color:#fff;text-decoration:none}' +
      '#walkNote,#walkToast{font-size:13px;color:var(--sub);text-align:center}#walkToast{color:var(--ok)}';
    document.head.appendChild(css);
    var box = document.createElement('div'); box.id = 'walkBox';
    box.innerHTML = '<a id="walkGo" href="walk.html">🚶 散歩で聞く（画面オフOK）</a><div id="walkNote" hidden></div><div id="walkToast" role="status" hidden></div>';
    var host = document.getElementById('lcp') || document.body; host.insertBefore(box, host.firstChild);
    badge();
  }
  /* 読み込んだファイルの名前を、英文の題名にする（散歩リストで見分けやすく） */
  document.addEventListener('change', function (e) {
    var f = e.target && e.target.id === 'pdfFile2' && e.target.files && e.target.files[0], t = $('inTitle');
    if (f && t) t.value = f.name.replace(/\.(pdf|txt)$/i, '').slice(0, 60);
  }, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ui); else ui();
})();
