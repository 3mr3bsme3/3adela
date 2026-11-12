#!/bin/bash
set -e
echo "==== Deploying 3adela Code on EC2 ===="

# 1. Extract archive
mkdir -p /var/www/3adela
tar -xzf /home/ubuntu/3adela-deploy.tar.gz -C /var/www/3adela
chown -R ubuntu:ubuntu /var/www/3adela

RDS_HOST="adela-mysql-db.cbu2g0qi0znp.eu-north-1.rds.amazonaws.com"
DB_PASS="AdelaSecurePass2026!"

# 2. Wait for RDS MySQL
echo "Checking RDS MySQL connection at $RDS_HOST..."
until mysqladmin ping -h "$RDS_HOST" -u admin -p"$DB_PASS" --silent; do
    echo "Waiting for RDS..."
    sleep 5
done
echo "RDS is reachable!"

# 3. Import schema
echo "Importing schema into RDS..."
mysql -h "$RDS_HOST" -u admin -p"$DB_PASS" < /var/www/3adela/database/init_schema.sql
echo "Database initialized successfully!"

# 4. Configure server/.env (stored outside Nginx public web root /var/www/3adela/client/dist)
cat <<EOF > /var/www/3adela/server/.env
PORT=5000
NODE_ENV=production

# MySQL Database (Amazon RDS in Private Subnet)
DB_HOST=$RDS_HOST
DB_PORT=3306
DB_USER=admin
DB_PASSWORD=$DB_PASS
DB_NAME=3adela_db

# JWT Secret
JWT_SECRET=3adela_super_secret_jwt_key_2026_cloud_aast
JWT_EXPIRES_IN=7d

# AWS S3 Settings (Profile Avatars & Assets Bucket)
AWS_REGION=eu-north-1
AWS_ACCESS_KEY_ID=AKIAX7VDFPEY2IYO654B
AWS_SECRET_ACCESS_KEY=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
AWS_S3_BUCKET_NAME=3adela-assets-549024266545

# Codeforces Settings
CF_API_BASE=https://codeforces.com/api
POLL_INTERVAL_MS=3000
EOF
chown ubuntu:ubuntu /var/www/3adela/server/.env

# 5. Run additional schema sync scripts and start PM2 as ubuntu user
su - ubuntu <<'USER_EOF'
cd /var/www/3adela/server
npm install --omit=dev
node src/scripts/sync_schema.js || true
node src/scripts/init_team_duels_table.js || true
node src/scripts/init_team_duel_solves.js || true
node migrate_ranked.js || true
node migrate_ranked2.js || true
pm2 delete 3adela-backend >/dev/null 2>&1 || true
pm2 start src/index.js --name 3adela-backend
pm2 save
USER_EOF

# 6. Setup PM2 startup for system reboots
env PATH=$PATH:/usr/bin /usr/lib/node_modules/pm2/bin/pm2 startup systemd -u ubuntu --hp /home/ubuntu || true

# 7. Setup Nginx Reverse Proxy & Static SPA Hosting
cat <<'NGINX_CONF' > /etc/nginx/sites-available/default
server {
    listen 80 default_server;
    listen [::]:80 default_server;

    client_max_body_size 10M;

    root /var/www/3adela/client/dist;
    index index.html;

    server_name _;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://localhost:5000/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    location /socket.io/ {
        proxy_pass http://localhost:5000/socket.io/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    location /uploads/ {
        proxy_pass http://localhost:5000/uploads/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
    }
}
NGINX_CONF

nginx -t
systemctl restart nginx
echo "==== 3adela Deployment Completed Successfully! ===="
