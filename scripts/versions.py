"""A new version waits until it is accepted. Takes care of its own server.

    npm run build && python3 scripts/versions.py
"""
import functools
import http.server
import re
import shutil
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BUILT = Path(__file__).parent.parent / 'dist'
SITE = Path(tempfile.mkdtemp()) / 'site'
shutil.copytree(BUILT, SITE)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


oServer = http.server.ThreadingHTTPServer(('127.0.0.1', 4177), functools.partial(Quiet, directory=SITE))
threading.Thread(target=oServer.serve_forever, daemon=True).start()


def publish(sName: str):
    """Another version: the page says something else, and the keeper knows that its files are others."""
    oPage, oKeeper = SITE / 'index.html', SITE / 'sw.js'
    oPage.write_text(re.sub(r'<title>.*?</title>', f'<title>Offrame {sName}</title>', oPage.read_text()))
    sKeeper = oKeeper.read_text()
    sNew = re.sub(r'((?:"revision"|revision):\s*["`\'])[^"`\']+(["`\'],\s*(?:"url"|url):\s*["`\']index\.html)', rf'\g<1>{sName}\g<2>', sKeeper)
    assert sNew != sKeeper, 'index.html is not in the keeper'
    oKeeper.write_text(sNew)


with sync_playwright() as p:
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    oContext = oBrowser.new_context()
    oPage = oContext.new_page()
    oPage.goto('http://127.0.0.1:4177/')
    oPage.evaluate('navigator.serviceWorker.ready')
    oPage.wait_for_timeout(800)

    # The models weigh hundreds of megas: another version of the app does not make anyone bring them again
    oPage.evaluate("async () => (await caches.open('offrame-models')).put('/ai/prueba', new Response('modelo'))")

    publish('dos')
    oPage.reload()
    expect(oPage.get_by_role('region', name='Versión nueva')).to_be_visible(timeout=15_000)
    # However many times it is opened, also after closing it completely
    for _ in range(3):
        oPage.close()
        oPage = oContext.new_page()
        oPage.goto('http://127.0.0.1:4177/')
        oPage.wait_for_timeout(1200)
        assert oPage.title() == 'Offrame', oPage.title()
    print('A new version does not come in by itself')

    oPage.get_by_role('button', name='Ahora no').click()
    expect(oPage.get_by_role('region', name='Versión nueva')).to_have_count(0)
    oPage.get_by_role('button', name='Privacidad y ajustes').click()
    with oPage.expect_navigation():
        oPage.get_by_role('button', name='Actualizar a la').click()
    expect(oPage).to_have_title('Offrame dos')
    expect(oPage.get_by_role('region', name='Versión nueva')).to_have_count(0)
    oContext.set_offline(True)
    oPage.reload()
    expect(oPage).to_have_title('Offrame dos')
    assert oPage.evaluate("async () => (await (await caches.open('offrame-models')).match('/ai/prueba'))?.text()") == 'modelo', 'The models are lost'
    print('It comes in when it is accepted, and it also opens with no connection')
    oBrowser.close()
print('OK')
