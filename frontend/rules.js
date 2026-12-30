/* Shared browser-side rules. Also usable by the local verification script. */
(function (root) {
  'use strict';
  const MAX_DIFF = 30;
  const clean = value => String(value ?? '').normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '').trim().replace(/\s+/gu, ' ');
  const key = value => clean(value).toLocaleLowerCase('vi');
  function weight(value) {
    const match = clean(value).match(/^(\d+(?:[.,]\d+)?)\s*(kg|g)?$/i);
    if (!match) return 0;
    const number = Number(match[1].replace(',', '.'));
    const grams = number * (match[2]?.toLowerCase() === 'kg' || (!match[2] && number < 20) ? 1000 : 1);
    return grams > 0 && grams <= 10000 && Math.abs(grams - Math.round(grams)) < 0.000001 ? Math.round(grams) : 0;
  }
  function pairReason(a, b) {
    if (!a || !b) return { code: 'missing', text: 'Không tìm thấy thông tin của hai con.' };
    if (a.id === b.id) return { code: 'same-bird', text: 'Không thể ghép một con với chính nó.' };
    if (a.team.id === b.team.id || (key(a.team.name) && key(a.team.name) === key(b.team.name))) return { code: 'same-team', text: 'Hai con cùng đội không được gặp nhau.' };
    if (!key(a.team.owner) || !key(b.team.owner)) return { code: 'owner-missing', text: 'Bổ sung chủ gà trước khi ghép.' };
    if ((a.team.ownerId && a.team.ownerId === b.team.ownerId) || key(a.team.owner) === key(b.team.owner)) return { code: 'same-owner', text: 'Hai đội cùng chủ; gà của hai đội không được gặp nhau.' };
    if (!key(a.ring) || !key(b.ring) || key(a.ring) === key(b.ring)) return { code: 'ring', text: 'Số vòng phải đầy đủ và không trùng nhau.' };
    if (![a.weight, b.weight].every(n => Number.isInteger(n) && n > 0 && n <= 10000)) return { code: 'weight-invalid', text: 'Cân nặng chưa hợp lệ.' };
    const diff = Math.abs(a.weight - b.weight);
    if (diff > MAX_DIFF) return { code: 'weight-limit', text: `Chênh ${diff} g, vượt giới hạn ${MAX_DIFF} g.`, diff };
    return null;
  }
  function registration(t, draft, editingId = '') {
    const errors = [], name = clean(draft.name), owner = clean(draft.owner);
    if (!name) errors.push({ field: 'team-name', text: 'Nhập tên đội.' });
    else if (name.length > 60) errors.push({ field: 'team-name', text: 'Tên đội tối đa 60 ký tự.' });
    else if (t.teams.some(tm => tm.id !== editingId && key(tm.name) === key(name))) errors.push({ field: 'team-name', text: 'Tên đội đã có trong giải. Chọn đội hiện có để thêm gà hoặc dùng tên khác.' });
    if (!owner) errors.push({ field: 'team-owner', text: 'Nhập hoặc chọn chủ gà.' });
    else if (owner.length > 60) errors.push({ field: 'team-owner', text: 'Tên chủ tối đa 60 ký tự.' });
    const source = Array.isArray(draft.birds) ? draft.birds : [];
    if (!source.length) errors.push({ field: 'bird-rows', text: 'Đội cần ít nhất một con gà.' });
    if (source.length > 2000) errors.push({ field: 'bird-rows', text: 'Mỗi lần nhập tối đa 2000 con.' });
    const rings = new Set(t.teams.filter(tm => tm.id !== editingId).flatMap(tm => tm.birds.map(b => key(b.ring))));
    const ids = new Set(), old = t.teams.find(tm => tm.id === editingId);
    const birds = source.map((b, index) => {
      const ring = clean(b.ring), grams = weight(b.weight);
      if (!ring) errors.push({ field: `ring-${index}`, text: `Gà ${index + 1}: thiếu số vòng chân.` });
      else if (ring.length > 30) errors.push({ field: `ring-${index}`, text: `Gà ${index + 1}: số vòng tối đa 30 ký tự.` });
      else if (rings.has(key(ring))) errors.push({ field: `ring-${index}`, text: `Gà ${index + 1}: vòng ${ring} bị trùng trong giải hoặc trong danh sách đang nhập.` });
      rings.add(key(ring));
      if (!grams) errors.push({ field: `weight-${index}`, text: `Gà ${index + 1}: nhập cân nguyên gram từ 1–10000 g, ví dụ 2050 hoặc 2.05.` });
      if (b.id && (ids.has(b.id) || !old?.birds.some(x => x.id === b.id))) errors.push({ field: `ring-${index}`, text: 'Mã gà không hợp lệ. Mở lại form để cập nhật.' });
      if (b.id) ids.add(b.id);
      return { id: b.id || '', ring, weight: grams };
    });
    const changed = new Set();
    if (old) for (const b of old.birds) {
      const next = birds.find(x => x.id === b.id);
      if (!next || next.ring !== b.ring || next.weight !== b.weight || key(old.owner) !== key(owner)) changed.add(b.id);
    }
    const affected = t.matches.filter(m => changed.has(m.a) || changed.has(m.b));
    if (affected.some(m => m.result)) errors.push({ field: 'bird-rows', text: 'Có gà bị đổi hoặc xoá đã có kết quả. Xoá kết quả liên quan trước; hệ thống giữ nguyên dữ liệu hiện tại.' });
    return { ok: !errors.length, errors, name, owner, birds, affected, changed };
  }
  function migrate(data) {
    for (const t of data.tournaments) {
      const owners = [], byKey = new Map();
      // Preserve separate teams and every bird ID; sharing an owner never merges teams.
      for (const tm of t.teams) {
        tm.name = clean(tm.name);
        const ownerName = clean(tm.owner || tm.name), k = key(ownerName);
        if (!byKey.has(k)) {
          const previous = t.owners?.find(o => key(o.name) === k);
          const owner = { id: previous?.id || `owner:${t.id}:${owners.length + 1}`, name: ownerName };
          byKey.set(k, owner); owners.push(owner);
        }
        const owner = byKey.get(k);
        tm.owner = owner.name; tm.ownerId = owner.id; tm.noMeet = true;
      }
      t.owners = owners; t.maxDiff = MAX_DIFF; t.avoidOwner = true; t.modelRevision = 3;
    }
    return data;
  }
  function commit(t, draft, editingId, makeId) {
    const checked = registration(t, draft, editingId);
    if (!checked.ok) return checked;
    const old = t.teams.find(tm => tm.id === editingId);
    t.owners ||= [];
    let owner = t.owners.find(o => key(o.name) === key(checked.owner));
    if (!owner) { owner = { id: makeId(), name: checked.owner }; t.owners.push(owner); }
    const team = { id: old?.id || makeId(), name: checked.name, owner: owner.name, ownerId: owner.id, noMeet: true, color: old?.color || '', birds: checked.birds.map(b => ({ ...b, id: b.id || makeId() })) };
    if (old) t.teams[t.teams.indexOf(old)] = team; else t.teams.push(team);
    const removed = new Set(checked.affected.map(m => m.id));
    t.matches = t.matches.filter(m => !removed.has(m.id));
    return { ...checked, team };
  }
  const api = { MAX_DIFF, clean, key, weight, pairReason, registration, migrate, commit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TournamentRules = api;
})(globalThis);
