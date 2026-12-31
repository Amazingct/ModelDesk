const crypto = require('node:crypto');
const path = require('node:path');

function resolveGroup(state, id) {
  const group = state.groups.find(g => g.id === id || g.name === id);
  if (!group) throw Error('Group not found');
  return group;
}
function resolveParts(state, values) {
  if (!Array.isArray(values) || !values.length || values.some(v => typeof v !== 'string')) throw Error('Provide at least one part ID or exact name');
  return [...new Set(values.map(value => {
    const exact = state.parts.find(p => p.id === value);
    const matches = exact ? [exact] : state.parts.filter(p => p.name === value);
    if (matches.length !== 1) throw Error(matches.length ? 'Ambiguous part name; use its ID: '+value : 'Part not found: '+value);
    return matches[0].id;
  }))];
}
function groupName(state, value, except) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 120) throw Error('Group name must contain 1–120 characters');
  const name = value.trim();
  if (state.groups.some(g => g.id !== except && g.name.toLowerCase() === name.toLowerCase())) throw Error('A group with that name already exists');
  return name;
}
function describeGroups(state) {
  return state.groups.map(g => {
    const parts = state.parts.filter(p => g.partIds.includes(p.id));
    const active = parts.filter(p => !p.removed), visible = active.filter(p => p.visible);
    return {...g, count:parts.length, missingCount:g.partIds.length-parts.length, visibleCount:visible.length,
      visibility:visible.length === 0 ? 'hidden' : visible.length === active.length ? 'visible' : 'mixed'};
  });
}
function changeGroup(state, body) {
  const action = body.action;
  if (action === 'create') {
    const name = groupName(state, body.name);
    const partIds = resolveParts(state, body.parts ?? state.selectionIds);
    const group = {id:'group-'+crypto.randomUUID(), name, partIds, collapsed:true};
    state.groups.push(group);return group;
  }
  const group = resolveGroup(state, body.id);
  if (group.boardId && ['rename','add','subtract','delete'].includes(action)) throw Error('Linked board membership follows the KiCad project');
  if (action === 'rename') group.name = groupName(state, body.name, group.id);
  else if (action === 'add' || action === 'subtract') {
    const ids = resolveParts(state, body.parts ?? state.selectionIds);
    group.partIds = action === 'add' ? [...new Set([...group.partIds,...ids])] : group.partIds.filter(id => !ids.includes(id));
  } else if (action === 'collapse' || action === 'expand') group.collapsed = action === 'collapse';
  else if (action === 'delete') state.groups = state.groups.filter(g => g !== group);
  else {
    const parts = state.parts.filter(p => group.partIds.includes(p.id));
    if (!parts.length) throw Error('This group has no available parts');
    if (action === 'color') {
      const color = body.color;
      if (!Array.isArray(color) || color.length !== 3 || !color.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1)) throw Error('Color must be three numbers from 0 to 1');
      parts.forEach(p => {p.color=[...color];});
    } else if (action === 'show' || action === 'hide') parts.forEach(p => {p.visible=action==='show';});
    else if (action === 'isolate') state.parts.forEach(p => {p.visible=group.partIds.includes(p.id);});
    else if (action === 'select') {
      const ids = parts.filter(p => !p.removed).map(p => p.id);
      state.selectionIds = body.append ? [...new Set([...state.selectionIds,...ids])] : ids;
      state.selection = state.selectionIds.at(-1)||null;
    } else throw Error('Unknown group action');
  }
  return group;
}
// File-relative references keep groups valid when a project folder is moved.
// As with per-part settings, identity within a source is its imported mesh index.
function saveGroups(state, root) {
  return state.groups.filter(g => !g.boardId).map(g => ({id:g.id,name:g.name,collapsed:g.collapsed,members:g.partIds.map(id => {
    const p=state.parts.find(p=>p.id===id);
    return p ? {source:path.relative(root,p.source),index:Number(p.id.split('-').at(-1))} : null;
  }).filter(Boolean)}));
}
function restoreGroups(saved, state, root) {
  return (Array.isArray(saved)?saved:[]).filter(g=>typeof g.name==='string' && Array.isArray(g.members)).map(g=>({
    id:typeof g.id==='string'?g.id:'group-'+crypto.randomUUID(),name:g.name,collapsed:g.collapsed!==false,
    partIds:[...new Set(g.members.map(m=>state.parts.find(p=>p.source===path.resolve(root,String(m.source)) && Number(p.id.split('-').at(-1))===m.index)?.id).filter(Boolean))]
  }));
}
module.exports={changeGroup,describeGroups,saveGroups,restoreGroups};
