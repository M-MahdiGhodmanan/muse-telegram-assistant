<div dir="rtl">

# پیکربندی
همه مقادیر دیپلوی‌کننده در `config.json` هستند (در گیت نادیده گرفته می‌شود) بر اساس config.example.json: ‏account_id، ‏subdomain، نام و شناسه ورکر/صف/D1، ‏webhook_path، ‏webhook_secret، ‏pull_secret، ‏owner_user_id، ‏owner_chat_id، ‏bot_id، ‏bot_username، ‏channel_username، ‏timezone (نام IANA، فقط برای نمایش ساعت یادآوری‌های زمان‌دار؛ پیش‌فرض UTC)، ‏worker_url و webhook_url. توکن ربات فقط راز ورکر با نام TELEGRAM_BOT_TOKEN است.

پرچم‌ها (جدول settings، با فرمان‌های client.py از نوع *-flag on|off): درفت روشن، هوش مصنوعی روشن، مینی‌اپ روشن، ویجت خاموش، موازی خاموش، نکته الحاقی روشن، روتر ورکر به‌صورت پیش‌فرض خاموش (پرچم قابلیت آزمایشی؛ router-flag on فعالش می‌کند و router-flag off کاملاً ایزوله‌اش می‌کند و رفتار پایه را دقیقاً برمی‌گرداند). تغییر پرچم نیازمند دیپلوی دوباره نیست. زبان رابط: منو، داشبورد متنی، نوتیف وضعیت و مینی‌اپ دوزبانه فارسی/انگلیسی‌اند و پیش‌فرض انگلیسی است؛ با دکمه زبان در سربرگ مینی‌اپ داشبورد یا منوی خانه جابه‌جا شوید. انتخاب در جدول settings با نام `ui_language` ‏(`fa`/`en`) ذخیره می‌شود و نیازمند دیپلوی دوباره یا تغییر پیکربندی نیست.

allowed_updates: ‏message، ‏edited_message، ‏channel_post، ‏edited_channel_post، ‏callback_query، ‏poll، ‏poll_answer، ‏my_chat_member، ‏chat_member، ‏chat_join_request، ‏chat_boost، ‏removed_chat_boost، ‏message_reaction، ‏message_reaction_count و stopped_message_generation. آپدیت‌های ویجت عمداً مشترک نشده‌اند چون ویجت‌ها خاموش‌اند.

چک‌لیست BotFather: فرمان‌های /start و /help و /dashboard و /app و /status و /queue و /channel و /cancel و /reminders و /topics و /checklists؛ دکمه منو = داشبورد مینی‌اپ (اختیاری)؛ ادمین کانال و مجوز پست برای پست‌گذاری کانال؛ حالت رشته‌ای فقط اگر sessionهای موازی را فعال می‌کنید.

حافظه ورکر (هویت ایجنت والد، شخصیت، لحن، قابلیت‌های ربات و راهنمای مسیریابی) فقط در جدول worker_memory در D1 همان ربات ذخیره می‌شود و ایجنت نصب‌کننده از طریق اندپوینت احرازشده `/muse/worker-memory` آن را می‌نویسد؛ ریپو آن را خالی تحویل می‌دهد و هرگز نباید داخل ریپو یا فایل‌های پیکربندی باشد. دسته‌های ممنوع (خصوصی/حساس، مالی، پزشکی، حقوقی، اعتبارنامه‌های امنیتی) رد می‌شوند.

</div>
