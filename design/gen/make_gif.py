# Гифка поля из живой игры через Chrome DevTools: открываем уровень в headless Chrome,
# снимаем область поля ~12 раз в секунду и собираем GIF.
# Запуск: PYTHONPATH=<папка с websocket-client> python design/gen/make_gif.py <url> <out.gif> [кадров]
import base64
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket
from PIL import Image

CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
PORT = 9333


def main() -> None:
    url, out = sys.argv[1], sys.argv[2]
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 40
    prof = tempfile.mkdtemp(prefix='chgif')
    proc = subprocess.Popen([CHROME, '--headless=new', '--hide-scrollbars', f'--user-data-dir={prof}', f'--remote-debugging-port={PORT}',
                             '--window-size=420,820', 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        ws_url = None
        for _ in range(50):
            try:
                tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json'))
                ws_url = next(t['webSocketDebuggerUrl'] for t in tabs if t.get('type') == 'page')
                break
            except Exception:
                time.sleep(0.2)
        ws = websocket.create_connection(ws_url, timeout=60)
        mid = [0]

        def call(method: str, **params):
            mid[0] += 1
            ws.send(json.dumps({'id': mid[0], 'method': method, 'params': params}))
            while True:
                r = json.loads(ws.recv())
                if r.get('id') == mid[0]:
                    return r.get('result', {})

        call('Page.enable')
        call('Page.navigate', url=url)
        time.sleep(6)
        box = call('Runtime.evaluate', expression="JSON.stringify(document.getElementById('camp-canvas').getBoundingClientRect())", returnByValue=True)
        r = json.loads(box['result']['value'])
        clip = {'x': r['x'], 'y': r['y'], 'width': r['width'], 'height': r['height'], 'scale': 1}
        # Поток кадров (screencast): браузер присылает кадры сам, по мере отрисовки.
        call('Page.startScreencast', format='jpeg', quality=90, everyNthFrame=1)
        raw = []
        t0 = time.time()
        while time.time() - t0 < n / 12 + 0.5:
            msg = json.loads(ws.recv())
            if msg.get('method') == 'Page.screencastFrame':
                p = msg['params']
                raw.append((p['metadata']['timestamp'], p['data'], p['metadata']))
                mid[0] += 1
                ws.send(json.dumps({'id': mid[0], 'method': 'Page.screencastFrameAck', 'params': {'sessionId': p['sessionId']}}))
        call('Page.stopScreencast')
        # Ровно n кадров с шагом ~83 мс по времени браузера.
        frames = []
        if raw:
            start = raw[0][0]
            k = 0
            for i in range(n):
                want = start + i / 12
                while k + 1 < len(raw) and raw[k + 1][0] <= want:
                    k += 1
                ts, data, meta = raw[k]
                im = Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB')
                sc = im.width / meta['deviceWidth']
                frames.append(im.crop((round(clip['x'] * sc), round(clip['y'] * sc), round((clip['x'] + clip['width']) * sc), round((clip['y'] + clip['height']) * sc))))
        dur = 83
        ws.close()
    finally:
        proc.kill()
    w = 360
    frames = [f.resize((w, round(f.height * w / f.width)), Image.LANCZOS) for f in frames]
    pal = frames[len(frames) // 2].quantize(colors=220, method=Image.Quantize.MEDIANCUT)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    q[0].save(out, save_all=True, append_images=q[1:], duration=dur, loop=0, optimize=True)
    print(out, len(q), 'кадров по', dur, 'мс,', os.path.getsize(out) // 1024, 'КБ')


main()
