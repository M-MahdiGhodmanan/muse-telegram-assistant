#!/usr/bin/env python3
"""Telegram Bot API helper using Muse's stored credential surrogate."""

import argparse
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.request
import uuid

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import read_json_response, url_with_surrogate_path_segment

ALLOWED_HOSTS = ["api.telegram.org"]
CREDENTIAL_NAME = "custom.telegram"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise RuntimeError("redirect refused, verify the endpoint")


def api_url(method: str) -> str:
    template = f"https://api.telegram.org/bot{{}}/{method}"
    url = url_with_surrogate_path_segment(
        template, CREDENTIAL_NAME, allowed_hosts=ALLOWED_HOSTS
    )
    # The credential surrogate contains a colon. Telegram's token is part of
    # the path segment, and the egress swap recognizes the literal surrogate,
    # so restore the colon that URL quoting encoded.
    return url.replace("hsurr%3A", "hsurr:", 1)


def call(method: str, payload: dict | None = None) -> dict:
    data = None
    headers = {}
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(api_url(method), data=data, headers=headers)
    try:
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=25) as response:
            return read_json_response(response)
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        try:
            result = json.loads(body)
        except json.JSONDecodeError:
            result = {"ok": False, "error_code": exc.code, "description": body[:500]}
        return result


def call_multipart(method: str, fields: dict, file_field: str, file_path: str) -> dict:
    boundary = f"----muse-{uuid.uuid4().hex}"
    chunks: list[bytes] = []
    for name, value in fields.items():
        if value is None:
            continue
        chunks.append(f"--{boundary}\r\n".encode())
        chunks.append(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
        chunks.append(str(value).encode("utf-8"))
        chunks.append(b"\r\n")
    filename = os.path.basename(file_path)
    content_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
    with open(file_path, "rb") as handle:
        file_bytes = handle.read()
    chunks.append(f"--{boundary}\r\n".encode())
    chunks.append(
        (
            f'Content-Disposition: form-data; name="{file_field}"; '
            f'filename="{filename}"\r\n'
        ).encode()
    )
    chunks.append(f"Content-Type: {content_type}\r\n\r\n".encode())
    chunks.append(file_bytes)
    chunks.append(b"\r\n")
    chunks.append(f"--{boundary}--\r\n".encode())
    request = urllib.request.Request(
        api_url(method),
        data=b"".join(chunks),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    try:
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=120) as response:
            return read_json_response(response)
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        try:
            return json.loads(body)
        except json.JSONDecodeError:
            return {"ok": False, "error_code": exc.code, "description": body[:500]}


def main() -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("get-me")

    updates = sub.add_parser("get-updates")
    updates.add_argument("--offset", type=int)
    updates.add_argument("--timeout", type=int, default=0)
    updates.add_argument("--limit", type=int, default=100)

    send = sub.add_parser("send-message")
    send.add_argument("--chat-id", required=True)
    send.add_argument("--parse-mode")
    send.add_argument("--reply-to-message-id", type=int)
    send.add_argument("--inline-keyboard-json")
    send.add_argument("--disable-notification", action="store_true")

    edit = sub.add_parser("edit-message")
    edit.add_argument("--chat-id", required=True)
    edit.add_argument("--message-id", required=True, type=int)
    edit.add_argument("--parse-mode")
    edit.add_argument("--inline-keyboard-json")

    action = sub.add_parser("send-chat-action")
    action.add_argument("--chat-id", required=True)
    action.add_argument("--action", required=True)

    reaction = sub.add_parser("set-reaction")
    reaction.add_argument("--chat-id", required=True)
    reaction.add_argument("--message-id", required=True, type=int)
    reaction.add_argument("--emoji")

    callback = sub.add_parser("answer-callback")
    callback.add_argument("--callback-query-id", required=True)
    callback.add_argument("--show-alert", action="store_true")

    delete = sub.add_parser("delete-message")
    delete.add_argument("--chat-id", required=True)
    delete.add_argument("--message-id", required=True, type=int)

    chat = sub.add_parser("get-chat")
    chat.add_argument("--chat-id", required=True)

    member = sub.add_parser("get-chat-member")
    member.add_argument("--chat-id", required=True)
    member.add_argument("--user-id", required=True, type=int)

    photo = sub.add_parser("send-photo")
    photo.add_argument("--chat-id", required=True)
    photo.add_argument("--file", required=True)
    photo.add_argument("--parse-mode")
    photo.add_argument("--reply-to-message-id", type=int)
    photo.add_argument("--inline-keyboard-json")

    document = sub.add_parser("send-document")
    document.add_argument("--chat-id", required=True)
    document.add_argument("--file", required=True)
    document.add_argument("--parse-mode")
    document.add_argument("--reply-to-message-id", type=int)
    document.add_argument("--inline-keyboard-json")

    video = sub.add_parser("send-video")
    video.add_argument("--chat-id", required=True)
    video.add_argument("--file", required=True)
    video.add_argument("--parse-mode")
    video.add_argument("--reply-to-message-id", type=int)
    video.add_argument("--inline-keyboard-json")
    video.add_argument("--supports-streaming", action="store_true")

    for name in ("send-audio", "send-voice", "send-animation", "send-video-note", "send-sticker"):
        media = sub.add_parser(name)
        media.add_argument("--chat-id", required=True)
        media.add_argument("--file", required=True)
        media.add_argument("--parse-mode")
        media.add_argument("--reply-to-message-id", type=int)
        media.add_argument("--inline-keyboard-json")

    send_file = sub.add_parser("send-file")
    send_file.add_argument("--method", required=True)
    send_file.add_argument("--field", required=True)
    send_file.add_argument("--chat-id", required=True)
    send_file.add_argument("--file", required=True)
    send_file.add_argument("--fields-json", default="{}")

    download = sub.add_parser("download-file")
    download.add_argument("--file-id", required=True)
    download.add_argument("--output", required=True)

    generic = sub.add_parser("call")
    generic.add_argument("--method", required=True)

    args = parser.parse_args()

    if args.command == "get-me":
        result = call("getMe")
    elif args.command == "get-updates":
        payload = {"timeout": args.timeout, "limit": args.limit}
        if args.offset is not None:
            payload["offset"] = args.offset
        result = call("getUpdates", payload)
    elif args.command == "send-message":
        payload = {"chat_id": args.chat_id, "text": sys.stdin.read()}
        if args.parse_mode:
            payload["parse_mode"] = args.parse_mode
        if args.reply_to_message_id:
            payload["reply_parameters"] = {"message_id": args.reply_to_message_id}
        if args.inline_keyboard_json:
            payload["reply_markup"] = {
                "inline_keyboard": json.loads(args.inline_keyboard_json)
            }
        if args.disable_notification:
            payload["disable_notification"] = True
        result = call("sendMessage", payload)
    elif args.command == "edit-message":
        payload = {
            "chat_id": args.chat_id,
            "message_id": args.message_id,
            "text": sys.stdin.read(),
        }
        if args.parse_mode:
            payload["parse_mode"] = args.parse_mode
        if args.inline_keyboard_json:
            payload["reply_markup"] = {
                "inline_keyboard": json.loads(args.inline_keyboard_json)
            }
        result = call("editMessageText", payload)
    elif args.command == "send-chat-action":
        result = call(
            "sendChatAction", {"chat_id": args.chat_id, "action": args.action}
        )
    elif args.command == "set-reaction":
        payload = {"chat_id": args.chat_id, "message_id": args.message_id}
        if args.emoji:
            payload["reaction"] = [{"type": "emoji", "emoji": args.emoji}]
        else:
            payload["reaction"] = []
        result = call("setMessageReaction", payload)
    elif args.command == "answer-callback":
        payload = {"callback_query_id": args.callback_query_id}
        text = sys.stdin.read().strip()
        if text:
            payload["text"] = text
        if args.show_alert:
            payload["show_alert"] = True
        result = call("answerCallbackQuery", payload)
    elif args.command == "delete-message":
        result = call(
            "deleteMessage",
            {"chat_id": args.chat_id, "message_id": args.message_id},
        )
    elif args.command == "get-chat":
        result = call("getChat", {"chat_id": args.chat_id})
    elif args.command == "get-chat-member":
        result = call(
            "getChatMember", {"chat_id": args.chat_id, "user_id": args.user_id}
        )
    elif args.command == "send-file":
        fields = {"chat_id": args.chat_id}
        fields.update(json.loads(args.fields_json))
        caption = sys.stdin.read()
        if caption:
            fields.setdefault("caption", caption)
        for key, value in list(fields.items()):
            if isinstance(value, (dict, list)):
                fields[key] = json.dumps(value, ensure_ascii=False)
            elif isinstance(value, bool):
                fields[key] = "true" if value else "false"
        result = call_multipart(args.method, fields, args.field, args.file)
    elif args.command in {"send-photo", "send-document", "send-video", "send-audio", "send-voice", "send-animation", "send-video-note", "send-sticker"}:
        fields = {"chat_id": args.chat_id, "caption": sys.stdin.read() or None}
        if args.parse_mode:
            fields["parse_mode"] = args.parse_mode
        if args.reply_to_message_id:
            fields["reply_parameters"] = json.dumps(
                {"message_id": args.reply_to_message_id}
            )
        if args.inline_keyboard_json:
            fields["reply_markup"] = json.dumps(
                {"inline_keyboard": json.loads(args.inline_keyboard_json)},
                ensure_ascii=False,
            )
        method_field = {
            "send-photo": ("sendPhoto", "photo"),
            "send-document": ("sendDocument", "document"),
            "send-video": ("sendVideo", "video"),
            "send-audio": ("sendAudio", "audio"),
            "send-voice": ("sendVoice", "voice"),
            "send-animation": ("sendAnimation", "animation"),
            "send-video-note": ("sendVideoNote", "video_note"),
            "send-sticker": ("sendSticker", "sticker"),
        }[args.command]
        if args.command == "send-video" and args.supports_streaming:
            fields["supports_streaming"] = "true"
        if args.command in {"send-video-note", "send-sticker"}:
            fields.pop("caption", None)
            fields.pop("parse_mode", None)
        result = call_multipart(method_field[0], fields, method_field[1], args.file)
    elif args.command == "download-file":
        info = call("getFile", {"file_id": args.file_id})
        if not info.get("ok"):
            result = info
        else:
            file_path = info["result"]["file_path"]
            template = f"https://api.telegram.org/file/bot{{}}/{file_path}"
            url = url_with_surrogate_path_segment(
                template, CREDENTIAL_NAME, allowed_hosts=ALLOWED_HOSTS
            ).replace("hsurr%3A", "hsurr:", 1)
            request = urllib.request.Request(url)
            with urllib.request.build_opener(NoRedirect()).open(
                request, timeout=120
            ) as response:
                data = response.read()
            os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
            with open(args.output, "wb") as handle:
                handle.write(data)
            result = {
                "ok": True,
                "result": {"output": args.output, "bytes": len(data)},
            }
    elif args.command == "call":
        raw = sys.stdin.read().strip()
        payload = json.loads(raw) if raw else None
        result = call(args.method, payload)
    else:
        parser.error("unknown command")

    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
