"""Stops a version from being published if it does not keep what it promises.

    npm run build && npx vite preview --port 4175 &
    python3 scripts/privacy.py

Opens the page as it is published, edits a photo that carries a place and a phone model, and checks that
nothing asks for anything outside, that an attempt to leave is stopped, that the photo comes out clean and
that all of it also works with no connection.
"""
import base64
import io
import re
import socket
import tempfile
import threading
import urllib.request
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
PHONE = 'iPhone 15 Pro Max'

# Every way a page has of sending something, tried from inside the page itself
OUT = 'http://127.0.0.1:4999/'
ESCAPES = {
    'fetch': "fetch(OUT, { mode: 'no-cors' }).catch(() => {})",
    'xhr': "const o = new XMLHttpRequest(); o.open('GET', OUT); o.send()",
    'image': 'new Image().src = OUT',
    'script': "const o = document.createElement('script'); o.src = OUT; document.head.append(o)",
    'frame': "const o = document.createElement('iframe'); o.src = OUT; document.body.append(o)",
    'socket': "new WebSocket(OUT.replace('http', 'ws'))",
    'beacon': "navigator.sendBeacon(OUT, 'foto')",
    'form': "const o = Object.assign(document.createElement('form'), { action: OUT, method: 'post' }); document.body.append(o); o.submit()",
    'style': "document.body.style.backgroundImage = `url(${OUT})`",
    'font': "new FontFace('x', `url(${OUT})`).load().catch(() => {})",
    'prefetch': "const o = document.createElement('link'); o.rel = 'prefetch'; o.href = OUT; document.head.append(o)",
    'events': 'new EventSource(OUT)',
    'video': "const o = document.createElement('video'); o.src = OUT; o.load()",
    'worker': 'new Worker(OUT)',
    'popup': 'window.open(OUT)',
    'navigation': 'location.href = OUT',
}


class Trap:
    """A site that is not ours. It writes down whatever reaches it.

    Chrome may open an empty connection before it applies the policy; what counts is that nothing is said through it.
    """

    def __init__(self):
        self.aHeard = []
        self.oSocket = socket.create_server(('127.0.0.1', 4999))
        threading.Thread(target=self.wait, daemon=True).start()

    def wait(self):
        while True:
            threading.Thread(target=self.listen, args=(self.oSocket.accept()[0],), daemon=True).start()

    def listen(self, oCaller):
        oCaller.settimeout(5)
        try:
            if aSaid := oCaller.recv(400):
                self.aHeard.append(aSaid.split(b'\r\n')[0].decode(errors='replace'))
            oCaller.sendall(b'HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok')
        except OSError:
            pass
        oCaller.close()


def make_photo() -> str:
    oExif = Image.Exif()
    oExif[0x0110] = PHONE
    oExif[0x8825] = {1: 'N', 2: (40.0, 29.0, 0.0), 3: 'W', 4: (3.0, 42.0, 0.0)}
    sPath = Path(tempfile.mkdtemp()) / 'foto.jpg'
    Image.linear_gradient('L').resize((1600, 1200)).convert('RGB').save(sPath, exif=oExif)
    assert PHONE.encode() in sPath.read_bytes()
    return str(sPath)


def edit_photo(oPage, sPhoto: str) -> bytes:
    oPage.locator('input[type=file]').first.set_input_files(sPhoto)
    oPage.get_by_role('button', name=re.compile('(Empezar|Repetir) la prueba')).click()
    oImage = oPage.locator('figure img')
    expect(oImage).to_be_visible(timeout=120_000)
    # The report only comes back when nothing is running
    expect(oPage.locator('pre')).to_be_visible(timeout=300_000)
    return base64.b64decode(oPage.evaluate("""async () => {
      const oBlob = await (await fetch(document.querySelector('figure img').src)).blob()
      return new Promise((fnDone) => { const oReader = new FileReader(); oReader.onload = () => fnDone(oReader.result.split(',')[1]); oReader.readAsDataURL(oBlob) })
    }"""))


with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
    oContext = oBrowser.new_context()
    # Everything that the page asks for, whether it gets an answer or not
    aLeft = []
    oContext.on('request', lambda oRequest: aLeft.append(oRequest.url))
    outside = lambda: [sUrl for sUrl in aLeft if not sUrl.startswith((PAGE, 'blob:', 'data:'))]
    oPage = oContext.new_page()
    oPage.goto(PAGE)
    sPhoto = make_photo()

    aOut = edit_photo(oPage, sPhoto)
    assert not Image.open(io.BytesIO(aOut)).getexif() and PHONE.encode() not in aOut, 'The photo still says where or with what it was taken'
    assert not outside(), outside()
    print('Edits and exports without asking for anything outside, and the photo comes out clean')

    oTrap = Trap()
    urllib.request.urlopen(OUT + 'hola').read()
    assert oTrap.aHeard, 'The trap itself does not hear anything'
    oTrap.aHeard.clear()
    for sName, sTry in ESCAPES.items():
        oPage.evaluate(f"(OUT) => {{ try {{ {sTry} }} catch {{}} }}", OUT + sName)
        oPage.wait_for_timeout(400)
        assert not oTrap.aHeard, (sName, oTrap.aHeard)
        assert oPage.url == PAGE and len(oContext.pages) == 1, (sName, oPage.url)
    print('Stopped:', ', '.join(ESCAPES))

    oPage.evaluate('navigator.serviceWorker.ready')
    oPage.wait_for_timeout(1500)
    oContext.set_offline(True)
    oPage.reload()
    assert edit_photo(oPage, sPhoto)
    print('Edits and exports with no connection')
    oBrowser.close()
print('OK')
