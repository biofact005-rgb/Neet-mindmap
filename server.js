require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const { Telegraf, Markup } = require('telegraf');

const BOT_TOKEN = process.env.BOT_TOKEN;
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

const SUBJECTS = {
  bio: { name: '🧬 Biology', short: 'Biology' },
  chem: { name: '⚗️ Chemistry', short: 'Chemistry' },
  phy: { name: '⚡ Physics', short: 'Physics' },
};

// ---------------- STORAGE ----------------
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'chapters.json');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// 3 Demo Chapters (Bio, Chem, Phy) taaki pehli baar app kholte hi mast dikhe!
const SAMPLE_CHAPTERS = [
  {
    id: 'demo_bio_cell',
    subject: 'bio',
    classNum: '11',
    title: 'Cell: The Unit of Life',
    content: `# Cell: The Unit of Life
## Discovery & Cell Theory
- **Robert Hooke (1665):** Discovered dead cork cell
- **Anton van Leeuwenhoek:** First saw & described live cell
- **Robert Brown:** Discovered Nucleus
- **Cell Theory (1838-39):** Schleiden & Schwann
  - *Rudolf Virchow (1855):* Omnis cellula-e cellula

## Prokaryotic Cell
- No well-defined nucleus (Nucleoid)
- **Plasmids:** Small circular DNA (antibiotic resistance)
- **Mesosomes:** Plasma membrane infoldings (respiration & DNA replication)
- **Ribosomes:** 70S (50S + 30S)

## Eukaryotic Organelles
### Mitochondria
- **Powerhouse of cell** (ATP synthesis)
- Double membrane bound, inner folds = **Cristae**
- Matrix has circular DNA & **70S ribosomes**
### Chloroplast
- **Grana (Thylakoids):** Light reaction
- **Stroma:** Dark reaction (RuBisCO enzyme)
### Endomembrane System
- **ER:** RER (Proteins), SER (Lipids)
- **Golgi Apparatus:** Packaging, glycoproteins & glycolipids
- **Lysosomes:** Suicidal bags (Acidic hydrolytic enzymes)
- **Vacuole:** Bound by **Tonoplast**`,
  },
  {
    id: 'demo_chem_bond',
    subject: 'chem',
    classNum: '11',
    title: 'Chemical Bonding & Molecular Structure',
    content: `# Chemical Bonding
## Types of Bonds
- **Ionic Bond:** Complete transfer of electrons (High Lattice Energy)
- **Covalent Bond:** Mutual sharing of electrons
- **Coordinate Bond:** Shared pair donated by one atom

## VSEPR Theory (Shapes)
- **2 Bond Pairs ($sp$):** Linear ($180^\circ$) — $BeCl_2$
- **3 Bond Pairs ($sp^2$):** Trigonal Planar ($120^\circ$) — $BF_3$
- **4 Bond Pairs ($sp^3$):** Tetrahedral ($109.5^\circ$) — $CH_4$
  - 3 BP + 1 LP = Pyramidal ($NH_3$, $107^\circ$)
  - 2 BP + 2 LP = Bent/V-shape ($H_2O$, $104.5^\circ$)
- **5 Bond Pairs ($sp^3d$):** Trigonal Bipyramidal — $PCl_5$
- **6 Bond Pairs ($sp^3d^2$):** Octahedral — $SF_6$

## Molecular Orbital Theory (MOT)
- **Bond Order:** $BO = \\frac{N_b - N_a}{2}$
- $BO > 0$ means molecule exists & is stable
- **Paramagnetic:** Unpaired electrons (e.g., $O_2$, $B_2$)
- **Diamagnetic:** All paired electrons (e.g., $N_2$)

## Hydrogen Bonding
- Formed with highly electronegative **F, O, N**
- **Intermolecular:** Increases Boiling Point ($H_2O$, $HF$)
- **Intramolecular:** Decreases Boiling Point (o-Nitrophenol)`,
  },
  {
    id: 'demo_phy_lom',
    subject: 'phy',
    classNum: '11',
    title: 'Laws of Motion',
    content: `# Laws of Motion
## Newton's Three Laws
### First Law (Law of Inertia)
- Body maintains rest or uniform motion unless external force acts
- **Types:** Inertia of Rest, Motion, Direction
### Second Law
- Rate of change of momentum is proportional to applied force
- **Formula:** $F = \\frac{dp}{dt} = ma$
- **Impulse:** $J = F \\cdot \\Delta t = \\Delta p$
### Third Law
- Action & Reaction are equal and opposite
- Always act on **two different bodies**

## Friction
- Opposes relative sliding motion
- **Static Friction:** Self-adjusting, $f_s \\le \\mu_s N$
- **Kinetic Friction:** Constant, $f_k = \\mu_k N$
- **Angle of Repose:** $\\tan\\theta = \\mu_s$

## Circular Motion Dynamics
- **Centripetal Force:** $F_c = \\frac{mv^2}{r} = m\\omega^2 r$
- **Level Road Max Speed:** $v_{max} = \\sqrt{\\mu rg}$
- **Banked Road (No Friction):** $v = \\sqrt{rg \\tan\\theta}$`,
  },
];

function loadChapters() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(SAMPLE_CHAPTERS, null, 2));
    return SAMPLE_CHAPTERS;
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function saveChapters(chapters) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(chapters, null, 2));
}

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

// API: All Chapters List (Lightweight JSON for Mini App UI)
app.get('/api/chapters', (req, res) => {
  const chapters = loadChapters().map((ch) => ({
    id: ch.id,
    subject: ch.subject,
    classNum: ch.classNum,
    title: ch.title,
    topics: countTopics(ch.content),
  }));
  res.json(chapters);
});

// API: Single Chapter Raw Markdown for Markmap
app.get('/api/mindmap/:id', (req, res) => {
  const chapter = loadChapters().find((c) => c.id === req.params.id);
  if (!chapter) return res.status(404).send('# Chapter Not Found');

  let md = chapter.content.trim();
  if (!md.startsWith('---')) {
    md = `---\nmarkmap:\n  foldLevel: 2\n---\n\n${md}`;
  }
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(md);
});

// Pure Full-Bleed Mind Map Canvas (Loaded inside Mini App Viewer)
app.get('/mindmap/:id', (req, res) => {
  const chapter = loadChapters().find((c) => c.id === req.params.id);
  if (!chapter) return res.status(404).send('Mind map not found');

  const theme = req.query.theme === 'classic' ? 'classic' : 'cards';
  const layout = req.query.layout === 'two-sided' ? 'two-sided' : 'tree';
  const scheme = req.query.scheme === 'light' ? 'light' : 'dark';
  const bg = scheme === 'light' ? '#f8fafc' : '#090d16';

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: ${bg}; }
    .markmap { width: 100%; height: 100% !important; }
    .markmap > svg { width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div
    class="markmap"
    data-src="/api/mindmap/${encodeURIComponent(chapter.id)}"
    data-theme="${theme}"
    data-layout="${layout}"
    data-color-scheme="${scheme}"
    data-toolbar
    data-math
  ></div>
  <script type="module" src="https://cdn.jsdelivr.net/npm/@markmap/autoloader@1/+esm"></script>
</body>
</html>`);
});

// ---------------- TELEGRAM BOT ----------------
const bot = new Telegraf(BOT_TOKEN);
const adminUploadState = new Map();

// /start -> Clean Welcome + Direct Mini App Launcher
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
  ctx.answerCbQuery('Render/Hosting ka HTTPS URL WEBAPP_URL me add karein!', { show_alert: true })
);

// ---------------- ADMIN UPLOAD (.txt -> Auto MindMap) ----------------
bot.command('upload', (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.reply('⛔ Ye command sirf Admin ke liye hai.');
  adminUploadState.delete(ctx.from.id);
  return ctx.reply(
    '🛠️ *Admin Upload Panel*\n\nKis Subject me Mind Map add karna hai?',
    {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('🧬 Biology', 'adm_sub:bio')],
        [Markup.button.callback('⚗️ Chemistry', 'adm_sub:chem')],
        [Markup.button.callback('⚡ Physics', 'adm_sub:phy')],
        [Markup.button.callback('❌ Cancel', 'adm_cancel')],
      ]),
    }
  );
});

bot.action(/^adm_sub:(bio|chem|phy)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.answerCbQuery('Unauthorized');
  await ctx.answerCbQuery();
  const sub = ctx.match[1];
  return ctx.editMessageText(`Subject: *${SUBJECTS[sub].short}*\nAb Class choose karo:`, {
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
    `✅ Selected: *${SUBJECTS[sub].short} — Class ${cls}*\n\n📄 Ab apni *.txt* ya *.md* file send karo!\n\n💡 *Tip:* Caption me Chapter name likh sakte ho, warna bot pehle \`# Heading\` ya file name se automatically naam le lega.`,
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
    return ctx.reply('⚠️ Sirf `.txt` ya `.md` file bhejo!');
  }

  try {
    const fileLink = await ctx.telegram.getFileLink(doc.file_id);
    const response = await fetch(fileLink.href);
    const content = await response.text();
    if (!content.trim()) return ctx.reply('⚠️ File khali hai!');

    let title = (ctx.message.caption || '').trim();
    if (!title) {
      const headingMatch = content.match(/^#\s+(.+)$/m);
      title = headingMatch
        ? headingMatch[1].trim()
        : fileName.replace(/\.(txt|md)$/i, '').replace(/[_-]+/g, ' ');
    }

    const chapters = loadChapters();
    chapters.push({
      id: 'ch_' + Date.now().toString(36),
      subject: state.subject,
      classNum: state.classNum,
      title,
      content,
    });
    saveChapters(chapters);
    adminUploadState.delete(ctx.from.id);

    const kb = WEBAPP_URL.startsWith('https://')
      ? Markup.inlineKeyboard([[Markup.button.webApp('👀 Open Mini App', WEBAPP_URL)]])
      : undefined;

    return ctx.reply(
      `🎉 *Uploaded & Live in Mini App!*\n\n📖 *Chapter:* ${title}\n📚 *Section:* ${SUBJECTS[state.subject].short} (Class ${state.classNum})`,
      { parse_mode: 'Markdown', ...kb }
    );
  } catch (err) {
    console.error(err);
    return ctx.reply('❌ File read karne me error aaya.');
  }
});

// Admin Delete Chapter
bot.command('delete', (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.reply('⛔ Admin only.');
  const chapters = loadChapters();
  if (!chapters.length) return ctx.reply('Koi chapter nahi hai.');
  return ctx.reply(
    '🗑️ Kaunsa chapter delete karna hai?',
    Markup.inlineKeyboard(
      chapters.map((ch) => [
        Markup.button.callback(`🗑️ ${ch.title} (${ch.subject.toUpperCase()} ${ch.classNum})`, `del:${ch.id}`),
      ])
    )
  );
});

bot.action(/^del:(.+)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.answerCbQuery('Unauthorized');
  const id = ctx.match[1];
  saveChapters(loadChapters().filter((c) => c.id !== id));
  await ctx.answerCbQuery('Deleted!');
  return ctx.editMessageText('✅ Chapter Mini App se hata diya gaya.');
});

// ---------------- LAUNCH ----------------
app.listen(PORT, () => console.log(`🌐 Mini App Server running on port ${PORT}`));

bot.launch().then(async () => {
  console.log('🤖 Bot launched!');
  // Auto-set bottom-left Telegram Menu Button to open Mini App directly
  if (WEBAPP_URL.startsWith('https://')) {
    try {
      await bot.telegram.setChatMenuButton({
        menuButton: {
          type: 'web_app',
          text: '🧠 Mind Maps',
          web_app: { url: WEBAPP_URL },
        },
      });
    } catch (e) {
      console.log('Menu button note:', e.message);
    }
  }
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
