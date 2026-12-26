# Putting LUAW on a server

This guide sets up LUAW on one Ubuntu 24.04 server.

- **Nginx** serves the web portals and passes `/api/` to the API.
- **PM2** keeps the API running.
- **MySQL 8** holds the data, on the same server.
- **Let's Encrypt** provides HTTPS.
- **Backups:** every night, kept for 30 days, and copied off the server.

You need:

- **A server:** Ubuntu 24.04 with 2 vCPU, 4 GB RAM and 40 GB disk. You can sign in to it with SSH as a user that can run `sudo`.
- **A domain name:** its DNS `A` record must point at the server's IP address. HTTPS can't be set up without one. The app, passwords and money records must never travel without HTTPS.
- **Access to the repository,** so the server can download the code. See step 4.

Every command below runs on the server. Lines starting with `sudo` need an admin user. Other lines run as the `luaw` user, which is set up in step 3.

## The files

| File | What it is | Where it goes on the server |
| --- | --- | --- |
| `nginx/luaw.conf` | the web server: HTTPS, the portals, `/api/` | `/etc/nginx/sites-available/luaw` |
| `nginx/luaw-headers.conf` | security headers | `/etc/nginx/snippets/luaw-headers.conf` |
| `nginx/luaw-bootstrap.conf` | used once, to get the first certificate | `/etc/nginx/sites-available/luaw` until step 8 |
| `ecosystem.config.cjs` | how PM2 runs the API | used from the checkout |
| `env.production.example` | the API's settings | copied to `/srv/luaw/app/backend/.env` |
| `deploy.sh` | puts a new version live | run from the checkout |
| `backup.sh` | the nightly backup | run from the checkout by cron |

On the server everything lives in `/srv/luaw`:

```
/srv/luaw/app       the code (a git checkout)
/srv/luaw/web       the web portals as served
/srv/luaw/uploads   saver photos and ID pictures
/srv/luaw/backups   nightly backups
/srv/luaw/logs      API and backup logs
```

## First set-up

Set these two values first. The commands below use them.

```bash
DOMAIN=luaw.example.com          # your domain
REPO=git@github.com:AaroneThinker/luaw.git
```

### 1. Update the server, set the time zone and open the firewall

The time zone makes logs, cron and backups use Kampala time.

```bash
sudo apt update && sudo apt -y upgrade
sudo timedatectl set-timezone Africa/Kampala
sudo apt -y install unattended-upgrades
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'   # 80 and 443; nothing else is open
sudo ufw enable
```

If `ufw allow 'Nginx Full'` says the profile is unknown, run it again after step 2.

### 2. Install Node.js 22, MySQL 8, Nginx, Certbot and PM2

Node 22 is the version CI tests with. Move the server and CI to Node 24 together, before Node 22's support ends in April 2027.

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs mysql-server nginx certbot git rclone
sudo npm install -g pm2
```

MySQL should only listen on the server itself:

```bash
sudo ss -ltnp | grep 3306   # should show 127.0.0.1:3306, not 0.0.0.0
```

### 3. Make the luaw user and folders

```bash
sudo adduser --system --group --home /srv/luaw --shell /bin/bash luaw
sudo mkdir -p /srv/luaw/{web,uploads,backups,logs}
sudo chown -R luaw:luaw /srv/luaw
sudo chmod 750 /srv/luaw/uploads /srv/luaw/backups
# Nginx (www-data) reads the web files only.
sudo chmod 755 /srv/luaw /srv/luaw/web
```

### 4. Get the code

The repository is private, so the server needs a read-only deploy key.

1. Make the key:

   ```bash
   sudo -iu luaw mkdir -p -m 700 /srv/luaw/.ssh
   sudo -iu luaw ssh-keygen -t ed25519 -N '' -f /srv/luaw/.ssh/id_ed25519 -C luaw-server
   sudo -iu luaw cat /srv/luaw/.ssh/id_ed25519.pub
   ```

2. On GitHub, open the repository, then **Settings → Deploy keys → Add deploy key**. Paste the key and leave **Allow write access** off.

3. Clone the code:

   ```bash
   sudo -iu luaw git clone "$REPO" /srv/luaw/app
   ```

### 5. Create the database and the API's settings

There are two database users:

- **`luaw`**, used by the API. It can only use the `luaw` database.
- **`luaw_backup`**, used by backups. It can only read.

The server makes a random password for each user and a random JWT secret. It writes them straight into the files that need them, so nobody has to see or type them.

```bash
ENVF=/srv/luaw/app/backend/.env
sudo -u luaw install -m 600 /srv/luaw/app/deploy/env.production.example "$ENVF"
DBPW=$(openssl rand -hex 24); BKPW=$(openssl rand -hex 24)
sudo -u luaw sed -i \
  -e "s/CHANGE-ME-db-password/$DBPW/" \
  -e "s/^JWT_ACCESS_SECRET=CHANGE-ME/JWT_ACCESS_SECRET=$(openssl rand -hex 32)/" \
  -e "s#https://luaw.example.com#https://$DOMAIN#" "$ENVF"
sudo mysql <<SQL
CREATE DATABASE luaw CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'luaw'@'localhost' IDENTIFIED BY '$DBPW';
CREATE USER 'luaw'@'127.0.0.1' IDENTIFIED BY '$DBPW';
GRANT ALL PRIVILEGES ON luaw.* TO 'luaw'@'localhost', 'luaw'@'127.0.0.1';
CREATE USER 'luaw_backup'@'localhost' IDENTIFIED BY '$BKPW';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON luaw.* TO 'luaw_backup'@'localhost';
SQL
printf '[client]\nuser=luaw_backup\npassword=%s\n' "$BKPW" | sudo -u luaw tee /srv/luaw/.backup.my.cnf >/dev/null
sudo chmod 600 /srv/luaw/.backup.my.cnf
unset DBPW BKPW
```

### 6. Fill in the rest of the settings

```bash
sudo -u luaw nano /srv/luaw/app/backend/.env
```

What's left to fill in:

- **First Super Admin:** the email, phone and password lines still say `CHANGE-ME`. Choose a strong password.
- **Firebase and Africa's Talking:** add these when you have them. Push notifications and SMS stay off until you do.

Check that nothing still says `CHANGE-ME`:

```bash
sudo grep -n CHANGE-ME /srv/luaw/app/backend/.env   # should print nothing
```

The API refuses to start if a setting is wrong, for example a short secret, and says which one.

### 7. First deploy, then the first Super Admin

```bash
sudo -iu luaw /srv/luaw/app/deploy/deploy.sh
sudo -iu luaw bash -c 'cd /srv/luaw/app/backend && npm run db:seed'
```

After seeding, edit `.env` again and delete the `SEED_SUPER_ADMIN_PASSWORD` line.

Then make PM2 start the API when the server boots, and keep its logs from filling the disk:

```bash
sudo env PATH="$PATH" pm2 startup systemd -u luaw --hp /srv/luaw
sudo -iu luaw pm2 save
sudo -iu luaw pm2 install pm2-logrotate
```

### 8. Nginx and HTTPS

1. Put Nginx on port 80 only, so Let's Encrypt can check the domain:

   ```bash
   sudo mkdir -p /var/www/letsencrypt
   sudo cp /srv/luaw/app/deploy/nginx/luaw-headers.conf /etc/nginx/snippets/
   sudo sed "s/luaw.example.com/$DOMAIN/g" /srv/luaw/app/deploy/nginx/luaw-bootstrap.conf \
     | sudo tee /etc/nginx/sites-available/luaw >/dev/null
   sudo ln -sf /etc/nginx/sites-available/luaw /etc/nginx/sites-enabled/luaw
   sudo rm -f /etc/nginx/sites-enabled/default
   sudo nginx -t && sudo systemctl reload nginx
   ```

2. Get the certificate:

   ```bash
   sudo certbot certonly --webroot -w /var/www/letsencrypt -d "$DOMAIN" \
     --agree-tos -m you@example.com --no-eff-email
   ```

3. Switch to the full site:

   ```bash
   sudo sed "s/luaw.example.com/$DOMAIN/g" /srv/luaw/app/deploy/nginx/luaw.conf \
     | sudo tee /etc/nginx/sites-available/luaw >/dev/null
   sudo nginx -t && sudo systemctl reload nginx
   ```

4. Reload Nginx whenever the certificate is renewed. Certbot renews it by itself.

   ```bash
   printf '#!/bin/sh\nsystemctl reload nginx\n' \
     | sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh >/dev/null
   sudo chmod 755 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
   sudo certbot renew --dry-run
   ```

Open `https://<your domain>/` and sign in as the Super Admin. Change the password when asked.

### 9. Nightly backups

1. Turn the backups on:

   ```bash
   printf 'BACKUP_DIR=/srv/luaw/backups\nKEEP_DAYS=30\nBACKUP_COPY_TO=\n' \
     | sudo -u luaw tee /srv/luaw/backup.env >/dev/null
   sudo -iu luaw /srv/luaw/app/deploy/backup.sh      # try it once
   (sudo -iu luaw crontab -l 2>/dev/null; \
    echo '30 2 * * * /srv/luaw/app/deploy/backup.sh >> /srv/luaw/logs/backup.log 2>&1') \
     | sudo -iu luaw crontab -
   ```

2. Copy backups off the server. A backup kept only on the server is lost with it. Set up an rclone remote, such as another server over SFTP, or S3, Backblaze B2 or Google Drive:

   ```bash
   sudo -iu luaw rclone config        # name it e.g. "offsite"
   ```

   Then set `BACKUP_COPY_TO=offsite:luaw-backups` in `/srv/luaw/backup.env` and run `backup.sh` once to check it.

The 02:30 backup includes the database and the saver photos. `deploy.sh` also takes one before each update.

## Putting a new version live

```bash
sudo -iu luaw /srv/luaw/app/deploy/deploy.sh          # latest main
sudo -iu luaw /srv/luaw/app/deploy/deploy.sh v1.2.0   # or a tag or commit
```

What it does:

1. Builds the new version.
2. Backs up.
3. Applies new database migrations.
4. Restarts the API. It's down for a few seconds. Phones keep collections offline and send them afterwards.
5. Publishes the web portals.

Web files from earlier versions stay for 30 days, so a tab left open on an old version still works.

To go back to an earlier version, deploy its tag or commit. That doesn't undo database migrations. If a migration itself is the problem, restore the backup taken just before it (see "Restoring a backup").

## Day to day

| To | Run |
| --- | --- |
| see if the API is up | `curl -s https://<domain>/api/v1/health` |
| see the API's state | `sudo -iu luaw pm2 status` |
| read the API's log | `sudo -iu luaw pm2 logs luaw-api --lines 100` |
| restart the API | `sudo -iu luaw pm2 restart luaw-api` |
| see recent backups | `ls -lh /srv/luaw/backups \| tail` and `tail /srv/luaw/logs/backup.log` |
| give a user a temporary password | `sudo -iu luaw bash -c 'cd /srv/luaw/app/backend && npm run user:reset-password -- <username>'` |

## Restoring a backup

This replaces everything in the database with the backup. Stop the API first, so nothing is written while the backup goes in.

```bash
sudo -iu luaw pm2 stop luaw-api
gunzip -c /srv/luaw/backups/db_<date>.sql.gz | sudo mysql luaw
sudo -iu luaw bash -c 'cd /srv && tar -xzf /srv/luaw/backups/uploads_<date>.tar.gz -C /srv/luaw'
sudo -iu luaw pm2 start luaw-api
```

Try a restore on a spare server or database now and then. A backup that has never been restored hasn't been proven to work.

## The mobile app

Build the app against the server's address. Then add the Firebase settings, as described in `mobile/README.md` under "Push notifications".

```bash
flutter build appbundle --release --dart-define=API_BASE_URL=https://<domain>/api/v1
```

The bundle is signed with LUAW's upload key and goes to phones through Google Play. Where the key is kept, how to back it up, and the first Play Console set-up are in `mobile/README.md`, under "Release builds".
