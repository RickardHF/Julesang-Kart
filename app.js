import { createAtlas, readJSON } from "./atlas.js";
import { messages } from "./languages.js";

const $ = id => document.getElementById(id);
const map = $("map");
const markers = $("markers");
const panel = $("panel");
const preview = $("preview");
const content = $("content");
const status = $("status");
const pointers = new Map();
const sheet = matchMedia("(max-width: 760px), (max-height: 570px)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const songs = [];
const preference = "julekart.language";
let atlas, groups = [], selected, pinned, active, previousFocus;
let frame, settle, gesture, glide, moving = false;
let language, ui, listed, alertText;

function setLanguage(next) {
  language = document.documentElement.lang = next;
  ui = messages[next];
  document.title = `Julesangkart – ${ui.subtitle}`;
  for (const id of ["subtitle", "hint", "credit", "instructions"]) $(id).textContent = ui[id];
  const toggle = $("language");
  toggle.lang = next === "nb" ? "en" : "nb";
  toggle.lastElementChild.textContent = ui.switchTo;
  toggle.title = ui.switchLabel;
  toggle.setAttribute("aria-label", ui.switchLabel);
  $("index").lastElementChild.textContent = ui.list;
  document.querySelector("nav").setAttribute("aria-label", ui.controls);
  for (const id of ["map", "home", "plus", "minus", "close"]) $(id).setAttribute("aria-label", ui[id]);
  $("home").title = `${ui.home} (Home)`;
  $("plus").title = `${ui.plus} (+)`;
  $("minus").title = `${ui.minus} (−)`;
  status.textContent = alertText ? alertText(ui) : ui.loading;
  status.title = alertText ? ui.dismiss : "";
  if (!atlas) return;
  const scroll = content.scrollTop;
  if (pinned) writeDetails(pinned);
  else if (listed) writeList(listed);
  content.scrollTop = scroll;
  render();
}

function bindLanguage() {
  let saved;
  try {
    saved = localStorage.getItem(preference);
  } catch (error) {
    console.warn("Language preference unavailable", error);
  }
  setLanguage(saved === "en" ? "en" : "nb");
  $("language").onclick = () => {
    setLanguage(language === "en" ? "nb" : "en");
    try {
      localStorage.setItem(preference, language);
    } catch (error) {
      console.warn("Language preference could not be saved", error);
    }
  };
}

function warning(message) {
  alertText = message;
  status.hidden = false;
  status.className = "error";
  status.textContent = message(ui);
  status.setAttribute("role", "alert");
  status.tabIndex = 0;
  status.title = ui.dismiss;
  status.onclick = () => status.hidden = true;
  status.onkeydown = event => {
    if (["Enter", " ", "Escape"].includes(event.key)) status.hidden = true;
  };
}

function validSource(url) {
  return typeof url === "string" && URL.canParse(url) && new URL(url).protocol === "https:";
}

function validLocation(song) {
  const { coordinates, place, precision, connection } = song;
  if (connection === "historie") {
    return coordinates === undefined && place === undefined && precision === undefined;
  }
  return Object.hasOwn(ui.connections, connection)
    && typeof place === "string" && place.trim()
    && ["omtrentlig", "sted"].includes(precision)
    && Array.isArray(coordinates) && coordinates.length === 2 && coordinates.every(Number.isFinite)
    && Math.abs(coordinates[0]) <= 180 && Math.abs(coordinates[1]) <= 90;
}

function parseSongs(records) {
  if (!Array.isArray(records)) return warning(text => text.invalidList);
  const invalid = [];
  const ids = new Set();
  records.forEach((song, i) => {
    const valid = ["id", "title", "note", "connection"].every(key =>
      typeof song?.[key] === "string" && song[key].trim())
      && !ids.has(song.id) && validLocation(song) && validSource(song.source)
      && (song.sourceExtra === undefined || validSource(song.sourceExtra));
    if (!valid) {
      invalid.push(i + 1);
      return;
    }
    songs.push(song);
    ids.add(song.id);
  });
  if (invalid.length) warning(text => text.invalidRows(invalid.join(", ")));
  else if (!songs.length) warning(text => text.empty);
  $("index").disabled = !songs.length;
}

const describe = song => song.coordinates ? `${song.place} · ${ui.connections[song.connection]}` : ui.unlocated;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function nearest(point) {
  let candidate, best = 23;
  for (const group of groups) {
    const d = distance(point, group);
    if (d < best) {
      candidate = group;
      best = d;
    }
  }
  return candidate;
}

function setActive(group) {
  if (active === group) return;
  active?.button.classList.remove("active");
  active = group;
  active?.button.classList.add("active");
}

function showPreview(group) {
  if (group?.items.includes(pinned)) group = null;
  preview.hidden = !group;
  setActive(group ?? groups.find(g => g.items.includes(pinned)));
  if (!group) return;
  atlas.illuminate(selected);
  const [first] = group.items;
  const extra = group.items.length - 1;
  preview.firstElementChild.textContent = first.title + (extra ? ` (+${extra})` : "");
  preview.lastElementChild.textContent = describe(first);
  const left = Math.min(group.x - preview.offsetWidth / 2, map.clientWidth - preview.offsetWidth - 10);
  const above = group.y - preview.offsetHeight - 24;
  preview.style.left = `${Math.max(10, left)}px`;
  preview.style.top = `${above > 8 ? above : group.y + 24}px`;
}

function makeMarker(group) {
  const button = document.createElement("button");
  button.className = "light";
  button.style.setProperty("--delay", `${-groups.indexOf(group) * 1.7}s`);
  button.append(document.createElement("span"));
  button.onfocus = () => { if (button.matches(":focus-visible")) showPreview(group); };
  button.onblur = () => showPreview();
  // Pointer activation uses the nearest center, even where touch targets overlap.
  button.onclick = event => { if (!event.detail) choose(group); };
  group.button = button;
  markers.append(button);
}

function layout() {
  const previous = groups;
  groups = [];
  for (const song of songs) {
    if (!song.coordinates) continue;
    const point = atlas.project(song.coordinates);
    if (!point) continue;
    const [x, y] = point;
    const nearby = groups.find(g => distance(g, { x, y }) < 18);
    if (nearby) nearby.items.push(song);
    else groups.push({ x, y, items: [song] });
  }
  const boxes = groups.map(({ x, y }) => [x - 10, y - 10, x + 10, y + 10]);
  for (const element of document.querySelectorAll(".brand, .tools, nav, footer")) {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    boxes.push([left - 5, top - 5, right + 5, bottom + 5]);
  }
  groups = groups.map(group => {
    // Keep the focused element and its event handlers tied to the live position.
    const old = previous.find(g => g.items.length === group.items.length && g.items.every((s, i) => s === group.items[i]));
    return old ? Object.assign(old, { x: group.x, y: group.y }) : group;
  });
  for (const old of previous) if (!groups.includes(old)) old.button.remove();
  for (const group of groups) {
    const { x, y, items } = group;
    const place = items[0].place;
    const area = items.every(s => s.place === place) ? place : ui.area(place);
    group.label = items.length === 1 ? place : `${area} (${items.length})`;
    if (!group.button) makeMarker(group);
    const { button } = group;
    if (button.lang !== language) {
      button.lang = language;
      button.setAttribute("aria-label", items.map(s => `${s.title}, ${describe(s)}`).join("; "));
      button.firstChild.textContent = group.label;
    }
    button.style.left = `${x}px`;
    button.style.top = `${y}px`;
    const label = button.firstChild;
    label.hidden = false;
    const w = label.offsetWidth;
    const west = items[0].coordinates[0] < 9;
    for (const toLeft of [west, !west]) {
      const left = toLeft ? x - w - 16 : x + 16;
      const right = left + w;
      const overlaps = boxes.some(([l, t, r, b]) => l < right + 3 && r > left - 3 && t < y + 11 && b > y - 11);
      label.hidden = overlaps || left < 5 || right > map.clientWidth - 5 || y < 12 || y > map.clientHeight - 12;
      if (!label.hidden) {
        boxes.push([left, y - 10, right, y + 10]);
        button.classList.toggle("west", toLeft);
        break;
      }
    }
  }
  setActive(groups.find(g => g.items.includes(pinned)));
  return boxes;
}

function render() {
  preview.hidden = true;
  atlas.draw(moving, layout(), language);
  atlas.illuminate(selected);
  $("minus").disabled = atlas.camera.zoom <= atlas.camera.min;
  $("plus").disabled = atlas.camera.zoom >= atlas.camera.max;
}

function stopGlide() {
  if (!glide) return;
  glide = null;
  moving = false;
}

function drawFrame(now) {
  frame = 0;
  if (glide) {
    // Integrate exponential friction over elapsed time, not the number of frames.
    const elapsed = Math.max(0, now - glide.time);
    const decay = Math.exp(-elapsed / 185);
    const travel = 185 * (1 - decay);
    atlas.pan(glide.vx * travel, glide.vy * travel);
    glide.vx *= decay;
    glide.vy *= decay;
    glide.time += elapsed;
    if (Math.hypot(glide.vx, glide.vy) < .02) stopGlide();
    else frame = requestAnimationFrame(drawFrame);
  }
  render();
}

function release(samples, time) {
  if (!samples || samples.length < 2 || reducedMotion.matches) return;
  const first = samples[0], last = samples.at(-1);
  if (time - last.time > 85) return;
  const duration = Math.max(16, time - first.time);
  const speed = distance(first, last) / duration;
  if (speed < .06) return;
  const factor = Math.min(1, 2 / speed) / duration;
  glide = { vx: (last.x - first.x) * factor, vy: (last.y - first.y) * factor, time: performance.now() };
  moving = true;
  clearTimeout(settle);
  if (!frame) frame = requestAnimationFrame(drawFrame);
}

function redraw() {
  moving = true;
  if (!frame) frame = requestAnimationFrame(drawFrame);
  clearTimeout(settle);
  settle = setTimeout(() => {
    moving = false;
    if (!frame) frame = requestAnimationFrame(drawFrame);
  }, 140);
}

function dismiss(restore = false) {
  pinned = selected = listed = null;
  panel.hidden = true;
  $("index").setAttribute("aria-expanded", "false");
  if (restore) (previousFocus?.isConnected ? previousFocus : map).focus({ preventScroll: true });
  previousFocus = null;
  showPreview();
  atlas.illuminate(null);
}

function openPanel() {
  if (panel.hidden) previousFocus = document.activeElement;
  pinned = selected = listed = null;
  showPreview();
  atlas.illuminate(null);
  panel.hidden = false;
  content.scrollTop = 0;
}

function showList(items = songs) {
  openPanel();
  listed = items;
  $("index").setAttribute("aria-expanded", String(items === songs));
  writeList(items);
  $("heading").focus({ preventScroll: true });
}

function writeList(items) {
  $("heading").textContent = items === songs ? ui.list : ui.nearby;
  content.replaceChildren();
  const byTitle = new Intl.Collator(language);
  for (const song of [...items].sort((a, b) => byTitle.compare(a.title, b.title))) {
    const row = document.createElement("button");
    row.className = "row";
    const info = document.createElement("small");
    info.textContent = describe(song);
    row.append(song.title, info);
    row.onclick = () => details(song);
    content.append(row);
  }
}

function details(song) {
  openPanel();
  $("index").setAttribute("aria-expanded", "false");
  pinned = song;
  writeDetails(song);
  $("heading").focus({ preventScroll: true });
  if (revealPinned()) render();
  setActive(groups.find(g => g.items.includes(song)));
}

function writeDetails(song) {
  $("heading").textContent = song.title;
  content.replaceChildren();
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = describe(song);
  content.append(meta);
  if (song.precision === "omtrentlig") {
    const precision = document.createElement("div");
    precision.className = "precision";
    precision.textContent = ui.approximate;
    content.append(precision);
  }
  const note = document.createElement("p");
  const translated = language === "en" && typeof song.noteEn === "string" && song.noteEn.trim();
  note.lang = translated ? "en" : "nb";
  note.textContent = translated || song.note;
  content.append(note);
  for (const url of [song.source, song.sourceExtra].filter(Boolean)) {
    const source = document.createElement("a");
    source.textContent = `${ui.source}: ${new URL(url).hostname.replace(/^www\./, "")} ↗`;
    source.href = url;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    content.append(source);
  }
}

function revealPinned() {
  if (!pinned.coordinates) return false;
  const point = atlas.project(pinned.coordinates);
  const rect = panel.getBoundingClientRect();
  const right = sheet.matches ? map.clientWidth : rect.left;
  const bottom = sheet.matches ? rect.top : map.clientHeight;
  if (!point || point[0] < 24 || point[0] > right - 32 || point[1] < 95 || point[1] > bottom - 32) {
    atlas.move(pinned.coordinates, atlas.camera.zoom);
    atlas.pan(sheet.matches ? 0 : -rect.width / 2, sheet.matches ? -rect.height / 2 : 0);
    return true;
  }
  return false;
}

function choose(group) {
  if (group.items.length > 1) showList(group.items);
  else details(group.items[0]);
}

function pointOf(event) {
  return { x: event.clientX, y: event.clientY };
}

function measure() {
  const [a, b] = pointers.values();
  return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: distance(a, b) } : a;
}

function navigate(action) {
  dismiss();
  action();
  redraw();
}

function bind() {
  for (const type of ["pointerdown", "wheel", "keydown", "resize"]) {
    window.addEventListener(type, stopGlide, { capture: true, passive: true });
  }
  window.addEventListener("blur", stopGlide);
  document.addEventListener("visibilitychange", stopGlide);
  reducedMotion.addEventListener("change", stopGlide);
  $("close").onclick = () => dismiss(true);
  $("index").onclick = () => $("index").ariaExpanded === "true" ? dismiss(true) : showList();
  $("home").onclick = () => navigate(atlas.reset);
  $("plus").onclick = () => navigate(() => atlas.zoomAt(1.4));
  $("minus").onclick = () => navigate(() => atlas.zoomAt(1 / 1.4));
  const resize = () => {
    if (!map.clientWidth || !map.clientHeight) return;
    atlas.resize();
    if (pinned) revealPinned();
    // Resizing clears the canvas. Repaint even in background tabs with paused frames.
    render();
  };
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") return dismiss(true);
    if (panel.contains(event.target)) return;
    const actions = {
      ArrowLeft: () => atlas.pan(90, 0), ArrowRight: () => atlas.pan(-90, 0),
      ArrowUp: () => atlas.pan(0, 90), ArrowDown: () => atlas.pan(0, -90),
      "+": () => atlas.zoomAt(1.4), "=": () => atlas.zoomAt(1.4),
      "-": () => atlas.zoomAt(1 / 1.4), Home: atlas.reset,
    };
    if (Object.hasOwn(actions, event.key)) {
      event.preventDefault();
      navigate(actions[event.key]);
    }
  });
  map.addEventListener("wheel", event => {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode ? 16 : 1);
    navigate(() => atlas.zoomAt(Math.exp(-Math.sign(delta) * Math.min(.45, Math.abs(delta) * .0025)), event.clientX, event.clientY));
  }, { passive: false });
  // Pointerup already handles the tap. Don't click a control moved under it by the sheet.
  map.addEventListener("touchend", event => event.preventDefault(), { passive: false });
  map.onpointerdown = event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    map.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, pointOf(event));
    const point = measure();
    gesture = { ...point, dragged: pointers.size > 1 };
    if (pointers.size === 1) gesture.samples = [{ ...point, time: event.timeStamp }];
  };
  map.onpointermove = event => {
    const point = pointOf(event);
    if (!pointers.size) {
      if (event.pointerType === "touch" || frame) return;
      const group = nearest(point);
      showPreview(group);
      if (!group) atlas.illuminate(selected || atlas.hit(point.x, point.y));
      return;
    }
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, point);
    const current = measure();
    if (!gesture.dragged && distance(current, gesture) < 4) return;
    map.classList.add("dragging");
    navigate(() => {
      if (gesture.span && current.span) atlas.zoomAt(current.span / gesture.span, current.x, current.y);
      atlas.pan(current.x - gesture.x, current.y - gesture.y);
    });
    const { samples } = gesture;
    if (samples) {
      samples.push({ ...current, time: event.timeStamp });
      while (samples.length > 2 && samples[0].time < event.timeStamp - 90) samples.shift();
    }
    gesture = { ...current, samples, dragged: true };
  };
  map.onpointerleave = () => {
    showPreview();
    atlas.illuminate(selected);
  };
  map.onpointerup = map.onpointercancel = map.onlostpointercapture = event => {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size) {
      gesture = { ...measure(), dragged: true };
      return;
    }
    map.classList.remove("dragging");
    if (event.type !== "pointerup") return;
    if (gesture.dragged) return release(gesture.samples, event.timeStamp);
    const point = pointOf(event);
    const group = nearest(point);
    if (group) return choose(group);
    const country = atlas.hit(point.x, point.y);
    const pick = panel.hidden && country !== selected;
    dismiss();
    if (pick) atlas.illuminate(selected = country);
  };
}

async function start() {
  bindLanguage();
  const data = await Promise.allSettled([createAtlas($("earth"), $("ice")), readJSON("songs.json"), document.fonts.ready]);
  if (data[0].status === "rejected") throw data[0].reason;
  atlas = data[0].value;
  status.hidden = true;
  if (data[1].status === "rejected") {
    console.error(data[1].reason);
    warning(text => text.songError);
  } else parseSongs(data[1].value);
  render();
  bind();
}

start().catch(error => {
  console.error(error);
  warning(text => text.mapError);
});
