import { feature, geoDistance, geoGraticule, geoOrthographic, geoPath, mesh } from "./assets/geo.js";
import { createSky } from "./space.js";

const radians = Math.PI / 180;
const home = [14.5, 62.6];
const seas = [
  [{ nb: "Norskehavet", en: "Norwegian Sea" }, -1, 66],
  [{ nb: "Nordsjøen", en: "North Sea" }, 1, 57],
  [{ nb: "Østersjøen", en: "Baltic Sea" }, 19.8, 56.5],
  [{ nb: "Barentshavet", en: "Barents Sea" }, 38, 72],
];

export async function readJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

async function texture(name) {
  const image = new Image();
  image.src = `assets/${name}.jpg`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  // Read one grayscale strip at a time rather than retaining a full RGBA world.
  const pixels = new Uint8Array(image.width * image.height);
  for (let y = 0; y < image.height; y += canvas.height) {
    const height = Math.min(canvas.height, image.height - y);
    ctx.drawImage(image, 0, y, image.width, height, 0, 0, image.width, height);
    const { data } = ctx.getImageData(0, 0, image.width, height);
    for (let i = 0; i < data.length; i += 4) pixels[y * image.width + i / 4] = data[i];
  }
  return { pixels, width: image.width, height: image.height };
}

function polygons(collection) {
  return collection.features.flatMap(({ geometry, properties }) => {
    const parts = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    return parts.map(coordinates => {
      let south = 90, north = -90;
      for (const [, lat] of coordinates[0]) {
        south = Math.min(south, lat);
        north = Math.max(north, lat);
      }
      return { name: properties.name, south, north, shape: { type: "Polygon", coordinates } };
    });
  });
}

export async function createAtlas(canvas, ice) {
  const [world, water, labels, global, nordic] = await Promise.all([
    readJSON("assets/countries-50m.json"), readJSON("assets/lakes.json"),
    readJSON("assets/labels.json"), texture("relief"), texture("nordic"),
  ]);
  const countries = polygons(feature(world, world.objects.countries));
  const lakes = polygons(feature(water, water.objects.lakes));
  const borders = mesh(world, world.objects.countries, (a, b) => a !== b);
  const names = { nb: new Intl.DisplayNames("nb", { type: "region" }), en: new Intl.DisplayNames("en", { type: "region" }) };
  const grid = geoGraticule().step([10, 5])();
  const projection = geoOrthographic().precision(.35);
  const ctx = canvas.getContext("2d");
  const highlight = ice.getContext("2d");
  const relief = document.createElement("canvas");
  const paths = new Map();
  const camera = { center: home, zoom: 1 };
  let width, height, scale, ratio, lakePath, lit, sky;
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    ratio = Math.min(devicePixelRatio, 2);
    sky = null;
    for (const layer of [canvas, ice]) {
      layer.width = Math.round(width * ratio);
      layer.height = Math.round(height * ratio);
      layer.getContext("2d").scale(ratio, ratio);
    }
    projection.translate([width / 2, height / 2])
      .clipExtent([[-20, -20], [width + 20, height + 20]]);
    scale = Math.min(height * 2.84, width * 4.45);
    // At the widest setting, the whole globe fits with some space around it.
    camera.min = Math.min(width, height) * .35 / scale;
    camera.max = 10;
    move(camera.center, camera.zoom);
  }

  function move([longitude, latitude], zoom) {
    const lon = ((longitude + 180) % 360 + 360) % 360 - 180;
    const lat = clamp(latitude, -90, 90);
    camera.center = [lon, lat];
    camera.zoom = clamp(zoom, camera.min, camera.max);
    projection.rotate([-lon, -lat]).scale(camera.zoom * scale);
  }

  function pan(dx, dy) {
    const [lon, lat] = camera.center;
    const unit = 1 / (radians * projection.scale());
    move([lon - dx * unit / Math.max(.1, Math.cos(lat * radians)), lat + dy * unit], camera.zoom);
  }

  // Points off the globe, or close to its edge, make unusable zoom anchors.
  const anchors = (x, y) => Math.hypot(x - width / 2, y - height / 2) < projection.scale() * .9;
  const horizonVisible = () => projection.scale() < Math.hypot(width, height) / 2;

  function zoomAt(factor, x = width / 2, y = height / 2) {
    const target = anchors(x, y) && projection.invert([x, y]);
    move(camera.center, camera.zoom * factor);
    if (!target || !anchors(x, y)) return;
    const [lon, lat] = camera.center;
    const [afterLon, afterLat] = projection.invert([x, y]);
    move([lon + target[0] - afterLon, lat + target[1] - afterLat], camera.zoom);
  }

  function project(point) {
    if (geoDistance(camera.center, point) >= Math.PI / 2) return null;
    const [x, y] = projection(point);
    return x >= 0 && x <= width && y >= 0 && y <= height ? [x, y] : null;
  }

  // Approximate each short scanline segment in geographic space; unwrap it at 180°.
  function shade(moving) {
    const step = moving ? 3 : Math.max(1, Math.sqrt(width * height / 2400000));
    relief.width = Math.ceil(width / step);
    relief.height = Math.ceil(height / step);
    const surface = relief.getContext("2d");
    const frame = surface.createImageData(relief.width, relief.height);
    const data = frame.data;
    // The projection curves sharply at the horizon, so sample it more often.
    const span = horizonVisible() ? 4 : 12;
    let i = 0;
    for (let y = 0; y < relief.height; y++) {
      let [lon, lat] = projection.invert([0, y * step]);
      for (let x = 0; x < relief.width; x += span) {
        const [endLon, endLat] = projection.invert([(x + span) * step, y * step]);
        const dx = ((endLon - lon + 540) % 360 - 180) / span;
        const dy = (endLat - lat) / span;
        const count = Math.min(span, relief.width - x);
        for (let j = 0; j < count; j++) {
          const u = ((lon + dx * j + 540) % 360);
          const v = 90 - (lat + dy * j);
          const value = u >= 170 && u < 225 && v >= 15 && v < 42
            ? nordic.pixels[Math.floor((v - 15) * 60) * nordic.width + Math.floor((u - 170) * 60)]
            : global.pixels[Math.min(global.height - 1, Math.floor(v * global.width / 360)) * global.width + Math.floor(u * global.width / 360)];
          const light = Math.max(-23, (value - 206) * .72);
          data[i++] = 24 + light * .72;
          data[i++] = 53 + light;
          data[i++] = 78 + light * 1.17;
          data[i++] = 255;
        }
        lon = endLon;
        lat = endLat;
      }
    }
    surface.putImageData(frame, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.drawImage(relief, 0, 0, width, height);
    ctx.restore();
  }

  function draw(moving, occupied, language) {
    ctx.clearRect(0, 0, width, height);
    paths.clear();
    const extent = Math.asin(Math.min(1, Math.hypot(width, height) / (2 * projection.scale()))) / radians + 1;
    const latitude = camera.center[1];
    const visible = part => part.south <= latitude + extent && part.north >= latitude - extent;
    const path = geoPath(projection);
    for (const part of countries) {
      if (!visible(part)) continue;
      if (!paths.has(part.name)) paths.set(part.name, new Path2D());
      path.context(paths.get(part.name))(part.shape);
    }
    const land = new Path2D();
    for (const outline of paths.values()) land.addPath(outline);
    ctx.fillStyle = "#193751";
    ctx.fill(land);
    shade(moving);
    ctx.lineJoin = "round";
    ctx.lineWidth = .8;
    ctx.strokeStyle = "rgba(218,237,255,.38)";
    ctx.stroke(land);
    const lines = new Path2D();
    path.context(lines)(borders);
    ctx.strokeStyle = "rgba(255,255,255,.49)";
    ctx.stroke(lines);
    lakePath = new Path2D();
    path.context(lakePath);
    for (const part of lakes) if (visible(part)) path(part.shape);
    ctx.fillStyle = "#0b263f";
    ctx.fill(lakePath);
    const net = new Path2D();
    path.context(net)(grid);
    ctx.lineWidth = .65;
    ctx.strokeStyle = "rgba(165,208,255,.13)";
    ctx.stroke(net);
    if (horizonVisible()) drawSpace();
    drawLabels(occupied, language);
    lit = null;
    highlight.clearRect(0, 0, width, height);
  }

  function drawSpace() {
    sky ??= createSky(width, height, ratio);
    const x = width / 2, y = height / 2, radius = projection.scale();
    const globe = new Path2D();
    globe.arc(x, y, radius, 0, 2 * Math.PI);
    const space = new Path2D(globe);
    space.rect(0, 0, width, height);
    ctx.save();
    ctx.clip(space, "evenodd");
    ctx.drawImage(sky, 0, 0, width, height);

    const outer = radius + clamp(radius * .12, 16, 56);
    const air = ctx.createRadialGradient(x, y, radius, x, y, outer);
    air.addColorStop(0, "#80cfffa6");
    air.addColorStop(.12, "#529cff47");
    air.addColorStop(.42, "#3776dc18");
    air.addColorStop(1, "#3776dc00");
    ctx.fillStyle = air;
    ctx.fillRect(x - outer, y - outer, outer * 2, outer * 2);
    ctx.restore();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "#c2ecffb0";
    ctx.stroke(globe);
  }

  function drawLabels(occupied, language) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "#031026";
    ctx.shadowBlur = 4;
    const mobile = width < 650;
    for (const [key, x, y, rank] of [...labels, ...seas]) {
      const ocean = !rank;
      if (rank > 4 + Math.floor(camera.zoom) || (ocean && camera.zoom > 2)) continue;
      const point = project(key === "NO" ? [10, 63] : key === "SE" ? [15, 61.6] : [x, y]);
      if (!point) continue;
      const [px, py] = point;
      const text = ocean ? key[language] : names[language].of(key).toLocaleUpperCase(language);
      ctx.font = ocean ? `${mobile ? 14 : 18}px Brygada, serif` : `550 ${mobile ? 11 : 13}px Source, sans-serif`;
      ctx.letterSpacing = ocean ? "1px" : mobile ? "2px" : "3px";
      const half = ctx.measureText(text).width / 2;
      const box = [px - half, py - 10, px + half, py + 10];
      if (box[0] < 8 || box[2] > width - 8 || py < 24 || py > height - 24) continue;
      // Keep the farthest corner of the label inside Earth's rim.
      if (Math.hypot(Math.abs(px - width / 2) + half, Math.abs(py - height / 2) + 10) > projection.scale()) continue;
      if (occupied.some(([l, t, r, b]) => l < box[2] + 7 && r > box[0] - 7 && t < py + 16 && b > py - 16)) continue;
      occupied.push(box);
      ctx.fillStyle = ocean ? "#8db8d08a" : "#c0d6e6b8";
      ctx.fillText(text, px, py);
    }
    ctx.restore();
  }

  function hit(x, y) {
    if (ctx.isPointInPath(lakePath, x * ratio, y * ratio)) return null;
    for (const [name, path] of paths) {
      if (ctx.isPointInPath(path, x * ratio, y * ratio)) return name;
    }
    return null;
  }

  function illuminate(name) {
    if (name === lit) return;
    lit = name;
    highlight.clearRect(0, 0, width, height);
    const outline = paths.get(name);
    if (!outline) return;
    highlight.strokeStyle = "#d2f9ff";
    highlight.lineJoin = "round";
    highlight.shadowColor = "#76dfff";
    highlight.shadowBlur = 8 * ratio;
    highlight.lineWidth = 1.4;
    highlight.stroke(outline);
    highlight.shadowBlur = 3 * ratio;
    highlight.stroke(outline);
  }

  resize();
  return { camera, resize, move, pan, project, zoomAt, draw, hit, illuminate, reset: () => move(home, 1) };
}
