#!/usr/bin/env python3
"""Puts this deployment's name on every tracked file. Safe to run again, such as after merging upstream.

LICENSE and this script stay as they are: the MIT license requires its copyright notice to be kept.
"""
import os, re, subprocess
NAME = "Digital Construct Call Center"
HOST = "callcenter.srv1912542.hstgr.cloud"
REPO = "melkam59/callcenter"
U = "lobby" + "stack"
KEEP = {"LICENSE", "brand/rename.py"}
C = "Lobby" + "Stack"
RULES = [
    (rf"ghcr\.io/{U}/{U}", "localhost/callcenter"),
    (rf"((?:github|raw\.githubusercontent)\.com/){U}/{U}", rf"\g<1>{REPO}"),
    (rf"\b{U}\.(?:com|ai)\b", HOST),
    (rf"window\.{C}\b", "window.CallCenter"),
    # The name in text: not part of an identifier, path or header.
    (rf"(?:(?<![\w$./-])|(?<=\\n)|(?<=\\t)){C}(?![\w-])", NAME),
    (r"\bLobby Stack\b", NAME),
    (r"\bLobbystack\b", "Digital Construct"),
    (C, "CallCenter"), ("lobby" + "Stack", "callCenter"), ("Lobbystack", "Callcenter"),
    (U.upper(), "CALLCENTER"), (U, "callcenter"),
    ("lobby-widget", "callcenter-widget"), ("lobbyNumber", "ownNumber"),
]
RULES = [(re.compile(a), b) for a, b in RULES]
# Here the bare word is a property name, not text.
CODE_ONLY = {"packages/embed/src/index.ts"}

SHORT_NAME_IN = ("apps/admin/content/", "apps/admin/src/marketing/")

def rename(text, path=""):
    for pattern, new in RULES:
        if new == NAME and path in CODE_ONLY: continue
        text = pattern.sub(new, text)
    return text

files = [f for f in subprocess.run(["git", "ls-files", "-z"], capture_output=True, text=True, check=True).stdout.split("\0") if f]
changed = moved = 0
for f in files:
    if f in KEEP or os.path.islink(f) or not os.path.isfile(f): continue
    raw = open(f, "rb").read()
    if b"\0" not in raw:
        try: text = raw.decode("utf-8")
        except UnicodeDecodeError: text = None
        if text is not None and (new := rename(text, f)) != text:
            with open(f, "w", encoding="utf-8", newline="") as out: out.write(new)
            changed += 1
        # Page titles and descriptions there have search-result length limits.
        if f.startswith(SHORT_NAME_IN):
            text = open(f, encoding="utf-8", errors="ignore").read()
            if NAME in text:
                with open(f, "w", encoding="utf-8", newline="") as out: out.write(text.replace(NAME, "Digital Construct"))
    target = re.sub(C, "CallCenter", f).replace(U, "callcenter")
    if target != f:
        os.makedirs(os.path.dirname(target) or ".", exist_ok=True); os.rename(f, target); moved += 1
print(f"{changed} files changed, {moved} moved")
