import json
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

key = input("Apni Gemini API Key paste karein: ").strip()
if not key:
    sys.exit("API key empty hai.")

base = "https://generativelanguage.googleapis.com/v1beta"

def req(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"Content-Type": "application/json"} if data else {}
    r = urllib.request.Request(url, data=data, headers=headers)
    try:
        with urllib.request.urlopen(r, timeout=15) as res:
            return res.status, json.loads(res.read().decode())
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode())
            msg = body.get("error", {}).get("message", "")
        except Exception:
            msg = str(e)
        return e.code, msg
    except Exception as e:
        return 0, str(e)

status, data = req(f"{base}/models?key={key}")
if status != 200:
    sys.exit(f"Key error ({status}): {data}")

models = data.get("models", [])
categories = {"TEXT": [], "IMAGE": [], "VIDEO": [], "TTS / AUDIO": [], "OTHER": []}

for m in models:
    name = m.get("name", "").replace("models/", "")
    methods = m.get("supportedGenerationMethods", [])
    low = name.lower()
    if "veo" in low or "predictLongRunning" in methods:
        categories["VIDEO"].append((name, methods))
    elif "imagen" in low or "image" in low:
        categories["IMAGE"].append((name, methods))
    elif "tts" in low or "audio" in low or "bidiGenerateContent" in methods:
        categories["TTS / AUDIO"].append((name, methods))
    elif "generateContent" in methods:
        categories["TEXT"].append((name, methods))
    else:
        categories["OTHER"].append((name, methods))

def check_model(item):
    cat, name, methods = item
    url = f"{base}/models/{name}"
    if cat == "TEXT":
        code, msg = req(f"{url}:generateContent?key={key}", {
            "contents": [{"parts": [{"text": "hi"}]}],
            "generationConfig": {"maxOutputTokens": 1}
        })
    elif cat == "TTS / AUDIO" and "generateContent" in methods:
        code, msg = req(f"{url}:generateContent?key={key}", {
            "contents": [{"parts": [{"text": "hi"}]}],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Puck"}}}
            }
        })
    elif cat == "IMAGE" and "generateContent" in methods:
        code, msg = req(f"{url}:generateContent?key={key}", {
            "contents": [{"parts": [{"text": "dot"}]}],
            "generationConfig": {"responseModalities": ["IMAGE"]}
        })
    elif cat == "IMAGE" and "predict" in methods:
        code, msg = req(f"{url}:predict?key={key}", {
            "instances": [{"prompt": "dot"}],
            "parameters": {"sampleCount": 1}
        })
    elif cat == "VIDEO":
        code, msg = req(f"{url}:predictLongRunning?key={key}", {"instances": []})
    else:
        return cat, name, "LISTED (" + ",".join(methods) + ")"

    if code == 200 or (cat == "VIDEO" and code == 400):
        return cat, name, "FREE / WORKING"
    if code == 429:
        if "limit: 0" in str(msg):
            return cat, name, "LOCKED (Free Quota 0)"
        return cat, name, "RATE LIMITED (429 - Free hai par abhi busy)"
    return cat, name, f"UNAVAILABLE ({code})"

tasks = []
for cat in ["TEXT", "IMAGE", "VIDEO", "TTS / AUDIO", "OTHER"]:
    for name, methods in categories[cat]:
        tasks.append((cat, name, methods))

print(f"\nTotal {len(tasks)} models mile. Sabko test kiya ja raha hai...\n")

results = {c: [] for c in ["TEXT", "IMAGE", "VIDEO", "TTS / AUDIO", "OTHER"]}
with ThreadPoolExecutor(max_workers=5) as ex:
    for cat, name, res_text in ex.map(check_model, tasks):
        results[cat].append((name, res_text))

for cat, items in results.items():
    if not items:
        continue
    print(f"=== {cat} MODELS ===")
    for name, res_text in items:
        print(f"  {name:<42} -> {res_text}")
    print()
