const db = require('./db');
const { getZonedNow, isBirthdayToday, isTimeReached } = require('./time');
const { buildBirthdayEmbed } = require('./embeds');

function calculateAge(birthYear, nowYear) {
  if (!birthYear) return null;
  const age = nowYear - birthYear;
  return age > 0 && age < 130 ? age : null;
}

/**
 * Sinchronizuoja „Jubiliatas“ rolę visiems serverio nariams:
 * - Uždėda, jei šiandien gimtadienis
 * - Nuima, jei šiandien nebe gimtadienis
 */
async function syncJubiliatasRoles(guild, roleId) {
  if (!roleId) return { added: 0, removed: 0, skipped: true };

  const role = await guild.roles.fetch(roleId).catch(() => null);
  if (!role) {
    console.warn(`[Rolė] Nerasta rolė su ID ${roleId} serveryje ${guild.name}`);
    return { added: 0, removed: 0, error: 'ROLE_NOT_FOUND' };
  }

  const now = getZonedNow();
  const birthdays = db.listBirthdays(guild.id);
  const todayIds = new Set(
    birthdays
      .filter((b) => isBirthdayToday(b.month, b.day, now))
      .map((b) => b.user_id)
  );

  const members = await guild.members.fetch().catch(() => null);
  if (!members) {
    console.warn(`[Rolė] Nepavyko gauti narių sąrašo serveryje ${guild.name}`);
    return { added: 0, removed: 0, error: 'MEMBERS_FETCH_FAILED' };
  }

  let added = 0;
  let removed = 0;

  // Uždėti šiandienos jubiliatams
  for (const userId of todayIds) {
    const member = members.get(userId);
    if (!member) continue;
    if (!member.roles.cache.has(roleId)) {
      try {
        await member.roles.add(role, 'Gimtadienio diena – Jubiliatas rolė');
        added++;
      } catch (err) {
        console.error(`[Rolė] Nepavyko uždėti rolės ${userId}:`, err.message);
      }
    }
  }

  // Nuimti tiems, kuriems šiandien nebėra gimtadienis
  for (const [, member] of members) {
    if (member.roles.cache.has(roleId) && !todayIds.has(member.id)) {
      try {
        await member.roles.remove(role, 'Gimtadienio diena baigėsi');
        removed++;
      } catch (err) {
        console.error(`[Rolė] Nepavyko nuimti rolės ${member.id}:`, err.message);
      }
    }
  }

  return { added, removed };
}

/**
 * Patikrina ir išsiunčia dienos sveikinimus (su apsauga nuo dublikatų)
 */
async function checkAndSendGreetings(guild, channelId, roleId, { force = false } = {}) {
  const now = getZonedNow();
  const settings = db.getGuildSettings(guild.id);

  if (!force && !isTimeReached(now.timeKey, settings.greet_time)) {
    return { sent: 0 };
  }

  const birthdays = db.listBirthdays(guild.id);
  const dueToday = birthdays.filter((b) => {
    if (!isBirthdayToday(b.month, b.day, now)) return false;
    if (!force && db.hasGreetedToday(guild.id, b.user_id, now.dateKey)) return false;
    return true;
  });

  if (dueToday.length === 0) return { sent: 0 };

  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    console.warn(`[Sveikinimas] Nerastas tekstinis kanalas ${channelId}`);
    return { sent: 0, error: 'CHANNEL_NOT_FOUND' };
  }

  let sent = 0;

  for (const entry of dueToday) {
    const member = await guild.members.fetch(entry.user_id).catch(() => null);
    const userMention = member ? `<@${entry.user_id}>` : `Vartotojas (${entry.user_id})`;
    const age = calculateAge(entry.birth_year, now.year);

    const embed = buildBirthdayEmbed({
      guildName: guild.name,
      userMention,
      templateText: settings.greeting_message,
      gifUrl: settings.gif_url,
      ageText: age,
      isTest: false
    });

    try {
      await channel.send({
        content: member ? `${userMention}` : undefined,
        embeds: [embed]
      });
      db.markGreetedToday(guild.id, entry.user_id, now.dateKey);
      sent++;
    } catch (err) {
      console.error(`[Sveikinimas] Nepavyko išsiųsti ${entry.user_id}:`, err.message);
    }
  }

  // Papildomai užtikriname, kad rolė būtų uždėta
  if (roleId) {
    await syncJubiliatasRoles(guild, roleId);
  }

  return { sent };
}

module.exports = {
  calculateAge,
  syncJubiliatasRoles,
  checkAndSendGreetings
};
