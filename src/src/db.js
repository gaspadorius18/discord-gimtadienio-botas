const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dbPath = process.env.DB_PATH || '/data/birthdays.db';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS birthdays (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    month INTEGER NOT NULL,
    day INTEGER NOT NULL,
    birth_year INTEGER,
    last_greeted_date TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS guild_settings (
    guild_id TEXT PRIMARY KEY,
    greet_time TEXT NOT NULL DEFAULT '09:00',
    greeting_message TEXT NOT NULL DEFAULT 'Šiandien savo gimtadienį švenčia {user}! Linkime daug laimės, sveikatos ir įkvėpimo.',
    gif_url TEXT NOT NULL,
    missed_policy TEXT NOT NULL DEFAULT 'send',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS greeting_logs (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    greet_date TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id, greet_date)
  );
`);

const DEFAULT_GIF =
  process.env.DEFAULT_GIF_URL ||
  'https://media.giphy.com/media/g5R9dok94mrIv/giphy.gif';

function getGuildSettings(guildId) {
  let row = db
    .prepare('SELECT * FROM guild_settings WHERE guild_id = ?')
    .get(guildId);

  if (!row) {
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO guild_settings (guild_id, greet_time, greeting_message, gif_url, missed_policy, updated_at)
      VALUES (?, '09:00', ?, ?, 'send', ?)
    `).run(
      guildId,
      'Šiandien savo gimtadienį švenčia {user}! Linkime daug laimės, sveikatos ir įkvėpimo.',
      DEFAULT_GIF,
      nowIso
    );
    row = db
      .prepare('SELECT * FROM guild_settings WHERE guild_id = ?')
      .get(guildId);
  }

  return row;
}

function updateGreetTime(guildId, greetTime) {
  const settings = getGuildSettings(guildId);
  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE guild_settings
    SET greet_time = ?, updated_at = ?
    WHERE guild_id = ?
  `).run(greetTime, nowIso, guildId);
  return { ...settings, greet_time: greetTime };
}

function updateGreetingTemplate(guildId, message, gifUrl) {
  const settings = getGuildSettings(guildId);
  const nextMessage = message !== null && message !== undefined ? message : settings.greeting_message;
  const nextGif = gifUrl !== null && gifUrl !== undefined ? gifUrl : settings.gif_url;
  const nowIso = new Date().toISOString();

  db.prepare(`
    UPDATE guild_settings
    SET greeting_message = ?, gif_url = ?, updated_at = ?
    WHERE guild_id = ?
  `).run(nextMessage, nextGif, nowIso, guildId);

  return getGuildSettings(guildId);
}

function upsertBirthday(guildId, userId, month, day, birthYear) {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO birthdays (guild_id, user_id, month, day, birth_year, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      month = excluded.month,
      day = excluded.day,
      birth_year = excluded.birth_year,
      updated_at = excluded.updated_at
  `).run(guildId, userId, month, day, birthYear ?? null, nowIso);
}

function deleteBirthday(guildId, userId) {
  const info = db
    .prepare('DELETE FROM birthdays WHERE guild_id = ? AND user_id = ?')
    .run(guildId, userId);
  return info.changes > 0;
}

function getBirthday(guildId, userId) {
  return db
    .prepare('SELECT * FROM birthdays WHERE guild_id = ? AND user_id = ?')
    .get(guildId, userId);
}

function listBirthdays(guildId) {
  return db
    .prepare('SELECT * FROM birthdays WHERE guild_id = ? ORDER BY month ASC, day ASC')
    .all(guildId);
}

function hasGreetedToday(guildId, userId, dateKey) {
  const row = db
    .prepare('SELECT 1 FROM greeting_logs WHERE guild_id = ? AND user_id = ? AND greet_date = ?')
    .get(guildId, userId, dateKey);
  return Boolean(row);
}

function markGreetedToday(guildId, userId, dateKey) {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO greeting_logs (guild_id, user_id, greet_date, sent_at)
    VALUES (?, ?, ?, ?)
  `).run(guildId, userId, dateKey, nowIso);

  db.prepare(`
    UPDATE birthdays
    SET last_greeted_date = ?
    WHERE guild_id = ? AND user_id = ?
  `).run(dateKey, guildId, userId);
}

module.exports = {
  db,
  getGuildSettings,
  updateGreetTime,
  updateGreetingTemplate,
  upsertBirthday,
  deleteBirthday,
  getBirthday,
  listBirthdays,
  hasGreetedToday,
  markGreetedToday
};
