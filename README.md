# ClanBot (Node.js)

Minecraft klanı sunucuları için tasarlanmış, tek sunucuya kilitli, kapsamlı bir
Discord botu. Moderasyon, ticket sistemi, kanal yönetimi, ses aktivitesi
sıralaması, karşılama/veda panelleri ve ayrı log kanalları tek pakette gelir.

Saf JavaScript (ESM) ile yazılmıştır; TypeScript derleme adımı yoktur.

- **Çalışma ortamı:** Node.js 20 veya üzeri
- **Kütüphane:** discord.js v14
- **Veritabanı:** SQLite (`better-sqlite3`)
<<<<<<< HEAD
- **Yapımcı:** lilpekker
=======
- **Yapımcı:** MrTadam / lilpekker
>>>>>>> dfea983e2131c5946cf3ea89aba0f92fc57cc7fa

---

## Özellikler

| Modül | Ne yapar |
|---|---|
| Moderasyon | ban / unban / kick / timeout (mute) / unmute / warn / geçmiş / uyarı sil / purge / slowmode. Her işlem dava numarası alır, hedefe DM gider, log kanalına düşer. |
| Uyarı tırmanması | 3 uyarı → 1 saat, 5 uyarı → 1 gün timeout (eşikler ayarlanabilir). |
| Kanal yönetimi | kilit / kilit aç (izinler birebir geri yüklenir), kanal oluştur / sil. |
| Ticket | Panel + tür seçimi (Reklam / Genel Destek / Ekip Alım) + modal + özel kanal + üstlenme + üye ekleme + transcript + hareketsizlik kapatma. |
| Sestop | Ses kanalında geçirilen gerçek süreye göre günlük/haftalık/aylık/tüm zamanlar sıralaması ve kişisel istatistik. |
| Ses moderasyonu | Ses kanalından çıkarma, sunucu mute / unmute. |
| Loglama | `mod-log`, `uye-log`, `mesaj-log`, `ses-log`, `sunucu-log`, `ticket-log`. Silinen mesajların içeriği ve ekleri arşivlenir. |
| Karşılama | Hoş geldin / güle güle panelleri, şablon değişkenleri, otomatik rol. |
| Altyapı | Dava kayıtları, günlük veritabanı yedeği, saklama süresi temizliği, graceful shutdown, 429 korumalı log kuyruğu. |

---

## Gereksinimler

- [Node.js](https://nodejs.org/) **20+** (önerilen: güncel LTS)
- Bir Discord botu ve token'ı
- Botun ekleneceği tek bir Discord sunucusu

---

## Kurulum

### 1. Bağımlılıkları yükle

```bash
cd nodejs
npm install
```

### 2. Ortam dosyasını oluştur

```bash
copy .env.example .env
```

Windows dışında:

```bash
cp .env.example .env
```

### 3. `.env` dosyasını doldur

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `DISCORD_TOKEN` | evet | Discord Developer Portal > Bot > Token |
| `CLIENT_ID` | evet | Application ID |
| `GUILD_ID` | evet | Botun çalışacağı sunucunun ID'si |
| `OWNER_IDS` | hayır | Virgülle ayrılmış bot sahibi ID'leri |
| `BOT_NAME` | hayır | Botun görünen adı (varsayılan: `ClanBot`) |
| `LOG_LEVEL` | hayır | `trace` / `debug` / `info` / `warn` / `error` |
| `NODE_ENV` | hayır | `development` / `production` |
| `DATA_DIR` | hayır | Veri kök dizini (varsayılan: `./data`) |

`BOT_NAME` değeri bot açılırken okunur; hem durum yazısında hem de Discord
kullanıcı adında kullanılır. Bot, Discord kullanıcı adını bu değere eşitler
(aynıysa değiştirmez). Örnek:

```env
BOT_NAME=ClanBot
```

### 4. Slash komutlarını kaydet

```bash
npm run deploy
```

### 5. Botu başlat

```bash
npm start
```

İlk açılışta `data/` klasörü ve SQLite veritabanı otomatik oluşturulur.

---

## Discord Developer Portal ayarları

1. https://discord.com/developers/applications → **New Application**
2. **Bot** sekmesi → **Reset Token** → token'ı `.env` içine yaz
3. **Privileged Gateway Intents** altında şunları aç:
   - `SERVER MEMBERS INTENT`
   - `MESSAGE CONTENT INTENT` (prefix komutlar ve silinen mesaj içeriği için zorunlu)
4. **General Information** → `Application ID` değerini `CLIENT_ID` olarak yaz

### Botu davet et

OAuth2 URL Generator:

- Scopes: `bot`, `applications.commands`
- İzinler: View Channels, Send Messages, Read Message History, Embed Links,
  Attach Files, Manage Channels, Manage Roles, Manage Messages, Kick Members,
  Ban Members, Moderate Members, Move Members, Mute Members, Manage Webhooks,
  View Audit Log

Hazır link (izin değeri `1100338031766`):

```
https://discord.com/api/oauth2/authorize?client_id=CLIENT_ID&permissions=1100338031766&scope=bot%20applications.commands
```

`CLIENT_ID` kısmını kendi Application ID'nizle değiştirin.

---

## İlk sunucu ayarı

1. `/kurulum` → yönetici rolünü seç (opsiyonel).
2. `/logkur` → 6 log kanalını oluşturur.
3. `/ticketkur` → ticket panelini kurar.
4. İsteğe bağlı: `/hosgeldin`, `/gulegule`, `/otorol`, `/yetkili`,
   `/uyari-esik`, `/sestop-ayar`.
5. `/yardim` ile tüm komutları görebilirsin.

---

## Komutlar

### Moderasyon

| Slash | Prefix | Yetki |
|---|---|---|
| `/ban <üye> [sebep] [mesaj_sil_gun]` | `!ban` | Ban Members |
| `/unban <kullanıcı_id> [sebep]` | `!unban` | Ban Members |
| `/kick <üye> [sebep]` | `!kick` | Kick Members |
| `/mute <üye> <süre> [sebep]` | `!mute` | Moderate Members |
| `/unmute <üye> [sebep]` | `!unmute` | Moderate Members |
| `/warn <üye> <sebep>` | `!uyar` | Moderate Members |
| `/gecmis <üye>` | `!gecmis` | Moderate Members |
| `/uyarisil <üye> <dava_no>` | `!uyarisil` | Moderate Members |
| `/temizle <adet> [üye]` | `!sil` | Manage Messages |
| `/yavaslat <saniye> [kanal]` | `!yavaslat` | Manage Channels |

Süre formatı: `30sn`, `10m`, `2h`, `3g`, `1w` (birim yoksa dakika).

### Kanal

`/kilit`, `/kilit-ac`, `/kanalolustur`, `/kanalsil`

### Ticket

`/ticketkur`, `/ticketsil <onay>`, `/biletler`, `/biletkapat [sebep]`,
`/biletekle`, `/biletkaldir`

### Ses

`/sestop [periyot] [limit]`, `/sure [üye]`, `/sescikar`, `/sesmute`, `/sesunmute`

### Log

`/logkur`, `/logsil`, `/logdurum`

### Ayarlar

`/kurulum`, `/ayarlar`, `/prefix`, `/hosgeldin`, `/gulegule`, `/otorol`,
`/yonetici-rol`, `/yetkili`, `/saklama`, `/uyari-esik`, `/sestop-ayar`,
`/ticket-yetkili`

### Araçlar

`/yardim`, `/ping`, `/kullanici-bilgi`, `/sunucu-bilgi`, `/avatar`, `/owner`,
`/debug` (bot sahibi)

Prefix örnekleri: `!sil 20`, `m!sestop hafta`, `m!sunucu`, `e!owner`

---

## Veri ve yedekler

```
data/
├─ clanbot.sqlite                        # veritabanı (WAL modunda)
├─ attachments/YYYY-MM-DD/<messageId>/   # silinen mesaj ekleri
├─ transcripts/ticket-<id>.html          # ticket transcriptleri
└─ backups/clanbot-YYYY-MM-DD.sqlite     # günlük yedek
```

- Ek arşivi varsayılan **30 gün** saklanır (`/saklama`).
- Ses oturumları 1 yıl sonra temizlenir.
- Yedekleme günde bir kez otomatik yapılır; elle çalıştırmak için:

```bash
npm run backup
```

---

## Proje yapısı

```
nodejs/
├─ src/
│  ├─ core/          # istemci, env, config, logger, scheduler
│  ├─ db/            # SQLite bağlantısı ve repo'lar
│  ├─ events/        # ready, messageCreate, interactionCreate
│  ├─ modules/       # moderation, channels, tickets, voice, logs, welcome, settings, utility
│  ├─ scripts/       # deploy-commands, backup
│  ├─ commands.js
│  └─ index.js
├─ .env.example
├─ package.json
└─ README.md
```

---

## GitHub'da paylaşım

Bu projeyi herkese açık paylaşırken şunlara dikkat edin:

- `node_modules/`, `.env` ve `data/` klasörleri **yüklenmemelidir**; kök
  dizindeki `.gitignore` bunları otomatik dışlar.
- `.env.example` içinde gerçek token, ID veya kişisel bilgi bulunmamalıdır.
- Veritabanı dosyaları (`*.sqlite`) ve ek arşivleri paylaşılmamalıdır.
- Token'ı yanlışlıkla yayınladıysanız **Discord Developer Portal > Bot >
  Reset Token** ile hemen yenileyin.

Depoyu indiren biri bağımlılıkları tek komutla geri kurar:

```bash
cd nodejs
npm install
```

Ardından `.env` oluşturup doldurur, `npm run deploy` ve `npm start` çalıştırır.

---

## Notlar / sınırlar

- Bot **tek sunucuya** kilitlidir (`GUILD_ID`). Başka sunucuya eklense bile
  komutlar çalışmaz.
- `MESSAGE CONTENT INTENT` kapalıysa hem prefix komutlar hem silinen mesaj
  içeriği çalışmaz.
- Discord timeout en fazla **28 gün**; daha uzun susturma için mute rolü gerekir.
- `/kilit` açılırken kilit anındaki izin anlık görüntüsü geri yüklenir.
- Log kanalları `@everyone` için gizlidir; yalnızca yönetici rolü ve bot görür.
- Mesaj **oluşturma** loglanmaz (yalnızca silme/düzenleme).
- `BOT_NAME` değişikliği Discord tarafında saatlik bir sınıra tabidir; bot bunu
  sessizce dener ve başarısız olursa çalışmaya devam eder.

---

**ClanBot** • Yapımcı: **lilpekker**
