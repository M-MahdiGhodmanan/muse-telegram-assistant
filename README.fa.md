<div dir="rtl">

[فارسی](README.fa.md) | [English](README.md)

# دستیار تلگرام میوز

یک ربات دستیار خصوصی تلگرام، فقط برای مالک، با قدرت Muse و Cloudflare Workers: پیام مالک را دریافت می‌کند، یک نوتیف وضعیت زنده شش‌مرحله‌ای نشان می‌دهد، تسک را به صف Muse تحویل می‌دهد و نتیجه را در همان چت برمی‌گرداند. از نکته الحاقی وسط تسک، عنوان فوری تسک با Workers AI، تبدیل ویس به متن، خلاصه و ترجمه سریع با فرمان ریپلای، یادآوری، چک‌لیست، پست کانال با تأیید، داشبورد متنی و مینی‌اپ خصوصی پشتیبانی می‌کند.

> معماری در یک خط: یک Cloudflare Worker (وبهوک + Queue + D1) آپدیت‌ها را می‌گیرد، نوتیف وضعیت زنده نشان می‌دهد و تسک‌ها را از طریق صف پرسش طولانی ۵۵ ثانیه‌ای به پردازشگر Muse تحویل می‌دهد. Workers AI عنوان فوری، تبدیل ویس به متن، خلاصه و ترجمه را انجام می‌دهد (بدون ساخت تصویر). ویجت‌ها و sessionهای موازی رشته‌ها در کد هستند اما با پرچم خاموش. شروع سریع کامل: [docs/fa/quickstart.md](docs/fa/quickstart.md).

## شروع سریع

۱. نیازمندی‌ها و هزینه‌ها: [docs/fa/requirements.md](docs/fa/requirements.md)

۲. از صفر تا اولین پاسخ: [docs/fa/quickstart.md](docs/fa/quickstart.md)
۳. معماری و قرارداد یکپارچه‌سازی Muse: [docs/fa/architecture.md](docs/fa/architecture.md) و [docs/fa/integration-contract.md](docs/fa/integration-contract.md)

۴. پیکربندی: [docs/fa/configuration.md](docs/fa/configuration.md) و `config.example.json`

## ساختار پروژه
- `src/worker/` — سازنده ورکر و خروجی تولیدشده (منبع اصلی: `build_worker.py`)
- `src/client/` — کلاینت صف، پرسش طولانی ingest، دیپلوی، اسنپ‌شات مصرف
- `src/telegram/` — هلپر Bot API
- `templates/` — قالب پردازشگر Muse
- `skill/` — اسکیل کامل ساخت برای یک Muse تازه (تک‌session، بدون مینی‌اپ)
- `docs/` — مستندات کامل از نیازمندی‌ها تا عملیات؛ نسخه فارسی در `docs/fa/`

## وضعیت قابلیت‌ها
جدول پشتیبانی/آزمایشی در [docs/fa/features.md](docs/fa/features.md) است. ویجت‌ها و sessionهای موازی در کد هستند اما پیش‌فرض خاموش‌اند.

## مشارکت و امنیت
[CONTRIBUTING.md](CONTRIBUTING.md) و [SECURITY.md](SECURITY.md) را بخوانید. هرگز توکن، لاگ خام یا شناسه چت را در ایشوها نگذارید.

مجوز: MIT

</div>
