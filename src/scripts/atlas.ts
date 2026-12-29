export {};
const atlas = document.querySelector<HTMLElement>(".atlas")!;
const view = atlas.querySelector<HTMLElement>(".view")!;
const world = atlas.querySelector<HTMLElement>(".world")!;
const mini = atlas.querySelector<HTMLElement>(".mini")!;
const frame = mini.querySelector("i")!;
const sheet = atlas.querySelector<HTMLDialogElement>("#sheet")!;
const mobile = matchMedia("(max-width:760px)");
const reduced = matchMedia("(prefers-reduced-motion:reduce)");
const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
let x = 600,
  y = 330,
  z = 1,
  free = false;
const active = () => !mobile.matches || free;
const scale = () =>
  Math.min(view.clientWidth / 1230, (view.clientHeight - 116) / 660, 1.45) * z;
function draw(smooth = false) {
  button("canvas-mode").textContent = mobile.matches
    ? free
      ? "纵向浏览"
      : "进入无限画布"
    : "画布";
  atlas.classList.toggle("free", free);
  if (!active()) return;
  const k = scale();
  world.style.transition =
    smooth && !reduced.matches
      ? "transform .46s cubic-bezier(.2,.8,.2,1)"
      : "none";
  world.style.transform =
    "scale(" + k + ") translate(" + -x + "px," + -y + "px)";
  button("reset").textContent = Math.round(z * 100) + "%";
  const w = view.clientWidth / k,
    h = view.clientHeight / k;
  frame.style.cssText =
    "left:" +
    (x - w / 2) / 12 +
    "%;top:" +
    (y - h / 2) / 6.6 +
    "%;width:" +
    w / 12 +
    "%;height:" +
    h / 6.6 +
    "%";
}
function zoom(f: number, dx = 0, dy = 0) {
  const old = scale();
  z = Math.min(5, Math.max(0.55, z * f));
  x += dx * (1 / old - 1 / scale());
  y += dy * (1 / old - 1 / scale());
  draw();
}
function reset() {
  x = 600;
  y = 330;
  z = 1;
  draw(true);
}
button("canvas-mode").onclick = () => {
  free = mobile.matches && !free;
  scrollTo(0, 0);
  reset();
};
button("in").onclick = () => zoom(1.25);
button("out").onclick = () => zoom(0.8);
button("reset").onclick = button("fit").onclick = reset;
mini.onclick = (e) => {
  const r = mini.getBoundingClientRect();
  x = (1200 * (e.clientX - r.left)) / r.width;
  y = (660 * (e.clientY - r.top)) / r.height;
  draw(true);
};
view.onwheel = (e) => {
  if (!active()) return;
  e.preventDefault();
  const r = view.getBoundingClientRect();
  zoom(
    Math.exp(-e.deltaY * 0.0015),
    e.clientX - r.width / 2,
    e.clientY - r.top - r.height / 2,
  );
};
atlas.onkeydown = (e) => {
  if (!active() || sheet.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const step = 70 / scale();
  switch (e.key) {
    case "ArrowLeft":
      x -= step;
      break;
    case "ArrowRight":
      x += step;
      break;
    case "ArrowUp":
      y -= step;
      break;
    case "ArrowDown":
      y += step;
      break;
    case "0":
      reset();
      return;
    case "+":
    case "=":
      zoom(1.25);
      return;
    case "-":
      zoom(0.8);
      return;
    default:
      return;
  }
  e.preventDefault();
  draw(true);
};
let vx = 0,
  vy = 0;
const points = new Map<number, PointerEvent>();
let moved = false,
  startX = 0,
  startY = 0;
view.onpointerdown = (e) => {
  if (!active() || e.button !== 0) return;
  if (!points.size) {
    moved = false;
    vx = vy = 0;
    startX = e.clientX;
    startY = e.clientY;
  }
  points.set(e.pointerId, e);
  (e.target as Element).setPointerCapture(e.pointerId);
};
view.onpointermove = (e) => {
  const old = points.get(e.pointerId);
  if (!old) return;
  const other = Array.from(points.values()).find((p) => p !== old);
  points.set(e.pointerId, e);
  if (other) {
    vx = vy = 0;
    moved = true;
    const distance = (p: PointerEvent) =>
      Math.hypot(other.clientX - p.clientX, other.clientY - p.clientY);
    zoom(
      distance(e) / Math.max(1, distance(old)),
      (e.clientX + other.clientX - view.clientWidth) / 2,
      (e.clientY + other.clientY - view.clientHeight) / 2 -
        view.getBoundingClientRect().top,
    );
  } else {
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 5) moved = true;
    const dt = Math.max(8, e.timeStamp - old.timeStamp);
    vx = (old.clientX - e.clientX) / dt;
    vy = (old.clientY - e.clientY) / dt;
    x -= (e.clientX - old.clientX) / scale();
    y -= (e.clientY - old.clientY) / scale();
    draw();
  }
};
view.onpointercancel = (e) => {
  points.delete(e.pointerId);
};
view.onpointerup = (e) => {
  const last = points.get(e.pointerId);
  if (
    last &&
    points.size === 1 &&
    moved &&
    !reduced.matches &&
    e.timeStamp - last.timeStamp < 60
  ) {
    const drift = 75 / scale() / Math.max(1, Math.hypot(vx, vy) / 2);
    x += vx * drift;
    y += vy * drift;
    draw(true);
  }
  points.delete(e.pointerId);
};
const back = button("sheet-back");
let parentView: { item: HTMLElement; offset: number } | undefined;
function displaySection(content: HTMLElement) {
  sheet.querySelectorAll("section").forEach((s) => (s.hidden = s !== content));
  sheet.scrollTop = 0;
}
back.onclick = () => {
  if (!parentView) return;
  const { item, offset } = parentView;
  displaySection(item.closest("section")!);
  back.hidden = true;
  sheet.scrollTop = offset;
  item.focus({ preventScroll: true });
  parentView = undefined;
};
let previous: number[] = [];
atlas.addEventListener("click", (e) => {
  const el = (e.target as Element).closest<HTMLElement>("[data-open]");
  if (!el || (active() && !sheet.open && moved && e.detail)) return;
  const content = document.getElementById("sheet-" + el.dataset.open);
  if (!content) return;
  if (sheet.open) {
    parentView = { item: el, offset: sheet.scrollTop };
    displaySection(content);
    back.hidden = false;
    back.focus();
    return;
  }
  displaySection(content);
  if (active()) {
    previous = [x, y, z];
    const r = el.getBoundingClientRect(),
      v = view.getBoundingClientRect();
    x += (r.left + r.width / 2 - v.width / 2) / scale();
    y += (r.top + r.height / 2 - v.top - v.height / 2) / scale();
    z = Math.max(z, 1.6);
    draw(true);
  }
  sheet.showModal();
});
sheet.onclose = () => {
  back.hidden = true;
  parentView = undefined;
  if (previous.length) {
    [x, y, z] = previous;
    previous = [];
    draw(true);
  }
};
sheet.onclick = (e) => {
  if (e.target === sheet) sheet.close();
};
addEventListener("resize", () => draw());
addEventListener("pagehide", () => {
  if (sheet.open) sheet.close();
  try {
    sessionStorage.setItem(
      "studio-view",
      JSON.stringify([...(previous.length ? previous : [x, y, z]), free]),
    );
  } catch {}
});
addEventListener("pageshow", () => {
  try {
    [x, y, z, free] = JSON.parse(
      sessionStorage.getItem("studio-view") || "null",
    ) || [600, 330, 1, false];
  } catch {}
  previous = [];
  draw();
});
draw();
