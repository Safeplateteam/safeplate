"""Make Mishti's voice clips (MP3) for the website build. Free: Microsoft Edge read-aloud voices via edge-tts.
Reads app/src/lib/voicelines.json → writes app/public/voice/<id>.mp3. Skips clips that already exist (cached)."""
import asyncio, hashlib, json, os, sys
import edge_tts

VOICE, RATE, PITCH = 'hi-IN-SwaraNeural', '+6%', '+14Hz'   # warm, cheerful Indian female voice
lines = json.load(open('app/src/lib/voicelines.json', encoding='utf-8'))
out = 'app/public/voice'; os.makedirs(out, exist_ok=True)

async def one(key, text):
    tag = hashlib.md5(f'{VOICE}{RATE}{PITCH}{text}'.encode()).hexdigest()[:8]
    path, stamp = f'{out}/{key}.mp3', f'{out}/.{key}.{tag}'
    if os.path.exists(path) and os.path.exists(stamp): return 'cached'
    for attempt in range(3):
        try:
            await edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH).save(path)
            for f in os.listdir(out):
                if f.startswith(f'.{key}.'): os.remove(f'{out}/{f}')
            open(stamp, 'w').close(); return 'made'
        except Exception as e:
            err = e; await asyncio.sleep(2 + attempt * 3)
    print('FAILED', key, err); return 'failed'

async def main():
    res = [await one(k, v[1]) for k, v in lines.items()]
    print({r: res.count(r) for r in set(res)}, 'of', len(lines))
    if res.count('failed') > len(lines) // 2: sys.exit('too many failures')

asyncio.run(main())
