"""
Microsoft-Edge-Stimme (z. B. Andrew) -> mp3 + Wortzeiten als JSON.

    python edge_say.py "Text" out.mp3 out.json [voice] [rate]

Braucht `pip install edge-tts`. Hinter einem TLS-Proxy wird die CA aus
SSL_CERT_FILE (falls gesetzt) benutzt und HTTPS_PROXY durchgereicht.
"""
import asyncio
import json
import os
import ssl
import sys

import edge_tts
import edge_tts.communicate as C
import edge_tts.network as N

ca = os.environ.get("SSL_CERT_FILE")
if ca and os.path.exists(ca):
    ctx = ssl.create_default_context(cafile=ca)
    N.SSL_CTX = ctx
    C.SSL_CTX = ctx


async def main(text, mp3, js, voice, rate, pitch="+0Hz"):
    c = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, boundary="WordBoundary",
                             proxy=os.environ.get("HTTPS_PROXY") or None)
    words = []
    with open(mp3, "wb") as f:
        async for ch in c.stream():
            if ch["type"] == "audio":
                f.write(ch["data"])
            elif ch["type"] == "WordBoundary":
                s = ch["offset"] / 1e7
                words.append([ch["text"], s, s + ch["duration"] / 1e7])
    json.dump(words, open(js, "w"))


if __name__ == "__main__":
    a = sys.argv
    asyncio.run(main(a[1], a[2], a[3], a[4] if len(a) > 4 else "en-US-AndrewMultilingualNeural",
                     a[5] if len(a) > 5 else "+0%", a[6] if len(a) > 6 else "+0Hz"))
