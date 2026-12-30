export {};

interface GraphNode {
  id: string;
  kind: 'post' | 'concept';
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  url: string;
  domain: 'electricity' | 'iot' | 'bridge' | 'general';
  series?: string | null;
  seriesTitle?: string | null;
  order?: number | null;
  tags?: string[];
  concepts?: string[];
  postCount?: number;
  readingTime?: number;
  degree: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

interface GraphEdge {
  source: string;
  target: string;
  type: 'prerequisite' | 'reference' | 'concept' | 'sequence';
  label: string;
}

interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: {
    posts: number;
    concepts: number;
    bridges: number;
    edges: number;
    prerequisites: number;
    references: number;
  };
}

const root = document.querySelector<HTMLElement>('[data-kg-root]');
if (root) {
  const dataEl = document.getElementById('kg-data');
  const payload: GraphPayload = JSON.parse(dataEl?.textContent || '{"nodes":[],"edges":[],"stats":{}}');
  const canvas = root.querySelector<HTMLCanvasElement>('.kg-canvas')!;
  const canvasWrap = root.querySelector<HTMLElement>('.kg-canvas-wrap')!;
  const ctx = canvas.getContext('2d')!;
  const tooltip = root.querySelector<HTMLElement>('.kg-tooltip')!;
  const inspector = root.querySelector<HTMLElement>('.kg-inspector')!;
  const inspectorTitle = root.querySelector<HTMLElement>('[data-kg-title]')!;
  const inspectorDesc = root.querySelector<HTMLElement>('[data-kg-desc]')!;
  const inspectorBadge = root.querySelector<HTMLElement>('[data-kg-badge]')!;
  const inspectorMeta = root.querySelector<HTMLElement>('[data-kg-meta]')!;
  const inspectorOpen = root.querySelector<HTMLAnchorElement>('[data-kg-open]')!;
  const inspectorPathBtn = root.querySelector<HTMLButtonElement>('[data-kg-path]')!;
  const inspectorRels = root.querySelector<HTMLElement>('[data-kg-rels]')!;
  const scaleOutput = root.querySelector<HTMLOutputElement>('[data-graph-scale]')!;
  const searchInput = root.querySelector<HTMLInputElement>('[data-kg-search]')!;
  const searchClear = root.querySelector<HTMLButtonElement>('[data-kg-clear]')!;
  const seqToggle = root.querySelector<HTMLInputElement>('[data-kg-seq]')!;
  const filterBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-kg-filter]'));

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // Deterministic PRNG for stable initial placement
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const nodes: GraphNode[] = payload.nodes.map((n) => {
    const isConcept = n.kind === 'concept';
    const radius = isConcept
      ? Math.min(18, 10 + Math.sqrt(n.postCount || 1) * 2.2)
      : Math.min(9.5, 4.8 + Math.sqrt(n.degree || 1) * 1.15);

    let cx = 0;
    if (n.domain === 'electricity') cx = -230;
    else if (n.domain === 'iot') cx = 230;
    else if (n.domain === 'bridge') cx = 0;

    const angle = rand() * Math.PI * 2;
    const spread = isConcept ? 120 : 185;
    return {
      ...n,
      radius,
      x: cx + Math.cos(angle) * (40 + rand() * spread),
      y: Math.sin(angle) * (35 + rand() * spread * 0.85),
      vx: 0,
      vy: 0,
    };
  });

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edges: GraphEdge[] = payload.edges.filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target));

  // Adjacency map (semantic edges)
  const neighbors = new Map<string, Set<string>>();
  for (const n of nodes) neighbors.set(n.id, new Set());
  for (const e of edges) {
    if (e.type === 'sequence') continue;
    neighbors.get(e.source)?.add(e.target);
    neighbors.get(e.target)?.add(e.source);
  }

  // Force simulation
  let alpha = 1.0;
  let draggedNode: GraphNode | null = null;

  function stepPhysics(iterations = 1) {
    const semanticEdges = edges.filter((e) => e.type !== 'sequence');
    for (let it = 0; it < iterations; it++) {
      // Repulsion between all nodes
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let distSq = dx * dx + dy * dy;
          if (distSq < 1) {
            dx = (rand() - 0.5) * 2;
            dy = (rand() - 0.5) * 2;
            distSq = dx * dx + dy * dy;
          }
          const dist = Math.sqrt(distSq);
          const bothConcepts = a.kind === 'concept' && b.kind === 'concept';
          const repulse = bothConcepts
            ? 5600
            : ((a.kind === 'concept' ? 3200 : 1350) + (b.kind === 'concept' ? 3200 : 1350)) * 0.5;
          const force = (repulse / distSq) * alpha;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          if (a !== draggedNode) { a.vx -= fx; a.vy -= fy; }
          if (b !== draggedNode) { b.vx += fx; b.vy += fy; }

          // Soft collision separation
          const minDist = a.radius + b.radius + (bothConcepts ? 86 : a.kind === 'concept' || b.kind === 'concept' ? 34 : 16);
          if (dist < minDist) {
            const push = ((minDist - dist) / dist) * 0.35;
            if (a !== draggedNode) { a.x -= dx * push; a.y -= dy * push; }
            if (b !== draggedNode) { b.x += dx * push; b.y += dy * push; }
          }
        }
      }

      // Spring forces along edges
      for (const e of semanticEdges) {
        const a = nodeMap.get(e.source)!;
        const b = nodeMap.get(e.target)!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const targetDist = e.type === 'concept' ? 92 : e.type === 'prerequisite' ? 88 : 120;
        const strength = e.type === 'concept' ? 0.048 : e.type === 'prerequisite' ? 0.036 : 0.022;
        const pull = (dist - targetDist) * strength * alpha;
        const fx = (dx / dist) * pull;
        const fy = (dy / dist) * pull;
        if (a !== draggedNode) { a.vx += fx; a.vy += fy; }
        if (b !== draggedNode) { b.vx -= fx; b.vy -= fy; }
      }

      // Domain cluster gravity + centering
      for (const n of nodes) {
        if (n === draggedNode) continue;
        const gx = n.domain === 'electricity' ? -210 : n.domain === 'iot' ? 210 : 0;
        const gStrength = n.domain === 'bridge' ? 0.035 : 0.018;
        n.vx += (gx - n.x) * gStrength * alpha;
        n.vy += (0 - n.y) * 0.016 * alpha;

        n.vx *= 0.84;
        n.vy *= 0.84;
        n.x += n.vx;
        n.y += n.vy;
      }

      alpha = Math.max(0.008, alpha * 0.985);
    }
  }

  // Pre-warm layout synchronously so first paint is crisp and settled
  stepPhysics(150);
  alpha = 0.08;

  // Camera state
  let camX = 0;
  let camY = 0;
  let camScale = 1;
  let width = 800;
  let height = 600;

  function fitToView(animate = false) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    const spanX = Math.max(200, maxX - minX + 140);
    const spanY = Math.max(200, maxY - minY + 140);
    const targetScale = Math.min(1.15, Math.max(0.45, Math.min(width / spanX, height / spanY) * 0.88));
    const targetX = (minX + maxX) / 2;
    const targetY = (minY + maxY) / 2;
    if (!animate || reducedMotion.matches) {
      camX = targetX;
      camY = targetY;
      camScale = targetScale;
      updateScaleLabel();
    } else {
      animateCamera(targetX, targetY, targetScale);
    }
  }

  let camAnimFrame = 0;
  function animateCamera(tx: number, ty: number, ts: number) {
    cancelAnimationFrame(camAnimFrame);
    const sx = camX, sy = camY, ss = camScale;
    const start = performance.now();
    const dur = 360;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const ease = 1 - Math.pow(1 - t, 3);
      camX = sx + (tx - sx) * ease;
      camY = sy + (ty - sy) * ease;
      camScale = ss + (ts - ss) * ease;
      updateScaleLabel();
      draw();
      if (t < 1) camAnimFrame = requestAnimationFrame(tick);
    };
    camAnimFrame = requestAnimationFrame(tick);
  }

  function updateScaleLabel() {
    scaleOutput.textContent = `${Math.round(camScale * 100)}%`;
  }

  function resize() {
    const rect = canvasWrap.getBoundingClientRect();
    width = Math.max(300, rect.width);
    height = Math.max(300, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function worldToScreen(wx: number, wy: number) {
    return {
      x: (wx - camX) * camScale + width / 2,
      y: (wy - camY) * camScale + height / 2,
    };
  }

  function screenToWorld(sx: number, sy: number) {
    return {
      x: (sx - width / 2) / camScale + camX,
      y: (sy - height / 2) / camScale + camY,
    };
  }

  // Interaction state
  let activeFilter = 'all';
  let searchQuery = '';
  let showSequence = false;
  let hoveredNode: GraphNode | null = null;
  let selectedNode: GraphNode | null = null;
  let learningPathNodes: Set<string> | null = null;

  function computePrerequisiteChain(startId: string) {
    const chain = new Set<string>([startId]);
    const queue = [startId];
    while (queue.length) {
      const curr = queue.shift()!;
      for (const e of edges) {
        if (e.type === 'prerequisite' && e.target === curr && !chain.has(e.source)) {
          chain.add(e.source);
          queue.push(e.source);
        }
      }
    }
    return chain;
  }

  function matchesFilter(n: GraphNode) {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'concepts') return n.kind === 'concept';
    if (activeFilter === 'bridge') return n.domain === 'bridge';
    return n.domain === activeFilter || n.domain === 'bridge';
  }

  function matchesSearch(n: GraphNode) {
    if (!searchQuery) return true;
    const words = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = `${n.title} ${n.description} ${(n.tags || []).join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }

  function getPalette() {
    const dark = document.documentElement.dataset.theme !== 'light';
    return {
      dark,
      bgCutout: dark ? '#070912' : '#f6f7fb',
      domains: {
        electricity: dark
          ? { fill: '#7aa2f7', hubFill: 'rgba(122, 162, 247, 0.16)', stroke: '#7aa2f7', ring: 'rgba(122, 162, 247, 0.35)', border: 'rgba(122, 162, 247, 0.32)' }
          : { fill: '#5b7bb8', hubFill: '#eef3fc', stroke: '#4667a8', ring: 'rgba(70, 103, 168, 0.24)', border: 'rgba(70, 103, 168, 0.26)' },
        iot: dark
          ? { fill: '#e29578', hubFill: 'rgba(226, 149, 120, 0.16)', stroke: '#e29578', ring: 'rgba(226, 149, 120, 0.35)', border: 'rgba(226, 149, 120, 0.32)' }
          : { fill: '#cc7f5e', hubFill: '#fdf3ee', stroke: '#b86846', ring: 'rgba(184, 104, 70, 0.24)', border: 'rgba(184, 104, 70, 0.26)' },
        bridge: dark
          ? { fill: '#5cc8b5', hubFill: 'rgba(92, 200, 181, 0.18)', stroke: '#5cc8b5', ring: 'rgba(92, 200, 181, 0.42)', border: 'rgba(92, 200, 181, 0.38)' }
          : { fill: '#3c9686', hubFill: '#ecf8f5', stroke: '#2c8273', ring: 'rgba(44, 130, 115, 0.28)', border: 'rgba(44, 130, 115, 0.30)' },
        general: dark
          ? { fill: '#a99ee6', hubFill: 'rgba(169, 158, 230, 0.16)', stroke: '#a99ee6', ring: 'rgba(169, 158, 230, 0.35)', border: 'rgba(169, 158, 230, 0.32)' }
          : { fill: '#7f74b8', hubFill: '#f3f1fb', stroke: '#695ea3', ring: 'rgba(105, 94, 163, 0.24)', border: 'rgba(105, 94, 163, 0.26)' },
      },
      edgeConcept: dark ? 'rgba(148, 168, 202, 0.13)' : 'rgba(100, 116, 148, 0.15)',
      edgePrereq: dark ? 'rgba(122, 162, 247, 0.30)' : 'rgba(70, 103, 168, 0.26)',
      edgeRef: dark ? 'rgba(226, 149, 120, 0.19)' : 'rgba(184, 104, 70, 0.20)',
      edgeSeq: dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(100, 116, 139, 0.14)',
      edgeHighlight: dark ? 'rgba(92, 200, 181, 0.88)' : 'rgba(44, 130, 115, 0.85)',
      edgePrereqHighlight: dark ? 'rgba(122, 162, 247, 0.92)' : 'rgba(70, 103, 168, 0.88)',
      label: dark ? '#e6ecf8' : '#252c42',
      labelMuted: dark ? '#8e9bb8' : '#5e6880',
      labelBg: dark ? 'rgba(10, 13, 24, 0.84)' : 'rgba(255, 255, 255, 0.92)',
      labelBorder: dark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(37, 44, 66, 0.10)',
    };
  }

  function curveControl(x1: number, y1: number, x2: number, y2: number, bend = 0.08) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    return { cx: mx - dy * bend, cy: my + dx * bend };
  }

  function drawArrow(cx: number, cy: number, x2: number, y2: number, targetRadius: number, color: string) {
    const angle = Math.atan2(y2 - cy, x2 - cx);
    const tipX = x2 - Math.cos(angle) * (targetRadius + 4);
    const tipY = y2 - Math.sin(angle) * (targetRadius + 4);
    const size = 5.5;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - size * Math.cos(angle - Math.PI / 6), tipY - size * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(tipX - size * Math.cos(angle + Math.PI / 6), tipY - size * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    const palette = getPalette();
    const focusNode = hoveredNode || selectedNode;
    const focusNeighbors = focusNode ? neighbors.get(focusNode.id) : null;
    const hasSearch = searchQuery.length > 0;

    // 1. Draw subtle curved edges
    for (const e of edges) {
      if (e.type === 'sequence' && !showSequence) continue;
      const a = nodeMap.get(e.source)!;
      const b = nodeMap.get(e.target)!;
      const pa = worldToScreen(a.x, a.y);
      const pb = worldToScreen(b.x, b.y);

      const inFilter = matchesFilter(a) && matchesFilter(b);
      if (!inFilter) continue;

      let highlighted = false;
      let dimmed = false;

      if (learningPathNodes) {
        highlighted = e.type === 'prerequisite' && learningPathNodes.has(e.source) && learningPathNodes.has(e.target);
        dimmed = !highlighted;
      } else if (focusNode) {
        highlighted = e.source === focusNode.id || e.target === focusNode.id;
        dimmed = !highlighted;
      } else if (hasSearch) {
        highlighted = matchesSearch(a) && matchesSearch(b);
        dimmed = !highlighted;
      }

      const bend = e.type === 'reference' ? 0.11 : e.type === 'prerequisite' ? 0.06 : 0.04;
      const ctrl = curveControl(pa.x, pa.y, pb.x, pb.y, bend);

      ctx.save();
      ctx.beginPath();
      if (e.type === 'reference') ctx.setLineDash([4, 4]);
      ctx.moveTo(pa.x, pa.y);
      ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, pb.x, pb.y);

      if (highlighted) {
        ctx.strokeStyle = e.type === 'prerequisite' ? palette.edgePrereqHighlight : palette.edgeHighlight;
        ctx.lineWidth = e.type === 'prerequisite' ? 2.1 : 1.5;
      } else {
        ctx.globalAlpha = dimmed ? 0.11 : 1;
        ctx.strokeStyle = e.type === 'prerequisite'
          ? palette.edgePrereq
          : e.type === 'reference'
            ? palette.edgeRef
            : e.type === 'sequence'
              ? palette.edgeSeq
              : palette.edgeConcept;
        ctx.lineWidth = e.type === 'prerequisite' ? 1.1 : 0.85;
      }
      ctx.stroke();

      if (e.type === 'prerequisite' && (highlighted || (!dimmed && camScale >= 0.85))) {
        drawArrow(
          ctrl.cx,
          ctrl.cy,
          pb.x,
          pb.y,
          b.radius * Math.min(1.35, Math.max(0.75, camScale)),
          highlighted ? palette.edgePrereqHighlight : palette.edgePrereq,
        );
      }
      ctx.restore();
    }

    // 2. Draw crisp flat-mineral nodes (no glossy 3D gradients)
    for (const n of nodes) {
      const p = worldToScreen(n.x, n.y);
      if (p.x < -60 || p.x > width + 60 || p.y < -60 || p.y > height + 60) continue;

      const inFilter = matchesFilter(n);
      const isMatch = matchesSearch(n);
      let alphaNode = inFilter ? 1 : 0.08;

      if (inFilter) {
        if (learningPathNodes) {
          alphaNode = learningPathNodes.has(n.id) ? 1 : 0.14;
        } else if (focusNode) {
          const isSelf = n.id === focusNode.id;
          const isAdj = focusNeighbors?.has(n.id);
          alphaNode = isSelf || isAdj ? 1 : 0.15;
        } else if (hasSearch) {
          alphaNode = isMatch ? 1 : 0.14;
        }
      }

      const tone = palette.domains[n.domain] || palette.domains.general;
      const r = Math.max(3.2, n.radius * Math.min(1.3, Math.max(0.75, camScale)));
      const isSelected = selectedNode?.id === n.id;
      const isHovered = hoveredNode?.id === n.id;
      const inPath = Boolean(learningPathNodes?.has(n.id));

      ctx.save();
      ctx.globalAlpha = alphaNode;

      if (n.kind === 'concept') {
        // Subtle outer halo ring for bridge concepts or active state
        if (n.domain === 'bridge' || isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
          ctx.strokeStyle = isSelected ? tone.stroke : tone.ring;
          ctx.lineWidth = isSelected ? 1.6 : 1.1;
          if (n.domain === 'bridge' && !isSelected) ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Clean background cutout so edges terminate crisply at the ring
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 1.5, 0, Math.PI * 2);
        ctx.fillStyle = palette.bgCutout;
        ctx.fill();

        // Soft tinted hub disc + crisp mineral stroke
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = tone.hubFill;
        ctx.fill();
        ctx.strokeStyle = tone.stroke;
        ctx.lineWidth = isSelected || isHovered ? 2.2 : 1.75;
        ctx.stroke();

        // Crisp center anchor dot
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(3, r * 0.3), 0, Math.PI * 2);
        ctx.fillStyle = tone.stroke;
        ctx.fill();
      } else {
        // Focus ring for selected/hovered/path post
        if (isSelected || isHovered || inPath) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 4.5, 0, Math.PI * 2);
          ctx.fillStyle = tone.ring;
          ctx.fill();
        }

        // Crisp flat dot with clean background cutout border
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = tone.fill;
        ctx.fill();
        ctx.strokeStyle = palette.bgCutout;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      ctx.restore();
    }

    // 3. Draw pill labels (on top of nodes)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const n of nodes) {
      const p = worldToScreen(n.x, n.y);
      if (p.x < -80 || p.x > width + 80 || p.y < -40 || p.y > height + 40) continue;
      if (!matchesFilter(n)) continue;

      const isSelf = focusNode?.id === n.id;
      const isAdj = Boolean(focusNeighbors?.has(n.id));
      const inPath = Boolean(learningPathNodes?.has(n.id));
      const isSearchHit = hasSearch && matchesSearch(n);

      const showLabel =
        n.kind === 'concept' ||
        isSelf ||
        isAdj ||
        inPath ||
        isSearchHit ||
        camScale >= 1.28;

      if (!showLabel) continue;
      if (learningPathNodes && !inPath) continue;
      if (focusNode && !isSelf && !isAdj && n.kind !== 'concept') continue;

      const tone = palette.domains[n.domain] || palette.domains.general;
      const r = Math.max(3.2, n.radius * Math.min(1.35, Math.max(0.75, camScale)));
      const label = n.shortTitle.length > 16 ? `${n.shortTitle.slice(0, 15)}…` : n.shortTitle;
      const fontSize = n.kind === 'concept' ? 11.5 : 10.5;
      ctx.font = `${n.kind === 'concept' || isSelf ? '600 ' : ''}${fontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;

      const textWidth = ctx.measureText(label).width;
      const ly = p.y + r + (n.kind === 'concept' ? 8 : 5);

      ctx.save();
      ctx.globalAlpha = focusNode && !isSelf && !isAdj ? 0.3 : 0.96;
      ctx.fillStyle = palette.labelBg;
      const padX = n.kind === 'concept' ? 7 : 5;
      const padY = 2.5;
      ctx.beginPath();
      ctx.roundRect(p.x - textWidth / 2 - padX, ly - padY, textWidth + padX * 2, fontSize + padY * 2 + 1, 6);
      ctx.fill();
      ctx.strokeStyle = n.kind === 'concept' || isSelf ? tone.border : palette.labelBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = isSelf || n.kind === 'concept' ? palette.label : palette.labelMuted;
      ctx.fillText(label, p.x, ly);
      ctx.restore();
    }
  }

  function findNodeAt(sx: number, sy: number): GraphNode | null {
    const w = screenToWorld(sx, sy);
    let best: GraphNode | null = null;
    let bestDist = Infinity;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (!matchesFilter(n)) continue;
      const hitRadius = Math.max(12, n.radius + 6) / Math.min(1.2, Math.max(0.7, camScale));
      const d = Math.hypot(w.x - n.x, w.y - n.y);
      if (d <= hitRadius && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  }

  const domainLabels: Record<string, string> = {
    electricity: '电力交易',
    iot: '物联网',
    bridge: '跨界桥梁概念',
    general: '综合手记',
  };

  function openInspector(node: GraphNode) {
    selectedNode = node;
    learningPathNodes = null;
    inspectorPathBtn.classList.remove('active');

    inspectorBadge.textContent = node.kind === 'concept'
      ? `核心概念 · ${domainLabels[node.domain]}`
      : `${domainLabels[node.domain]}${node.seriesTitle ? ` · ${node.seriesTitle.split('：')[0]}` : ''}`;
    inspectorTitle.textContent = node.title;
    inspectorDesc.textContent = node.description;
    inspectorMeta.textContent = node.kind === 'concept'
      ? `关联 ${node.postCount} 篇文章`
      : `约 ${node.readingTime} 分钟阅读 · ${node.degree} 条图谱连接`;
    inspectorOpen.href = node.url;
    inspectorOpen.textContent = node.kind === 'concept' ? '进入概念页 ↗' : '阅读全文 ↗';

    const prereqNodes: GraphNode[] = [];
    const nextNodes: GraphNode[] = [];
    const conceptNodes: GraphNode[] = [];
    const refNodes: GraphNode[] = [];
    const seen = new Set<string>();

    for (const e of edges) {
      if (e.type === 'sequence') continue;
      if (e.type === 'prerequisite' && e.target === node.id) {
        const other = nodeMap.get(e.source);
        if (other && !seen.has(other.id)) { prereqNodes.push(other); seen.add(other.id); }
      } else if (e.type === 'prerequisite' && e.source === node.id) {
        const other = nodeMap.get(e.target);
        if (other && !seen.has(other.id)) { nextNodes.push(other); seen.add(other.id); }
      } else if (e.type === 'concept' && (e.source === node.id || e.target === node.id)) {
        const other = nodeMap.get(e.source === node.id ? e.target : e.source);
        if (other && !seen.has(other.id)) { conceptNodes.push(other); seen.add(other.id); }
      } else if (e.type === 'reference' && (e.source === node.id || e.target === node.id)) {
        const other = nodeMap.get(e.source === node.id ? e.target : e.source);
        if (other && !seen.has(other.id)) { refNodes.push(other); seen.add(other.id); }
      }
    }

    inspectorPathBtn.hidden = node.kind !== 'post' || prereqNodes.length === 0;

    inspectorRels.innerHTML = '';
    const groups = [
      { title: '前置知识（建议先读）', list: prereqNodes },
      { title: '后续延伸', list: nextNodes },
      { title: node.kind === 'concept' ? '包含文章' : '所属核心概念', list: conceptNodes },
      { title: '相关引用与跨界关联', list: refNodes },
    ];

    for (const group of groups) {
      if (!group.list.length) continue;
      const section = document.createElement('div');
      section.className = 'kg-rel-group';
      const heading = document.createElement('h3');
      heading.textContent = `${group.title} (${group.list.length})`;
      const list = document.createElement('div');
      list.className = 'kg-rel-list';
      for (const item of group.list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'kg-rel-item';
        const span = document.createElement('span');
        span.textContent = item.shortTitle;
        const small = document.createElement('small');
        small.textContent = item.kind === 'concept' ? '概念' : domainLabels[item.domain];
        btn.append(span, small);
        btn.addEventListener('click', () => {
          openInspector(item);
          animateCamera(item.x, item.y, Math.max(camScale, 1.15));
        });
        list.append(btn);
      }
      section.append(heading, list);
      inspectorRels.append(section);
    }

    inspector.hidden = false;
    draw();
  }

  function closeInspector() {
    selectedNode = null;
    learningPathNodes = null;
    inspector.hidden = true;
    draw();
  }

  // Pointer & Pan/Zoom events
  let isPanning = false;
  let pointerMoved = false;
  let lastX = 0;
  let lastY = 0;

  canvasWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const rect = canvasWrap.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const hit = findNodeAt(sx, sy);
    pointerMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
    if (hit) {
      draggedNode = hit;
      alpha = Math.max(alpha, 0.25);
    } else {
      isPanning = true;
      canvasWrap.classList.add('dragging');
    }
    canvasWrap.setPointerCapture(e.pointerId);
  });

  canvasWrap.addEventListener('pointermove', (e) => {
    const rect = canvasWrap.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (draggedNode) {
      if (Math.hypot(e.clientX - lastX, e.clientY - lastY) > 3) pointerMoved = true;
      const w = screenToWorld(sx, sy);
      draggedNode.x = w.x;
      draggedNode.y = w.y;
      draggedNode.vx = 0;
      draggedNode.vy = 0;
      alpha = Math.max(alpha, 0.12);
      draw();
      return;
    }

    if (isPanning) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.hypot(dx, dy) > 2) pointerMoved = true;
      camX -= dx / camScale;
      camY -= dy / camScale;
      lastX = e.clientX;
      lastY = e.clientY;
      draw();
      return;
    }

    const hit = findNodeAt(sx, sy);
    if (hit !== hoveredNode) {
      hoveredNode = hit;
      canvasWrap.classList.toggle('hovering', Boolean(hit));
      draw();
    }
    if (hit) {
      tooltip.hidden = false;
      tooltip.style.left = `${Math.min(width - 270, sx + 8)}px`;
      tooltip.style.top = `${Math.max(40, Math.min(height - 40, sy))}px`;
      tooltip.innerHTML = `<small>${hit.kind === 'concept' ? '核心概念' : domainLabels[hit.domain]}</small><strong>${hit.title}</strong>`;
    } else {
      tooltip.hidden = true;
    }
  });

  canvasWrap.addEventListener('pointerup', (e) => {
    const rect = canvasWrap.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const wasDraggingNode = draggedNode;
    draggedNode = null;
    isPanning = false;
    canvasWrap.classList.remove('dragging');

    if (!pointerMoved) {
      const hit = wasDraggingNode || findNodeAt(sx, sy);
      if (hit) {
        openInspector(hit);
      } else {
        closeInspector();
      }
    }
  });

  canvasWrap.addEventListener('dblclick', (e) => {
    const rect = canvasWrap.getBoundingClientRect();
    const hit = findNodeAt(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) window.location.href = hit.url;
  });

  canvasWrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = canvasWrap.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = screenToWorld(sx, sy);
    const factor = Math.exp(-e.deltaY * 0.0014);
    camScale = Math.min(3.5, Math.max(0.35, camScale * factor));
    const after = screenToWorld(sx, sy);
    camX += before.x - after.x;
    camY += before.y - after.y;
    updateScaleLabel();
    draw();
  }, { passive: false });

  // Buttons & Filters
  root.querySelector('[data-kg-close]')?.addEventListener('click', closeInspector);

  inspectorPathBtn.addEventListener('click', () => {
    if (!selectedNode) return;
    if (learningPathNodes) {
      learningPathNodes = null;
      inspectorPathBtn.classList.remove('active');
    } else {
      learningPathNodes = computePrerequisiteChain(selectedNode.id);
      inspectorPathBtn.classList.add('active');
    }
    draw();
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.kgFilter || 'all';
      filterBtns.forEach((b) => b.classList.toggle('active', b === btn));
      draw();
    });
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    searchClear.hidden = !searchQuery;
    draw();
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && searchQuery) {
      const hit = nodes.find((n) => matchesFilter(n) && matchesSearch(n));
      if (hit) {
        openInspector(hit);
        animateCamera(hit.x, hit.y, Math.max(camScale, 1.25));
      }
    }
  });

  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    searchClear.hidden = true;
    draw();
  });

  seqToggle.addEventListener('change', () => {
    showSequence = seqToggle.checked;
    draw();
  });

  root.querySelector('[data-graph-action="in"]')?.addEventListener('click', () => {
    camScale = Math.min(3.5, camScale * 1.2);
    updateScaleLabel();
    draw();
  });
  root.querySelector('[data-graph-action="out"]')?.addEventListener('click', () => {
    camScale = Math.max(0.35, camScale / 1.2);
    updateScaleLabel();
    draw();
  });
  root.querySelector('[data-graph-action="reset"]')?.addEventListener('click', () => {
    fitToView(true);
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (document.activeElement === searchInput) return;
    if (e.key === 'Escape' && !inspector.hidden) closeInspector();
    if (e.key === '0') fitToView(true);
  });

  // Theme change observer
  new MutationObserver(() => draw()).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  // Animation loop (stops automatically when physics cools down)
  function loop() {
    if (alpha > 0.01 || draggedNode) {
      stepPhysics(1);
      draw();
    }
    requestAnimationFrame(loop);
  }

  resize();
  fitToView(false);
  draw();
  window.addEventListener('resize', () => {
    resize();
    draw();
  });

  // Support deep-linking to a specific node via ?focus=post:slug or ?focus=concept:slug
  const focusParam = new URLSearchParams(window.location.search).get('focus');
  if (focusParam && nodeMap.has(focusParam)) {
    const target = nodeMap.get(focusParam)!;
    openInspector(target);
    animateCamera(target.x, target.y, 1.25);
  }

  if (!reducedMotion.matches) requestAnimationFrame(loop);
}
