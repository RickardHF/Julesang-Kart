// A fixed seed keeps the sky reproducible when the viewport is resized.
export function createSky(width, height, ratio) {
  let seed = 1224;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const scatter = () => random() + random() + random() - 1.5;
  const size = Math.min(width, height);
  const sky = document.createElement("canvas");
  sky.width = Math.round(width * ratio);
  sky.height = Math.round(height * ratio);
  const ctx = sky.getContext("2d");
  ctx.scale(ratio, ratio);
  ctx.fillStyle = "#02050c";
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "lighter";

  function glow(x, y, radius, opacity) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, "#e5f3ff");
    light.addColorStop(.3, "#94bfff80");
    light.addColorStop(1, "#668ee000");
    ctx.globalAlpha = opacity;
    ctx.fillStyle = light;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  // Scatter clouds and fine stars along a diagonal band of the Milky Way.
  ctx.save();
  ctx.translate(width * .5, height * .46);
  ctx.rotate(-Math.atan2(height * .72, width));
  const length = Math.hypot(width, height);
  for (let i = 0; i < 280; i++) {
    const x = (random() - .5) * length;
    const y = scatter() * size * .13;
    glow(x, y, size * (.02 + random() * .11), .014);
  }
  ctx.fillStyle = "#bbd4ff";
  for (let i = 0; i < width * height / 220; i++) {
    ctx.globalAlpha = .08 + random() * .34;
    ctx.fillRect((random() - .5) * length, scatter() * size * .15, .7, .7);
  }
  ctx.restore();

  function galaxy(x, y, radius, tilt, inclination) {
    ctx.save();
    ctx.translate(x * width, y * height);
    ctx.rotate(tilt);
    ctx.scale(radius, radius * inclination);
    glow(0, 0, 1.2, .2);
    glow(0, 0, .31, .55);
    // Two spiral arms, with a wider spread of dust away from the core.
    for (let i = 0; i < 550; i++) {
      const r = random();
      const angle = r * 4.8 + (i % 2) * Math.PI + scatter() * .45;
      glow(Math.cos(angle) * r, Math.sin(angle) * r, .04 + random() * .14, .065 * (1 - r));
    }
    ctx.restore();
    glow(x * width, y * height, radius * .12, .65);
  }
  galaxy(.16, .27, size * .09, -.52, .55);
  galaxy(.81, .74, size * .055, .35, .3);

  // Keep star positions independent of the number of dust particles on resize.
  seed = 1225;
  for (let i = 0; i < width * height / 360; i++) {
    const x = random() * width, y = random() * height;
    const brightness = random() ** 4;
    const radius = .38 + brightness * .8;
    if (brightness > .8) glow(x, y, radius * 5, brightness * .32);
    ctx.globalAlpha = .35 + brightness * .65;
    ctx.fillStyle = random() < .3 ? "#aabcdc" : "#f4f8ff";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  return sky;
}
