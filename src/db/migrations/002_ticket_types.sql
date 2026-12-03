DELETE FROM ticket_types WHERE key = 'sikayet' AND label = 'Sikayet';
DELETE FROM ticket_types WHERE key = 'itiraz' AND label = 'Itiraz';

UPDATE ticket_types
SET key = 'reklam', label = 'Reklam', emoji = '📣', description = 'Sunucu veya proje reklamı', sort = 0
WHERE key = 'destek' AND label = 'Destek' AND description = 'Genel destek ve sorular';

INSERT OR IGNORE INTO ticket_types (guild_id, key, label, emoji, description, staff_role_id, sort)
SELECT guild_id, 'destek', 'Genel Destek', '🎫', 'Genel destek ve sorular', staff_role_id, 1
FROM ticket_types WHERE key = 'reklam';

INSERT OR IGNORE INTO ticket_types (guild_id, key, label, emoji, description, staff_role_id, sort)
SELECT guild_id, 'ekip', 'Ekip Alım', '🤝', 'Ekip başvurusu', staff_role_id, 2
FROM ticket_types WHERE key = 'reklam';
