import { ButtonStyle, PermissionFlagsBits } from 'discord.js';
import { BRAND, button, panel, row } from '../../core/ui/kit.js';
import { LOG_KIND_LABELS, LOG_KINDS } from '../../db/repos/logConfig.js';
import { logStatus, setupLogChannels } from './setup.js';

const logkur = {
  name: 'logkur',
  description: 'Tum log kanallarini yonetici rolune ozel olarak olusturur',
  category: 'log',
  requireRole: 'admin',
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  defer: 'public',
  async execute(ctx) {
    const result = await setupLogChannels(ctx.guild, ctx.member.id);

    await ctx.reply({
      components: [
        panel({
          accent: result.created.length ? BRAND.success : BRAND.info,
          title: 'Log kurulumu tamamlandi',
          fields: [
            ['Kategori', `${result.categoryName}${result.categoryCreated ? ' (yeni)' : ' (mevcut)'}`],
            ['Olusturulan', result.created.length ? result.created.map((name) => `#${name}`).join(', ') : 'yok'],
            ['Korunan', result.reused.length ? result.reused.map((name) => `#${name}`).join(', ') : 'yok'],
            ['Erisim', ctx.settings.adminRoleId ? 'Yonetici rolu + bot' : 'Administrator yetkisi olanlar + bot'],
          ],
          footer: result.roleRefreshed
            ? 'Yonetici rolunun kanal izinleri de guncellendi.'
            : 'Yonetici rolu secmek icin /kurulum kullanabilirsin; sart degil.',
        }),
      ],
    });
  },
};

const logsil = {
  name: 'logsil',
  description: 'Log kanallarini ve log ayarlarini siler',
  category: 'log',
  requireRole: 'admin',
  requiredPerms: [PermissionFlagsBits.ManageChannels],
  async execute(ctx) {
    const status = logStatus(ctx.guild.id);
    const configured = status.filter((entry) => entry.channelId);

    if (!configured.length) {
      await ctx.reply({
        components: [
          panel({
            accent: BRAND.warning,
            title: 'Log kanali yok',
            body: 'Silinecek bir log kanali bulunamadi.',
          }),
        ],
        ephemeral: true,
      });
      return;
    }

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.danger,
          title: 'Loglari sil',
          body: 'Bu islem **6 log kanalini ve tum log ayarlarini** kalici olarak siler. Geri alinamaz.',
          fields: [['Silinecek kanallar', configured.map((entry) => `<#${entry.channelId}>`).join(', ')]],
          rows: [
            row(
              button('log:delete', 'Kalici olarak sil', ButtonStyle.Danger),
              button('log:cancel', 'Iptal', ButtonStyle.Secondary),
            ),
          ],
          footer: 'Silme islemi geri alinamaz.',
        }),
      ],
      ephemeral: true,
    });
  },
};

const logdurum = {
  name: 'logdurum',
  description: 'Log kanallarinin durumunu gosterir',
  category: 'log',
  requireRole: 'admin',
  async execute(ctx) {
    const status = logStatus(ctx.guild.id);
    const lines = status.map((entry) =>
      entry.channelId ? `**${entry.label}** <#${entry.channelId}>` : `**${entry.label}** *ayarlanmadi*`,
    );

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.primary,
          title: 'Log durumu',
          body: lines.join('\n'),
          fields: [
            ['Toplam', `${status.filter((entry) => entry.channelId).length}/${LOG_KINDS.length}`],
          ],
          footer: 'Kurulum icin /logkur',
        }),
      ],
      ephemeral: true,
    });
  },
};

export const logCommands = [logkur, logsil, logdurum];

export function logStatusSummary() {
  return LOG_KINDS.map((kind) => LOG_KIND_LABELS[kind]).join(', ');
}
