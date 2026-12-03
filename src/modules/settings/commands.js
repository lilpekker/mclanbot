import { ButtonStyle, PermissionFlagsBits } from 'discord.js';
import { BRAND, button, panel, row } from '../../core/ui/kit.js';
import { UserError } from '../../core/errors.js';
import { formatDuration, parseDuration } from '../../core/time.js';
import {
  DEFAULT_GOODBYE_TEMPLATE,
  DEFAULT_WELCOME_TEMPLATE,
  getSettings,
  setEscalationStep,
  updateSettings,
} from '../../db/repos/settings.js';
import { getTicketType, upsertTicketType } from '../../db/repos/tickets.js';
import { config } from '../../core/config.js';

function roleRef(id) {
  return id ? `<@&${id}>` : '*ayarlanmadi*';
}

function channelRef(id) {
  return id ? `<#${id}>` : '*ayarlanmadi*';
}

function settingsBody(settings) {
  const staff = settings.staffRoleIds.length
    ? settings.staffRoleIds.map((id) => `<@&${id}>`).join(', ')
    : '*ayarlanmadi*';

  return [
    `**Prefix** \`${settings.prefix}\``,
    `**Yönetici rolü** ${roleRef(settings.adminRoleId)}`,
    `**Yetkili rolleri** ${staff}`,
    `**Karşılama kanalı** ${channelRef(settings.welcomeChannelId ?? settings.goodbyeChannelId)}`,
    `**Otomatik rol** ${roleRef(settings.autoRoleId)}`,
    `**Log kategorisi** ${channelRef(settings.logCategoryId)}`,
    `**Ticket kategorisi** ${channelRef(settings.ticketCategoryId)}`,
    `**Ek saklama** ${settings.attachmentRetentionDays} gün`,
    `**Uyarı eşikleri** ${settings.warnEscalation.map((step) => `${step.warns}->${formatDuration(step.durationMs)}`).join(', ')}`,
    `**Ses kuralları** AFK ${settings.voiceRules.excludeAfk ? 'hariç' : 'dahil'}, min ${settings.voiceRules.minSessionSec}sn, self-mute ${settings.voiceRules.countSelfMute ? 'say' : 'sayma'}, self-deaf ${settings.voiceRules.countSelfDeaf ? 'say' : 'sayma'}`,
  ].join('\n');
}

function refresh(ctx) {
  return ctx.client.refreshSettings(ctx.guild.id);
}

function updateAndReply(ctx, patch, title, body) {
  const settings = updateSettings(ctx.guild.id, patch);
  refresh(ctx);
  return ctx.reply({
    components: [
      panel({
        accent: BRAND.success,
        title,
        body,
        fields: body ? undefined : [['Guncel ayar', settingsBody(settings)]],
      }),
    ],
    ephemeral: true,
  });
}

const setup = {
  name: 'kurulum',
  aliases: ['setup'],
  description: 'Botun temel ayarlarini adim adim yapilandirir',
  category: 'ayar',
  requireRole: 'admin',
  async execute(ctx) {
    const settings = ctx.settings;

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.primary,
          title: `${config.botName} kurulumu`,
          body: 'Asagidaki butonlardan birini sec. Her adim tek tek kaydedilir; yarida birakirsan kaldigin yerden devam edebilirsin.',
          fields: [
            ['Yönetici rolü', roleRef(settings.adminRoleId)],
            ['Yetkili rolleri', settings.staffRoleIds.length ? `${settings.staffRoleIds.length} rol` : '*ayarlanmadı*'],
            ['Karşılama kanalı', channelRef(settings.welcomeChannelId)],
            ['Ticket kategorisi', channelRef(settings.ticketCategoryId)],
            ['Loglar', settings.logCategoryId ? 'kurulu' : 'kurulmadı'],
          ],
          rows: [
            row(
              button('setup:select:admin', 'Yönetici Rolü', ButtonStyle.Primary),
              button('setup:select:staff', 'Yetkili Rolleri', ButtonStyle.Secondary),
              button('setup:log', 'Log Kur', ButtonStyle.Success),
            ),
            row(
              button('setup:select:welcome', 'Karşılama Kanalı', ButtonStyle.Secondary),
              button('setup:select:autorole', 'Otomatik Rol', ButtonStyle.Secondary),
              button('setup:select:ticketcat', 'Ticket Kategorisi', ButtonStyle.Secondary),
            ),
            row(
              button('setup:ticketpanel', 'Ticket Paneli Kur', ButtonStyle.Success),
              button('setup:help', 'Nasıl Çalışır?', ButtonStyle.Secondary),
            ),
          ],
          footer: 'Yönetici rolü opsiyonel: seçmezsen Administrator yetkisi olanlar kullanır ve logları görür.',
        }),
      ],
      ephemeral: true,
    });
  },
};

const showSettings = {
  name: 'ayarlar',
  aliases: ['settings'],
  description: 'Mevcut bot ayarlarini gosterir',
  category: 'ayar',
  requireRole: 'admin',
  async execute(ctx) {
    await ctx.reply({
      components: [
        panel({
          accent: BRAND.info,
          title: `${config.botName} ayarlari`,
          body: settingsBody(getSettings(ctx.guild.id)),
          footer: 'Degistirmek icin ilgili komutu kullan veya /kurulum.',
        }),
      ],
      ephemeral: true,
    });
  },
};

const prefix = {
  name: 'prefix',
  description: 'Prefix komutlarinin on ekini degistirir',
  category: 'ayar',
  requireRole: 'admin',
  options: [{ name: 'deger', description: 'Yeni prefix (1-5 karakter)', type: 'string', required: true }],
  args: [{ name: 'deger', type: 'string' }],
  async execute(ctx) {
    const value = String(ctx.args.deger ?? '').trim();
    if (!value || value.length > 5 || /\s/.test(value)) {
      throw new UserError('Prefix 1-5 karakter olmali ve bosluk icermemeli.');
    }
    await updateAndReply(ctx, { prefix: value }, 'Prefix guncellendi', `Yeni prefix: \`${value}\``);
  },
};

const welcome = {
  name: 'hosgeldin',
  aliases: ['welcome'],
  description: 'Karşılama kanalını (hoş geldin + güle güle) ve hoş geldin şablonunu ayarlar',
  category: 'ayar',
  requireRole: 'admin',
  options: [
    { name: 'kanal', description: 'Hoş geldin ve güle güle mesajlarının gideceği kanal', type: 'channel', required: true },
    { name: 'sablon', description: 'Mesaj şablonu ({mention}, {user}, {server}, {memberCount})', type: 'string' },
    { name: 'sifirla', description: 'Şablonu varsayılana döndür', type: 'boolean' },
  ],
  args: [
    { name: 'kanal', type: 'channel' },
    { name: 'sablon', type: 'string', rest: true, optional: true },
  ],
  async execute(ctx) {
    const channelId = typeof ctx.args.kanal === 'string' ? ctx.args.kanal : ctx.args.kanal?.id;
    if (!channelId) throw new UserError('Kanal belirt.');

    const template = ctx.args.sifirla ? DEFAULT_WELCOME_TEMPLATE : ctx.args.sablon;

    await updateAndReply(
      ctx,
      { welcomeChannelId: channelId, goodbyeChannelId: channelId, ...(template ? { welcomeTemplate: template } : {}) },
      'Karşılama kanalı güncellendi',
      `Kanal: <#${channelId}>\nŞablon: ${template ?? 'mevcut şablon korundu'}`,
    );
  },
};

const goodbye = {
  name: 'gulegule',
  aliases: ['goodbye'],
  description: 'Güle güle şablonunu ayarlar (kanal, karşılama kanalıyla aynıdır)',
  category: 'ayar',
  requireRole: 'admin',
  options: [
    { name: 'kanal', description: 'Güle güle mesajlarının gideceği kanal', type: 'channel', required: true },
    { name: 'sablon', description: 'Mesaj şablonu ({user}, {server}, {memberCount})', type: 'string' },
    { name: 'sifirla', description: 'Şablonu varsayılana döndür', type: 'boolean' },
  ],
  args: [
    { name: 'kanal', type: 'channel' },
    { name: 'sablon', type: 'string', rest: true, optional: true },
  ],
  async execute(ctx) {
    const channelId = typeof ctx.args.kanal === 'string' ? ctx.args.kanal : ctx.args.kanal?.id;
    if (!channelId) throw new UserError('Kanal belirt.');

    const template = ctx.args.sifirla ? DEFAULT_GOODBYE_TEMPLATE : ctx.args.sablon;

    await updateAndReply(
      ctx,
      { welcomeChannelId: channelId, goodbyeChannelId: channelId, ...(template ? { goodbyeTemplate: template } : {}) },
      'Güle güle şablonu güncellendi',
      `Kanal: <#${channelId}>\nŞablon: ${template ?? 'mevcut şablon korundu'}`,
    );
  },
};

const autoRole = {
  name: 'otorol',
  description: 'Sunucuya katilanlara verilecek rolu ayarlar (bos birak = kaldir)',
  category: 'ayar',
  requireRole: 'admin',
  options: [{ name: 'rol', description: 'Otomatik verilecek rol', type: 'role' }],
  args: [{ name: 'rol', type: 'role', optional: true }],
  async execute(ctx) {
    const role = ctx.args.rol;
    const roleId = role ? (typeof role === 'string' ? role : role.id) : null;

    if (roleId) {
      const roleObject = ctx.guild.roles.cache.get(roleId);
      if (!roleObject) throw new UserError('Rol bulunamadi.');
      if (roleObject.managed) throw new UserError('Bot tarafindan yonetilen bir rol atanamaz.');
    }

    await updateAndReply(
      ctx,
      { autoRoleId: roleId },
      roleId ? 'Otomatik rol ayarlandi' : 'Otomatik rol kaldirildi',
      roleId ? `Rol: <@&${roleId}>` : 'Yeni uyelere rol verilmeyecek.',
    );
  },
};

const adminRole = {
  name: 'yonetici-rol',
  description: 'Yonetici rolunu ayarlar (bot komutlari ve log erisimi)',
  category: 'ayar',
  requireRole: 'admin',
  options: [{ name: 'rol', description: 'Yonetici rolu', type: 'role', required: true }],
  args: [{ name: 'rol', type: 'role' }],
  async execute(ctx) {
    const role = ctx.args.rol;
    const roleId = role ? (typeof role === 'string' ? role : role.id) : null;
    if (!roleId) throw new UserError('Rol belirt.');

    await updateAndReply(ctx, { adminRoleId: roleId }, 'Yonetici rolu guncellendi', `Rol: <@&${roleId}>`);
  },
};

const staffRole = {
  name: 'yetkili',
  aliases: ['yetkilirol'],
  description: 'Yetkili rollerini ekler veya kaldirir',
  category: 'ayar',
  requireRole: 'admin',
  options: [
    { name: 'rol', description: 'Yetkili rolu', type: 'role', required: true },
    { name: 'ekle', description: 'true = ekle, false = kaldir', type: 'boolean' },
  ],
  args: [
    { name: 'rol', type: 'role' },
    { name: 'ekle', type: 'boolean', optional: true },
  ],
  async execute(ctx) {
    const role = ctx.args.rol;
    const roleId = role ? (typeof role === 'string' ? role : role.id) : null;
    if (!roleId) throw new UserError('Rol belirt.');

    const settings = getSettings(ctx.guild.id);
    const shouldAdd = ctx.args.ekle !== false;
    const roles = new Set(settings.staffRoleIds);

    if (shouldAdd) roles.add(roleId);
    else roles.delete(roleId);

    await updateAndReply(
      ctx,
      { staffRoleIds: [...roles] },
      shouldAdd ? 'Yetkili rolü eklendi' : 'Yetkili rolu kaldirildi',
      `Rol: <@&${roleId}>\nToplam: ${roles.size}`,
    );
  },
};

const retention = {
  name: 'saklama',
  description: 'Silinen mesaj eklerinin kac gun saklanacagini ayarlar',
  category: 'ayar',
  requireRole: 'admin',
  options: [{ name: 'gun', description: '1-365 gun', type: 'integer', required: true, minValue: 1, maxValue: 365 }],
  args: [{ name: 'gun', type: 'integer' }],
  async execute(ctx) {
    const days = Math.min(365, Math.max(1, Number(ctx.args.gun)));
    await updateAndReply(ctx, { attachmentRetentionDays: days }, 'Saklama suresi guncellendi', `${days} gun`);
  },
};

const warnThreshold = {
  name: 'uyari-esik',
  aliases: ['warnesik'],
  description: 'Uyari esiklerini ayarlar (ornek: 3 uyari -> 1h timeout)',
  category: 'ayar',
  requireRole: 'admin',
  options: [
    { name: 'uyari', description: 'Kac uyarida tetiklensin (1-20)', type: 'integer', required: true, minValue: 1, maxValue: 20 },
    { name: 'sure', description: 'Timeout suresi (ornek: 1h)', type: 'string', required: true },
  ],
  args: [
    { name: 'uyari', type: 'integer' },
    { name: 'sure', type: 'duration' },
  ],
  async execute(ctx) {
    const warns = Number(ctx.args.uyari);
    const durationMs = typeof ctx.args.sure === 'number' ? ctx.args.sure : parseDuration(String(ctx.args.sure ?? ''));
    if (!durationMs) throw new UserError('Gecerli bir sure gir. Ornek: `1h`, `1g`.');

    const settings = setEscalationStep(ctx.guild.id, warns, durationMs);
    refresh(ctx);

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Uyari esigi guncellendi',
          body: settings.warnEscalation
            .map((step) => `${step.warns} uyari -> ${formatDuration(step.durationMs)} timeout`)
            .join('\n'),
        }),
      ],
      ephemeral: true,
    });
  },
};

const voiceSettings = {
  name: 'sestop-ayar',
  aliases: ['sesayar'],
  description: 'Ses aktivitesi sayim kurallarini degistirir',
  category: 'ayar',
  requireRole: 'admin',
  options: [
    {
      name: 'kural',
      description: 'Kural',
      type: 'string',
      required: true,
      choices: [
        { name: 'AFK kanalini sayma', value: 'afk' },
        { name: 'Minimum oturum suresi (saniye)', value: 'min-sure' },
        { name: 'Self-mute sayilsin mi', value: 'self-mute' },
        { name: 'Self-deaf sayilsin mi', value: 'self-deaf' },
      ],
    },
    { name: 'deger', description: 'Deger (ornek: haric | 60 | say)', type: 'string', required: true },
  ],
  args: [
    { name: 'kural', type: 'string' },
    { name: 'deger', type: 'string' },
  ],
  async execute(ctx) {
    const rule = String(ctx.args.kural ?? '');
    const raw = String(ctx.args.deger ?? '').trim().toLocaleLowerCase('tr');
    const rules = { ...ctx.settings.voiceRules };

    switch (rule) {
      case 'afk':
        rules.excludeAfk = raw !== 'dahil';
        break;
      case 'min-sure': {
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) throw new UserError('Saniye cinsinden gecerli bir sayi gir.');
        rules.minSessionSec = Math.floor(value);
        break;
      }
      case 'self-mute':
        rules.countSelfMute = ['say', 'sayar', 'evet', 'true', '1'].includes(raw);
        break;
      case 'self-deaf':
        rules.countSelfDeaf = ['say', 'sayar', 'evet', 'true', '1'].includes(raw);
        break;
      default:
        throw new UserError('Gecerli bir kural sec.');
    }

    await updateAndReply(ctx, { voiceRules: rules }, 'Ses kurali guncellendi', JSON.stringify(rules, null, 2));
  },
};

const ticketStaffRole = {
  name: 'ticket-yetkili',
  description: 'Bilet turlerinin yetkili rolunu degistirir',
  category: 'ayar',
  requireRole: 'admin',
  options: [
    {
      name: 'tur',
      description: 'Bilet turu',
      type: 'string',
      required: true,
      choices: [
        { name: 'Reklam', value: 'reklam' },
        { name: 'Genel Destek', value: 'destek' },
        { name: 'Ekip Alım', value: 'ekip' },
      ],
    },
    { name: 'rol', description: 'Yetkili rolu', type: 'role', required: true },
  ],
  args: [
    { name: 'tur', type: 'string' },
    { name: 'rol', type: 'role' },
  ],
  async execute(ctx) {
    const key = String(ctx.args.tur ?? '');
    const role = ctx.args.rol;
    const roleId = role ? (typeof role === 'string' ? role : role.id) : null;
    if (!roleId) throw new UserError('Rol belirt.');

    const type = getTicketType(ctx.guild.id, key);
    if (!type) throw new UserError('Once `/ticketkur` ile bilet turlerini olustur.');

    upsertTicketType({ ...type, staffRoleId: roleId });

    await ctx.reply({
      components: [
        panel({
          accent: BRAND.success,
          title: 'Ticket yetkilisi guncellendi',
          fields: [
            ['Tur', type.label],
            ['Rol', `<@&${roleId}>`],
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};

export const settingsCommands = [
  setup,
  showSettings,
  prefix,
  welcome,
  goodbye,
  autoRole,
  adminRole,
  staffRole,
  retention,
  warnThreshold,
  voiceSettings,
  ticketStaffRole,
];

export const settingsPermissions = [PermissionFlagsBits.ManageGuild];
