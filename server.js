require('dotenv').config();
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const { Telegraf, Markup } = require('telegraf');

const BOT_TOKEN = process.env.BOT_TOKEN;
const MONGODB_URI = process.env.MONGODB_URI;
const WEBAPP_URL = (process.env.WEBAPP_URL || '').replace(/\/$/, '');
const PORT = process.env.PORT || 3000;
const ADMIN_IDS = (process.env.ADMIN_IDS || '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);

if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN missing in Environment Variables!');
  process.exit(1);
}
if (!MONGODB_URI) {
  console.error('❌ MONGODB_URI missing in Environment Variables!');
  process.exit(1);
}

const SUBJECTS = {
  bio: { name: '🧬 Biology', short: 'Biology' },
  chem: { name: '⚗️ Chemistry', short: 'Chemistry' },
  phy: { name: '⚡ Physics', short: 'Physics' },
};

// ---------------- MONGODB SCHEMA ----------------
const chapterSchema = new mongoose.Schema(
  {
    subject: { type: String, enum: ['bio', 'chem', 'phy'], required: true, index: true },
    classNum: { type: String, enum: ['11', '12'], required: true, index: true },
    title: { type: String, required: true },
    content: { type: String, required: true },
  },
  { timestamps: true }
);

const Chapter = mongoose.model('Chapter', chapterSchema);

// 3 Demo Chapters (Sirf tab add honge jab DB bilkul khali ho)
const SAMPLE_CHAPTERS = [
  {
    subject: 'bio',
    classNum: '11',
    title: 'Cell: The Unit of Life',
    content: `# Cell
## Discovery & Theory
- ==Robert Hooke (1665)==: Discovered dead cork cell
- ==Anton van Leeuwenhoek==: First saw living cell
- ==Robert Brown==: Discovered Nucleus
- ==Cell Theory==: Schleiden & Schwann [PYQ]
  - ==Rudolf Virchow (1855)==: Omnis cellula-e cellula

## Prokaryotic Cell
- No well-defined nucleus (==Nucleoid==)
- ==Plasmids==: Small circular DNA (antibiotic resistance)
- ==Mesosomes==: Plasma membrane infoldings for respiration [PYQ]
- Ribosomes: ==70S== (50S + 30S)

## Eukaryotic Organelles
### Mitochondria
- ==Powerhouse of cell== (ATP synthesis)
- Double membrane bound, inner folds = ==Cristae== [PYQ]
- Matrix has circular DNA & ==70S ribosomes==
### Chloroplast
- ==Grana (Thylakoids)==: Light reaction
- ==Stroma==: Dark reaction (==RuBisCO== enzyme)
### Endomembrane System
- ==RER==: Protein synthesis & secretion
- ==SER==: Lipid & steroid hormone synthesis [PYQ]
- ==Golgi Apparatus==: Glycoproteins & glycolipids formation
- ==Lysosomes==: Suicidal bags (Acidic hydrolytic enzymes)
- ==Vacuole==: Bound by single membrane ==Tonoplast==`,
  },
  {
    subject: 'chem',
    classNum: '11',
    title: 'Chemical Bonding',
    content: `# Chemical Bonding
## Types of Bonds
- ==Ionic Bond==: Complete transfer of electrons
- ==Covalent Bond==: Mutual sharing of electrons
- ==Coordinate Bond==: Shared pair donated by one atom

## VSEPR Shapes
- 2 BP (==sp==): Linear (180°) — BeCl₂
- 3 BP (==sp²==): Trigonal Planar (120°) — BF₃
- 4 BP (==sp³==): Tetrahedral (109.5°) — CH₄
  - 3 BP + 1 LP = ==Pyramidal== (NH₃, 107°) [PYQ]
  - 2 BP + 2 LP = ==Bent / V-shape== (H₂O, 104.5°) [PYQ]
- 5 BP (==sp³d==): Trigonal Bipyramidal — PCl₅
- 6 BP (==sp³d²==): Octahedral — SF₆

## Molecular Orbital Theory
- ==Bond Order== = (Nb - Na) / 2 [PYQ]
- ==Paramagnetic==: Unpaired electrons (O₂, B₂)
- ==Diamagnetic==: All paired electrons (N₂)

## Hydrogen Bonding
- Formed with electronegative ==F, O, N==
- ==Intermolecular==: Increases boiling point (H₂O, HF)
- ==Intramolecular==: Decreases boiling point (o-Nitrophenol)`,
  },
  {
    subject: 'phy',
    classNum: '11',
    title: 'Laws of Motion',
    content: `# Laws of Motion
## Newton's Laws
### First Law
- Also called ==Law of Inertia==
- Types: Inertia of ==Rest==, ==Motion==, ==Direction==
### Second Law
- Force = Rate of change of momentum
- ==F = dp/dt = ma== [PYQ]
- ==Impulse (J)== = F × Δt = Change in momentum
### Third Law
- Action & Reaction are equal and opposite
- Always act on ==two different bodies==

## Friction
- Opposes relative sliding motion
- ==Static Friction==: Self-adjusting (fs ≤ μs·N)
- ==Kinetic Friction==: Constant (fk = μk·N) [PYQ]
- ==Angle of Repose==: tan θ = μs

## Circular Motion
- ==Centripetal Force==: Fc = mv²/r = mω²r
- Level road max speed: ==v = √(μrg)== [PYQ]
- Banked road (no friction): ==v = √(rg tan θ)==`,
  },
];

function isAdmin(userId) {
  return ADMIN_IDS.includes(String(userId));
}

function countTopics(md = '') {
  const matches = md.match(/^##\s+/gm);
  return matches ? matches.length : 1;
}

// ---------------- EXPRESS SERVER ----------------
const app = express();
app.use(express.static(path.join(__dirname, 'public')));

// API: All Chapters List
app.get('/api/chapters', async (req, res) => {
  try {
    const docs = await Chapter.find({}, 'subject classNum title content')
      .sort({ createdAt: 1 })
      .lean();
    res.json(
      docs.map((ch) => ({
        id: String(ch._id),
        subject: ch.subject,
        classNum: ch.classNum,
        title: ch.title,
        topics: countTopics(ch.content),
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// API: Single Chapter Raw Content
app.get('/api/chapter/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ error: 'Invalid ID' });
    }
    const ch = await Chapter.findById(req.params.id).lean();
    if (!ch) return res.status(404).json({ error: 'Not found' });
    res.json({
      id: String(ch._id),
      title: ch.title,
      subject: ch.subject,
      classNum: ch.classNum,
      content: ch.content,
    });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

// Custom Single-Root Step-by-Step Interactive D3 Mind Map Page
app.get('/mindmap/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).send('Mind map not found');
    }
    const chapter = await Chapter.findById(req.params.id).lean();
    if (!chapter) return res.status(404).send('Mind map not found');

    const scheme = req.query.scheme === 'paper' ? 'paper' : 'dark';
    const focusInit = req.query.focus === '0' ? 'false' : 'true';
    const safeData = JSON.stringify({
      title: chapter.title,
      content: chapter.content,
    }).replace(/</g, '\\u003c');

    res.send(`<!DOCTYPE html>
<html lang="en" data-scheme="${scheme}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <script src="https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"></script>
  <style>
    :root {
      /* Eye-Comfort Dark Study Palette */
      --bg: #131720;
      --dot: rgba(148, 163, 184, 0.08);
      --card-bg: #1c2230;
      --card-border: #2d374c;
      --root-bg: #222a3d;
      --root-border: #6366f1;
      --text: #dce3ec;
      --hl: #f5b841;        /* Warm calm gold for highlighted words */
      --pyq: #f28b82;       /* Soft coral for [PYQ] */
      --link: #38445c;
      --badge-bg: #283247;
      --badge-text: #a5b4fc;
      --ctrl-bg: rgba(28, 34, 48, 0.9);
    }

    [data-scheme="paper"] {
      /* Warm Kindle/NCERT Paper Study Palette (Zero Glare) */
      --bg: #efeae0;
      --dot: rgba(44, 41, 36, 0.07);
      --card-bg: #f8f5ed;
      --card-border: #d5cdbd;
      --root-bg: #fdfbf6;
      --root-border: #4f46e5;
      --text: #2c2924;
      --hl: #b45309;        /* Rich warm amber-ochre for highlights */
      --pyq: #b91c1c;       /* Calm deep red for [PYQ] */
      --link: #bfb7a6;
      --badge-bg: #e7e0d2;
      --badge-text: #4338ca;
      --ctrl-bg: rgba(248, 245, 237, 0.92);
    }

    * { margin: 0; padding: 0; box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      font-family: 'Plus Jakarta Sans', -apple-system, sans-serif;
      background-color: var(--bg);
      background-image: radial-gradient(var(--dot) 1.2px, transparent 1.2px);
      background-size: 22px 22px;
      user-select: none;
    }

    svg { width: 100%; height: 100%; display: block; cursor: grab; }
    svg:active { cursor: grabbing; }

    .link {
      fill: none;
      stroke: var(--link);
      stroke-width: 1.8px;
      stroke-linecap: round;
    }

    .node { cursor: pointer; }
    .node-rect {
      fill: var(--card-bg);
      stroke: var(--card-border);
      stroke-width: 1.4px;
      transition: stroke 0.2s ease, fill 0.2s ease;
    }
    .node.is-root .node-rect {
      fill: var(--root-bg);
      stroke: var(--root-border);
      stroke-width: 2px;
    }
    .node.has-hidden .node-rect {
      stroke: var(--root-border);
      stroke-opacity: 0.65;
    }

    .node-text {
      font-size: 13.5px;
      font-weight: 500;
      fill: var(--text);
    }
    .node.is-root .node-text {
      font-size: 16px;
      font-weight: 700;
    }
    .node-text .hl {
      fill: var(--hl);
      font-weight: 700;
    }
    .node-text .pyq {
      fill: var(--pyq);
      font-weight: 700;
      font-size: 11.5px;
    }

    .count-pill { fill: var(--badge-bg); }
    .count-text {
      fill: var(--badge-text);
      font-size: 11px;
      font-weight: 700;
      text-anchor: middle;
      dominant-baseline: central;
    }

    /* Floating Bottom Controls */
    .controls {
      position: fixed;
      bottom: 14px;
      right: 14px;
      display: flex;
      gap: 7px;
      z-index: 10;
    }
    .ctrl-btn {
      border: 1px solid var(--card-border);
      background: var(--ctrl-bg);
      color: var(--text);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      padding: 8px 11px;
      border-radius: 11px;
      backdrop-filter: blur(8px);
      cursor: pointer;
    }
    .ctrl-btn:active { transform: scale(0.94); }
  </style>
</head>
<body>
  <svg id="canvas"></svg>

  <div class="controls">
    <button class="ctrl-btn" id="expandToggleBtn" onclick="toggleExpandAll()">📂 Expand All</button>
    <button class="ctrl-btn" onclick="recenter()">🎯 Center</button>
  </div>

  <script>
    const CHAPTER = ${safeData};
    let focusMode = ${focusInit};
    let allExpanded = false;

    // Receive live theme / focus mode changes from parent Mini App
    window.addEventListener('message', (e) => {
      if (!e.data) return;
      if (e.data.type === 'scheme') {
        document.documentElement.setAttribute('data-scheme', e.data.value);
      } else if (e.data.type === 'focus') {
        focusMode = !!e.data.value;
      }
    });

    // -------- 1. MARKDOWN (.txt) TO TREE PARSER --------
    function parseMarkdownToTree(md, fallbackTitle) {
      let clean = (md || '').replace(/^---[\\s\\S]*?---\\s*/, '');
      const lines = clean.split(/\\r?\\n/);

      let root = null;
      const headingStack = []; // { level, node }
      const bulletStack = [];  // { indent, node }

      for (const rawLine of lines) {
        if (!rawLine.trim()) continue;

        const hMatch = rawLine.match(/^(#{1,6})\\s+(.+)$/);
        if (hMatch) {
          const level = hMatch[1].length;
          const text = hMatch[2].trim();
          const node = { text, children: [] };

          if (!root && level === 1) {
            root = node;
            headingStack.length = 0;
            headingStack.push({ level: 1, node });
            bulletStack.length = 0;
            continue;
          }
          if (!root) {
            root = { text: fallbackTitle, children: [] };
            headingStack.push({ level: 1, node: root });
          }

          while (headingStack.length > 1 && headingStack[headingStack.length - 1].level >= level) {
            headingStack.pop();
          }
          headingStack[headingStack.length - 1].node.children.push(node);
          headingStack.push({ level, node });
          bulletStack.length = 0;
          continue;
        }

        const bMatch = rawLine.match(/^(\\s*)[-*+]\\s+(.+)$/);
        if (bMatch) {
          const indent = bMatch[1].replace(/\\t/g, '  ').length;
          const text = bMatch[2].trim();
          const node = { text, children: [] };

          if (!root) {
            root = { text: fallbackTitle, children: [] };
            headingStack.push({ level: 1, node: root });
          }

          while (bulletStack.length && bulletStack[bulletStack.length - 1].indent >= indent) {
            bulletStack.pop();
          }

          const parent = bulletStack.length
            ? bulletStack[bulletStack.length - 1].node
            : headingStack[headingStack.length - 1].node;

          parent.children.push(node);
          bulletStack.push({ indent, node });
          continue;
        }

        // Plain non-bullet line fallback
        if (!root) {
          root = { text: rawLine.trim(), children: [] };
          headingStack.push({ level: 1, node: root });
        } else {
          headingStack[headingStack.length - 1].node.children.push({ text: rawLine.trim(), children: [] });
        }
      }

      if (!root) root = { text: fallbackTitle || 'Mind Map', children: [] };
      return root;
    }

    // -------- 2. HIGHLIGHT TOKENIZER + WORD WRAPPING --------
    const measureCtx = document.createElement('canvas').getContext('2d');

    function tokenize(text) {
      const tokens = [];
      const regex = /==([^=]+)==|\\*\\*([^*]+)\\*\\*|(\\[[^\\]]+\\])/g;
      let last = 0;
      let m;
      while ((m = regex.exec(text)) !== null) {
        if (m.index > last) tokens.push({ text: text.slice(last, m.index), type: 'normal' });
        if (m[1]) tokens.push({ text: m[1], type: 'hl' });
        else if (m[2]) tokens.push({ text: m[2], type: 'hl' });
        else if (m[3]) tokens.push({ text: m[3], type: 'pyq' });
        last = regex.lastIndex;
      }
      if (last < text.length) tokens.push({ text: text.slice(last), type: 'normal' });
      return tokens;
    }

    function measureCard(text, isRoot) {
      const fontSize = isRoot ? 16 : 13.5;
      const lineHeight = isRoot ? 22 : 19;
      const maxWidth = isRoot ? 210 : 230;
      const padX = isRoot ? 18 : 14;
      const padY = isRoot ? 12 : 10;

      const tokens = tokenize(text);
      const words = [];
      tokens.forEach((tok) => {
        const parts = tok.text.split(/(\\s+)/).filter(Boolean);
        parts.forEach((p) => words.push({ text: p, type: tok.type }));
      });

      const lines = [];
      let currentLine = [];
      let currentWidth = 0;
      let widest = 0;

      for (const w of words) {
        measureCtx.font = \`\${w.type === 'normal' && !isRoot ? '500' : '700'} \${fontSize}px "Plus Jakarta Sans", sans-serif\`;
        const wWidth = measureCtx.measureText(w.text).width;

        if (currentWidth + wWidth > maxWidth && currentLine.length > 0 && w.text.trim()) {
          lines.push(currentLine);
          widest = Math.max(widest, currentWidth);
          currentLine = [w];
          currentWidth = wWidth;
        } else {
          if (currentLine.length === 0 && !w.text.trim()) continue;
          currentLine.push(w);
          currentWidth += wWidth;
        }
      }
      if (currentLine.length) {
        lines.push(currentLine);
        widest = Math.max(widest, currentWidth);
      }

      // Merge adjacent runs of same type per line
      const mergedLines = lines.map((line) => {
        const runs = [];
        for (const item of line) {
          if (runs.length && runs[runs.length - 1].type === item.type) {
            runs[runs.length - 1].text += item.text;
          } else {
            runs.push({ ...item });
          }
        }
        return runs;
      });

      const cardWidth = Math.max(isRoot ? 86 : 74, Math.ceil(widest) + padX * 2);
      const cardHeight = mergedLines.length * lineHeight + padY * 2;
      return { lines: mergedLines, width: cardWidth, height: cardHeight, lineHeight, padX, padY };
    }

    // -------- 3. D3 INTERACTIVE STEP-BY-STEP TREE --------
    const svg = d3.select('#canvas');
    const g = svg.append('g');
    const linkGroup = g.append('g');
    const nodeGroup = g.append('g');

    const zoom = d3.zoom()
      .scaleExtent([0.35, 2.2])
      .on('zoom', (event) => g.attr('transform', event.transform));

    svg.call(zoom);

    const treeData = parseMarkdownToTree(CHAPTER.content, CHAPTER.title);
    const root = d3.hierarchy(treeData);

    // Pre-measure every node
    root.each((d) => {
      d.data._box = measureCard(d.data.text, d.depth === 0);
    });

    // Collapse ALL nodes initially so ONLY the single root word ("Cell") appears!
    function collapseAll(d) {
      if (d.children && d.children.length) {
        d._children = d.children;
        d._children.forEach(collapseAll);
        d.children = null;
      }
    }
    collapseAll(root);

    let uid = 0;
    const treeLayout = d3.tree()
      .nodeSize([26, 220])
      .separation((a, b) => {
        const lA = a.data._box.lines.length;
        const lB = b.data._box.lines.length;
        const gap = (lA + lB) * 0.78 + 1.15;
        return a.parent === b.parent ? gap : gap + 0.5;
      });

    root.x0 = 0;
    root.y0 = 0;

    function computeHorizontalPositions(node) {
      if (node.depth === 0) {
        node.y = 0;
      } else {
        const extra = (node.parent._children || node.parent.children) ? 28 : 0;
        node.y = node.parent.y + node.parent.data._box.width + 52 + extra;
      }
      if (node.children) node.children.forEach(computeHorizontalPositions);
    }

    function panToNode(target, scaleOverride) {
      const rect = svg.node().getBoundingClientRect();
      const currentTransform = d3.zoomTransform(svg.node());
      const k = scaleOverride || currentTransform.k || 1;

      // Keep expanded node slightly to the left so its newly opened children fit comfortably!
      const offsetX = target.children && target.children.length
        ? rect.width * 0.22
        : rect.width * 0.5 - (target.data._box.width * k) / 2;

      const tx = offsetX - target.y * k;
      const ty = rect.height * 0.48 - target.x * k;

      svg.transition()
        .duration(420)
        .ease(d3.easeCubicOut)
        .call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
    }

    function diagonal(s, d) {
      const sx = s.y + s.data._box.width;
      const sy = s.x;
      const tx = d.y;
      const ty = d.x;
      const midX = (sx + tx) / 2;
      return \`M \${sx},\${sy} C \${midX},\${sy} \${midX},\${ty} \${tx},\${ty}\`;
    }

    function update(source) {
      const duration = 360;
      treeLayout(root);
      computeHorizontalPositions(root);

      const nodes = root.descendants();
      const links = root.links();

      // ---- NODES ----
      const node = nodeGroup.selectAll('g.node').data(nodes, (d) => d.id || (d.id = ++uid));

      const nodeEnter = node.enter()
        .append('g')
        .attr('class', (d) => \`node \${d.depth === 0 ? 'is-root' : ''} \${d._children ? 'has-hidden' : ''}\`)
        .attr('transform', () => \`translate(\${source.y0},\${source.x0})\`)
        .style('opacity', 0)
        .on('click', (event, d) => {
          event.stopPropagation();
          if (d.children) {
            d._children = d.children;
            d.children = null;
          } else if (d._children) {
            // Focus Mode: close siblings automatically for clean mobile reading
            if (focusMode && d.parent && d.parent.children) {
              d.parent.children.forEach((sib) => {
                if (sib !== d && sib.children) {
                  collapseAll(sib);
                }
              });
            }
            d.children = d._children;
            d._children = null;
          } else {
            return; // Leaf node
          }
          try { window.parent.postMessage({ type: 'haptic' }, '*'); } catch {}
          update(d);
          panToNode(d);
        });

      // Card Rectangle
      nodeEnter.append('rect')
        .attr('class', 'node-rect')
        .attr('rx', (d) => (d.depth === 0 ? 16 : 12))
        .attr('ry', (d) => (d.depth === 0 ? 16 : 12))
        .attr('x', 0)
        .attr('y', (d) => -d.data._box.height / 2)
        .attr('width', (d) => d.data._box.width)
        .attr('height', (d) => d.data._box.height);

      // Multi-line Text with Highlighted Words
      nodeEnter.each(function (d) {
        const box = d.data._box;
        const textEl = d3.select(this).append('text').attr('class', 'node-text');
        const startY = -box.height / 2 + box.padY + (box.lineHeight * 0.74);

        box.lines.forEach((runs, lineIdx) => {
          runs.forEach((run, runIdx) => {
            const tspan = textEl.append('tspan');
            if (runIdx === 0) {
              tspan.attr('x', box.padX).attr('y', startY + lineIdx * box.lineHeight);
            }
            if (run.type === 'hl') tspan.attr('class', 'hl');
            if (run.type === 'pyq') tspan.attr('class', 'pyq');
            // Preserve spaces between tspans reliably on mobile WebViews
            tspan.text(run.text.replace(/^ | $/g, '\\u00A0'));
          });
        });
      });

      // Child Count Badge (+3) on Collapsed Nodes
      const badge = nodeEnter.append('g').attr('class', 'badge-group');
      badge.append('rect')
        .attr('class', 'count-pill')
        .attr('rx', 9)
        .attr('ry', 9)
        .attr('x', (d) => d.data._box.width - 6)
        .attr('y', -10)
        .attr('width', 26)
        .attr('height', 20);
      badge.append('text')
        .attr('class', 'count-text')
        .attr('x', (d) => d.data._box.width + 7)
        .attr('y', 0);

      // Merge & Animate
      const nodeUpdate = nodeEnter.merge(node);

      nodeUpdate.attr('class', (d) => \`node \${d.depth === 0 ? 'is-root' : ''} \${d._children ? 'has-hidden' : ''}\`);

      nodeUpdate.select('.badge-group')
        .style('display', (d) => (d._children && d._children.length ? 'block' : 'none'))
        .select('.count-text')
        .text((d) => (d._children ? \`+\${d._children.length}\` : ''));

      nodeUpdate.transition()
        .duration(duration)
        .ease(d3.easeCubicOut)
        .attr('transform', (d) => \`translate(\${d.y},\${d.x})\`)
        .style('opacity', 1);

      node.exit()
        .transition()
        .duration(duration)
        .ease(d3.easeCubicIn)
        .attr('transform', () => \`translate(\${source.y},\${source.x})\`)
        .style('opacity', 0)
        .remove();

      // ---- LINKS ----
      const link = linkGroup.selectAll('path.link').data(links, (d) => d.target.id);

      const linkEnter = link.enter()
        .insert('path', 'g')
        .attr('class', 'link')
        .attr('d', () => {
          const o = { x: source.x0, y: source.y0, data: source.data };
          return diagonal(o, o);
        })
        .style('opacity', 0);

      linkEnter.merge(link)
        .transition()
        .duration(duration)
        .ease(d3.easeCubicOut)
        .attr('d', (d) => diagonal(d.source, d.target))
        .style('opacity', 1);

      link.exit()
        .transition()
        .duration(duration)
        .ease(d3.easeCubicIn)
        .attr('d', () => {
          const o = { x: source.x, y: source.y, data: source.data };
          return diagonal(o, o);
        })
        .style('opacity', 0)
        .remove();

      nodes.forEach((d) => {
        d.x0 = d.x;
        d.y0 = d.y;
      });
    }

    function expandRecursive(d) {
      if (d._children) {
        d.children = d._children;
        d._children = null;
      }
      if (d.children) d.children.forEach(expandRecursive);
    }

    function toggleExpandAll() {
      const btn = document.getElementById('expandToggleBtn');
      if (!allExpanded) {
        expandRecursive(root);
        allExpanded = true;
        btn.textContent = '📁 Collapse';
        update(root);
        panToNode(root, 0.72);
      } else {
        collapseAll(root);
        allExpanded = false;
        btn.textContent = '📂 Expand All';
        update(root);
        panToNode(root, 1);
      }
    }

    function recenter() {
      panToNode(root, 1);
    }

    // Initial render: Only single root word centered!
    update(root);
    setTimeout(() => panToNode(root, 1.05), 60);
  </script>
</body>
</html>`);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error loading mind map');
  }
});

// ---------------- TELEGRAM BOT ----------------
const bot = new Telegraf(BOT_TOKEN);
const adminUploadState = new Map();

bot.start((ctx) => {
  adminUploadState.delete(ctx.from.id);
  const name = ctx.from.first_name || 'Aspirant';
  const hasHttps = WEBAPP_URL.startsWith('https://');
  const buttons = hasHttps
    ? [[Markup.button.webApp('🚀 Open NEET MindMap App', WEBAPP_URL)]]
    : [[Markup.button.callback('⚠️ WEBAPP_URL HTTPS me set karein', 'noop')]];

  return ctx.reply(
    `👋 Hey *${name}*!\n\n🧠 *NEET Interactive MindMap* ready hai!\n🧬 Biology • ⚗️ Chemistry • ⚡ Physics\n\nNeeche click karke apna interactive study app kholo 👇`,
    { parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons) }
  );
});

bot.action('noop', (ctx) =>
  ctx.answerCbQuery('WEBAPP_URL HTTPS me set karein!', { show_alert: true })
);

// ---------------- ADMIN COMMANDS ----------------
bot.command('upload', (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.reply('⛔ Ye command sirf Admin ke liye hai.');
  adminUploadState.delete(ctx.from.id);
  return ctx.reply('🛠️ *Admin Upload Panel*\n\nSubject select karo:', {
    parse_mode: 'Markdown',
    ...Markup.inlineKeyboard([
      [Markup.button.callback('🧬 Biology', 'adm_sub:bio')],
      [Markup.button.callback('⚗️ Chemistry', 'adm_sub:chem')],
      [Markup.button.callback('⚡ Physics', 'adm_sub:phy')],
      [Markup.button.callback('❌ Cancel', 'adm_cancel')],
    ]),
  });
});

bot.action(/^adm_sub:(bio|chem|phy)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.answerCbQuery('Unauthorized');
  await ctx.answerCbQuery();
  const sub = ctx.match[1];
  return ctx.editMessageText(`Subject: *${SUBJECTS[sub].short}*\nAb Class select karo:`, {
    parse_mode: 'Markdown',
    ...Markup.inlineKeyboard([
      [
        Markup.button.callback('📘 Class 11', `adm_cls:${sub}:11`),
        Markup.button.callback('📗 Class 12', `adm_cls:${sub}:12`),
      ],
      [Markup.button.callback('❌ Cancel', 'adm_cancel')],
    ]),
  });
});

bot.action(/^adm_cls:(bio|chem|phy):(11|12)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.answerCbQuery('Unauthorized');
  await ctx.answerCbQuery();
  const sub = ctx.match[1];
  const cls = ctx.match[2];
  adminUploadState.set(ctx.from.id, { subject: sub, classNum: cls });

  return ctx.editMessageText(
    `✅ Selected: *${SUBJECTS[sub].short} — Class ${cls}*\n\n📄 Ab apni *.txt* ya *.md* file send karo!\n\n✨ *Highlight Tip:*\n• Highlight karne wale words ko \`==word==\` ya \`**word**\` likho\n• PYQ tag ke liye \`[PYQ]\` likho\n• Caption me custom Chapter Name de sakte ho`,
    { parse_mode: 'Markdown' }
  );
});

bot.action('adm_cancel', async (ctx) => {
  adminUploadState.delete(ctx.from.id);
  await ctx.answerCbQuery('Cancelled');
  return ctx.editMessageText('❌ Upload cancelled.');
});

bot.command('cancel', (ctx) => {
  adminUploadState.delete(ctx.from.id);
  return ctx.reply('❌ Cancelled.');
});

bot.on('document', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const state = adminUploadState.get(ctx.from.id);
  if (!state) return ctx.reply('ℹ️ Upload karne ke liye pehle /upload bhejo.');

  const doc = ctx.message.document;
  const fileName = doc.file_name || 'chapter.txt';
  if (!/\.(txt|md)$/i.test(fileName)) {
    return ctx.reply('⚠️ Sirf `.txt` ya `.md` file send karo!');
  }

  try {
    const fileLink = await ctx.telegram.getFileLink(doc.file_id);
    const response = await fetch(fileLink.href);
    const content = await response.text();
    if (!content.trim()) return ctx.reply('⚠️ Ye file khali hai!');

    let title = (ctx.message.caption || '').trim();
    if (!title) {
      const headingMatch = content.match(/^#\s+(.+)$/m);
      title = headingMatch
        ? headingMatch[1].trim()
        : fileName.replace(/\.(txt|md)$/i, '').replace(/[_-]+/g, ' ');
    }

    await Chapter.create({
      subject: state.subject,
      classNum: state.classNum,
      title,
      content,
    });
    adminUploadState.delete(ctx.from.id);

    const kb = WEBAPP_URL.startsWith('https://')
      ? Markup.inlineKeyboard([[Markup.button.webApp('👀 Open Mini App', WEBAPP_URL)]])
      : undefined;

    return ctx.reply(
      `🎉 *MongoDB me Save & Live Ho Gaya!*\n\n📖 *Chapter:* ${title}\n📚 *Section:* ${SUBJECTS[state.subject].short} (Class ${state.classNum})`,
      { parse_mode: 'Markdown', ...kb }
    );
  } catch (err) {
    console.error('Upload error:', err);
    return ctx.reply('❌ Save karne me error aaya.');
  }
});

bot.command('delete', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.reply('⛔ Admin only.');
  const chapters = await Chapter.find({}, 'title subject classNum').sort({ createdAt: 1 }).lean();
  if (!chapters.length) return ctx.reply('Database khali hai.');
  return ctx.reply(
    '🗑️ Kaunsa chapter delete karna hai?',
    Markup.inlineKeyboard(
      chapters.map((ch) => [
        Markup.button.callback(
          `🗑️ ${ch.title} (${ch.subject.toUpperCase()} ${ch.classNum})`,
          `del:${ch._id}`
        ),
      ])
    )
  );
});

bot.action(/^del:(.+)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.answerCbQuery('Unauthorized');
  await Chapter.findByIdAndDelete(ctx.match[1]);
  await ctx.answerCbQuery('Deleted!');
  return ctx.editMessageText('✅ Chapter MongoDB se permanently delete ho gaya.');
});

bot.command('stats', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const [bio, chem, phy] = await Promise.all([
    Chapter.countDocuments({ subject: 'bio' }),
    Chapter.countDocuments({ subject: 'chem' }),
    Chapter.countDocuments({ subject: 'phy' }),
  ]);
  return ctx.reply(
    `📊 *Database Stats (MongoDB)*\n\n🧬 Biology: *${bio}*\n⚗️ Chemistry: *${chem}*\n⚡ Physics: *${phy}*\n📦 Total: *${bio + chem + phy}*`,
    { parse_mode: 'Markdown' }
  );
});

// ---------------- CONNECT MONGODB & START ----------------
async function start() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB!');

    const count = await Chapter.countDocuments();
    if (count === 0) {
      await Chapter.insertMany(SAMPLE_CHAPTERS);
      console.log('🌱 Seeded 3 demo NEET chapters into MongoDB.');
    }

    app.listen(PORT, () => console.log(`🌐 Mini App Server running on port ${PORT}`));

    await bot.launch();
    console.log('🤖 Bot launched!');

    if (WEBAPP_URL.startsWith('https://')) {
      bot.telegram
        .setChatMenuButton({
          menuButton: {
            type: 'web_app',
            text: '🧠 Mind Maps',
            web_app: { url: WEBAPP_URL },
          },
        })
        .catch(() => {});
    }
  } catch (err) {
    console.error('❌ Startup Error:', err);
    process.exit(1);
  }
}

start();
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
