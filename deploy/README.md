# استقرار روی سروری که پروژه‌ی دیگری هم دارد

همه‌چیز در Docker و روی شبکه‌ی جداگانه‌ی خودش اجرا می‌شود و به پروژه‌ی دیگر دست نمی‌زند:

- پایگاه داده، Redis، MinIO و ClamAV پورتی روی سرور باز نمی‌کنند.
- سه برنامه فقط روی `127.0.0.1` گوش می‌دهند: API روی ۱۸۱۰۰، سایت روی ۱۸۱۰۱ و پنل روی ۱۸۱۰۲.
- nginx موجود سرور آن‌ها را روی سه زیردامنه منتشر می‌کند.

| جزء | آدرس نمونه | پورت داخلی سرور |
|---|---|---|
| سایت | `uni.stevemobile.com` | 127.0.0.1:18101 |
| پنل مدیریت | `panel.uni.stevemobile.com` | 127.0.0.1:18102 |
| API (فقط برای بازگشت درگاه پرداخت) | `api.uni.stevemobile.com` | 127.0.0.1:18100 |

سرور فعلی: Ubuntu 26.04، IP `89.44.241.57`. DNS دامنه در هاست‌ایران است. پروژه‌ی steve روی پورت‌های 3000، 3001 و 7777 است و به آن دست نمی‌زنیم.

هر کانتینر این پروژه سقف رم دارد (جمعاً حدود ۴ گیگابایت)، پس نمی‌تواند رم را از پروژه‌ی دیگر بگیرد. چون سرور ۳٫۸ گیگابایت رم دارد و swap ندارد، گام «۰-ب» لازم است.

---

## ۰. بررسی سرور (خروجی را بفرستید)

```bash
uname -a; cat /etc/os-release | head -3
docker --version; docker compose version
nginx -v; ls /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null
ss -tlnp | grep -E ':(18100|18101|18102|80|443)\b'
free -h; df -h /
```

اگر یکی از پورت‌های ۱۸۱۰۰ تا ۱۸۱۰۲ گرفته بود، در `deploy/docker-compose.yml` و `deploy/nginx/uni.conf` عدد دیگری بگذارید.

## ۰-ب. ساخت swap (یک بار)

یک فایل ۴ گیگابایتی روی دیسک که وقتی رم پر شد، به‌جای کشتن برنامه‌ها استفاده می‌شود. برگشت‌پذیر است و به پروژه‌ی دیگر دست نمی‌زند.

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swappiness.conf && sudo sysctl -p /etc/sysctl.d/99-swappiness.conf
free -h   # خط Swap باید 4.0Gi نشان دهد
```

## ۰-ج. رکوردهای DNS در هاست‌ایران

پنل هاست‌ایران ← دامنه‌ها ← `stevemobile.com` ← مدیریت DNS. سه **رکورد A** با مقدار `89.44.241.57` بسازید:

| نام (Host) | مقدار |
|---|---|
| `uni` | 89.44.241.57 |
| `panel.uni` | 89.44.241.57 |
| `api.uni` | 89.44.241.57 |

چند دقیقه بعد، روی سرور بررسی کنید که هر سه همین IP را برمی‌گردانند:

```bash
for h in uni panel.uni api.uni; do echo "$h: $(dig +short $h.stevemobile.com @1.1.1.1)"; done
```

## ۱. دریافت کد

```bash
sudo mkdir -p /opt/uni && sudo chown "$USER" /opt/uni
git clone -b dev git@github.com:mohamadshamekhi/UNI.git /opt/uni
cd /opt/uni
```

## ۲. تنظیمات

```bash
cp deploy/.env.example deploy/.env
nano deploy/.env
```

- دامنه‌ها را عوض کنید.
- هر `change-me` را با یک مقدار تصادفی جایگزین کنید (`openssl rand -base64 48`).
- همان سه رمز پایگاه داده را در سه خط `DATABASE_*_URL` هم بگذارید.
- از این فایل یک نسخه‌ی امن نگه دارید. اگر `DATA_ENC_KEY` گم شود، ورود دومرحله‌ای همه از کار می‌افتد.

## ۳. ساخت ایمیج

آدرس‌های عمومی در ساخت سایت و پنل قرار می‌گیرند، پس از همان فایل `.env` خوانده می‌شوند:

```bash
set -a; . deploy/.env; set +a
docker build -f deploy/Dockerfile -t uni-app:latest \
  --build-arg NEXT_PUBLIC_PORTAL_URL="$NEXT_PUBLIC_PORTAL_URL" \
  --build-arg NEXT_PUBLIC_BACKOFFICE_URL="$NEXT_PUBLIC_BACKOFFICE_URL" \
  --build-arg TENANT_BASE_DOMAIN="$TENANT_BASE_DOMAIN" .
```

اگر سرور به `registry.npmjs.org` دسترسی ندارد، یک mirror بدهید، مثلاً:
`--build-arg NPM_REGISTRY=https://package-mirror.liara.ir/repository/npm/`

## ۴. اجرا

```bash
cd deploy
docker compose up -d
docker compose logs -f migrate   # باید بدون خطا تمام شود
docker compose ps                # api، web و backoffice باید Up باشند
```

بار اول، ClamAV چند دقیقه طول می‌کشد تا پایگاه ویروس‌هایش را بگیرد. تا آن موقع بارگذاری فایل در صف می‌ماند.

بررسی سریع روی خود سرور:

```bash
curl -s http://127.0.0.1:18100/health
curl -sI http://127.0.0.1:18101 | head -1
curl -sI http://127.0.0.1:18102/login | head -1
```

## ۵. nginx و SSL

۱. رکوردهای DNS باید از گام «۰-ج» ساخته شده باشند.
۲. پیکربندی را مثل سایت‌های پروژه‌ی دیگر، در `sites-available` بگذارید و در `sites-enabled` فعال کنید:

```bash
sudo cp /opt/uni/deploy/nginx/uni.conf /etc/nginx/sites-available/uni.stevemobile.com
sudo ln -s /etc/nginx/sites-available/uni.stevemobile.com /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

۳. گواهی SSL (کوکی‌ها در production فقط روی HTTPS کار می‌کنند):

```bash
sudo certbot --nginx -d uni.stevemobile.com -d panel.uni.stevemobile.com -d api.uni.stevemobile.com
```

`nginx -t` قبل از reload، تنظیمات پروژه‌ی دیگر را هم بررسی می‌کند. اگر خطا داد، reload نکنید و خروجی را بفرستید.

## ۶. به‌روزرسانی بعدی

```bash
cd /opt/uni && git pull
set -a; . deploy/.env; set +a
docker build -f deploy/Dockerfile -t uni-app:latest \
  --build-arg NEXT_PUBLIC_PORTAL_URL="$NEXT_PUBLIC_PORTAL_URL" \
  --build-arg NEXT_PUBLIC_BACKOFFICE_URL="$NEXT_PUBLIC_BACKOFFICE_URL" \
  --build-arg TENANT_BASE_DOMAIN="$TENANT_BASE_DOMAIN" .
cd deploy && docker compose up -d   # migrate دوباره اجرا می‌شود و فقط migrationهای تازه را اعمال می‌کند
```

## ۷. پشتیبان‌گیری

```bash
cd /opt/uni/deploy
docker compose exec -T postgres pg_dump -U uni_owner -Fc uni > ~/uni-$(date +%F).dump
```

فایل‌های بارگذاری‌شده در volume `uni_minio-data` هستند. از آن و از `deploy/.env` هم نسخه‌ی پشتیبان بگیرید.

## حذف کامل (بدون اثر روی پروژه‌ی دیگر)

```bash
cd /opt/uni/deploy && docker compose down        # داده‌ها می‌مانند
# docker compose down -v                         # همه‌ی داده‌ها هم پاک می‌شوند — برگشت‌ناپذیر
sudo rm /etc/nginx/sites-enabled/uni.stevemobile.com && sudo systemctl reload nginx
```
