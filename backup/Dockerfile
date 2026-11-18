# Nightly encrypted database backups to Cloudflare R2 (see backup.sh, restore.sh, run.sh).
# Same Postgres version as the db service, so pg_dump / pg_restore always match it.
FROM postgres:16-alpine

RUN apk add --no-cache gnupg rclone tzdata curl

COPY backup.sh restore.sh run.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/run.sh

ENV TZ=Asia/Phnom_Penh
CMD ["run.sh"]
