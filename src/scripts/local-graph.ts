export {};

interface LocalNode {
  id: string;
  kind: 'post' | 'concept';
  shortTitle: string;
  title: string;
  url: string;
  domain: 'electricity' | 'iot' | 'bridge' | 'general';
  x: number;
  y: number;
  r: number;
}

interface LocalEdge {
  source: string;
  target: string;
  type: 'prerequisite' | 'reference' | 'concept' | 'sequence';
}

interface LocalPayload {
  centerId: string;
  nodes: LocalNode[];
  edges: LocalEdge[];
}

document.querySelectorAll<HTMLElement>('[data-local-graph]').forEach((container) => {
  const dataEl = container.querySelector<HTMLScriptElement>('script[type="application/json"]');
  const canvas = container.querySelector<HTMLCanvasElement>('.local-graph-canvas');
  if (!dataEl || !canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const payload: LocalPayload = JSON.parse(dataEl.textContent || '{"centerId":"","nodes":[],"edges":[]}');
  const nodes: LocalNode[] = payload.nodes.map((n) => ({
    ...n,
    x: 0,
    y: 0,
    r: n.id === payload.centerId ? 8 : n.kind === 'concept' ? 7 : 5,
  }));
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edges = payload.edges.filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target));

  let width = 260;
  let height = 220;
  let hovered: LocalNode | null = null;

  function layout() {
    const cx = width / 2;
    const cy = height / 2;
    const center = nodeMap.get(payload.centerId);
    if (center) {
      center.x = cx;
      center.y = cy;
    }
    const others = nodes.filter((n) => n.id !== payload.centerId);
    const rx = Math.min(cx - 32, 96);
    const ry = Math.min(cy - 26, 78);
    others.forEach((n, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, others.length);
      const ring = i % 2 === 0 ? 1 : 0.78;
      n.x = cx + Math.cos(angle) * rx * ring;
      n.y = cy + Math.sin(angle) * ry * ring;
    });
  }

  function resize() {
    const rect = canvas!.getBoundingClientRect();
    width = Math.max(180, rect.width);
    height = Math.max(180, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas!.width = Math.round(width * dpr);
    canvas!.height = Math.round(height * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout();
  }

  function draw() {
    ctx!.clearRect(0, 0, width, height);
    const dark = document.documentElement.dataset.theme !== 'light';
    const bgCutout = dark ? '#090c18' : '#f5f6fc';
    const colors: Record<string, { fill: string; hubFill: string; stroke: string }> = {
      electricity: dark
        ? { fill: '#7aa2f7', hubFill: 'rgba(122, 162, 247, 0.18)', stroke: '#7aa2f7' }
        : { fill: '#5b7bb8', hubFill: '#eef3fc', stroke: '#4667a8' },
      iot: dark
        ? { fill: '#e29578', hubFill: 'rgba(226, 149, 120, 0.18)', stroke: '#e29578' }
        : { fill: '#cc7f5e', hubFill: '#fdf3ee', stroke: '#b86846' },
      bridge: dark
        ? { fill: '#5cc8b5', hubFill: 'rgba(92, 200, 181, 0.2)', stroke: '#5cc8b5' }
        : { fill: '#3c9686', hubFill: '#ecf8f5', stroke: '#2c8273' },
      general: dark
        ? { fill: '#a99ee6', hubFill: 'rgba(169, 158, 230, 0.18)', stroke: '#a99ee6' }
        : { fill: '#7f74b8', hubFill: '#f3f1fb', stroke: '#695ea3' },
    };

    // Edges
    for (const e of edges) {
      const a = nodeMap.get(e.source)!;
      const b = nodeMap.get(e.target)!;
      ctx!.save();
      ctx!.beginPath();
      if (e.type === 'reference') ctx!.setLineDash([3, 3]);
      const mx = (a.x + b.x) / 2 - (b.y - a.y) * 0.07;
      const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.07;
      ctx!.moveTo(a.x, a.y);
      ctx!.quadraticCurveTo(mx, my, b.x, b.y);
      const active = hovered && (e.source === hovered.id || e.target === hovered.id);
      ctx!.strokeStyle = active
        ? (dark ? '#5cc8b5' : '#2c8273')
        : e.type === 'prerequisite'
          ? (dark ? 'rgba(122, 162, 247, 0.42)' : 'rgba(70, 103, 168, 0.32)')
          : (dark ? 'rgba(148, 168, 202, 0.22)' : 'rgba(100, 116, 148, 0.22)');
      ctx!.lineWidth = active ? 1.8 : 1;
      ctx!.stroke();
      ctx!.restore();
    }

    // Nodes (flat mineral style)
    for (const n of nodes) {
      const isCenter = n.id === payload.centerId;
      const isHover = hovered?.id === n.id;
      const tone = colors[n.domain] || colors.general;
      ctx!.save();
      if (n.kind === 'concept' || isCenter) {
        ctx!.beginPath();
        ctx!.arc(n.x, n.y, n.r + 1, 0, Math.PI * 2);
        ctx!.fillStyle = bgCutout;
        ctx!.fill();

        ctx!.beginPath();
        ctx!.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx!.fillStyle = tone.hubFill;
        ctx!.fill();
        ctx!.strokeStyle = tone.stroke;
        ctx!.lineWidth = isCenter || isHover ? 2 : 1.6;
        ctx!.stroke();

        ctx!.beginPath();
        ctx!.arc(n.x, n.y, 2.5, 0, Math.PI * 2);
        ctx!.fillStyle = tone.stroke;
        ctx!.fill();
      } else {
        ctx!.beginPath();
        ctx!.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx!.fillStyle = tone.fill;
        ctx!.fill();
        ctx!.strokeStyle = bgCutout;
        ctx!.lineWidth = 1.2;
        ctx!.stroke();
      }
      ctx!.restore();
    }

    // Labels
    ctx!.textAlign = 'center';
    ctx!.textBaseline = 'top';
    ctx!.font = '10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    for (const n of nodes) {
      const isCenter = n.id === payload.centerId;
      const isHover = hovered?.id === n.id;
      if (!isCenter && !isHover && nodes.length > 10 && n.kind !== 'concept') continue;
      const label = n.shortTitle.length > 9 ? `${n.shortTitle.slice(0, 8)}…` : n.shortTitle;
      ctx!.fillStyle = isCenter || isHover
        ? (dark ? '#f0f3ff' : '#1b2038')
        : (dark ? '#9ba7c4' : '#586280');
      ctx!.fillText(label, n.x, n.y + n.r + 4);
    }
  }

  function findNode(mx: number, my: number) {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (Math.hypot(mx - n.x, my - n.y) <= n.r + 7) return n;
    }
    return null;
  }

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = findNode(e.clientX - rect.left, e.clientY - rect.top);
    if (hit !== hovered) {
      hovered = hit;
      canvas.title = hit ? `${hit.title}（点击跳转）` : '';
      draw();
    }
  });

  canvas.addEventListener('pointerleave', () => {
    if (hovered) {
      hovered = null;
      draw();
    }
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = findNode(e.clientX - rect.left, e.clientY - rect.top);
    if (hit && hit.id !== payload.centerId) {
      window.location.href = hit.url;
    }
  });

  new MutationObserver(() => draw()).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  resize();
  draw();
  window.addEventListener('resize', () => {
    resize();
    draw();
  });
});
