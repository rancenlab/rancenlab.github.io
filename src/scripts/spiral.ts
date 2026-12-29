// Paint once per theme. Only the existing star field and individual stars animate.
const root = document.documentElement;
function paintGalaxies() {
  const dark = root.dataset.theme === "dark";
  document
    .querySelectorAll<HTMLCanvasElement>("canvas.spiral")
    .forEach((canvas, index) => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      let seed = 131 + index;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const noise = () => rand() + rand() + rand() - 1.5;
      const hue = [212, 277, 36, 175][index % 4];
      const arms = 2 + (index % 3);
      ctx.clearRect(0, 0, 960, 640);
      ctx.save();
      ctx.translate(480, 320);
      ctx.rotate([-0.32, 0.26, -0.42, 0.2][index % 4]);
      ctx.scale(1, [0.46, 0.63, 0.38, 0.5][index % 4]);
      ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 440);
      for (const [stop, alpha] of [
        [0, 0.96],
        [0.09, 0.42],
        [0.35, 0.13],
        [1, 0],
      ]) {
        glow.addColorStop(
          stop,
          "hsla(" + hue + ",90%," + (dark ? 76 : 52) + "%," + alpha + ")",
        );
      }
      ctx.fillStyle = glow;
      ctx.fillRect(-440, -440, 880, 880);
      for (let i = 0; i < 13500; i++) {
        const t = rand();
        const r = t * 425;
        const angle =
          ((i % arms) * Math.PI * 2) / arms +
          Math.log(1 + 6 * t) * 2.55 +
          noise() * 0.55;
        const scatter = 12 + 42 * t;
        const x = Math.cos(angle) * r + scatter * noise(),
          y = Math.sin(angle) * r + scatter * noise();
        const size = i % 19 === 0 ? 2 + rand() * 2 : 0.45 + rand() * 1.5;
        ctx.fillStyle =
          "hsla(" +
          (hue + noise() * 46) +
          ",88%," +
          (dark ? 70 + rand() * 25 : 34 + rand() * 27) +
          "%," +
          (0.12 + rand() * 0.74) * (1 - t * t) +
          ")";
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
}
paintGalaxies();
new MutationObserver(paintGalaxies).observe(root, {
  attributes: true,
  attributeFilter: ["data-theme"],
});
