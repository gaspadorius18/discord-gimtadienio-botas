require('dotenv').config();
const {
  Client,
  GatewayIntentBits,
  PermissionFlagsBits
} = require('discord.js');

const db = require('./db');
const { getZonedNow, parseBirthdayInput } = require('./time');
const { buildBirthdayEmbed } = require('./embeds');
const {
  calculateAge,
  syncJubiliatasRoles,
  checkAndSendGreetings
} = require('./birthdayService');

const TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = process.env.BIRTHDAY_CHANNEL_ID;
const ROLE_ID = process.env.JUBILIATAS_ROLE_ID;

if (!TOKEN || !CHANNEL_ID) {
  console.error('Būtina nurodyti DISCORD_TOKEN ir BIRTHDAY_CHANNEL_ID aplinkos kintamuosius.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

let lastMidnightSyncDate = null;

async function runSchedulerTick() {
  const now = getZonedNow();

  for (const [, guild] of client.guilds.cache) {
    // 00:00 rolės sinchronizavimas (uždėjimas / nuėmimas)
    if (now.hour === 0 && now.minute === 0 && lastMidnightSyncDate !== now.dateKey) {
      await syncJubiliatasRoles(guild, ROLE_ID);
      lastMidnightSyncDate = now.dateKey;
    }

    // Sveikinimų tikrinimas
    await checkAndSendGreetings(guild, CHANNEL_ID, ROLE_ID, { force: false });
  }
}

client.once('ready', async () => {
  console.log(`Prisijungta kaip ${client.user.tag} (${process.env.TZ || 'Europe/Vilnius'})`);

  // Startup / perkrovimo patikra
  for (const [, guild] of client.guilds.cache) {
    await syncJubiliatasRoles(guild, ROLE_ID);
    await checkAndSendGreetings(guild, CHANNEL_ID, ROLE_ID, { force: false });
  }

  // Tikriname kas 60 sek.
  setInterval(() => {
    runSchedulerTick().catch((err) =>
      console.error('[Scheduler] Klaida:', err.message)
    );
  }, 60 * 1000);
});

// ! komanda gimtadienio registravimui
client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  const content = message.content.trim();
  const match = content.match(/^!gimtadienis(?:\s+(.+))?$/i);
  if (!match) return;

  const rawDate = match[1];
  if (!rawDate) {
    await message.reply(
      'Naudojimas: `!gimtadienis DD-MM` arba `!gimtadienis DD-MM-YYYY` (pvz., `!gimtadienis 15-05` arba `!gimtadienis 15-05-1998`).'
    );
    return;
  }

  const parsed = parseBirthdayInput(rawDate);
  if (!parsed) {
    await message.reply(
      'Neteisingas datos formatas. Naudok `DD-MM` arba `DD-MM-YYYY` (pvz., `05-11` arba `05-11-2000`).'
    );
    return;
  }

  db.upsertBirthday(
    message.guild.id,
    message.author.id,
    parsed.month,
    parsed.day,
    parsed.birthYear
  );

  // Jei šiandien jo gimtadienis – iškart sinchronizuojame rolę
  if (ROLE_ID) {
    await syncJubiliatasRoles(message.guild, ROLE_ID);
  }

  await message.reply(
    `Tavo gimtadienis išsaugotas: **${parsed.display}** (jei registravai anksčiau, įrašas saugiai atnaujintas).`
  );
});

// Slash komandos
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || !interaction.guild) return;

  const guild = interaction.guild;
  const guildId = guild.id;

  try {
    if (interaction.commandName === 'sveikinimas') {
      const sub = interaction.options.getSubcommand();
      const settings = db.getGuildSettings(guildId);

      if (sub === 'perziureti') {
        const preview = buildBirthdayEmbed({
          guildName: guild.name,
          userMention: `<@${interaction.user.id}>`,
          templateText: settings.greeting_message,
          gifUrl: settings.gif_url,
          ageText: 25,
          isTest: true
        });

        await interaction.reply({
          content: `Dabartinis siuntimo laikas: **${settings.greet_time}** (Europe/Vilnius)`,
          embeds: [preview],
          ephemeral: true
        });
        return;
      }

      if (sub === 'redaguoti') {
        const newText = interaction.options.getString('tekstas');
        const newGif = interaction.options.getString('gif_url');

        if (newGif && !/^https?:\/\//i.test(newGif)) {
          await interaction.reply({
            content: 'GIF nuoroda turi prasidėti `https://` arba `http://`.',
            ephemeral: true
          });
          return;
        }

        const updated = db.updateGreetingTemplate(guildId, newText, newGif);
        await interaction.reply({
          content: `Sveikinimo šablonas atnaujintas.\nGIF: ${updated.gif_url}`,
          ephemeral: true
        });
        return;
      }
    }

    if (interaction.commandName === 'gimtadienio-laikas') {
      const timeStr = interaction.options.getString('laikas', true).trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr)) {
        await interaction.reply({
          content: 'Neteisingas laiko formatas. Naudok `HH:MM` (pvz., `09:00` arba `18:30`).',
          ephemeral: true
        });
        return;
      }

      db.updateGreetTime(guildId, timeStr);
      await interaction.reply({
        content: `Kasdienis sveikinimo laikas nustatytas į **${timeStr}** (Europe/Vilnius).`,
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === 'admin-gimtadienis') {
      const sub = interaction.options.getSubcommand();
      const targetUser = interaction.options.getUser('vartotojas', true);

      if (sub === 'trinti') {
        const deleted = db.deleteBirthday(guildId, targetUser.id);
        if (ROLE_ID) await syncJubiliatasRoles(guild, ROLE_ID);
        await interaction.reply({
          content: deleted
            ? `Ištrintas <@${targetUser.id}> gimtadienio įrašas.`
            : `Vartotojas <@${targetUser.id}> neturėjo įrašyto gimtadienio.`,
          ephemeral: true
        });
        return;
      }

      const rawDate = interaction.options.getString('data', true);
      const parsed = parseBirthdayInput(rawDate);
      if (!parsed) {
        await interaction.reply({
          content: 'Neteisingas datos formatas. Naudok `DD-MM` arba `DD-MM-YYYY`.',
          ephemeral: true
        });
        return;
      }

      db.upsertBirthday(guildId, targetUser.id, parsed.month, parsed.day, parsed.birthYear);
      if (ROLE_ID) await syncJubiliatasRoles(guild, ROLE_ID);

      await interaction.reply({
        content: `Vartotojo <@${targetUser.id}> gimtadienis ${sub === 'prideti' ? 'pridėtas' : 'atnaujintas'}: **${parsed.display}**.`,
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === 'gimtadieniai') {
      const rows = db.listBirthdays(guildId);
      if (rows.length === 0) {
        await interaction.reply({
          content: 'Serveryje dar nėra užregistruotų gimtadienių.',
          ephemeral: true
        });
        return;
      }

      const lines = rows.map((r, idx) => {
        const dd = String(r.day).padStart(2, '0');
        const mm = String(r.month).padStart(2, '0');
        const yr = r.birth_year ? `-${r.birth_year}` : '';
        return `${idx + 1}. <@${r.user_id}> — **${dd}-${mm}${yr}**`;
      });

      const chunks = [];
      let current = '';
      for (const line of lines) {
        if ((current + '\n' + line).length > 1900) {
          chunks.push(current);
          current = line;
        } else {
          current = current ? `${current}\n${line}` : line;
        }
      }
      if (current) chunks.push(current);

      await interaction.reply({
        content: `**Gimtadienių sąrašas (${rows.length}):**\n${chunks[0]}`,
        ephemeral: true
      });

      for (let i = 1; i < chunks.length; i++) {
        await interaction.followUp({ content: chunks[i], ephemeral: true });
      }
      return;
    }

    if (interaction.commandName === 'gimtadienis-testas') {
      const targetUser = interaction.options.getUser('vartotojas') || interaction.user;
      const settings = db.getGuildSettings(guildId);
      const entry = db.getBirthday(guildId, targetUser.id);
      const now = getZonedNow();
      const age = entry ? calculateAge(entry.birth_year, now.year) : null;

      const embed = buildBirthdayEmbed({
        guildName: guild.name,
        userMention: `<@${targetUser.id}>`,
        templateText: settings.greeting_message,
        gifUrl: settings.gif_url,
        ageText: age,
        isTest: true
      });

      const roleStatus = ROLE_ID
        ? (await guild.roles.fetch(ROLE_ID).catch(() => null))
          ? 'Rolė rasta'
          : 'Rolė NERASTA'
        : 'JUBILIATAS_ROLE_ID nenustatytas';

      await interaction.reply({
        content: `Testas atliktas (${roleStatus}, laikas: ${settings.greet_time}, TZ: ${now.dateKey} ${now.timeKey}).`,
        embeds: [embed],
        ephemeral: true
      });
    }
  } catch (err) {
    console.error('[Komanda] Klaida:', err);
    const payload = {
      content: 'Įvyko klaida vykdant komandą. Patikrink boto teises ir Railway logus.',
      ephemeral: true
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload).catch(() => {});
    } else {
      await interaction.reply(payload).catch(() => {});
    }
  }
});

client.login(TOKEN);
