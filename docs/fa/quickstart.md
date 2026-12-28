<div dir="rtl">

# شروع سریع: از صفر تا اولین پاسخ

۱. در BotFather با `/newbot` ربات بسازید و توکن را نگه دارید. شناسه عددی تلگرام خودتان را یادداشت کنید (مثلاً با @userinfobot). انتظار: توکنی شبیه `123456:ABC...` (هرگز کامیتش نکنید).
۲. در Cloudflare یک Queue به نام `telegram-assistant-inbox` و یک D1 به نام `telegram-assistant-state` بسازید؛ شناسه حساب، شناسه صف، شناسه D1 و ساب‌دامین workers.dev را یادداشت کنید.
۳. فایل `config.example.json` را در `src/worker/config.json` کپی کنید (در گیت نادیده گرفته می‌شود، chmod 600). همه مقادیر CHANGE_ME و YOUR_ را پر کنید؛ شناسه‌های مالک باید شناسه عددی واقعی خودتان باشند (صفر همه را رد می‌کند). مسیر و راز وبهوک و راز pull را طولانی و تصادفی بسازید.
۴. بیلد: `python3 src/worker/build_worker.py` و بعد `node --check src/worker/worker.js`. انتظار: خلاصه JSON با URL ورکر شما.
۵. با `src/client/deploy.py` دیپلوی کنید (مسیر مرجع از اتصال Cloudflare در Muse استفاده می‌کند؛ برای bindingهای معادل wrangler.example.toml را ببینید). راز ورکر `TELEGRAM_BOT_TOKEN` را ست کنید.
۶. وبهوک را ثبت کنید: `setWebhook` روی `webhook_url` با `secret_token` برابر webhook_secret و allowed_updates فهرست‌شده در docs/fa/configuration.md. با `getWebhookInfo` بررسی کنید (pending_update_count باید خالی شود).
۷. سمت پردازشگر را شروع کنید: پرسش طولانی ingest (`src/client/ingest.py --wait 55`) را زیر hook یا زمان‌بند Muse خودتان اجرا کنید و templates/processor-template.md را دستور تسک قرار دهید. بررسی کنید `/health` ورکر ok برمی‌گرداند.
۸. تست: از اکانت مالک به ربات پیام بفرستید. انتظار: نوتیف وضعیت فوری با عنوان تسک، درفت ساب‌تسک هنگام پردازش، پاسخ نهایی و حذف نوتیف. از اکانت غیرمالک بفرستید: انتظار سکوت یا رد. وسط تسک نکته الحاقی بفرستید: انتظار فقط ری‌اکشن 👀 و بدون نوتیف تازه.
۹. اختیاری: `/dashboard`، مینی‌اپ `/app`، پست کانال (اول ربات را ادمین کانال کنید) و پیام ویس.

خطاها: docs/fa/troubleshooting.md را ببینید. برچیدن: وبهوک، ورکر، صف و D1 را حذف و توکن ربات را در BotFather لغو کنید.

</div>
