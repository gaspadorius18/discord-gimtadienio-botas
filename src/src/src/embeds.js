const { EmbedBuilder } = require('discord.js');

function buildBirthdayEmbed({ guildName, userMention, templateText, gifUrl, ageText, isTest = false }) {
  const formattedText = templateText
    .replaceAll('{user}', userMention)
    .replaceAll('{age}', ageText ? `${ageText} m.` : '');

  const embed = new EmbedBuilder()
    .setColor(0xF59E0B)
    .setTitle(isTest ? 'Testinis gimtadienio sveikinimas' : 'Su gimtadieniu!')
    .setDescription(formattedText)
    .setFooter({ text: guildName })
    .setTimestamp();

  if (gifUrl && /^https?:\/\//i.test(gifUrl)) {
    embed.setImage(gifUrl);
  }

  return embed;
}

module.exports = { buildBirthdayEmbed };
