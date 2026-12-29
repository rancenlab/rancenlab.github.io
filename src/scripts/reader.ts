export {};
const get = (id: string) => document.getElementById(id)!;
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const save = (key: string, v: string) => {
  try {
    localStorage.setItem(key, v);
  } catch {}
};
const root = document.documentElement;
const prose = document.querySelector<HTMLElement>(".article .prose")!;
for (const id of ["face", "size", "leading", "measure"]) {
  const input = get(id) as HTMLInputElement;
  input.value = read("reader:" + id) || input.value;
  const update = () =>
    root.style.setProperty(
      "--" + id,
      input.value + (["size", "measure"].includes(id) ? "px" : ""),
    );
  update();
  input.oninput = () => {
    update();
    save("reader:" + id, input.value);
  };
}
get("adjust").onclick = () =>
  (get("settings") as HTMLDialogElement).showModal();
get("focus").onclick = () => {
  const on = root.classList.toggle("focused");
  get("focus").textContent = on ? "退出专注" : "专注阅读";
  get("focus").setAttribute("aria-pressed", String(on));
};
if (matchMedia("(max-width: 1050px)").matches)
  document
    .querySelectorAll<HTMLDetailsElement>(".article-sidebar details")
    .forEach((d) => (d.open = false));
const links = Array.from(
  document.querySelectorAll<HTMLAnchorElement>(".toc a"),
);
const headings = links.map((a) => get(decodeURIComponent(a.hash.slice(1))));
const experiment = get("energy-demo");
if (experiment) {
  const sections = Array.from(prose.querySelectorAll("h2"));
  const index = sections.findIndex((h) => h.textContent.includes("功率和电量"));
  if (index >= 0) prose.insertBefore(experiment, sections[index + 1] || null);
}
function revealInSidebar(link: HTMLElement | null) {
  const panel = link?.closest<HTMLElement>(".article-sidebar");
  if (
    !link ||
    !panel ||
    !panel.clientHeight ||
    getComputedStyle(panel).position !== "sticky"
  )
    return;
  const bounds = panel.getBoundingClientRect(),
    item = link.getBoundingClientRect();
  if (item.top < bounds.top || item.bottom > bounds.bottom) {
    panel.scrollTop += item.top - bounds.top - panel.clientHeight / 3;
  }
}
revealInSidebar(document.querySelector(".series-nav a.current"));
let selected = -1;
const key = "reading:" + location.pathname;
const last = Number(read(key));
const bar = document.querySelector("progress")!;
const remaining = get("remaining");
const extent = () =>
  Math.max(1, prose.offsetTop + prose.offsetHeight - innerHeight);
if (!location.hash && last > 0.04 && last < 0.99) {
  get("resume").hidden = false;
  get("resume").onclick = () => scrollTo(0, extent() * last);
}
function progress() {
  bar.value = scrollY / extent();
  remaining.textContent =
    bar.value >= 1
      ? "已读完"
      : "剩余 " +
        Math.ceil((1 - bar.value) * Number(remaining.dataset.minutes)) +
        " 分钟";
  let current = -1;
  headings.forEach((h, i) => {
    if (h?.getBoundingClientRect().top <= 155) current = i;
  });
  if (selected === current) return;
  links[selected]?.classList.remove("reading");
  links[selected]?.removeAttribute("aria-current");
  selected = current;
  if (current >= 0) {
    links[current].classList.add("reading");
    links[current].setAttribute("aria-current", "location");
    revealInSidebar(links[current]);
  }
}
progress();
addEventListener("resize", progress);
new ResizeObserver(progress).observe(prose);
addEventListener(
  "scroll",
  () => {
    progress();
    if (scrollY > 80) get("resume").hidden = true;
  },
  { passive: true },
);
addEventListener("pagehide", () => {
  if (get("resume").hidden) save(key, String(bar.value));
});
const zoom = get("zoom") as HTMLDialogElement;
prose.querySelectorAll("img").forEach((img) => {
  if (img.closest("a")) return;
  img.tabIndex = 0;
  img.setAttribute("role", "button");
  img.onclick = () => {
    const full = zoom.querySelector("img")!;
    full.src = img.currentSrc;
    full.alt = img.alt;
    zoom.querySelector("p")!.textContent = img.alt;
    zoom.showModal();
  };
  img.onkeydown = (e) => {
    if (["Enter", " "].includes(e.key)) {
      e.preventDefault();
      img.click();
    }
  };
});
zoom.onclick = () => zoom.close();
prose.querySelectorAll("pre").forEach((pre) => {
  const lines = pre.querySelectorAll(".line");
  pre.dataset.lang = pre.dataset.language || "text";
  if (lines.length > 20) {
    const b = document.createElement("button");
    b.className = "fold-code";
    b.textContent = "展开全部代码";
    pre.classList.add("folded");
    b.onclick = () =>
      (b.textContent = pre.classList.toggle("folded")
        ? "展开全部代码"
        : "收起代码");
    pre.after(b);
  }
});
prose.querySelectorAll("blockquote").forEach((q) => {
  const label = q.textContent.trim().match(/^(警告|注意|提示|总结|核心观点)/);
  if (label) q.dataset.kind = label[1];
});
