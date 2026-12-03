import { PermissionFlagsBits } from 'discord.js';
import { isOwner } from './env.js';
import { UserError } from './errors.js';

export function hasAdminRole(member, settings) {
  if (member.id === member.guild.ownerId) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return !!settings.adminRoleId && member.roles.cache.has(settings.adminRoleId);
}

export function hasStaffRole(member, settings) {
  if (hasAdminRole(member, settings)) return true;
  return settings.staffRoleIds.some((roleId) => member.roles.cache.has(roleId));
}

export function assertAccess(member, command, settings) {
  if (command.ownerOnly && !isOwner(member.id)) {
    throw new UserError('Bu komut sadece bot sahibine acik.');
  }

  if (isOwner(member.id)) return;

  const admin = hasAdminRole(member, settings);
  const staff = hasStaffRole(member, settings);

  if (command.requireRole === 'admin' && !admin) {
    throw new UserError(
      settings.adminRoleId
        ? 'Bu komut icin yonetici rolune veya Administrator iznine sahip olmalisin.'
        : 'Bu komut icin Administrator izni veya ayarlanmis bir yonetici rolu gerekli.',
    );
  }

  if (command.requireRole === 'staff' && !staff) {
    throw new UserError(
      settings.adminRoleId || settings.staffRoleIds.length
        ? 'Bu komut icin yetkili rolune sahip olmalisin.'
        : 'Once `/kurulum` ile yetkili rollerini ayarla.',
    );
  }

  if (command.requiredPerms?.length && !admin && !member.permissions.has(command.requiredPerms)) {
    throw new UserError('Bu komutu kullanmak icin gerekli Discord izinlerin yok.');
  }
}

export function assertHierarchy(actor, target, botMember) {
  if (target.id === actor.id) {
    throw new UserError('Bu islemi kendine uygulayamazsin.');
  }
  if (target.id === target.client.user?.id) {
    throw new UserError('Bu islemi bota uygulayamazsin.');
  }
  if (target.id === target.guild.ownerId) {
    throw new UserError('Sunucu sahibine islem yapilamaz.');
  }
  if (!botMember) {
    throw new UserError('Botun sunucudaki uye bilgisi alinamadi.');
  }
  if (actor.id !== actor.guild.ownerId && actor.roles.highest.position <= target.roles.highest.position) {
    throw new UserError('Hedefin en yuksek rolu senin rolunun ustunde veya esit.');
  }
  if (botMember.roles.highest.position <= target.roles.highest.position) {
    throw new UserError('Hedefin en yuksek rolu botun rolunun ustunde veya esit.');
  }
}

export function checkCooldown(client, memberId, command) {
  if (!command.cooldownMs) return;
  const key = `${memberId}:${command.name}`;
  const now = Date.now();
  const until = client.cooldowns.get(key) ?? 0;
  if (now < until) {
    throw new UserError(`Bu komut icin ${Math.ceil((until - now) / 1000)} saniye beklemelisin.`);
  }
  client.cooldowns.set(key, now + command.cooldownMs);
}
