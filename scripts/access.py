"""Every tool, for whoever cannot see it well or does not use their fingers: names, contrast and roles. And for whoever
does: all the panels of the phone are as high as each other, so that the photo does not jump from one to another.

    npm run build && npx vite preview --port 4175 &
    python3 scripts/access.py
"""
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

PAGE = 'http://localhost:4175/'
ROOT = Path(__file__).parent.parent
PHOTO = ROOT / 'src/assets/menu/cumbre.webp'
CHECKER = (ROOT / 'node_modules/axe-core/axe.min.js').read_text()
CHECK = '''async () => (await axe.run(document, { resultTypes: ['violations'], rules: { region: { enabled: false } } })).violations
  .flatMap((oOne) => oOne.nodes.map((oNode) => `${oOne.id}: ${oNode.html.slice(0, 160)}`))'''

expect.set_options(timeout=40_000)
with sync_playwright() as p:
    # The checker is put in by hand, which the policy of the page would not let
    oBrowser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
    aWrong, mHeights = [], {}

    def tour(oSize, bCollage):
        oContext = oBrowser.new_context(viewport=oSize, has_touch=True, bypass_csp=True, locale='es-ES')
        oContext.set_default_timeout(60_000)
        oPage = oContext.new_page()

        def check(sWhere):
            oPage.wait_for_timeout(250)
            aWrong.extend(f'{sWhere} ({oSize["width"]}): {sOne}' for sOne in oPage.evaluate(CHECK))

        oPage.goto(PAGE)
        oPage.evaluate(CHECKER)
        check('Menu')
        sInput = 'Collage: elegir fotos y vídeos' if bCollage else 'Foto: abrir una foto'
        oPage.get_by_label(sInput).set_input_files([PHOTO, ROOT / 'scripts/media/gris.mp4'] if bCollage else PHOTO)
        oPage.wait_for_selector('.stage canvas[role=img]')
        oTools = oPage.locator('nav button')
        for iTool in range(oTools.count()):
            oTool = oTools.nth(iTool)
            sTool = oTool.get_attribute('aria-label')
            if oTool.get_attribute('aria-pressed') != 'true':
                oTool.click()
            check(sTool)
            oTabs = oPage.locator('.panel [role=tab]')
            for iTab in range(oTabs.count()):
                oTabs.nth(iTab).click()
                check(f'{sTool}, {oTabs.nth(iTab).inner_text()}')
                mHeights[f'{sTool}, {oTabs.nth(iTab).inner_text()}'] = round(oPage.locator('.panel').bounding_box()['height'])
        oPage.get_by_role('button', name='Exportar', exact=True).click()
        check('Exportar')
        oContext.close()

    oContext = oBrowser.new_context(viewport={'width': 430, 'height': 874}, bypass_csp=True, locale='es-ES')
    oPage = oContext.new_page()
    oPage.goto(PAGE)
    oPage.evaluate(CHECKER)
    for sWhere, sButton in (('Privacidad', 'Privacidad y ajustes'), ('Pruebas de IA', 'Abrir las pruebas')):
        oPage.get_by_role('button', name=sButton).first.click()
        oPage.wait_for_timeout(800)
        aWrong.extend(f'{sWhere}: {sOne}' for sOne in oPage.evaluate(CHECK))
    oContext.close()

    tour({'width': 430, 'height': 874}, False)
    tour({'width': 430, 'height': 874}, True)
    tour({'width': 1300, 'height': 840}, True)
    aHigh = {sWhere: iHigh for sWhere, iHigh in mHeights.items() if iHigh not in (132, 172) and iHigh < 400}
    print('Panels of another height:', aHigh)
    print('\n'.join(aWrong) or 'Nothing to put right')
    assert not aWrong and not aHigh
    oBrowser.close()
print('OK')
