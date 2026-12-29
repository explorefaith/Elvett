"""Build the MeowPack marketplace manifest.

Combines the catalogue, the cached GitHub metadata (``fetch_github.py``) and the
remote APK facts (``inspect_apks.py``) into one validated JSON document that
``seed.mjs`` applies to Supabase. Nothing here writes to the database.

The listing text is assembled from what each project publishes about itself:
the repository description, the README's own introduction and its feature
bullets. Demo statistics and sample reviews are generated deterministically and
marked as such (``demo.source = "demo-seed"``, ``is_demo = true``) so they can
never be mistaken for real activity. Hand-curated corrections live in
``overrides.json``.

Usage::

    python3 -I tools/marketplace/build_manifest.py [--existing .cache/existing.json]
"""
from __future__ import annotations

import argparse
import html
import json
import math
import os
import random
import re
import sys
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _common import (  # noqa: E402
    HERE,
    cache_path,
    check_url,
    check_urls,
    clean_text,
    github_cache_file,
    is_image,
    load_json,
    repo_from_url,
    save_json,
    slugify,
    truncate_words,
)
from content import (  # noqa: E402
    BASE_VERBS,
    CATEGORIES,
    CATEGORY_BY_RAW,
    CATEGORY_BY_SLUG,
    CATEGORY_HINTS,
    CLAIM_STARTS,
    CLOSERS,
    FEATURE_CLAIM_PATTERNS,
    FEATURE_FRAME_PATTERNS,
    FEATURE_PHRASE_PATTERNS,
    FEATURE_VERB_PATTERNS,
    GAME_GRIPES,
    GAME_OBSERVATIONS,
    GAME_SLUGS,
    GRIPES,
    GRIPE_FRAMES,
    LUKEWARM,
    NOUN_AFTER_VERB,
    OBSERVATIONS,
    OPENERS,
    PHRASE_STARTS,
    PROPER_WORDS,
    REVIEWER_NAMES,
    STRICT_PHRASE_STARTS,
    TITLES,
    VAGUE_RAW,
)
from inspect_apks import inspect_repo  # noqa: E402

MANIFEST_VERSION = 1
DEMO_SOURCE = "demo-seed"
LISTING_SOURCE = "github-catalogue"
MAX_SCREENSHOTS = 8
MAX_FEATURES = 6
MAX_TAGS = 8
MAX_DESCRIPTION = 8000
MAX_SHORT = 160

ACRONYM_WORDS = {
    "FOSS", "RSS", "VPN", "PDF", "API", "SSH", "KDE", "GNOME", "URL", "2FA", "OTP", "DNS", "PWA", "OCR", "AI",
    "GUI", "CLI", "ADB", "SMS", "MMS", "IMAP", "SMTP", "IRC", "IP", "TV", "HD", "HDR", "4K", "MP3", "FLAC", "OPUS",
    "OGG", "MKV", "GTK", "QT", "IOS", "MACOS", "LINUX", "BSD", "GPL", "MIT", "APK", "EXIF", "RAW", "MIDI", "DJ",
}
TAG_ACRONYMS = {
    "vpn": "VPN", "rss": "RSS", "pdf": "PDF", "foss": "FOSS", "api": "API", "url": "URL", "ssh": "SSH", "sql": "SQL",
    "css": "CSS", "html": "HTML", "js": "JavaScript", "ts": "TypeScript", "ui": "UI", "ux": "UX", "2fa": "2FA",
    "irc": "IRC", "dns": "DNS", "gpu": "GPU", "ai": "AI", "ml": "ML", "llm": "LLM", "json": "JSON", "yaml": "YAML",
    "gnu": "GNU", "gtk": "GTK", "qt": "Qt", "kde": "KDE", "p2p": "P2P", "ip": "IP", "ios": "iOS", "macos": "macOS",
    "tv": "TV", "ocr": "OCR", "http": "HTTP", "tcp": "TCP", "udp": "UDP", "ntp": "NTP", "sftp": "SFTP", "m3u": "M3U",
    "id": "ID", "epub": "EPUB", "cbz": "CBZ", "cbr": "CBR", "pwa": "PWA",
}
# Topics that say nothing useful about an Android listing.
TOPIC_EXCLUDE = {
    "android", "android-app", "android-apps", "android-application", "android-applications", "app", "apps",
    "linux", "windows", "macos", "mac", "ios", "desktop", "cross-platform", "github", "open-source", "opensource",
    "foss", "software", "mobile", "mobile-app", "mobile-apps", "android-studio", "androiddev", "android-development",
    "hacktoberfest", "apk", "hacktoberfest-accepted", "hacktoberfest2024", "hacktoberfest2025", "androidapp", "app-development",
}
# Near-duplicate topics are merged before they become tags.
TAG_SYNONYMS = {
    "f-droid": "fdroid", "kotlin-android": "kotlin", "kotlin-android-app": "kotlin",
    "compose": "jetpack-compose", "compose-multiplatform": "jetpack-compose", "jetpackcompose": "jetpack-compose",
    "material3": "material-design", "material-ui": "material-design", "material-you": "material-design",
    "dart": "flutter", "androidapp": "android-app", "open-source-app": "open-source",
}
TECH_WORDS = {
    "kotlin", "java", "flutter", "dart", "python", "golang", "rust", "javascript", "typescript", "jetpack", "compose",
    "android", "gradle", "coroutines", "hilt", "room", "mvi", "mvvm", "material", "material3", "ksp", "sdk", "api",
    "and", "with", "for", "the", "in", "3",
}
# READMEs that are still the framework's starter template describe nothing.
STARTER_README_MARKERS = (
    "This project is a starting point for a Flutter application",
    "A few resources to get you started if this is your first Flutter project",
    "A new Flutter project",
    "A new Android project",
    "Congratulations! Your new project is ready",
)

HTML_COMMENT = re.compile(r"<!--.*?-->", re.S)
HTML_TAG = re.compile(r"<[^>]+>")
BLOCK_TAG = re.compile(
    r"<br\s*/?>|</?(?:p|div|h[1-6]|li|ul|ol|tr|td|th|table|details|summary|blockquote|center|picture|section|"
    r"article|header|footer|nav|main|figure|figcaption)\b[^>]*>",
    re.I,
)
BADGE_LINE = re.compile(r"img\.shields\.io|badge|!\[", re.I)
MARKDOWN_IMAGE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
MARKDOWN_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
BARE_URL = re.compile(r"https?://\S+")
CODE_BLOCK = re.compile(r"```.*?```", re.S)
EMOJI = re.compile(
    "[\U0001F000-\U0001FAFF\U00002600-\U000027BF\U00002190-\U000021FF\U00002B00-\U00002BFF\uFE0F\u200D\u20E3\U0001F1E6-\U0001F1FF]+"
)
HEADING = re.compile(r"^\s{0,3}#{1,6}\s+(.*?):?\s*$")
BULLET = re.compile(r"^\s*(?:[-*\u2022]|\d+[.)])\s+(.+)$")
FEATURE_HEADING = re.compile(r"feature|highlight|capabilit|what it does|function|included|key ")
# README sections whose bullets describe the project rather than the app.
SKIP_SECTION = re.compile(
    r"build|install|setup|develop|contribut|credit|translat|todo|roadmap|changelog|download|license|donate|"
    r"support|link|compile|requirement|test|architect|tech|stack|librar|acknowledg|faq|known|plan|milestone|"
    r"locali[sz]|lang|permission|privacy|disclaimer|notice|why|getting|usage|donat|star|history|version|"
    r"what'?s new|news|recent|changelog|legal|copyright|can'?t|cannot|limitation|restriction|table of contents|"
    r"thanks|built with|prerequisit|how to run|run the project|installation|attribution|dependenc|technical|"
    r"bug report|need help|critical|workflow|decisions"
)
# Table-of-contents bullets ("- [Contributing](#contributing)") describe the README.
TOC_BULLET = re.compile(r"^\s*[-*+]\s+\[[^\]]*\]\(#[^)]*\)\s*$")
# Code, file paths, URLs and assignment syntax are never features.
CODE_MARKER = re.compile(
    r'["`{}<>|=\\]|\w+://|\.\./|\b[\w-]+\.(md|java|py|xml|json|txt|so|dll|gradle|kt|sh|ya?ml|tflite|cpp|js|ts|html|css)\b',
    re.I,
)
# Things only a contributor would care about.
DEV_MARKER = re.compile(
    r"\b(android studio|sdk manager|fvm|google-services|gradlew?|jdk|flutter (sdk|installation|version)|"
    r"unit tests?|transifex|weblate|crowdin|contribut\w*|pull request|ktlint|prerequisites?|version of)\b",
    re.I,
)
# "Kizitonhose Calendar for its calendar library": a credit, not something the app does.
CREDIT_ITEM = re.compile(
    r"^(all |our )?(translation |logo )?(contributors|thanks)|\bfor (its|their) (api|icons?|logo|inspiration|design|"
    r"graphics|hosting|library|weather providers)\b",
    re.I,
)
# A bullet that stops on a function word was cut off ("… share-sheet intake from").
TRAILING_FUNCTION_WORD = re.compile(
    r"\b(from|the|a|an|and|or|with|to|of|by|for|in|on|via|as|at|is|are|was|were|be|that|this|which|your|their|its|"
    r"our|all|any|other|more|when|while|using|into|between|through|per|new|first|second|third|next|last)$",
    re.I,
)
# Lead-in lines that introduce step-by-step instructions rather than a feature list.
INSTRUCTION_CONTEXT = re.compile(
    r"in order to|to set (this |it )?up|follow (these|the) steps|make sure|first, then|you (will )?need to|"
    r"should (now|then)|then (tap|open|go|run|select)|navigate to|on each platform",
    re.I,
)
# Lead-in lines that introduce what an app cannot do, or what it lacks.
NEGATIVE_CONTEXT = re.compile(
    r"can'?t|cannot|illegal|limitation|restriction|non-?goals?|not (allowed|supported|possible|done|included|available)|"
    r"won'?t|shouldn'?t|unavailable|unsupported",
    re.I,
)


def negative_lead(text):
    """True for a short line such as "It is probably illegal:" that introduces a list.

    Only short lead-ins count: a longer paragraph is prose, and prose often says
    what an app does *not* do right before listing what it does.
    """
    return len(text.split()) <= 14 and NEGATIVE_CONTEXT.search(text)
# Release notes and filler that turn up in feature lists but say nothing about the app.
TRIVIAL_FEATURE = re.compile(
    r"^(various |minor |several |other |more |many |general |further )*"
    r"(bug ?fix(es)?|fix(es)?|improvements?|changes|updates?|optimi[sz]ations?|performance improvements?|"
    r"stability improvements?|crash fixes|translation updates?|new features?|ui improvements?|enhancements?|"
    r"easy to use( and user[- ]friendly)?|user[- ]friendly|improved performance|better performance|"
    r"misc(ellaneous)? (fixes|changes)|code clean ?up|refactor(s|ing)?|stability|performance|polish)$",
    re.I,
)
# Filler derived from the APK (licence, Android version, download size) is true but
# not something a reviewer would single out.
FACTUAL_FEATURE = re.compile(
    r"^(free and open source|runs on android|built for|a \d+(\.\d+)? (mb|kb|gb) download|public source|"
    r"installed straight|free to download|developed in the open|works offline|no account)",
    re.I,
)
# Writing systems other than Latin mark text that is not English outright.
FOREIGN_SCRIPT = re.compile(
    r"[\u0400-\u04FF\u0370-\u03FF\u0590-\u05FF\u0600-\u06FF\u0900-\u0FFF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]"
)
# Function words that only English has, and ones typical of the other languages
# READMEs in the catalogue are written in.
ENGLISH_MARKERS = frozenset(
    """the and with your from that this are when into using have which will other than then there these
    what while both each very much many some only same most about after before again where
    without between through their them they""".split()
)
FOREIGN_MARKERS = frozenset(
    """para por una los las del el usted como mas pero sin sobre entre hasta desde quando não mais
    depois tudo todos seu sua eles elas isso este esta também aplicativo você em uma der das und für
    von zu ein eine einen einem einer nicht sich auch als bei durch ohne über unter zum zur wird
    werden kann müssen oder aber dann noch nur schon sehr bitte le les pour avec dans une sont vous
    ils elles cela cette aux très peut gli sono della delle anche più questo questa questi
    queste voi loro het een dit zijn bij uit naar og att och är av eller på fra skal kan ikke når
    etter denne disse nie jest przez dla tylko jeszcze bardzo kiedy gdzie tego tym są być może musi
    też mezi když kde který které této toto tomu bir bu için ile değil daha çok gibi sonra önce
    kadar olan olarak vardır ayrıca ise dengan untuk yang ini itu tidak dari pada bisa telah sudah
    adalah dalam atau tapi tetapi namun seperti sangat mereka și pentru această sunt trebuie foarte""".split()
)
ACCENTED_LATIN = re.compile(r"[ãõçñáéíóúàèìòùâêôäöüß]")


def is_english(text):
    """Decide whether text is English, using only function words and script.

    Short phrases without any function word in either language count as English:
    an app name or a two-word feature gives nothing to judge by.
    """
    if not text:
        return True
    if FOREIGN_SCRIPT.search(text):
        return False
    words = re.findall(r"[a-zà-ÿ]+", text.lower())
    english = sum(word in ENGLISH_MARKERS for word in words)
    foreign = sum(word in FOREIGN_MARKERS for word in words)
    if english >= 2:
        return True
    if foreign >= 2 or (foreign >= 1 and english == 0):
        return False
    # No function words at all: accented letters in several words point to another language.
    return not (len(words) >= 2 and ACCENTED_LATIN.search(text))
# Imperative bullets are instructions ("Create directory …"), never features.
IMPERATIVE = re.compile(
    r"^(Add|Create|Complete|Fix|Remove|Update|Improve|Implement|Use|Uses|Used|Run|Make|Set|Open|Go|Install|Download|"
    r"Copy|Move|Replace|Rename|Refactor|Write|Apply|Enable|Disable|Change|Import|Push|Pull|Check|See|Read|Visit|Join)"
    r"\b"
)
PLACEHOLDER = re.compile(r"short summary|what the app shows|lorem ipsum|placeholder|todo:", re.I)
# Notes about the repository ("[mirror]", "(unofficial fork)") rather than the app.
REPO_NOTE = re.compile(r"\s*[\[(](mirror|fork|unofficial)[\])]", re.I)
# Product names that READMEs and repository descriptions leave in lower case.
PROPER_NOUNS = {
    "android": "Android", "github": "GitHub", "youtube": "YouTube", "google": "Google", "linux": "Linux",
    "windows": "Windows", "macos": "macOS", "bluetooth": "Bluetooth", "telegram": "Telegram",
    "discord": "Discord", "reddit": "Reddit", "spotify": "Spotify", "netflix": "Netflix", "wikipedia": "Wikipedia",
    "twitter": "Twitter", "instagram": "Instagram", "facebook": "Facebook", "twitch": "Twitch", "firefox": "Firefox",
    "chromium": "Chromium", "kotlin": "Kotlin", "docker": "Docker", "sqlite": "SQLite", "minecraft": "Minecraft",
    "mastodon": "Mastodon", "nextcloud": "Nextcloud", "plex": "Plex", "kodi": "Kodi",
    "dropbox": "Dropbox", "onedrive": "OneDrive", "icloud": "iCloud", "outlook": "Outlook",
    "bittorrent": "BitTorrent", "ipfs": "IPFS", "rss": "RSS", "pdf": "PDF", "vpn": "VPN",
    "wifi": "Wi-Fi", "nfc": "NFC", "gps": "GPS", "ocr": "OCR", "tls": "TLS", "ssh": "SSH", "imap": "IMAP",
    "smtp": "SMTP", "webdav": "WebDAV", "caldav": "CalDAV", "carddav": "CardDAV", "sftp": "SFTP", "ftp": "FTP",
    "opus": "Opus", "flac": "FLAC", "mkv": "MKV", "epub": "EPUB", "exif": "EXIF", "openstreetmap": "OpenStreetMap",
    "material you": "Material You", "material design": "Material Design", "wear os": "Wear OS", "android tv": "Android TV",
    "home assistant": "Home Assistant", "joplin": "Joplin", "pi-hole": "Pi-hole", "pihole": "Pi-hole",
}


def fix_proper_nouns(text):
    """Restore the spelling of well-known names in text taken from a README."""
    for lower, proper in PROPER_NOUNS.items():
        text = re.sub(rf"(?<![\w/.-]){re.escape(lower)}(?![\w/.-])", proper, text, flags=re.I if lower.islower() else 0)
    return text
NEGATIVE_FEATURE = re.compile(
    r"\b(unconfirmed|not yet|planned|coming soon|todo|wip|known issue|roadmap|doesn'?t|does not|not supported|"
    r"no independent|deprecated|disclaimer|unaffiliated|not affiliated)\b",
    re.I,
)
OFF_TOPIC = re.compile(r"\b(ios|iphone|ipad|macos|windows|desktop|app store|testflight|fdroid|f-droid|play store)\b", re.I)
HEAD_NOUNS = {
    "app", "application", "tool", "client", "player", "game", "reader", "editor", "launcher", "browser", "widget",
    "keyboard", "manager", "tracker", "recorder", "viewer", "music", "video", "photo", "file", "note", "notes", "task",
    "tasks", "weather", "pdf", "ebook", "password", "news", "rss", "torrent", "anime", "manga", "camera", "gallery",
    "calculator", "calendar", "timer", "clock", "alarm", "wallet", "vpn", "radio", "podcast", "map", "maps",
    "dictionary", "translator", "scanner", "backup", "server", "terminal", "emulator", "journal", "diary", "list",
    "checklist", "remote", "downloader", "converter", "extractor", "organizer", "planner", "logger", "monitor",
    "companion", "mod", "theme", "wallpaper", "comic", "book", "feed", "shop", "store", "budget", "expense", "habit",
    "workout", "meditation", "recipe", "sms", "mail", "email", "messenger", "chat", "forum",
}


# GitHub cache -----------------------------------------------------------------


def gh_repo(full_name):
    cached = load_json(github_cache_file("api", f"/repos/{full_name}?json"))
    return cached.get("data") if cached and cached.get("ok") else None


def gh_releases(full_name):
    cached = load_json(github_cache_file("api", f"/repos/{full_name}/releases?per_page=100?json"))
    return cached.get("data") if cached and cached.get("ok") else None


def gh_owner(login):
    cached = load_json(github_cache_file("api", f"/users/{login}?json"))
    return cached.get("data") if cached and cached.get("ok") else None


def gh_readme(full_name):
    return load_json(github_cache_file("readme", full_name)) or {}


# Text helpers -----------------------------------------------------------------


def strip_markdown(text):
    """Reduce untrusted README/HTML prose to plain single-spaced text."""
    text = html.unescape(HTML_COMMENT.sub(" ", text or ""))
    text = REPO_NOTE.sub("", text)
    text = CODE_BLOCK.sub(" ", text)
    text = MARKDOWN_IMAGE.sub(" ", text)
    text = MARKDOWN_LINK.sub(r"\1", text)
    text = BARE_URL.sub(" ", text)
    text = HTML_TAG.sub(" ", text)
    text = text.replace("**", "").replace("__", "").replace("`", "")
    text = re.sub(r"\\([\\`*_{}\[\]()#+\-.!|>~])", r"\1", text)
    text = EMOJI.sub("", text)
    text = clean_text(text)
    # Punctuation left behind by a removed note or link ("client,.", "app ()").
    text = re.sub(r"\(\s*\)|\[\s*\]", "", text)
    text = re.sub(r"[,;:]+\s*([.!?]|$)", r"\1", text)
    return re.sub(r"\s+([,.;:!?])", r"\1", text).strip()


def one_line(text):
    text = re.sub(r"\s+", " ", strip_markdown(text)).strip()
    return re.sub(r"(?<!\w)_+|_+(?!\w)", "", text).strip()


def article(noun):
    """"a" or "an", going by sound: "a utility", "an open-source app"."""
    first = noun[:1].lower()
    if first in "aeiou" and not (first == "u" and re.match(r"(uni|use|usu|uti|uba|ube|ubi|ubo|uby|ure|uro)", noun.lower())):
        if not (first == "o" and re.match(r"(one|once|eu)", noun.lower())):
            return "an"
    return "a"


def lower_first(phrase):
    words = phrase.split(" ")
    if not words:
        return phrase
    first = words[0]
    if first in PROPER_WORDS or first.upper() in ACRONYM_WORDS or (len(first) > 1 and first.isupper()):
        return phrase
    return first[:1].lower() + phrase[1:]


def cap_first(phrase):
    return phrase[:1].upper() + phrase[1:] if phrase else phrase


def end_sentence(text):
    text = text.strip()
    return text if not text or text[-1] in ".!?" else f"{text}."


def sentences(text):
    parts = re.split(r"(?<=[.!?])\s+(?=[\"“A-Z0-9])", text)
    return [part.strip() for part in parts if part.strip()]


def first_sentence(text):
    parts = sentences(text)
    return parts[0] if parts else ""


def first_sentences(text, limit):
    out = ""
    for sentence in sentences(text):
        if out and len(out) + len(sentence) + 1 > limit:
            break
        out = f"{out} {sentence}".strip()
    return out or truncate_words(text, limit)


def word_set(text):
    return {word for word in re.findall(r"[a-z0-9]+", (text or "").lower()) if len(word) > 3}


def overlap(left, right):
    a, b = word_set(left), word_set(right)
    return len(a & b) / len(a | b) if a and b else 0.0


def readme_paragraphs(readme, name):
    """Return the README's prose paragraphs; a lone title line glues to the next paragraph."""
    text = HTML_COMMENT.sub(" ", readme or "")
    text = CODE_BLOCK.sub(" ", text)
    text = BLOCK_TAG.sub("\n", text)
    lines = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            lines.append("")
            continue
        if HEADING.match(line) or BULLET.match(line) or BADGE_LINE.search(line):
            lines.append("")
            continue
        line = HTML_TAG.sub(" ", line)
        line = MARKDOWN_LINK.sub(r"\1", line).replace("**", "").replace("__", "").replace("`", "")
        lines.append(one_line(line))
    paragraphs, pending_name = [], False
    for block in re.split(r"\n\s*\n", "\n".join(lines)):
        text = one_line(block)
        if not text:
            continue
        if text.lower() == name.lower():
            pending_name = True
            continue
        if pending_name:
            text, pending_name = f"{name} {text}", False
        paragraphs.append(text)
    return paragraphs


def pick_intro(paragraphs, name):
    """Choose the README paragraph that introduces the app in its own words."""
    key = re.sub(r"[^a-z0-9]", "", (name or "").lower())
    skip = re.compile(
        r"\b(install|download|contribut|sponsor|donate|patreon|discord|telegram|license|credits?|bugs?|issues?|"
        r"build|gradle|play store|f-droid|translation|privacy policy|disclaimer|affiliated|trademark)\b"
    )
    negative = re.compile(r"\b(doesn'?t|does not|\bnot\b|never|\bno\b|isn'?t|without|warn)\b")
    best, best_score = "", -99.0
    for index, paragraph in enumerate(paragraphs[:30]):
        words = paragraph.split()
        if not 7 <= len(words) <= 90:
            continue
        low = paragraph.lower()
        compact = re.sub(r"[^a-z0-9]", "", low)
        score = -index * 0.15
        if key and compact.startswith(key):
            score += 4
        elif key and key in compact[:40]:
            score += 3
        elif key and key in compact:
            score += 1
        if re.search(r"\b(is|are) (a|an|the) \b", low[:200]) or re.match(r"^[a-z0-9' .-]+ (a|an) ", low):
            score += 1.5
        if skip.search(low):
            score -= 3
        if negative.search(low):
            score -= 2.5
        if score > best_score:
            best, best_score = paragraph, score
    return first_sentences(best, 340) if best and best_score >= 1.5 else ""


def normalize_lead(intro, name):
    """Turn a README title-plus-tagline ("Lune A minimalist …") into a sentence."""
    if not intro:
        return intro
    if re.match(rf"^{re.escape(name)}\s+(is|are)\b", intro, re.I):
        return intro
    match = re.match(rf"^{re.escape(name)}\s+(a|an|the)\b", intro, re.I)
    if match:
        return f"{name} is {match.group(1).lower()}{intro[match.end():]}"
    return intro


def split_intro(intro, name):
    """Return (lead sentence starting with the app name, remaining sentences)."""
    if intro and re.match(rf"^{re.escape(name)}\s+(is|are)\b", intro, re.I):
        parts = sentences(intro)
        return parts[0], " ".join(parts[1:])
    return "", intro


def about_sentence(name, about):
    """Rewrite a repository tagline into "X is …" when it starts with a noun phrase."""
    words = re.findall(r"[A-Za-z0-9'’-]+", about or "")
    if not words:
        return ""
    first = words[0].lower()
    if first in ("a", "an", "the"):
        return f"{name} is {lower_first(about)}"
    if first in HEAD_NOUNS:
        determiner = "an" if first in ("app", "application", "editor", "icon", "icons", "alarm", "anime", "emulator",
                                       "organizer", "extractor", "expense", "ebook", "email") else "a"
        return f"{name} is {determiner} {lower_first(about)}"
    return ""


def clean_feature(item):
    item = one_line(item)
    item = re.sub(r"^(feature|highlight)s?\s*[:\-]\s*", "", item, flags=re.I)
    item = re.sub(r"\s*\([^)]*\)\s*$", "", item).strip(" .;:-")
    item = re.sub(r"\s*[:\-]\s*$", "", item).strip(" _*")
    return item


def feature_from_bullet(raw, max_chars=84):
    item = clean_feature(raw)
    if not item:
        return None
    # "Label: long description" keeps the label.
    label = re.match(r"^([^:]{3,40}?)\s*:\s+\S", item)
    if label and not re.search(r"\b(supports?|requires?|includes?|allows?|works|runs)\b", label.group(1), re.I):
        item = label.group(1).strip()
    if len(item.split()) > 16 or len(item) > max_chars:
        head = item.split(",")[0].strip()
        tidy = (
            10 <= len(head) <= 60
            and len(head.split()) >= 3
            and head.count("(") == head.count(")")
            and not head.endswith(("-", "\u2014", "\u2013", ",", ":", ";"))
            and not re.search(r"\b(and|or|with|for|to|of|the|a|an|in|on|by|from|via)$", head, re.I)
        )
        if not tidy:
            return None
        item = head
    return cap_first(item.strip(" .;:"))


def accept_feature(item, from_readme=False, max_chars=84):
    if not 6 <= len(item) <= max_chars or not re.search(r"[A-Za-z]{3}", item):
        return False
    if re.search(r"https?|www\.|\.(com|org|io|dev|me|app|net)\b|[{}<>|$`@#]|\.\.\.|\u2026", item):
        return False
    if NEGATIVE_FEATURE.search(item) or OFF_TOPIC.search(item):
        return False
    if CODE_MARKER.search(item) or DEV_MARKER.search(item) or CREDIT_ITEM.search(item):
        return False
    if TRAILING_FUNCTION_WORD.search(item) or not is_english(item):
        return False
    if TRIVIAL_FEATURE.match(item) or re.match(
        r"^(to|limited|no|none|nothing|without|it'?s|it is|this is|there is|there are|you can|you will|we )\b",
        item,
        re.I,
    ):
        return False
    if re.search(
        r"\b(click|download|install|clone|build (the|it|from|instructions)|gradle|npm|contribut|donate|sponsor|paypal|"
        r"patreon|license|copyright|stargazers|fork|issues?|changelog|v\d+\.\d+|todo|read more|tap here|"
        r"support us|follow (me|us))\b",
        item,
        re.I,
    ):
        return False
    if (item.isupper() and len(item) > 4) or re.match(r"^[\W\d]+", item) or item.count(":") > 1:
        return False
    # "can follow the system's day/night setting" is the tail of another bullet, not a feature of its own.
    if item[:1].islower() and len(item.split()) >= 4:
        return False
    words = item.split()
    if len(words) == 1:
        # A lone word is a feature only when it reads like a proper feature name.
        if words[0].lower() in TECH_WORDS or not (re.search(r"[a-z][A-Z]|\d", item) or len(item) >= 8):
            return False
    if all(word.lower() in TECH_WORDS for word in words):
        return False
    # Instructions and credits show up as bullets too ("Create directory …", "Icons by …").
    if from_readme and IMPERATIVE.match(item):
        return False
    if re.search(r"\b(many more|much more|and more|plus more)\b", item, re.I):
        return False
    return item.count("(") == item.count(")")


def extract_features(readme):
    """Pull feature bullets from the README, preferring a Features section.

    Bullets are grouped by the heading they sit under. Lists that are mostly
    single words (languages, providers, names) and lists under headings about
    building, credits or translation are dropped; they describe the project,
    not what the app does.
    """
    if not readme or any(marker in readme for marker in STARTER_README_MARKERS):
        return []
    groups, current, section, lead_in = [], None, "", ""
    for line in readme.splitlines():
        heading = HEADING.match(line)
        if heading:
            section, current, lead_in = heading.group(1).lower(), None, ""
            continue
        bullet = BULLET.match(line)
        if not bullet:
            if line.strip():
                lead_in = line
            continue
        item = feature_from_bullet(bullet.group(1))
        # A list that follows "it is illegal:" or "In order to set this up:" describes
        # limits or instructions, not features.
        if (
            TOC_BULLET.match(line)
            or negative_lead(lead_in)
            or NEGATIVE_CONTEXT.search(section)
            or INSTRUCTION_CONTEXT.search(lead_in)
            or INSTRUCTION_CONTEXT.search(section)
        ):
            continue
        if not item or not accept_feature(item, from_readme=True):
            continue
        if current is None:
            current = [section, []]
            groups.append(current)
        current[1].append(item)

    def usable(group):
        items = group[1]
        if len(items) < 2 or sum(1 for item in items if len(item.split()) == 1) / len(items) > 0.5:
            return False
        # Away from a Features heading, a list only counts when most items read like
        # descriptions rather than names in a compatibility or credits table.
        if not FEATURE_HEADING.search(group[0]):
            descriptive = sum(
                1 for item in items
                if len(item.split()) >= 4 or re.search(r"\b(of|for|with|and|to|in|on|from|by|via|without|your|the)\b", item, re.I)
            )
            return descriptive / len(items) >= 0.6
        return True

    ranked = sorted(
        (group for group in groups if usable(group) and not SKIP_SECTION.search(group[0])),
        key=lambda group: (0 if FEATURE_HEADING.search(group[0]) else 1, -len(group[1])),
    )
    chosen, seen = [], set()
    for _section, items in ranked:
        for item in items:
            key = re.sub(r"[^a-z0-9]", "", item.lower())
            prefix = " ".join(item.lower().split()[:3])
            if key in seen or prefix in seen:
                continue
            seen.update((key, prefix))
            chosen.append(item)
            if len(chosen) == MAX_FEATURES:
                return chosen
    return chosen


ANDROID_RELEASES = {
    21: "5.0 Lollipop", 22: "5.1 Lollipop", 23: "6.0 Marshmallow", 24: "7.0 Nougat", 25: "7.1 Nougat",
    26: "8.0 Oreo", 27: "8.1 Oreo", 28: "9 Pie", 29: "10", 30: "11", 31: "12", 32: "12L", 33: "13",
    34: "14", 35: "15", 36: "16",
}
ABI_NAMES = {"arm64-v8a": "arm64", "armeabi-v7a": "armv7", "armeabi": "armv5", "x86_64": "x86-64", "x86": "x86",
             "riscv64": "RISC-V"}


def resolved_min_sdk(apk):
    value = apk.get("min_sdk")
    if not isinstance(value, int) or not 1 <= value <= 100:
        return 24, "default"
    # The database stores 21 as the lowest supported floor; older targets still run there.
    return (21, "apk-clamped") if value < 21 else (value, "apk")


def factual_features(license_id, min_sdk, min_sdk_source, abis, size_bytes):
    """Highlights built only from facts read out of the APK and the repository."""
    items = [f"Free and open source under the {license_id} license" if license_id
             else "Free and open source, developed in the open on GitHub"]
    if min_sdk_source != "default":
        items.append(f"Runs on Android {ANDROID_RELEASES.get(min_sdk, min_sdk)} and newer")
    names = [ABI_NAMES.get(abi, abi) for abi in abis or []]
    if names:
        items.append("Built for " + (names[0] if len(names) == 1 else ", ".join(names[:-1]) + f" and {names[-1]}") + " devices")
    if size_bytes:
        size = f"{size_bytes / 1e6:.0f} MB" if size_bytes >= 10_000_000 else f"{size_bytes / 1e6:.1f} MB"
        items.append(f"A {size} download from the developer's GitHub release")
    items.append("Public source, issue tracker and release history on GitHub")
    return items


GENERIC_TITLE = re.compile(
    r"^(readme|badge|logo|icon|main features?|features?|about|intro(duction)?|overview|what is it|welcome|contents?|"
    r"table of contents|screenshots?|downloads?|installation|install|getting started|usage|build|contributing|"
    r"license|faq|changelog|todo|requirements?|support|credits?|development|documentation|links|contact|demo|"
    r"preview|description|disclaimer|notice|news|apps?|projects?|home)\b",
    re.I,
)


def prettify(name):
    """Turn a raw repository slug into a readable title ("droid-hole" -> "Droid Hole")."""
    words = re.split(r"[-_]+", name.strip())
    return " ".join(word[:1].upper() + word[1:] if not (len(word) > 1 and word.isupper()) else word for word in words if word)


def listing_name(catalogue_name, repo_name, readme, store_title=None):
    """Prefer the developer's own store title, then the catalogue's spelling."""
    if store_title:
        # Store titles sometimes append a tagline ("Name - do more"); keep the name.
        # Some repositories store fastlane files as symlinks; their raw content is a path.
        if re.search(r"[\\/]|\.txt\b", store_title):
            store_title = None
        else:
            title = EMOJI.sub("", one_line(store_title))
            title = re.split(r"\s+[-\u2013\u2014:\u007c]\s+|:\s", title)[0].strip(" .:-")
            if 2 <= len(title) <= 60 and not GENERIC_TITLE.match(title):
                return truncate_words(title, 80).strip(" .-")
    name = clean_text(catalogue_name) or prettify(repo_name)
    if not re.search(r"[_/]|^[a-z0-9-]+$", name):
        return truncate_words(name, 80).strip(" .-")
    fallback = prettify(name)
    for line in (readme or "").splitlines()[:80]:
        heading = re.match(r"^\s{0,3}#\s+(.+?)\s*$", line)
        if not heading:
            continue
        title = one_line(heading.group(1)).strip(" .-")
        if (
            2 <= len(title.split()) <= 4
            and 2 <= len(title) <= 40
            and not GENERIC_TITLE.match(title)
            and title.split()[0].lower() == fallback.split()[0].lower()
        ):
            return truncate_words(title, 80)
    return truncate_words(fallback, 80).strip(" .-")


def tag_name(slug):
    existing = {"open-source": "Open source", "material-you": "Material You", "todo": "To-do"}
    if slug in existing:
        return existing[slug]
    words = []
    for index, word in enumerate(slug.split("-")):
        lower = word.lower()
        if lower in TAG_ACRONYMS and not (index and lower in {"id", "ip", "ai", "tv"}):
            words.append(TAG_ACRONYMS[lower])
        elif lower == "you" and index:
            words.append("You")
        elif lower in {"and", "of", "for", "the", "to"} and index:
            words.append(lower)
        else:
            words.append(word[:1].upper() + word[1:])
    return " ".join(words)


def parse_date(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def iso(value):
    return value.strftime("%Y-%m-%dT%H:%M:%SZ") if value else None


def normalize_site(url, repo_html_url):
    if not url or not isinstance(url, str) or not url.strip():
        return None
    url = url.strip()
    if not re.match(r"^https?://", url, re.I):
        url = f"https://{url}"
    if not url.startswith("https://") or url.rstrip("/") == (repo_html_url or "").rstrip("/"):
        return None
    return url


def code_from_tag(tag):
    match = re.search(r"(\d+)(?:\.(\d+))?(?:\.(\d+))?", tag or "")
    if not match:
        return 1
    major, minor, patch = (int(part) if part else 0 for part in match.groups())
    return min(major * 10000 + minor * 100 + patch, 2100000000)


def package_segment(value):
    segment = re.sub(r"[^A-Za-z0-9_]", "_", value)
    segment = re.sub(r"_+", "_", segment).strip("_") or "app"
    return segment if re.match(r"^[A-Za-z]", segment) else f"x{segment}"


def synthetic_package(full_name):
    owner, repo = full_name.split("/", 1)
    return f"io.github.{package_segment(owner)}.{package_segment(repo)}"


# Category resolution -----------------------------------------------------------


def resolve_category(raw, name, about, topics, previous=None):
    slug = CATEGORY_BY_RAW.get(raw or "")
    if slug is None and previous in CATEGORY_BY_SLUG:
        slug = previous
    if slug is None:
        slug = "tools"
    # Broad sections are re-read from the project's own description.
    strict = bool(previous) and raw not in VAGUE_RAW
    threshold = 3 if strict else 2
    if raw in VAGUE_RAW or strict:
        text_name, text_about = name.lower(), (about or "").lower()
        text_topics = " ".join(topics or []).lower().replace("-", " ")
        scores = Counter()
        for candidate, pattern in CATEGORY_HINTS:
            if candidate not in CATEGORY_BY_SLUG:
                continue
            if re.search(pattern, text_name):
                scores[candidate] += 3
            if re.search(pattern, text_about):
                scores[candidate] += 2
            # The developer chose the repository's topics, so they count as much as its description.
            if re.search(pattern, text_topics):
                scores[candidate] += 2
        if scores:
            best, score = scores.most_common(1)[0]
            # A hint only moves an app when it fits the text better than the section it came from.
            if score >= threshold and best != slug and scores.get(slug, 0) < score:
                slug = best
    if raw in {"Game", "Arcade & Other Games"} and slug not in GAME_SLUGS:
        slug = "games"
    return slug


# Demo statistics and sample reviews -----------------------------------------------


def fill(template, context):
    def repl(match):
        token = match.group(1)
        if token in context:
            return context[token]
        lower = context.get(token.lower(), "")
        return cap_first(lower) if token[:1].isupper() else lower

    return re.sub(r"\{(\w+)\}", repl, template).strip()


def reviewable_features(features):
    """Classify the listing's features so each can be slotted into a sentence safely.

    Returns (kind, display, lower-cased, sits after a preposition, definitely so),
    where kind is "verb", "claim" or "noun". Filler derived from the APK and
    anything too long, too short or punctuated like a sentence is left out.
    """
    usable = []
    for item in features:
        words = item.split()
        if FACTUAL_FEATURE.match(item) or not 12 <= len(item) <= 64 or not 3 <= len(words) <= 10:
            continue
        if re.search(r"[:;,]|\.\.\.|\u2026|\u2014|\u2013", item):
            continue
        low = lower_first(item)
        first = low.split()[0]
        second = words[1].lower() if len(words) > 1 else ""
        if len(words) >= 3 and first in BASE_VERBS and second not in NOUN_AFTER_VERB | {"for", "of", "to"}:
            kind = "verb"
        elif first in CLAIM_STARTS:
            kind = "claim"
        else:
            kind = "noun"
        # "Use as a compass" has no object, so it cannot follow "lets you …".
        if first in {"use", "using", "utilize", "utilise"} and second in {"as", "with", "for", "without", "in", "on", "at", "to"}:
            continue
        usable.append((kind, item, low, first in PHRASE_STARTS or first.endswith("ing"), first in STRICT_PHRASE_STARTS))
    return usable


def feature_sentence(rng, mention, name, used):
    """One sentence about one of the app's own features, in a pattern that fits its shape."""
    kind, item, low, phrase_ok, strict_ok = mention
    if kind == "verb":
        patterns = FEATURE_VERB_PATTERNS
    elif kind == "claim":
        patterns = FEATURE_CLAIM_PATTERNS
    elif phrase_ok:
        patterns = list(FEATURE_FRAME_PATTERNS) + [text for text, strict in FEATURE_PHRASE_PATTERNS if not strict or strict_ok]
    else:
        patterns = FEATURE_FRAME_PATTERNS
    # "I keep coming back to X" is also an opener; don't use it twice in one review.
    if any("coming back" in line for line in used):
        patterns = [text for text in patterns if "coming back" not in text]
    choices = [text for text in patterns if text not in used] or list(patterns)
    pattern = rng.choice(choices)
    used.add(pattern)
    return fill(pattern, {"f": low, "F": cap_first(item), "app": name})


def review_writer(rng, name, category, features):
    """Compose one review at a time, never repeating a line within a listing."""
    observations = OBSERVATIONS + (GAME_OBSERVATIONS if category["type"] == "game" else [])
    gripes = GRIPES + (GAME_GRIPES if category["type"] == "game" else [])
    mentions = reviewable_features(features)
    rng.shuffle(mentions)
    context = {"app": name, "noun": category["noun"], "a_noun": f"{article(category['noun'])} {category['noun']}"}
    used = set()

    def fresh(options):
        choices = [option for option in options if option not in used] or list(options)
        chosen = rng.choice(choices)
        used.add(chosen)
        return chosen

    def compose(star):
        topics, parts = set(), [fill(fresh(OPENERS[star]), context)]

        def praise():
            # Each of the listing's own features is named at most once.
            if mentions and rng.random() < (0.5 if star == 5 else 0.45):
                return feature_sentence(rng, mentions.pop(0), name, used)
            topic, sentence = fresh(observations)
            topics.add(topic)
            return sentence

        def complain():
            candidates = [item for item in gripes if item[0] not in topics and item[1] not in used]
            topic, sentence = rng.choice(candidates or gripes)
            topics.add(topic)
            used.add(sentence)
            bare = sentence[:-1] if sentence.endswith(".") else sentence
            if not re.match(r"^I['\s]", bare):
                bare = lower_first(bare)
            return fill(fresh(GRIPE_FRAMES), {"G": cap_first(sentence), "g": bare})

        def closer():
            # A closer that repeats a word from the opening line ("polish ... polish") reads clumsy.
            opening = {word.strip(".,'!?").lower() for word in parts[0].split() if len(word) >= 5}
            choices = [
                text for text in CLOSERS[star]
                if not opening & {word.strip(".,'!?").lower() for word in text.split() if len(word) >= 5}
            ]
            return fill(fresh(choices or CLOSERS[star]), context)

        if star == 5:
            if rng.random() < 0.9:
                parts.append(praise())
            if rng.random() < 0.6:
                parts.append(closer())
        elif star == 4:
            if rng.random() < 0.7:
                parts.append(praise())
            parts.append(complain())
            if rng.random() < 0.4:
                parts.append(closer())
        elif star == 3:
            parts.append(fresh(LUKEWARM) if rng.random() < 0.55 else praise())
            parts.append(complain())
            if rng.random() < 0.35:
                parts.append(complain())
            if rng.random() < 0.35:
                parts.append(closer())
        else:
            if rng.random() < 0.5:
                parts.append(fresh(LUKEWARM))
            if rng.random() < 0.9:
                parts.append(complain())
            if rng.random() < 0.4:
                parts.append(complain())
            if rng.random() < 0.5:
                parts.append(closer())

        body = re.sub(r"\s+", " ", " ".join(parts)).strip()
        # A title that echoes the review's own words reads like a duplicate.
        title = rng.choice(TITLES[star]) if rng.random() < 0.65 else None
        if title and (title.lower() in body.lower() or body.lower() in title.lower()):
            title = None
        return title, body

    return compose


def build_reviews(rng, name, category, features, rating, release_at, now):
    count = rng.randint(4, 7)
    if rating >= 4.7:
        spread = [(5, 0.60), (4, 0.30), (3, 0.09), (2, 0.01)]
    elif rating >= 4.3:
        spread = [(5, 0.42), (4, 0.40), (3, 0.16), (2, 0.02)]
    else:
        spread = [(5, 0.30), (4, 0.46), (3, 0.21), (2, 0.03)]
    stars = [rng.choices([star for star, _ in spread], [weight for _, weight in spread])[0] for _ in range(count)]
    if len(set(stars)) == 1:
        stars[rng.randrange(count)] = 4 if 4 not in stars else 3
    reviewers = rng.sample(REVIEWER_NAMES, count)
    start = max(release_at, now - timedelta(days=330)) if release_at else now - timedelta(days=330)
    span = max((now - start).days, 1)
    dates = sorted(
        (start + timedelta(days=rng.randrange(span), hours=rng.randrange(24), minutes=rng.randrange(60)) for _ in range(count)),
        reverse=True,
    )
    compose = review_writer(rng, name, category, features)
    reviews = []
    for index, (star, reviewer, created) in enumerate(zip(stars, reviewers, dates)):
        title, body = compose(star)
        reviews.append({
            "reviewer_name": reviewer,
            "avatar_url": (
                "https://api.dicebear.com/9.x/notionists/png?seed=" + quote(reviewer, safe="")
                + "&backgroundColor=b6e3f4%2Cc0aede%2Cd1d4f9%2Cffd5dc%2Cffdfbf&radius=50&size=128"
            ),
            "rating": star,
            "title": title,
            "body": body,
            "helpful_count": rng.randint(0, 28) if index < 3 else rng.randint(0, 9),
            "created_at": iso(created),
            "is_demo": True,
        })
    return reviews


# Listing composition ------------------------------------------------------------


def compose_description(name, category, about, intro, features, full_name, license_id):
    noun = category["noun"]
    intro = normalize_lead(intro, name)
    lead, rest = split_intro(intro, name)
    used_about = False
    if not lead:
        lead = about_sentence(name, about)
        used_about = bool(lead)
    if not lead:
        lead = f"{name} is {article(noun)} {noun} for Android"
    paragraphs = [end_sentence(lead)]

    second = ""
    if rest:
        second = rest
    elif intro and overlap(intro, lead) < 0.6:
        second = intro
    elif about and not used_about and overlap(about, lead) < 0.5:
        second = about
    if second:
        paragraphs.append(end_sentence(first_sentences(second, 420)))

    if features:
        paragraphs.append("Highlights:\n" + "\n".join(f"\u2022 {feature}" for feature in features))
    where = f"github.com/{full_name}"
    tail = (
        f"The source code, issue tracker and every release are published at {where}, and this listing points to the "
        f"project's own GitHub release, so the APK comes straight from the developer."
    )
    if license_id:
        paragraphs.append(f"{name} is open source under the {license_id} license. {tail}")
    else:
        paragraphs.append(f"{name} is developed in the open on GitHub. {tail}")
    return "\n\n".join(paragraphs)[:MAX_DESCRIPTION]


def sha256_for(digest, asset_name, release, apk_asset_count):
    digest = str(digest or "")
    if digest.startswith("sha256:"):
        return digest.split(":", 1)[1].lower(), "github-digest"
    body = str(release.get("body") or "")
    named = re.search(re.escape(str(asset_name or "")) + r"[^\n]{0,80}?([a-f0-9]{64})", body, re.I)
    if named:
        return named.group(1).lower(), "release-notes"
    hashes = re.findall(r"(?<![0-9a-f])[a-f0-9]{64}(?![0-9a-f])", body, re.I)
    if apk_asset_count == 1 and len({value.lower() for value in hashes}) == 1:
        return hashes[0].lower(), "release-notes"
    return "", "none"


def store_meta(full_name):
    key = re.sub(r"[^A-Za-z0-9._-]+", "__", full_name.lower())
    record = load_json(cache_path("store", f"{key}.json")) or {}
    # Store files often carry HTML entities ("&ndash;") even in plain text.
    for field, value in list(record.items()):
        if isinstance(value, str):
            record[field] = html.unescape(value)
    return record


LIST_LINE = re.compile(r"^(?:[-*\u2022\u2023\u25aa\u25cf]|\d+[.)])\s+(.+)$")
LABEL_LINE = re.compile(r"^[\w ,'/&()!-]{1,34}:\s*$")
FLAVOR_NOTE = re.compile(r"\b(build flavor|f-droid|fdroid|this flavor|proprietary dependencies|anti-?feature)\b", re.I)
PERMISSIONS_NOTE = re.compile(r"^(this (app|application) )?(request(s)? (a number of |the following )?|required |optional )?permissions?\b|^permission details", re.I)
# Store headings whose lists describe the project or its limits rather than the app.
STORE_SKIP_LABEL = re.compile(
    r"permission|privacy|limitation|can'?t|cannot|restrict|requirement|notes?\b|disclaimer|legal|licen[sc]e|"
    r"copyright|translat|build|install|download|donate|sponsor|faq|troubl|known|issues?|todo|roadmap|changelog|"
    r"what'?s new|news|contact|credit|source code|links?|about|beta|not (yet|available)",
    re.I,
)
# Footnote markers such as (*), (**), [1] or ^2. Plain numbers are never touched.
FOOTNOTE = re.compile(r"\s*\[\^?\d+\]|\s*\^\d+(?![\w)])|\s*\((?:\\?[*\d]){1,2}\)\s*$", re.S)


def parse_store_description(text):
    """Split a fastlane full_description.txt into (intro paragraphs, feature items)."""
    if not text:
        return [], []
    text = HTML_COMMENT.sub(" ", text)
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.I)
    text = re.sub(r"<li[^>]*>\s*", "\n\u2022 ", text, flags=re.I)
    text = re.sub(r"</?(?:p|div|ul|ol|h[1-6]|table|tr|center)\b[^>]*>", "\n", text, flags=re.I)
    paragraphs, items, current, stop, label = [], [], [], False, ""

    def flush():
        paragraph = FOOTNOTE.sub("", one_line(" ".join(current))).strip()
        current.clear()
        return paragraph.rstrip(" :")

    def keep(paragraph):
        nonlocal stop, label
        if not paragraph:
            return
        label = paragraph
        if LABEL_LINE.match(f"{paragraph}:"):
            return
        if PERMISSIONS_NOTE.match(paragraph):
            stop = True
            return
        # Notes about a specific build flavour describe another distribution, not this one.
        kept = [part for part in sentences(paragraph) if not FLAVOR_NOTE.search(part)]
        if kept:
            paragraphs.append(" ".join(kept))

    for raw in text.replace("\r", "").split("\n"):
        line = HTML_TAG.sub(" ", raw).strip()
        if HEADING.match(line):
            # A markdown heading in store text is a label, not prose.
            if current:
                keep(flush())
            label = re.sub(r"^\s{0,3}#{1,6}\s+", "", line)
            # A sentence-like heading still belongs in the description.
            if len(label.split()) >= 5 and not STORE_SKIP_LABEL.search(label):
                current.append(f"{label.rstrip('.')}.")
            continue
        if not line:
            if current:
                keep(flush())
            continue
        bullet = LIST_LINE.match(line)
        if bullet:
            if current:
                keep(flush())
            # Lists under "What you can't do", "Permissions" or "Limitations" are not features.
            if not stop and not negative_lead(label) and not STORE_SKIP_LABEL.search(label):
                items.append(FOOTNOTE.sub("", bullet.group(1)).strip())
            continue
        current.append(line)
    if current:
        keep(flush())
    return paragraphs[:4], items


def curated_features(items):
    """Clean the developer's own store feature list."""
    chosen, seen = [], set()
    for raw in items:
        item = clean_feature(raw)
        item = re.sub(r"\s*\((?:beta|experimental|optional)\)\s*$", "", item, flags=re.I).strip(" .;:-")
        if not accept_feature(item, max_chars=96):
            continue
        key = re.sub(r"[^a-z0-9]", "", item.lower())
        if key in seen:
            continue
        seen.add(key)
        chosen.append(item)
        if len(chosen) == MAX_FEATURES:
            break
    return chosen


def parse_fdroid(text):
    """Read the few useful fields from an F-Droid metadata file."""
    if not text or not isinstance(text, str):
        return {}
    fields = {}
    for key in ("AutoName", "WebSite", "AuthorName", "AuthorWebSite", "License", "SourceCode"):
        match = re.search(rf"^{key}:[ \t]*(.+)$", text, re.M)
        if match:
            fields[key.lower()] = match.group(1).strip().strip("'\"")
    match = re.search(r"^Description:[ \t]*\|?[ \t]*\n((?:[ \t]+.*\n?)+)", text, re.M)
    if match:
        fields["paragraphs"], fields["items"] = parse_store_description(match.group(1))
        fields["paragraphs"] = [paragraph for paragraph in fields["paragraphs"] if is_english(paragraph)]
    return fields


def fdroid_items(fdroid):
    return curated_features(fdroid.get("items") or [])


def first_valid_short(category, candidates):
    """First candidate that works as a store-style short description, with its position."""
    for index, candidate in enumerate(candidates):
        if not candidate:
            continue
        candidate = one_line(candidate).rstrip(" .").strip()
        # Notes such as "[mirror]" or "(fork)" belong to the repository, not the listing.
        candidate = re.sub(r"\s*[\[(](mirror|fork|unofficial|clone|beta|alpha|deprecated)[\])]", "", candidate, flags=re.I)
        # A second sentence that only reports status ("Currently in beta") is not a description.
        candidate = re.split(r"(?<=[.!?])\s+(?=[A-Z])", candidate)[0]
        candidate = fix_proper_nouns(candidate).strip(" ,;:-").rstrip(" .")
        low = candidate.lower()
        if (
            20 <= len(candidate) <= MAX_SHORT
            and len(candidate.split()) >= 3
            and "http" not in low
            and not low.startswith(("download", "install", "contribut"))
            and not NEGATIVE_FEATURE.search(low)
        ):
            return candidate, index
    return category["blurb"], None


def release_notes_text(body):
    """Light markdown-to-text conversion that keeps the author's line structure."""
    text = HTML_COMMENT.sub(" ", body or "")
    text = re.sub(r"^\s{0,3}#{1,6}\s+(.*)$", r"\1", text, flags=re.M)
    text = MARKDOWN_IMAGE.sub(" ", text)
    text = MARKDOWN_LINK.sub(r"\1", text)
    text = HTML_TAG.sub(" ", text)
    text = text.replace("**", "").replace("__", "").replace("`", "")
    text = re.sub(r"\\([\\`*_{}\[\]()#+\-.!|>~])", r"\1", text)
    text = EMOJI.sub("", text).replace("\uFE0F", "")
    lines = [re.sub(r"[ \t\u00a0]+", " ", line).strip() for line in text.replace("\r", "").split("\n")]
    text = "\n".join(line for line in lines if line)
    if len(text) > 4000:
        text = text[:4000].rsplit("\n", 1)[0].rstrip()
    return text


def clean_changelog(text):
    """Fastlane changelogs are plain text with light HTML."""
    return one_line(HTML_TAG.sub(" ", text or "")).strip()[:2000]


def build_app(entry, existing_row, existing_category_slug, media):
    """Return (app_record, None) or (None, skip_reason)."""
    requested = entry["repo"]
    summary = media["summary"]
    full_name = summary.get("canonical", {}).get(requested) or requested
    # Repositories are cached under the name they were requested with, which may
    # differ from the canonical name only by letter case.
    repo = gh_repo(full_name) or gh_repo(requested)
    if not repo:
        return None, "repository unavailable on GitHub"
    if full_name.lower() in media["used_repos"] and not existing_row:
        return None, f"same repository as {media['used_repos'][full_name.lower()]}"
    media["used_repos"][full_name.lower()] = entry.get("name")

    owner_login = (repo.get("owner") or {}).get("login") or full_name.split("/")[0]
    apk = inspect_repo(full_name)
    if not apk.get("ok"):
        return None, f"no verified APK release ({apk.get('reason')})"

    override = media["overrides"].get(full_name.lower(), {})
    curated = bool(override)
    readme = "" if override.get("ignore_readme") else gh_readme(full_name).get("text", "")
    store = {} if override.get("ignore_readme") else store_meta(full_name)
    # Listings are written in English. A README or store text in another language
    # is not quoted at all; the next English source is used instead.
    if readme and not is_english(readme[:20000]):
        readme = ""
    if store and not is_english(store.get("full_description.txt") or store.get("short_description.txt") or "x"):
        store = {key: value for key, value in store.items() if key == "fdroid"}
    fdroid = parse_fdroid(store.get("fdroid"))
    store_paragraphs, store_features = parse_store_description(store.get("full_description.txt"))
    store_paragraphs = [paragraph for paragraph in store_paragraphs if is_english(paragraph)]
    store_features = curated_features(store_features)
    releases = gh_releases(full_name) or []
    release = next((item for item in releases if item.get("id") == apk.get("release_id")), {})
    apk_asset_count = sum(1 for asset in (release.get("assets") or []) if str(asset.get("name") or "").lower().endswith(".apk"))
    about = one_line(repo.get("description"))
    if not is_english(about):
        about = ""
    topics = [str(topic).lower() for topic in (repo.get("topics") or [])]
    license_id = (repo.get("license") or {}).get("spdx_id")
    license_id = license_id if license_id and license_id not in ("NOASSERTION", "Other") else None

    # Title: keep the catalogue's presentation unless it is a raw repository slug.
    store_title = override.get("name") or store.get("title.txt") or fdroid.get("autoname") or ""
    name = listing_name(
        entry["name"], repo.get("name") or full_name.split("/")[1], readme,
        store_title=store_title if is_english(store_title) else "",
    )
    if not 2 <= len(name) <= 80:
        return None, "could not determine a usable app name"

    slug = (existing_row and existing_row["slug"]) or slugify(name) or slugify(full_name.replace("/", "-"))
    if not existing_row and slug.lower() in media["used_slugs"]:
        slug = f"{slug}-{slugify(owner_login)}"[:80]
    if slug.lower() in media["used_slugs"] and not existing_row:
        return None, f"slug already used ({slug})"
    media["used_slugs"].add(slug.lower())

    package = str(apk.get("package") or "").strip()
    package_source = "apk"
    if not re.match(r"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$", package):
        package = synthetic_package(full_name)
        package_source = "synthetic"
    if existing_row:
        package, package_source = existing_row["package_name"], "existing"
    elif package.lower() in media["used_packages"]:
        return None, f"Android package {package} is already listed"
    media["used_packages"].add(package.lower())

    category_slug = override.get("category") or resolve_category(entry.get("category"), name, about, topics, existing_category_slug)
    category = CATEGORY_BY_SLUG[category_slug]

    # Sources, most reliable first: hand-curated overrides, the project's own
    # store listing, its README, and finally its GitHub description.
    readme_intro = pick_intro([paragraph for paragraph in readme_paragraphs(readme, name) if is_english(paragraph)], name)
    store_intro = " ".join(store_paragraphs)
    if len(store_intro) < 60:
        store_intro = ""
    if not store_intro and fdroid.get("paragraphs"):
        store_intro = " ".join(fdroid["paragraphs"][:2])
    readme_features = extract_features(readme)
    if override.get("features"):
        real_features, features_source = override["features"], "curated"
    elif len(store_features) >= 3 and len(store_features) >= len(readme_features):
        real_features, features_source = store_features, "store"
    elif len(readme_features) >= 3:
        real_features, features_source = readme_features, "readme"
    elif store_features or readme_features:
        real_features = store_features or readme_features
        features_source = "store" if store_features else "readme"
    else:
        real_features, features_source = [], ""
    # A thin list is completed with facts read from the APK itself.
    min_sdk, min_sdk_source = resolved_min_sdk(apk)
    if len(real_features) >= 4:
        features = real_features[:MAX_FEATURES]
    else:
        features = list(real_features)
        for item in factual_features(license_id, min_sdk, min_sdk_source, apk.get("abis") or [], apk.get("size") or 0):
            if len(features) >= 4:
                break
            if item.lower() not in {feature.lower() for feature in features}:
                features.append(item)
        features_source = "+".join(filter(None, (features_source, "facts")))
    store_short = store.get("short_description.txt") if is_english(store.get("short_description.txt")) else ""
    short_candidates = [
        override.get("short_description"),
        store_short,
        about if is_english(about) else "",
        first_sentence(normalize_lead(readme_intro, name)) if readme_intro else "",
    ]
    features = [fix_proper_nouns(feature) for feature in features]
    short, short_index = first_valid_short(category, short_candidates)
    short_source = ("curated", "store", "github", "readme")[short_index] if short_index is not None else "category"
    intro = store_intro or readme_intro
    description = compose_description(name, category, about, intro, features, full_name, license_id)
    description_source = "store" if store_intro else ("readme" if readme_intro else "github")

    release_at = parse_date(apk.get("published_at")) or parse_date(repo.get("pushed_at"))
    dates = [value for value in (parse_date(item.get("published_at") or item.get("created_at")) for item in releases) if value]
    first_release = min(dates) if dates else parse_date(repo.get("created_at"))
    sha256, sha_source = sha256_for(apk.get("digest"), apk.get("asset"), release, apk_asset_count)
    if sha_source == "github-digest" and apk.get("digest_source") == "computed":
        sha_source = "computed"
    target_sdk = apk.get("target_sdk") if isinstance(apk.get("target_sdk"), int) else None
    permissions = [str(item) for item in (apk.get("permissions") or []) if re.match(r"^[A-Za-z0-9_.]+$", str(item))]
    abis = [str(item) for item in (apk.get("abis") or [])]

    # Media: catalogue links are validated; hosts that block the check keep the link.
    if entry.get("icon") and is_image(media["urls"].get(entry["icon"], {})):
        icon, icon_source = entry["icon"], "catalogue"
    else:
        icon, icon_source = (
            "https://api.dicebear.com/9.x/initials/png?seed=" + quote(name, safe="")
            + "&backgroundColor=f1ede6&textColor=1c1b19&fontSize=46&size=256"
        ), "monogram"
    screenshots = [url for url in entry.get("screenshots") or [] if is_image(media["urls"].get(url, {}))][:MAX_SCREENSHOTS]
    opengraph = f"https://opengraph.githubassets.com/1/{full_name}"
    graphic = opengraph if is_image(media["urls"].get(opengraph, {})) else (screenshots[0] if screenshots else "")
    policy = entry.get("policy") or ""
    policy_state = media["urls"].get(policy, {})
    policy = policy if policy and (policy_state.get("ok") or policy_state.get("unknown")) else ""

    text = f"{about} {intro} {readme[:20000]}".lower()
    tags = ["open-source"]
    if re.search(r"\boffline\b", text):
        tags.append("offline")
    if re.search(r"material (you|3|design 3)|dynamic colou?r", text):
        tags.append("material-you")
    if re.search(r"\b(minimal(ist)?|lightweight)\b", text):
        tags.append("minimal")
    for topic in topics:
        topic = TAG_SYNONYMS.get(topic, topic)
        if topic in media["topic_allowlist"] and topic not in TOPIC_EXCLUDE and topic not in tags:
            tags.append(topic)
    tags = tags[:MAX_TAGS]

    rng = random.Random(f"meowpack-demo-v1:{full_name.lower()}")
    demo_downloads = rng.randint(300, 1500)
    demo_rating = min(round(rng.uniform(4.0, 5.0), 1), 4.9)
    reviews = build_reviews(rng, name, category, features, demo_rating, release_at, media["now"])

    keep = existing_row is not None
    icon_source = ("existing" if existing_row.get("icon_url") else "monogram") if keep else icon_source
    record = {
        "repo": full_name,
        "existing": keep,
        "existing_id": existing_row["id"] if keep else None,
        "name": existing_row["name"] if keep else name,
        "slug": slug,
        "package_name": package,
        "package_source": package_source,
        "category": category_slug,
        "app_type": category["type"],
        "short_description": short,
        "description": description,
        "featured_description": "",
        "icon_url": (existing_row.get("icon_url") or icon) if keep else icon,
        "icon_source": icon_source,
        "feature_graphic_url": (existing_row.get("feature_graphic_url") or graphic) if keep else graphic,
        "privacy_policy_url": (existing_row.get("privacy_policy_url") or policy) if keep else policy,
        "website_url": (existing_row.get("website_url") or normalize_site(repo.get("homepage"), repo.get("html_url"))
                        or normalize_site(fdroid.get("website"), repo.get("html_url")))
        if keep else (normalize_site(repo.get("homepage"), repo.get("html_url"))
                      or normalize_site(fdroid.get("website"), repo.get("html_url"))),
        "features": features,
        "tags": tags,
        "github_repo_full_name": full_name,
        "github_release_url": apk.get("html_url") or release.get("html_url"),
        "github_tag": apk.get("tag"),
        "github_release_id": apk.get("release_id"),
        "apk_download_url": apk.get("url"),
        "apk_asset_name": apk.get("asset"),
        "version_name": str(apk.get("version_name") or re.sub(r"^[vV]", "", str(apk.get("tag") or "")) or ""),
        "version_code": apk.get("version_code") if isinstance(apk.get("version_code"), int) else code_from_tag(apk.get("tag")),
        "min_sdk": min_sdk,
        "min_sdk_source": min_sdk_source,
        "target_sdk": target_sdk,
        "supported_architectures": abis,
        "permissions": permissions,
        "download_size": int(apk.get("size") or 0),
        "sha256": sha256,
        "release_notes": release_notes_text(release.get("body")) or clean_changelog(store.get("changelog")),
        "release_date": iso(release_at),
        "last_updated_at": iso(first_release) if keep and not apk.get("published_at") else iso(release_at),
        "published_at": iso(first_release),
        "screenshots": screenshots,
        "is_featured": False,
        "is_editor_pick": False,
        "demo": {
            "source": DEMO_SOURCE,
            "downloads": demo_downloads,
            "favourites": rng.randint(70, 200),
            "rating": demo_rating,
            "rating_count": min(rng.randint(max(25, demo_downloads // 12), max(60, demo_downloads // 4)), demo_downloads),
        },
        "demo_reviews": reviews,
        "listing_meta": {
            "source": LISTING_SOURCE if not keep else "github-catalogue-existing",
            "license": license_id,
            "stars": repo.get("stargazers_count"),
            "forks": repo.get("forks_count"),
            "archived": bool(repo.get("archived")),
            "repo_created_at": repo.get("created_at"),
            "prerelease": bool(apk.get("prerelease")),
            "asset_name": apk.get("asset"),
            "asset_variants": apk_asset_count,
            "package_source": package_source,
            "min_sdk_source": min_sdk_source,
            "permissions_source": "apk" if permissions else "none",
            "sha256_source": sha_source,
            "icon_source": icon_source,
            "screenshot_source": "catalogue" if screenshots else "none",
            "stats_source": DEMO_SOURCE,
            "review_source": DEMO_SOURCE,
            "description_source": description_source,
            "short_description_source": short_source,
            "features_source": features_source,
        },
    }
    if keep:
        current_short = clean_text(existing_row.get("short_description"))
        current_description = clean_text(existing_row.get("description"))
        record["keep_existing"] = {
            "short_description": not override.get("short_description")
            and not (PLACEHOLDER.search(current_short) or len(current_short) < 24),
            "description": bool(current_description) and not PLACEHOLDER.search(current_description),
        }
    return record, None


def quality_score(app):
    meta = app["listing_meta"]
    return (
        math.log10((meta.get("stars") or 0) + 1) * 10
        + min(len(app["screenshots"]), 3)
        + min(len(app["features"]), 5)
        + (2 if app["icon_source"] != "monogram" else 0)
        + (3 if meta.get("license") else 0)
        + (2 if not meta.get("archived") else 0)
    )


def pick_spotlight(apps, limit, per_category, exclude=()):
    """Choose featured/editor apps by a transparent quality score, spread across categories."""
    chosen, taken = [], Counter()
    excluded = {repo.lower() for repo in exclude}
    ranked = sorted(apps, key=lambda app: (-quality_score(app), app["name"].lower()))
    for app in ranked:
        if len(chosen) >= limit:
            break
        if app["repo"].lower() in excluded or app["listing_meta"].get("archived"):
            continue
        if taken[app["category"]] >= per_category:
            continue
        taken[app["category"]] += 1
        chosen.append(app)
    return chosen


def validate(manifest):
    problems = []
    slugs, packages = set(), set()
    category_slugs = {item["slug"] for item in manifest["categories"]}
    tag_slugs = {item["slug"] for item in manifest["tags"]}
    for dev in manifest["developers"]:
        if not re.match(r"^[a-z0-9]+(-[a-z0-9]+)*$", dev["slug"]) or not 2 <= len(dev["slug"]) <= 48:
            problems.append(f"developer slug {dev['slug']}")
        if not 2 <= len(dev["name"].strip()) <= 60:
            problems.append(f"developer name {dev['name']!r}")
        if not 20 <= len(dev["description"].strip()) <= 1200:
            problems.append(f"developer description {dev['slug']}: {len(dev['description'])}")
        if not re.match(r"^https://", dev["avatar_url"] or ""):
            problems.append(f"developer avatar {dev['slug']}")
    for app in manifest["apps"]:
        label = app["repo"]
        if not 2 <= len(app["name"].strip()) <= 80:
            problems.append(f"{label}: name length")
        if not re.match(r"^[a-z0-9]+(-[a-z0-9]+)*$", app["slug"]):
            problems.append(f"{label}: slug format")
        if app["slug"].lower() in slugs:
            problems.append(f"{label}: duplicate slug")
        slugs.add(app["slug"].lower())
        if not re.match(r"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$", app["package_name"]):
            problems.append(f"{label}: package format")
        if app["package_name"].lower() in packages:
            problems.append(f"{label}: duplicate package")
        packages.add(app["package_name"].lower())
        if len(app["short_description"]) > MAX_SHORT or len(app["description"]) > MAX_DESCRIPTION:
            problems.append(f"{label}: text length")
        if app["category"] not in category_slugs:
            problems.append(f"{label}: category")
        if not 21 <= app["min_sdk"] <= 100 or app["version_code"] < 0:
            problems.append(f"{label}: sdk/version")
        if app["sha256"] and not re.match(r"^[a-f0-9]{64}$", app["sha256"]):
            problems.append(f"{label}: sha256")
        if not app["features"] or any(len(feature) > 120 for feature in app["features"]):
            problems.append(f"{label}: features")
        for field in ("short_description", "description"):
            if "{" in app[field] or not is_english(app[field]):
                problems.append(f"{label}: {field} language")
        if any("{" in feature or not is_english(feature) for feature in app["features"]):
            problems.append(f"{label}: feature language")
        if set(app["tags"]) - tag_slugs:
            problems.append(f"{label}: unknown tags")
        demo = app["demo"]
        if not 300 <= demo["downloads"] <= 1500 or not 70 <= demo["favourites"] <= 200 or not 4.0 <= demo["rating"] <= 5.0:
            problems.append(f"{label}: demo ranges")
        if not 3 <= len(app["demo_reviews"]) <= 8:
            problems.append(f"{label}: review count")
        bodies, names = set(), set()
        for review in app["demo_reviews"]:
            if not 1 <= review["rating"] <= 5 or not 20 <= len(review["body"]) <= 600 or not review["is_demo"]:
                problems.append(f"{label}: review")
            if review["body"] in bodies or review["reviewer_name"] in names:
                problems.append(f"{label}: repeated review")
            bodies.add(review["body"])
            names.add(review["reviewer_name"])
            if not review["reviewer_name"] or not review["avatar_url"].startswith("https://"):
                problems.append(f"{label}: review identity")
            if "{" in review["body"] or "}" in review["body"] or not is_english(review["body"]):
                problems.append(f"{label}: review text")
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--catalog", default=os.path.join(HERE, "catalog.json"))
    parser.add_argument("--existing", default=cache_path("existing.json"), help="export written by seed.mjs export")
    parser.add_argument("--overrides", default=os.path.join(HERE, "overrides.json"))
    parser.add_argument("--out", default=cache_path("marketplace-manifest.json"))
    parser.add_argument("--limit", type=int, default=0, help="only build the first N catalogue entries (testing)")
    args = parser.parse_args()

    started = time.time()
    now = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    catalog = load_json(args.catalog, default=[])
    if args.limit:
        catalog = catalog[: args.limit]
    summary = load_json(cache_path("github-summary.json"), default={})
    canonical = summary.get("canonical", {})
    existing = load_json(args.existing, default={}) or {}
    existing_apps = existing.get("applications") or []
    existing_by_repo = {
        (app.get("github_repo_full_name") or "").lower(): app for app in existing_apps if app.get("github_repo_full_name")
    }
    existing_category = {
        app["id"]: next((item["slug"] for item in existing.get("categories") or [] if item["id"] == app["category_id"]), None)
        for app in existing_apps
    }
    overrides = {key.lower(): value for key, value in (load_json(args.overrides, default={}) or {}).items() if not key.startswith("_")}

    # Extra entries for apps that were listed before the catalogue import.
    entries = list(catalog)
    catalog_repos = {(repo_from_url(entry.get("release")) or "").lower() for entry in catalog}
    for app in existing_apps:
        repo = app.get("github_repo_full_name") or ""
        if repo and repo.lower() not in catalog_repos:
            entries.append({
                "name": app["name"], "category": None, "repo": repo, "icon": app.get("icon_url") or "",
                "release": app.get("github_release_url") or "", "policy": app.get("privacy_policy_url") or "",
                "screenshots": [shot["url"] for shot in existing.get("screenshots") or [] if shot["application_id"] == app["id"]],
            })

    # Tag allowlist: topics used by more than one project keep the tag shelf sane.
    topic_counts = Counter()
    stars = {}
    for entry in entries:
        repo = gh_repo(canonical.get(entry["repo"]) or entry["repo"]) or {}
        topic_counts.update(TAG_SYNONYMS.get(str(topic).lower(), str(topic).lower()) for topic in repo.get("topics") or [])
        stars[entry["repo"]] = repo.get("stargazers_count") or 0
    topic_allowlist = {
        topic for topic, count in topic_counts.items()
        if count >= 3 and re.match(r"^[a-z0-9]+(-[a-z0-9]+)*$", topic) and topic not in TOPIC_EXCLUDE
    }

    # When two repositories ship the same Android package, the more popular one is kept.
    entries.sort(key=lambda entry: (-(stars.get(entry["repo"]) or 0), entry["name"].lower(), entry["repo"].lower()))

    urls = set()
    for entry in entries:
        urls.update(url for url in (entry.get("icon"), entry.get("policy")) if url)
        urls.update(entry.get("screenshots") or [])
        urls.add(f"https://opengraph.githubassets.com/1/{canonical.get(entry['repo']) or entry['repo']}")
    print(f"checking {len(urls)} media URLs", file=sys.stderr)
    media = {
        "summary": summary,
        "urls": check_urls(urls),
        "used_slugs": {app["slug"].lower() for app in existing_apps},
        "used_packages": {app["package_name"].lower() for app in existing_apps},
        "used_repos": {},
        "topic_allowlist": topic_allowlist,
        "overrides": overrides,
        "now": now,
    }

    apps, skipped = [], []
    for entry in entries:
        requested = entry["repo"]
        full_name = canonical.get(requested) or requested
        row = existing_by_repo.get(full_name.lower()) or existing_by_repo.get(requested.lower())
        try:
            record, reason = build_app(entry, row, existing_category.get(row["id"]) if row else None, media)
        except Exception as err:  # report and continue; a single odd repo must not stop the build
            record, reason = None, f"builder error {err.__class__.__name__}: {err}"
        if record:
            apps.append(record)
        else:
            skipped.append({"repo": requested, "name": entry.get("name"), "reason": reason})
    apps.sort(key=lambda app: app["name"].lower())

    # Spotlight selection.
    featured = pick_spotlight(apps, 24, 2)
    for app in featured:
        app["is_featured"] = True
    for app in pick_spotlight(apps, 36, 2, exclude=[item["repo"] for item in featured]):
        app["is_editor_pick"] = True
    for app in apps:
        if app["is_featured"] or app["is_editor_pick"]:
            short = app["short_description"].rstrip(".")
            lead = short
            if short.lower().startswith(app["name"].lower()):
                lead = re.sub(r"^[\s—–\-:.,]+", "", short[len(app["name"]):])
                lead = re.sub(r"^is\s+", "", lead, flags=re.I)
            app["featured_description"] = truncate_words(f"{app['name']} — {lower_first(lead)}", MAX_SHORT) if lead else short

    # Developers: one record per GitHub account that owns a published app.
    owners = {}
    for app in apps:
        owners.setdefault(app["repo"].split("/")[0].lower(), []).append(app)
    existing_devs = {dev["github_username"].lower(): dev for dev in existing.get("developers") or [] if dev.get("github_username")}
    developers = []
    for key, owned in sorted(owners.items()):
        login = owned[0]["repo"].split("/")[0]
        owner = gh_owner(login) or {}
        display = clean_text(owner.get("name")) or login
        repos = sorted({app["repo"].split("/")[1] for app in owned})
        bio = one_line(owner.get("bio") or owner.get("description"))
        if len(bio) < 20:
            kind = "organization" if owner.get("type") == "Organization" else "developer"
            bio = "Open-source {} on GitHub, building {}{}.".format(kind, ", ".join(repos[:3]), " and more" if len(repos) > 3 else "")
        avatar = owner.get("avatar_url")
        if not avatar or not avatar.startswith("https://"):
            avatar = f"https://avatars.githubusercontent.com/{quote(login, safe='')}"
        developers.append({
            "github_username": owner.get("login") or login,
            "slug": (re.sub(r"[^a-z0-9-]", "", login.lower()).strip("-")[:48] or slugify(login)),
            "name": truncate_words(display, 60).strip() or login,
            "avatar_url": avatar,
            "description": truncate_words(bio, 600),
            "website": normalize_site(owner.get("blog"), owner.get("html_url")),
            "github_profile_url": owner.get("html_url") or f"https://github.com/{login}",
            "account_type": owner.get("type") or "User",
            "public_repos": owner.get("public_repos"),
            "followers": owner.get("followers"),
            "existing": key in existing_devs,
        })

    tags = {"open-source": tag_name("open-source")}
    for app in apps:
        for tag in app["tags"]:
            tags.setdefault(tag, tag_name(tag))
    manifest = {
        "manifest_version": MANIFEST_VERSION,
        "generated_at": iso(datetime.now(timezone.utc)),
        "counts": {"apps": len(apps), "skipped": len(skipped), "developers": len(developers)},
        "categories": [
            {"slug": item["slug"], "name": item["name"], "app_type": item["type"], "description": item["description"],
             "keywords": item["keywords"], "sort_order": item["sort"]}
            for item in CATEGORIES
        ],
        "tags": [{"slug": slug_, "name": name_} for slug_, name_ in sorted(tags.items())],
        "developers": developers,
        "apps": apps,
        "skipped": skipped,
    }

    problems = validate(manifest)
    save_json(args.out, manifest)
    save_json(cache_path("manifest-report.json"), {
        "generated_at": manifest["generated_at"],
        "counts": manifest["counts"],
        "tags": len(tags),
        "problems": problems,
        "skip_reasons": dict(Counter(item["reason"].split(" (")[0] for item in skipped).most_common()),
        "package_sources": dict(Counter(app["package_source"] for app in apps)),
        "icon_sources": dict(Counter(app["icon_source"] for app in apps)),
        "min_sdk_sources": dict(Counter(app["min_sdk_source"] for app in apps)),
        "sha256_sources": dict(Counter(app["listing_meta"]["sha256_source"] for app in apps)),
        "description_sources": dict(Counter(app["listing_meta"]["description_source"] for app in apps)),
        "short_sources": dict(Counter(app["listing_meta"]["short_description_source"] for app in apps)),
        "feature_sources": dict(Counter(app["listing_meta"]["features_source"] for app in apps)),
        "with_screenshots": sum(1 for app in apps if app["screenshots"]),
        "with_policy": sum(1 for app in apps if app["privacy_policy_url"]),
        "categories": dict(Counter(app["category"] for app in apps).most_common()),
    })
    print(json.dumps({**manifest["counts"], "tags": len(tags), "problems": len(problems), "seconds": round(time.time() - started)}))
    for problem in problems[:25]:
        print(f"  problem: {problem}", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
