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
  console.error('❌ BOT_TOKEN missing in .env file!');
  process.exit(1);
}

const SUBJECTS = {
  bio: { name: '🧬 Biology', short: 'Biology' },
  chem: { name: '⚗️ Chemistry', short: 'Chemistry' },
  phy: { name: '⚡ Physics', short: 'Physics' },
};

// ---------------- STORAGE (JSON File) ----------------
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'chapters.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const SAMPLE_CHAPTERS = [
  {
    id: 'demo_cell',
    subject: 'bio',
    classNum: '11',
    title: 'Cell: The Unit of Life (Demo)',
    content: `# Cell: The Unit of Life
## Discovery & Cell Theory
- **Robert Hooke (1665):** Discovered dead cork cell
- **Anton van Leeuwenhoek:** First saw & described live cell
- **Robert Brown:** Discovered Nucleus
- **Cell Theory (1838-39):** Schleiden & Schwann
  - *Rudolf Virchow (1855):* Omnis cellula-e cellula

## Prokaryotic Cell
- No well-defined nucleus
- Genetic material is naked (Nucleoid)
- **Plasmids:** Small circular DNA (antibiotic resistance)
- **Mesosomes:** Infoldings of plasma membrane (respiration, DNA replication)
- **Ribosomes:** 70S (50S + 30S)

## Eukaryotic Cell Organelles
### Mitochondria
- **Powerhouse of cell** (Site of aerobic respiration & ATP)
- Double membrane-bound
- Inner membrane folds = **Cristae**
- Matrix has circular DNA + **70S ribosomes**

### Chloroplast (Plastids)
- Double membrane-bound
- **Thylakoids** stacked like coins = **Grana** (Light reaction)
- **Stroma:** Dark reaction (RuBisCO enzyme)

### Endomembrane System
- **ER (RER & SER):** Protein & Lipid synthesis
- **Golgi Apparatus:** Packaging, glycoproteins & glycolipids
- **Lysosomes:** Suicidal bags (Hydrolytic enzymes at acidic pH)
- **Vacuoles:** Bound by **Tonoplast** (up to 90% volume in plants)

### Ribosomes
- Non-membrane bound (Palade particles)
- Eukaryotes = **80S** (60S + 40S)
- Site of **Protein Synthesis**`,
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

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------------- EXPRESS SERVER (MINI APP) ----------------
const app = express();

app.get('/', (req, res) => {
  res.send('✅ NEET Interactive Mind Map Bot Server is Live!');
});

// Raw Markdown API for Markmap
app.get('/api/mindmap/:id', (req, res) => {
  const chapters = loadChapters();
  const chapter = chapters.find((c) => c.id === req.params.id);
  if (!chapter) return res.status(404).send('# Chapter Not Found');

  let md = chapter.content.trim();
  // Auto-add foldLevel so topics start folded like NotebookLM and expand on click
  if (!md.startsWith('---')) {
    md = `---\nmarkmap:\n  foldLevel: 2\n---\n\n${md}`;
  }

  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(md);
});

// Interactive Mini App Page
app.get('/mindmap/:id', (req, res) => {
  const chapters = loadChapters();
  const chapter = chapters.find((c) => c.id === req.params.id);
  if (!chapter) {
    return res.status(404).send('<h2 style="font-family:sans-serif;text-align:center;margin-top:40px;">❌ Mind Map nahi mila!</h2>');
  }

  const theme = req.query.theme === 'classic' ? 'classic' : 'cards';
  const layout = req.query.layout === 'two-sided' ? 'two-sided' : 'tree';
  const nextTheme = theme === 'cards' ? 'classic' : 'cards';
  const nextLayout = layout === 'tree' ? 'two-sided' : 'tree';
  const subName = SUBJECTS[chapter.subject]?.short || chapter.subject;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>${escapeHtml(chapter.title)} - NEET Mind Map</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--tg-theme-bg-color, #0f172a);
      color: var(--tg-theme-text-color, #f8fafc);
    }
    .topbar {
      height: 54px;
      padding: 0 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: var(--tg-theme-secondary-bg-color, #1e293b);
      border-bottom: 1px solid rgba(148, 163, 184, 0.2);
    }
    .title-wrap {
      overflow: hidden;
    }
    .title {
      font-size: 14px;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .meta {
      font-size: 11px;
      opacity: 0.75;
    }
    .controls {
      display: flex;
      gap: 6px;
      flex-shrink: 0;
    }
    .btn {
      text-decoration: none;
      font-size: 11px;
      font-weight: 600;
      padding: 6px 10px;
      border-radius: 8px;
      background: var(--tg-theme-button-color, #3b82f6);
      color: var(--tg-theme-button-text-color, #ffffff);
    }
    .map-container {
      width: 100%;
      height: calc(100dvh - 54px);
      position: relative;
    }
    .markmap {
      width: 100%;
      height: 100% !important;
    }
    .markmap > svg {
      width: 100%;
      height: 100%;
    }
    .hint {
      position: fixed;
      bottom: 12px;
      left: 12px;
      font-size: 11px;
      padding: 6px 10px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.75);
      color: #e2e8f0;
      backdrop-filter: blur(6px);
      pointer-events: none;
      z-index: 10;
    }
  </style>
</head>
<body>
  <div class="topbar">
    <div class="title-wrap">
      <div class="title">🧠 ${escapeHtml(chapter.title)}</div>
      <div class="meta">${escapeHtml(subName)} • Class ${escapeHtml(chapter.classNum)}</div>
    </div>
    <div class="controls">
      <a class="btn" href="/mindmap/${encodeURIComponent(chapter.id)}?theme=${nextTheme}&layout=${layout}">🎨 ${nextTheme === 'cards' ? 'Cards' : 'Classic'}</a>
      <a class="btn" href="/mindmap/${encodeURIComponent(chapter.id)}?theme=${theme}&layout=${nextLayout}">🔀 ${nextLayout === 'tree' ? 'Tree' : '2-Side'}</a>
    </div>
  </div>

  <div class="map-container">
    <div
      class="markmap"
      data-src="/api/mindmap/${encodeURIComponent(chapter.id)}"
      data-theme="${theme}"
      data-layout="${layout}"
      data-color-scheme="auto"
      data-toolbar
      data-math
    ></div>
  </div>

  <div class="hint">👆 Topic pe click karke Expand / Collapse karein • Pinch to Zoom</div>

  <script>
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      tg.expand();
    }
  </script>
  <script type="module" src="https://cdn.jsdelivr.net/npm/@markmap/autoloader@1/+esm"></script>
</body>
</html>`;

  res.send(html);
});

// ---------------- TELEGRAM BOT ----------------
const bot = new Telegraf(BOT_TOKEN);
const adminUploadState = new Map(); // userId -> { subject, classNum }

// Helper: Home Keyboard
function homeKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🧬 Biology', 'sub:bio')],
    [Markup.button.callback('⚗️ Chemistry', 'sub:chem')],
    [Markup.button.callback('⚡ Physics', 'sub:phy')],
  ]);
}

// /start command
bot.start((ctx) => {
  adminUploadState.delete(ctx.from.id);
  const name = ctx.from.first_name || 'NEET Aspirant';
  return ctx.reply(
    `👋 Namaste *${name}*!\n\n🧠 *NEET Interactive Mind Map Bot* me swagat hai.\nApna Subject choose karo aur smart revision shuru karo:`,
    { parse_mode: 'Markdown', ...homeKeyboard() }
  );
});

// Back to Home
bot.action('home', async (ctx) => {
  await ctx.answerCbQuery();
  return ctx.editMessageText(
    '📚 Apna *Subject* choose karo:',
    { parse_mode: 'Markdown', ...homeKeyboard() }
  );
});

// Step 1: Subject clicked -> Show Class 11 & 12
bot.action(/^sub:(bio|chem|phy)$/, async (ctx) => {
  await ctx.answerCbQuery();
  const sub = ctx.match[1];
  return ctx.editMessageText(
    `${SUBJECTS[sub].name}\n\nApni *Class* select karo:`,
    {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('📘 Class 11', `cls:${sub}:11`),
          Markup.button.callback('📗 Class 12', `cls:${sub}:12`),
        ],
        [Markup.button.callback('⬅️ Back to Subjects', 'home')],
      ]),
    }
  );
});

// Step 2: Class clicked -> Show Chapters
bot.action(/^cls:(bio|chem|phy):(11|12)$/, async (ctx) => {
  await ctx.answerCbQuery();
  const sub = ctx.match[1];
  const cls = ctx.match[2];

  const chapters = loadChapters().filter(
    (c) => c.subject === sub && c.classNum === cls
  );

  if (chapters.length === 0) {
    return ctx.editMessageText(
      `${SUBJECTS[sub].name} • *Class ${cls}*\n\n😔 Abhi isme koi chapter upload nahi hua hai. Jaldi add hoga!`,
      {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('⬅️ Back', `sub:${sub}`)],
        ]),
      }
    );
  }

  const buttons = chapters.map((ch) => [
    Markup.button.callback(`📖 ${ch.title}`, `ch:${ch.id}`),
  ]);
  buttons.push([Markup.button.callback('⬅️ Back', `sub:${sub}`)]);

  return ctx.editMessageText(
    `${SUBJECTS[sub].name} • *Class ${cls}*\n\n👇 Chapter select karo:`,
    {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard(buttons),
    }
  );
});

// Step 3: Chapter clicked -> Open Interactive Mind Map Button
bot.action(/^ch:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  const id = ctx.match[1];
  const chapter = loadChapters().find((c) => c.id === id);

  if (!chapter) {
    return ctx.editMessageText('❌ Ye chapter ab available nahi hai.', homeKeyboard());
  }

  const mapUrl = `${WEBAPP_URL}/mindmap/${chapter.id}`;
  const isHttps = mapUrl.startsWith('https://');

  const buttons = [];
  if (isHttps) {
    buttons.push([Markup.button.webApp('🚀 Start Interactive Mind Map', mapUrl)]);
  } else {
    buttons.push([Markup.button.callback('⚠️ WEBAPP_URL HTTPS me set karein', 'noop')]);
  }
  buttons.push([
    Markup.button.callback('⬅️ Chapters List', `cls:${chapter.subject}:${chapter.classNum}`),
  ]);

  return ctx.editMessageText(
    `🧠 *${chapter.title}*\n📚 ${SUBJECTS[chapter.subject].short} | Class ${chapter.classNum}\n\nNeeche button pe click karke interactive Mind Map kholo (Topics click karne pe expand honge!):`,
    {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard(buttons),
    }
  );
});

bot.action('noop', (ctx) => ctx.answerCbQuery('Admin ko .env me HTTPS WEBAPP_URL set karna hoga!', { show_alert: true }));

// ---------------- ADMIN UPLOAD SYSTEM ----------------
bot.command('upload', (ctx) => {
  if (!isAdmin(ctx.from.id)) {
    return ctx.reply('⛔ Ye command sirf Admin ke liye hai.');
  }
  adminUploadState.delete(ctx.from.id);
  return ctx.reply(
    '🛠️ *Admin Upload Mode*\n\nKis Subject ka Mind Map upload karna hai?',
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
  return ctx.editMessageText(
    `Subject: *${SUBJECTS[sub].short}*\nAb Class select karo:`,
    {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('📘 Class 11', `adm_cls:${sub}:11`),
          Markup.button.callback('📗 Class 12', `adm_cls:${sub}:12`),
        ],
        [Markup.button.callback('❌ Cancel', 'adm_cancel')],
      ]),
    }
  );
});

bot.action(/^adm_cls:(bio|chem|phy):(11|12)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.answerCbQuery('Unauthorized');
  await ctx.answerCbQuery();
  const sub = ctx.match[1];
  const cls = ctx.match[2];

  adminUploadState.set(ctx.from.id, { subject: sub, classNum: cls });

  return ctx.editMessageText(
    `✅ Selected: *${SUBJECTS[sub].short} — Class ${cls}*\n\n📄 Ab mujhe apni *.txt* ya *.md* file send karo!\n\n💡 *Tip:*\n• File ke saath *Caption* me Chapter ka naam likh sakte ho (e.g. \`Human Reproduction\`), warna bot automatically file ke pehle \`# Heading\` ya filename se naam le lega.\n• Cancel karne ke liye /cancel bhejo.`,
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
  return ctx.reply('❌ Action cancelled.');
});

// Receive .txt / .md Document from Admin
bot.on('document', async (ctx) => {
  if (!isAdmin(ctx.from.id)) return;
  const state = adminUploadState.get(ctx.from.id);
  if (!state) {
    return ctx.reply('ℹ️ Mind map upload karne ke liye pehle /upload command chalao.');
  }

  const doc = ctx.message.document;
  const fileName = doc.file_name || 'chapter.txt';
  if (!fileName.toLowerCase().endsWith('.txt') && !fileName.toLowerCase().endsWith('.md')) {
    return ctx.reply('⚠️ Sirf `.txt` ya `.md` file hi send karo!');
  }

  try {
    const fileLink = await ctx.telegram.getFileLink(doc.file_id);
    const response = await fetch(fileLink.href);
    const content = await response.text();

    if (!content.trim()) {
      return ctx.reply('⚠️ Ye file khali hai!');
    }

    // Chapter Title priority: Caption -> First "# Heading" -> File Name
    let title = (ctx.message.caption || '').trim();
    if (!title) {
      const headingMatch = content.match(/^#\s+(.+)$/m);
      title = headingMatch
        ? headingMatch[1].trim()
        : fileName.replace(/\.(txt|md)$/i, '').replace(/[_-]+/g, ' ');
    }

    const chapters = loadChapters();
    const newChapter = {
      id: 'ch_' + Date.now().toString(36),
      subject: state.subject,
      classNum: state.classNum,
      title,
      content,
    };

    chapters.push(newChapter);
    saveChapters(chapters);
    adminUploadState.delete(ctx.from.id);

    const mapUrl = `${WEBAPP_URL}/mindmap/${newChapter.id}`;
    const kb = mapUrl.startsWith('https://')
      ? Markup.inlineKeyboard([[Markup.button.webApp('👀 Preview Mind Map', mapUrl)]])
      : undefined;

    return ctx.reply(
      `🎉 *Mind Map Successfully Live!*\n\n📖 *Chapter:* ${title}\n📚 *Section:* ${SUBJECTS[state.subject].short} (Class ${state.classNum})\n\nStudents ab /start karke ise padh sakte hain!`,
      { parse_mode: 'Markdown', ...kb }
    );
  } catch (err) {
    console.error('Upload error:', err);
    return ctx.reply('❌ File process karne me error aaya. Dobara try karo.');
  }
});

// Admin Delete Chapter Command
bot.command('delete', (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.reply('⛔ Sirf Admin ke liye.');
  const chapters = loadChapters();
  if (chapters.length === 0) return ctx.reply('Koi chapter nahi hai delete karne ke liye.');

  const buttons = chapters.map((ch) => [
    Markup.button.callback(
      `🗑️ ${ch.title} (${SUBJECTS[ch.subject].short} ${ch.classNum})`,
      `del:${ch.id}`
    ),
  ]);
  return ctx.reply('👇 Kaunsa chapter delete karna hai?', Markup.inlineKeyboard(buttons));
});

bot.action(/^del:(.+)$/, async (ctx) => {
  if (!isAdmin(ctx.from.id)) return ctx.answerCbQuery('Unauthorized');
  const id = ctx.match[1];
  const chapters = loadChapters();
  const updated = chapters.filter((c) => c.id !== id);
  saveChapters(updated);
  await ctx.answerCbQuery('Deleted!');
  return ctx.editMessageText('✅ Chapter delete kar diya gaya.');
});

// ---------------- START SERVER + BOT ----------------
app.listen(PORT, () => {
  console.log(`🌐 Mini App Server running on port ${PORT}`);
});

bot.launch().then(() => {
  console.log('🤖 NEET Mind Map Bot is running!');
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
