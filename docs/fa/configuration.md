<div dir="rtl">

# پیکربندی
همه مقادیر دیپلوی‌کننده در `config.json` هستند (در گیت نادیده گرفته می‌شود) بر اساس config.example.json: ‏account_id، ‏subdomain، نام و شناسه ورکر/صف/D1، ‏webhook_path، ‏webhook_secret، ‏pull_secret، ‏owner_user_id، ‏owner_chat_id، ‏bot_id، ‏bot_username، ‏channel_username، ‏worker_url و webhook_url. توکن ربات فقط راز ورکر با نام TELEGRAM_BOT_TOKEN است.

پرچم‌ها (جدول settings، با فرمان‌های client.py از نوع *-flag on|off): درفت روشن، هوش مصنوعی روشن، مینی‌اپ روشن، ویجت خاموش، موازی خاموش، نکته الحاقی روشن. تغییر پرچم نیازمند دیپلوی دوباره نیست.

allowed_updates: ‏message، ‏edited_message، ‏channel_post، ‏edited_channel_post، ‏callback_query، ‏poll، ‏poll_answer، ‏my_chat_member، ‏chat_member، ‏chat_join_request، ‏chat_boost، ‏removed_chat_boost، ‏message_reaction، ‏message_reaction_count و stopped_message_generation. آپدیت‌های ویجت عمداً مشترک نشده‌اند چون ویجت‌ها خاموش‌اند.

چک‌لیست BotFather: فرمان‌های /start و /help و /dashboard و /app و /status و /queue و /channel و /cancel و /reminders و /topics و /checklists؛ دکمه منو = داشبورد مینی‌اپ (اختیاری)؛ ادمین کانال و مجوز پست برای پست‌گذاری کانال؛ حالت رشته‌ای فقط اگر sessionهای موازی را فعال می‌کنید.

</div>
