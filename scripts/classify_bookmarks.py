#!/usr/bin/env python3
"""
Bookmark Shelf / Raindrop.io auto-classifier for Todd's X bookmarks.

Assigns every bookmark exactly ONE primary folder from a fixed list of 10,
plus 2-5 clean lowercase tags, and respects manual overrides.

Usage:
  python3 classify_bookmarks.py [INPUT] [-o OUTPUT] [--overrides FILE ...]
                                [--write-overrides-template FILE] [--quiet]

Defaults:
  INPUT     : first existing of
              /home/todd/apps/x-bookmarks-shelf/dist/data/bookmarks.json
              ./bookmarks.json
  OUTPUT    : ./x-bookmarks-classified.json
  OVERRIDES : every existing file among
              ./overrides.json
              <input dir>/overrides.json
              /home/todd/apps/x-bookmarks-shelf/overrides.json
              (later files win for the same bookmark id)

Overrides file format (sidecar; the daily sync never rewrites it):
  {
    "2136716566255354027": {"folder": "Games", "addTags": ["steam"], "removeTags": ["ai-video"], "userNote": "play later"},
    "https://x.com/foo/status/123": {"folder": "Everything Else"}
  }
Keys may be the post id or the post URL. Every field is optional.
"tags": [...] replaces the auto tags entirely; addTags/removeTags adjust them.
Unknown folder names are ignored with a warning, so the fixed list stays fixed.

Output: a copy of the input dataset with ADDED fields only (existing fields such
as "theme"/"themeIndex" are untouched, so the current frontend keeps working):
  top level : "folders" (fixed list), "folderCounts", "tagCounts", "classifiedAt",
              "classifierVersion"
  bookmark  : "folder", "folderIndex", "tags", "userNote" (if overridden),
              "overridden" (true if a manual override applied)
"""
import argparse
import datetime as _dt
import json
import os
import re
import sys
from collections import Counter

VERSION = "1.0.0"

FOLDERS = [
    "AI Music & Video",
    "Sci-Fi Art & Worldbuilding",
    "Games",
    "Game Dev & 3D",
    "AI Models & Agents",
    "Linux, Mac & Desktop Apps",
    "Hardware & Homelab",
    "Security & Privacy",
    "Space & Science",
    "Everything Else",
]
FALLBACK = "Everything Else"

# Existing Bookmark Shelf themes -> folder (used as a prior; the text rules can
# still move a bookmark when the text clearly says otherwise).
THEME_PRIOR = {
    "Slopcore & AI Music Videos": "AI Music & Video",
    "Sci-Fi Ships, Art & Worldbuilding": "Sci-Fi Art & Worldbuilding",
    "Space & Strategy Games": "Games",
    "AI Game Dev, 3D & Three.js": "Game Dev & 3D",
    "AI Models, Tools & Coding": "AI Models & Agents",
    "Hermes Agent & Grok Bot": "AI Models & Agents",
    "Linux, Omarchy, Mac & Desktop Apps": "Linux, Mac & Desktop Apps",
    "Hardware, ESP32 & Radio": "Hardware & Homelab",
    "Security, Privacy & Post-Quantum": "Security & Privacy",
    "Spaceflight, Aerospace & Science": "Space & Science",
    "Other & General": None,
}
THEME_PRIOR_WEIGHT = 4.0

# (regex, weight). Matched case-insensitively against note + post text + quoted text.
RULES = {
    "AI Music & Video": [
        (r"slopcore|slop core|\$slopcore", 6),
        (r"\bclaudia\b|\$claudia|astra blue|claudiagi", 5),
        (r"music video|\bsong\b|\bsongs\b|\banthem\b|suno\b|spotify|lyrics|\btrack\b|sxsi", 4),
        (r"grok imagine|\bkling\b|seedance|\bveo\b|sora\b|higgsfield|venice ai|text-to-video", 2),
        (r"ai[- ](made |generated )?(film|movie|short|trailer|video)|ai film|ai filmmaking|short film|movie trailer", 3),
        (r"\bvideo\b|\bclip\b", 0.5),
    ],
    "Sci-Fi Art & Worldbuilding": [
        (r"sci-?fi (art|artwork|clip|short|video|world|city|cities|scene)|sci-?fi ai art|hard sci-?fi", 4),
        (r"\bartwork\b|concept art|ship art|worldbuilding|world building|\bart\b", 3),
        (r"star trek|stargate|battlestar|star wars|foundation\b|farscape|space: 1999|the expanse|halo\b", 2),
        (r"starships?\b|spaceships?\b|space cit(y|ies)|megastructures?|orbital ring|o'neill|kardashev|dyson", 2),
        (r"\bdeep future\b|\b\d{4} ce\b|futuristic", 2),
    ],
    "Games": [
        (r"\bsteam\b|early access|wishlist|\bdemo\b|gameplay|launch(es|ing)? (on|january|february|march|april)|release date|out now", 3),
        (r"\b(4x|rts|mmo|rpg|moba)\b|grand strategy|colony (builder|sim)|tabletop|\bd&d\b|dungeons", 3),
        (r"squadron 42|star citizen|no man'?s sky|space engineers|endless space|planetbase|star atlas|void horizon|infinite fleet|battleworld|fortnite|starfield", 3),
        (r"\btrailer\b|\bgame\b|\bgames\b|multiplayer|players?\b", 1),
        (r"retro games|game ui|console", 2),
    ],
    "Game Dev & 3D": [
        (r"three\.?js|threejs", 5),
        (r"\bblender\b|webgpu|webgl|godot|unreal( engine)?|\bue5\b|uefn|\bunity\b|game engine|3d engine", 4),
        (r"built (with|by|in)|made (with|by)|one[- ]prompt|vibe[- ]cod|procedural|shaders?\b|gaussian splat", 2),
        (r"game dev|gamedev|indie dev|\bassets?\b|3d models?\b|low-poly|\bcad\b", 3),
        (r"\b3d\b", 1.5),
        (r"browser (game|flight|side project|prototype)|playable", 1.5),
    ],
    "AI Models & Agents": [
        (r"hermes( agent)?\b", 5),
        (r"grok bot", 4),
        (r"\bagents?\b|agentic|multi-agent|subagents?|\bmcp\b|claude code|codex", 2.5),
        (r"\bllm|open[- ]?(source |weights )?models?\b|frontier model|nemotron|deepseek|qwen|minimax|\bglm\b|mistral|llama|gemini|embedding", 3),
        (r"claude|opus \d|sonnet|anthropic|gpt-?\d|openai|astra \d|fable \d", 1.5),
        (r"local (ai|model|inference)|inference|tokens? (per|/) ?(second|sec)|ollama|llama\.cpp|gguf|quantiz|fine-?tun", 3),
        (r"\bprompts?\b|context (window|database)|agent memory|benchmark", 1.5),
    ],
    "Linux, Mac & Desktop Apps": [
        (r"omarchy|hyprland|\barch linux\b|\baur\b|systemd|linux", 4),
        (r"macos|\bmac\b|macbook|\bswift\b", 2.5),
        (r"desktop (app|organizer|panel|ideas)|window manager|file manager|email client|notes app|markdown", 3),
        (r"open[- ]source .*(app|tool|alternative)|free,? open-source|alternative to", 1.5),
        (r"tailscale|remote desktop|\bvps\b|docker|kubernetes|postgres|database|cheat ?sheet", 2.5),
        (r"terminal|\btui\b|\bcli\b", 1.5),
        (r"windows|iphone|android|\bios\b", 0.5),
    ],
    "Hardware & Homelab": [
        (r"esp32|esp-now|espressif|m5stack|cardputer|rp2350|raspberry pi|\bpico\b|arduino|tinygo|microcontroller|embedded|bootloader", 5),
        (r"home assistant|smart home|\biot\b", 4),
        (r"home ?lab|server room|nas\b|mini pc", 3),
        (r"\bsdr\b|rtl-sdr|hackrf|\blora\b|ham radio|radio frequencies|aprs|ads-b|gnu radio|\bpcb|circuit", 4),
        (r"adafruit|pimoroni|sipeed|elecrow", 2),
        (r"\brobot|electronics", 2),
    ],
    "Security & Privacy": [
        (r"post-?quantum|quantum[- ]safe|cryptograph|encryption|encrypted|\bssh\b|wireguard|\brsa\b|ed25519", 4),
        (r"vulnerabilit|\bcve-?\d|cvss|remote code execution|\brce\b|zero[- ]day|security flaw|root bug|exploit", 5),
        (r"malware|backdoor|ransomware|hack(ers|ing|ed)?\b|cybersecurity|security", 3),
        (r"privacy|private|surveillance|password|bitwarden|lock screen", 2),
    ],
    "Space & Science": [
        (r"spacex|starship (flight|deploy)|\braptor\b|starlink|\bnasa\b|\brockets?\b|reusable rockets?|iss\b|space station", 3),
        (r"neuralink|quantum (entanglement|decoherence|computing|vacuum)|physics|scientists?|science|patent|mathematic|möbius|riemann|kaluza", 3),
        (r"warp drive|propulsion|mass driver|electromagnetic|gravit", 2),
        (r"fossils?|evolution|prehistoric|\buap\b|alien", 3),
    ],
    "Everything Else": [
        (r"\bwords\b|synonyms|adverbs|adjectives|grammar|latin terms|british english", 6),
        (r"president|white house|election|democrat|republican|politic|congress|trump", 5),
        (r"parkinson|vitamin|health", 3),
        (r"self-publish|income|salary|quickbooks", 3),
    ],
}

# Account-level priors (small): handles that almost always post one kind of thing.
AUTHOR_PRIOR = {
    "sxsicom": ("AI Music & Video", 3), "slopcoresolana": ("AI Music & Video", 3),
    "claudia_popstar": ("AI Music & Video", 3), "astrablueai": ("AI Music & Video", 2),
    "colossalmeiraz": ("AI Music & Video", 2), "gk_trustee": ("AI Music & Video", 2),
    "droidhotspot": ("AI Music & Video", 2), "carolletta": ("AI Music & Video", 2),
    "starshipverse": ("Sci-Fi Art & Worldbuilding", 3), "_giantleap": ("Sci-Fi Art & Worldbuilding", 2),
    "sam_nightfury": ("Sci-Fi Art & Worldbuilding", 2), "ojiji2025": ("Sci-Fi Art & Worldbuilding", 2),
    "hermeswatcher": ("AI Models & Agents", 3), "hermesagenttips": ("AI Models & Agents", 3),
    "omarchyupdates": ("Linux, Mac & Desktop Apps", 3),
    "rtlsdrblog": ("Hardware & Homelab", 2), "m5stack": ("Hardware & Homelab", 2),
    "thehackernews": ("Security & Privacy", 3), "nsagov": ("Security & Privacy", 3),
    "grammarupdates": ("Everything Else", 4),
}

# Tie-break order when scores are equal (more specific topics first).
PRIORITY = [
    "Hardware & Homelab", "Security & Privacy", "AI Music & Video", "Game Dev & 3D",
    "Games", "Linux, Mac & Desktop Apps", "AI Models & Agents", "Space & Science",
    "Sci-Fi Art & Worldbuilding", "Everything Else",
]
MIN_SCORE = 2.0  # below this, and with no theme prior, the bookmark goes to Everything Else

# Curated per-post corrections for known edge cases (by post id). Manual
# overrides.json always wins over these.
CURATED = {
    # Slopcore music videos that the older theme pass filed elsewhere.
    "2131733347218890950": "AI Music & Video",
    "2110605184002863348": "AI Music & Video",
    # "Other & General" items whose text alone is ambiguous.
    "2127026308366344311": "Games",                      # playable civilization world game
    "2124770547569463374": "AI Models & Agents",          # critique of Anthropic
    "2120703551358058739": "Linux, Mac & Desktop Apps",   # design prompts/components
    "2120576843065811325": "Linux, Mac & Desktop Apps",   # system design architectures
    "2120407931837690328": "Linux, Mac & Desktop Apps",   # UI widgets motion design
    "2120399088487460959": "Linux, Mac & Desktop Apps",   # system design repo
    "2117298374114431296": "Linux, Mac & Desktop Apps",   # networking reference
    "2114723774629093668": "Linux, Mac & Desktop Apps",   # Switch games as Mac/iPhone apps
    "2112484884694343971": "Linux, Mac & Desktop Apps",   # iPhone HUD app
    "2111742671735959791": "Linux, Mac & Desktop Apps",   # SVG icon library
    "2109820603695829209": "Linux, Mac & Desktop Apps",   # SlowBooks Pro app
    "2109146982929621097": "AI Models & Agents",          # AI certificates tool
    "2109162545999229107": "Linux, Mac & Desktop Apps",   # terminal prompts
    "2107490745552683382": "Linux, Mac & Desktop Apps",   # design reference sites
    "2101529333135282383": "Linux, Mac & Desktop Apps",   # offline survival computer repo
}

# ---------------------------------------------------------------- tags
# tag -> regex. Tags are lowercase, hyphenated, from this fixed vocabulary.
TAG_RULES = {
    # AI music / video
    "slopcore": r"slopcore|slop core",
    "claudia": r"\bclaudia\b|\$claudia|claudiagi",
    "music-video": r"music video|\bsong\b|\btrack\b|sxsi|spotify|lyrics|\banthem\b",
    "suno": r"\bsuno\b",
    "ai-video": r"ai[- ](made |generated )?(video|film|short|movie|trailer)|grok imagine|\bkling\b|seedance|\bveo\b|sora\b|text-to-video|ai film|video model",
    "grok-imagine": r"grok imagine",
    # sci-fi art
    "sci-fi": r"sci-?fi|science fiction",
    "starships": r"starships?\b|spaceships?\b|star destroyer|cruiser|frigate|warship|carrier",
    "star-trek": r"star trek|uss enterprise|enterprise power",
    "space-art": r"space (art|artwork|outposts|battle|scenery)|spaceship art",
    "worldbuilding": r"worldbuilding|world building|deep future|kardashev|megastructures?|space cit(y|ies)",
    "concept-art": r"concept art|\bartwork\b|ship art|\bart\b(?!\.)",
    # games
    "space-games": r"space (game|rts|strategy|mmo|sandbox|4x)|star citizen|squadron 42|no man'?s sky|space engineers|void horizon|infinite fleet",
    "strategy": r"strategy|\brts\b|\b4x\b|grand strategy|tactical",
    "steam": r"\bsteam\b",
    "rpg": r"\brpg\b|tabletop|\bd&d\b|dungeons",
    "indie-games": r"indie",
    "gaming": r"(?<!long )\bgames?\b|gameplay|gaming|multiplayer",
    # game dev / 3D
    "threejs": r"three\.?js|threejs",
    "webgpu": r"webgpu|webgl",
    "blender": r"\bblender\b",
    "unreal": r"unreal engine|unreal/|\bunreal (meta|engine)|\bue5\b|uefn|blender, unreal|unreal, ",
    "godot": r"godot",
    "unity": r"\bunity\b",
    "game-dev": r"game dev|gamedev|game engine|indie dev|built (a|the) game|making games",
    "procedural": r"procedural",
    "shaders": r"shaders?\b",
    "3d": r"\b3d\b|3d models?",
    "browser-game": r"browser (game|flight|prototype|side project)|in the browser",
    # AI models & agents
    "hermes-agent": r"hermes",
    "grok-bot": r"grok bot",
    "grok": r"\bgrok\b",
    "ai-agents": r"\bagents?\b|agentic|multi-agent|subagents?",
    "claude": r"claude|opus \d|sonnet|anthropic",
    "claude-code": r"claude code",
    "openai": r"openai|gpt-?\d|codex|chatgpt|astra \d",
    "open-models": r"open[- ](source |weights )?models?\b|nemotron|deepseek|qwen|minimax|\bglm\b|mistral|llama|gemma",
    "local-ai": r"local (ai|models?|inference|llms?)|runs? locally|run locally|on-device|ollama|llama\.cpp|on your own (computer|machine|hardware)",
    "llm": r"\bllms?\b|language model",
    "prompts": r"\bprompts?\b",
    "mcp": r"\bmcp\b",
    "plugins": r"plugins?\b",
    # desktop / linux
    "linux": r"linux|\barch\b|\baur\b|systemd|ubuntu|debian",
    "omarchy": r"omarchy",
    "macos": r"macos|\bmac\b|macbook",
    "windows": r"windows",
    "desktop-apps": r"\bdesktop\b|(?<![/.\w])\bapps?\b(?!/)",
    "open-source": r"open[- ]source|\bmit\b|free and open",
    "terminal": r"terminal|\btui\b|\bcli\b|command line",
    "tailscale": r"tailscale",
    "self-hosting": r"self[- ]host",
    "networking": r"network|tcp|dns|vpn",
    "databases": r"database|postgres|mongodb|documentdb|supabase",
    "devtools": r"developer|\bdev\b|sdk|github repo|repos?\b",
    "cheatsheets": r"cheat ?sheet",
    # hardware
    "esp32": r"esp32|esp-now|espressif",
    "m5stack": r"m5stack|cardputer|stackchan",
    "raspberry-pi": r"raspberry|\brp2350\b|\bpico\b",
    "arduino": r"arduino|tinygo",
    "embedded": r"\bembedded (systems?|linux|firmware|devices?)\b|#embeddedsystems|microcontroller|bootloader|\bfirmware\b",
    "home-assistant": r"home assistant",
    "smart-home": r"smart home|\biot\b",
    "homelab": r"home ?lab|server room",
    "sdr-radio": r"\bsdr\b|rtl-sdr|hackrf|radio|aprs|ads-b|gnu radio",
    "lora": r"\blora\b|sx1262|meshtastic",
    "robotics": r"\brobotics\b|quadbot|robot (arm|factory)|my robot",
    "displays": r"\bdisplay|touch ?screen|\blcd\b|hdmi|amoled",
    # security
    "security": r"security|vulnerabilit|\bcve|cvss|exploit|malware|hack",
    "post-quantum": r"post-?quantum|quantum[- ]safe",
    "cryptography": r"cryptograph|encryption|encrypted|\brsa\b|ssh\b",
    "privacy": r"privacy|private|surveillance",
    # space & science
    "spacex": r"spacex|starship (flight|deploy)|\braptor\b",
    "starlink": r"starlink",
    "spaceflight": r"\brockets?\b|\bnasa\b|space station|\biss\b|starship flight|rocket launch",
    "physics": r"\bphysics\b|photon|gravitational|anti-gravity|spin-gravity|artificial[- ]gravity|relativity|electromagnetic|quantum (entanglement|decoherence|computing|computer|vacuum|chips?|mechanics)",
    "science": r"\bsciences?\b|\bscientists?\b|scientific|\bresearch(ers)?\b(?! dirigible)|patents?\b",
    "neuralink": r"neuralink|brain (activity|implant|computer)|\bbci\b",
    # general
    "design": r"\bdesign|ui/ux|\bui\b|\bux\b|icons?\b|fonts?\b",
    "github": r"github",
    "language": r"\bwords\b|synonyms|adverbs|adjectives|grammar|latin terms",
    "politics": r"president|white house|election|politic|trump|congress",
    "health": r"parkinson|vitamin|health|patients",
    "movies": r"\bmovies?\b|hollywood|\bfilms?\b",
}
TAG_COMPILED = {t: re.compile(p, re.I) for t, p in TAG_RULES.items()}

FOLDER_DEFAULT_TAGS = {
    "AI Music & Video": ["ai-video", "music-video"],
    "Sci-Fi Art & Worldbuilding": ["sci-fi", "concept-art"],
    "Games": ["gaming", "space-games"],
    "Game Dev & 3D": ["game-dev", "3d"],
    "AI Models & Agents": ["ai-agents", "llm"],
    "Linux, Mac & Desktop Apps": ["desktop-apps", "open-source"],
    "Hardware & Homelab": ["embedded", "hardware"],
    "Security & Privacy": ["security", "privacy"],
    "Space & Science": ["science", "spaceflight"],
    "Everything Else": ["misc"],
}
MAX_TAGS = 5
MIN_TAGS = 2


def bookmark_text(b):
    parts = [b.get("note") or "", b.get("fullText") or "", b.get("articleTitle") or ""]
    q = b.get("quotedPost")
    if isinstance(q, dict):
        parts.append(q.get("text") or "")
    elif b.get("quoted"):
        parts.append(str(b.get("quoted")))
    for l in b.get("links") or []:
        if isinstance(l, list):
            parts.extend(str(x) for x in l[1:3])
        elif isinstance(l, dict):
            parts.append(str(l.get("title") or ""))
    for l in b.get("postLinks") or []:
        if isinstance(l, dict):
            parts.append(" ".join(str(l.get(k) or "") for k in ("url", "title", "description")))
    return "\n".join(p for p in parts if p)


COMPILED = {f: [(re.compile(p, re.I), w) for p, w in rules] for f, rules in RULES.items()}


def content_scores(b):
    """Keyword + account scores only (no theme prior)."""
    text = bookmark_text(b)
    scores = {f: 0.0 for f in FOLDERS}
    for f, rules in COMPILED.items():
        for rx, w in rules:
            if rx.search(text):
                scores[f] += w
    ap = AUTHOR_PRIOR.get((b.get("handle") or "").lower())
    if ap:
        scores[ap[0]] += ap[1]
    return scores


def choose_folder(b):
    """Return (folder, source).

    The Bookmark Shelf dataset already carries a hand-checked "theme" for every
    bookmark, and the daily refresh keeps assigning one. When that theme is one
    of the known themes it decides the folder (stable, reviewable). Bookmarks
    with no theme, or filed under "Other & General", are classified from their
    text instead.
    """
    prior = THEME_PRIOR.get(b.get("theme") or "")
    if prior:
        return prior, "theme"
    scores = content_scores(b)
    best = max(FOLDERS, key=lambda f: (scores[f], -PRIORITY.index(f)))
    if scores[best] < MIN_SCORE:
        return FALLBACK, "fallback"
    return best, "text"


def choose_tags(b, folder):
    text = re.sub(r"https?://\S+", " ", bookmark_text(b))
    text = re.sub(r"\b[\w-]+\.(app|com|io|ai|dev)\b", " ", text)
    text = re.sub(r"science[- ]?fiction|sci-?fi|nousresearch|\w+research\b", " ", text, flags=re.I)
    hits = []
    for tag, rx in TAG_COMPILED.items():
        n = len(rx.findall(text))
        if n:
            hits.append((n, tag))
    hits.sort(key=lambda x: (-x[0], x[1]))
    tags = [t for _, t in hits]
    # github link -> github tag
    link_blob = json.dumps(b.get("links") or []) + json.dumps(b.get("postLinks") or [])
    if "github.com" in link_blob and "github" not in tags:
        tags.append("github")
    # keep tags relevant: drop generic ones if we already have enough specific ones
    generic = {"gaming", "3d", "design", "github", "open-source", "desktop-apps", "grok"}
    specific = [t for t in tags if t not in generic]
    ordered = specific + [t for t in tags if t in generic]
    out = []
    for t in ordered:
        if t not in out:
            out.append(t)
        if len(out) >= MAX_TAGS:
            break
    for t in FOLDER_DEFAULT_TAGS[folder]:
        if len(out) >= MIN_TAGS:
            break
        if t not in out:
            out.append(t)
    if len(out) < MIN_TAGS:
        # last resort: describe the post by its media so every bookmark has 2 tags
        media = {m.get("type") for m in (b.get("media") or []) if isinstance(m, dict)}
        extra = "video" if media & {"video", "animated_gif"} else ("image" if "photo" in media else "text-post")
        if extra not in out:
            out.append(extra)
    return out[:MAX_TAGS]


# ---------------------------------------------------------------- overrides
def _id_from_key(k):
    k = str(k).strip()
    m = re.search(r"/status/(\d+)", k)
    return m.group(1) if m else k


def load_overrides(paths):
    merged = {}
    for p in paths:
        if not p or not os.path.exists(p):
            continue
        with open(p, encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict) and isinstance(data.get("overrides"), dict):
            data = data["overrides"]
        if isinstance(data, list):  # [{id:..., folder:...}, ...]
            data = {str(d.get("id") or d.get("url")): d for d in data if isinstance(d, dict)}
        if not isinstance(data, dict):
            print(f"warning: overrides file {p} is not an object; ignored", file=sys.stderr)
            continue
        for k, v in data.items():
            if isinstance(v, str):
                v = {"folder": v}
            if isinstance(v, dict):
                merged.setdefault(_id_from_key(k), {}).update(v)
    return merged


def norm_tag(t):
    t = re.sub(r"[^a-z0-9]+", "-", str(t).strip().lower()).strip("-")
    return t


def apply_override(folder, tags, ov, bid, warnings):
    if "folder" in ov and ov["folder"]:
        if ov["folder"] in FOLDERS:
            folder = ov["folder"]
        else:
            warnings.append(f"{bid}: unknown folder {ov['folder']!r} in overrides; kept {folder!r}")
    if isinstance(ov.get("tags"), list):
        tags = [norm_tag(t) for t in ov["tags"] if norm_tag(t)]
    for t in ov.get("addTags") or []:
        t = norm_tag(t)
        if t and t not in tags:
            tags.append(t)
    for t in ov.get("removeTags") or []:
        t = norm_tag(t)
        tags = [x for x in tags if x != t]
    return folder, tags


def default_input():
    for p in ("/home/todd/apps/x-bookmarks-shelf/dist/data/bookmarks.json", "bookmarks.json"):
        if os.path.exists(p):
            return p
    return "bookmarks.json"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", nargs="?", default=None)
    ap.add_argument("-o", "--output", default="x-bookmarks-classified.json")
    ap.add_argument("--overrides", action="append", default=[], help="overrides sidecar (repeatable)")
    ap.add_argument("--write-overrides-template", default=None)
    ap.add_argument("--samples", type=int, default=3)
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args(argv)

    inp = a.input or default_input()
    with open(inp, encoding="utf-8") as fh:
        data = json.load(fh)
    bookmarks = data["bookmarks"] if isinstance(data, dict) else data

    ov_paths = list(a.overrides)
    if not ov_paths:
        for p in ("overrides.json", os.path.join(os.path.dirname(os.path.abspath(inp)), "overrides.json"),
                  "/home/todd/apps/x-bookmarks-shelf/overrides.json"):
            if p not in ov_paths:
                ov_paths.append(p)
    overrides = load_overrides(ov_paths)

    warnings = []
    out_bookmarks = []
    for b in bookmarks:
        nb = dict(b)
        bid = str(b.get("id"))
        folder, _ = choose_folder(b)
        if bid in CURATED and CURATED[bid] in FOLDERS:
            folder = CURATED[bid]
        tags = choose_tags(b, folder)
        overridden = False
        ov = overrides.get(bid)
        if ov:
            folder, tags = apply_override(folder, tags, ov, bid, warnings)
            overridden = True
            if ov.get("userNote"):
                nb["userNote"] = ov["userNote"]
        nb["folder"] = folder
        nb["folderIndex"] = FOLDERS.index(folder)
        nb["tags"] = tags
        if overridden:
            nb["overridden"] = True
        out_bookmarks.append(nb)

    folder_counts = Counter(b["folder"] for b in out_bookmarks)
    tag_counts = Counter(t for b in out_bookmarks for t in b["tags"])

    if isinstance(data, dict):
        out = dict(data)
    else:
        out = {"bookmarks": []}
    out["bookmarks"] = out_bookmarks
    out["folders"] = FOLDERS
    out["folderCounts"] = {f: folder_counts.get(f, 0) for f in FOLDERS}
    out["tagCounts"] = dict(tag_counts.most_common())
    out["classifiedAt"] = _dt.datetime.now().astimezone().isoformat(timespec="seconds")
    out["classifierVersion"] = VERSION
    with open(a.output, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)

    if a.write_overrides_template and not os.path.exists(a.write_overrides_template):
        with open(a.write_overrides_template, "w", encoding="utf-8") as fh:
            json.dump({}, fh)

    if not a.quiet:
        print(f"input: {inp}  bookmarks: {len(out_bookmarks)}  overrides applied: {sum(1 for b in out_bookmarks if b.get('overridden'))}")
        print("\nFolder counts:")
        for f in FOLDERS:
            print(f"  {folder_counts.get(f, 0):4d}  {f}")
        print(f"  {sum(folder_counts.values()):4d}  TOTAL")
        print("\nTop 20 tags:")
        for t, n in tag_counts.most_common(20):
            print(f"  {n:4d}  {t}")
        bad = [b["id"] for b in out_bookmarks if not (MIN_TAGS <= len(b["tags"]) <= MAX_TAGS)]
        print(f"\nbookmarks with tag count outside {MIN_TAGS}-{MAX_TAGS}: {len(bad)}")
        print("\nSamples:")
        for f in FOLDERS:
            print(f"  [{f}]")
            for b in [x for x in out_bookmarks if x["folder"] == f][: a.samples]:
                print(f"    @{b.get('handle')}: {(b.get('note') or '')[:100]}  tags={b['tags']}")
        for w in warnings:
            print("warning:", w, file=sys.stderr)
        print(f"\nwrote {a.output}")


if __name__ == "__main__":
    main()
