require('dotenv').config();
const { REST, Routes, SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

const commands = [
  new SlashCommandBuilder()
    .setName('sveikinimas')
    .setDescription('Peržiūrėti arba redaguoti gimtadienio sveikinimo šabloną')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName('perziureti').setDescription('Parodo dabartinį sveikinimo tekstą ir GIF')
    )
    .addSubcommand((sub) =>
      sub
        .setName('redaguoti')
        .setDescription('Pakeičia sveikinimo tekstą ir/ar GIF nuorodą')
        .addStringOption((opt) =>
          opt
            .setName('tekstas')
            .setDescription('Tekstas (naudok {user} paminėjimui, {age} amžiui)')
            .setRequired(false)
        )
        .addStringOption((opt) =>
          opt
            .setName('gif_url')
            .setDescription('Tiesioginė GIF nuoroda (https://...)')
            .setRequired(false)
        )
    ),

  new SlashCommandBuilder()
    .setName('gimtadienio-laikas')
    .setDescription('Nustato kasdienio sveikinimo laiką (Europe/Vilnius)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((opt) =>
      opt
        .setName('laikas')
        .setDescription('Formatas HH:MM, pvz. 09:00 arba 18:30')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('admin-gimtadienis')
    .setDescription('Pridėti, redaguoti arba trinti vartotojo gimtadienį')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('prideti')
        .setDescription('Pridėti arba atnaujinti vartotojo gimtadienį')
        .addUserOption((opt) =>
          opt.setName('vartotojas').setDescription('Narys').setRequired(true)
        )
        .addStringOption((opt) =>
          opt.setName('data').setDescription('DD-MM arba DD-MM-YYYY').setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('redaguoti')
        .setDescription('Redaguoti vartotojo gimtadienį')
        .addUserOption((opt) =>
          opt.setName('vartotojas').setDescription('Narys').setRequired(true)
        )
        .addStringOption((opt) =>
          opt.setName('data').setDescription('Nauja data DD-MM arba DD-MM-YYYY').setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('trinti')
        .setDescription('Ištrinti vartotojo gimtadienį')
        .addUserOption((opt) =>
          opt.setName('vartotojas').setDescription('Narys').setRequired(true)
        )
    ),

  new SlashCommandBuilder()
    .setName('gimtadieniai')
    .setDescription('Parodo visų užregistruotų gimtadienių sąrašą (tik administratoriams)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('gimtadienis-testas')
    .setDescription('Ištestuoja sveikinimo embed, GIF ir Jubiliatas rolės patikrą')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption((opt) =>
      opt
        .setName('vartotojas')
        .setDescription('Pasirinktinai: kuriam nariui testuoti')
        .setRequired(false)
    )
].map((c) => c.toJSON());

async function main() {
  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.CLIENT_ID;
  const guildId = process.env.GUILD_ID;

  if (!token || !clientId) {
    console.error('Trūksta DISCORD_TOKEN arba CLIENT_ID.');
    process.exit(1);
  }

  const rest = new REST({ version: '10' }).setToken(token);

  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
    console.log(`Sėkmingai užregistruotos ${commands.length} komandos serveryje ${guildId}.`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body: commands });
    console.log(`Sėkmingai užregistruotos ${commands.length} globalios komandos.`);
  }
}

main().catch((err) => {
  console.error('Komandų registravimo klaida:', err);
  process.exit(1);
});
