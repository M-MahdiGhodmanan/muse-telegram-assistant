<div dir="rtl">

# راه‌اندازی
مسیر مرتب در docs/fa/quickstart.md است. مسیر دیپلوی مرجع: src/client/deploy.py از طریق اتصال Cloudflare در Muse (ورکر، مصرف‌کننده صف، اسکیمای D1، Cron و ساب‌دامین را می‌سازد یا به‌روز می‌کند؛ binding هوش مصنوعی هم هست). کاربران Wrangler: bindingهای wrangler.example.toml را آینه کنید و TELEGRAM_BOT_TOKEN را به‌عنوان راز ست کنید. اسکیمای D1 به‌صورت idempotent توسط ورکر (ensureSchema) و اسکریپت دیپلوی ساخته می‌شود؛ برای نسخه 0.1 قدم مهاجرت دستی نیست. بررسی: `/health` سالم، getWebhookInfo تمیز، پیام تست مالک هر شش مرحله را کامل می‌کند و غیرمالک رد می‌شود.

</div>
