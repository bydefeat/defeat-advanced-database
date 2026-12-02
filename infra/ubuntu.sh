#!/usr/bin/env bash
set -euo pipefail

PG=${PG:-18}
MONGO=${MONGO:-9.0}
NODE=${NODE:-24}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TOOLS=$(cd "$ROOT/.." && pwd)/.tools

if [ "$(id -u)" -eq 0 ]; then echo "Chạy bằng user thường có sudo, không chạy bằng root"; exit 1; fi
. /etc/os-release

sudo apt-get update
sudo apt-get install -y curl gnupg ca-certificates
sudo install -d /usr/share/postgresql-common/pgdg
sudo curl -fsSLo /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $VERSION_CODENAME-pgdg main" | sudo tee /etc/apt/sources.list.d/pgdg.list >/dev/null
curl -fsSL "https://pgp.mongodb.com/server-$MONGO.asc" | sudo gpg --dearmor --yes -o "/usr/share/keyrings/mongodb-$MONGO.gpg"
echo "deb [arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-$MONGO.gpg] https://repo.mongodb.org/apt/ubuntu $VERSION_CODENAME/mongodb-org/$MONGO multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org.list >/dev/null
curl -fsSL "https://deb.nodesource.com/setup_$NODE.x" | sudo -E bash -
sudo apt-get install -y "postgresql-$PG" mongodb-org nodejs
sudo pg_dropcluster --stop "$PG" main 2>/dev/null || true
sudo systemctl disable --now postgresql mongod 2>/dev/null || true
sudo npm install -g pnpm

if [ -z "$(swapon --noheadings)" ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

mkdir -p "$TOOLS/pgsql" "$TOOLS/mongodb" "$TOOLS/mongosh"
ln -sfn "/usr/lib/postgresql/$PG/bin" "$TOOLS/pgsql/bin"
ln -sfn /usr/bin "$TOOLS/mongodb/bin"
ln -sfn /usr/bin "$TOOLS/mongosh/bin"

cd "$ROOT"
[ -f .env ] || cp .env.example .env
pnpm install --frozen-lockfile
pnpm build

sudo tee /etc/systemd/system/peakdata.service >/dev/null <<EOF
[Unit]
Description=PeakData
After=network-online.target

[Service]
User=$USER
WorkingDirectory=$ROOT
Environment=NODE_ENV=production
ExecStartPre=/usr/bin/node infra/cluster.ts up
ExecStart=/usr/bin/node dist/main.js
TimeoutStartSec=900
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now peakdata
systemctl --no-pager status peakdata
