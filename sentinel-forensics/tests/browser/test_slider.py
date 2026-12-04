"""Run from the Sentinel frontend root after npm ci: python tests/browser/test_slider.py"""
import json
import os
import subprocess
import unittest

from playwright.sync_api import expect, sync_playwright


SERVER = """
import { createServer } from 'vite';
import { resolve } from 'node:path';
const server = await createServer({
  configFile: false,
  esbuild: { jsx: "automatic" },
  optimizeDeps: { entries: ["src/components/hunt/AdvancedFilters.jsx"], include: ["react", "react-dom/client", "react/jsx-runtime"] },
  resolve: { alias: { '@': resolve('src') } },
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{
    name: 'slider-test-page',
    configureServer(server) {
      server.middlewares.use('/slider-test', (_, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.end('<main id="fixture"></main><style>[data-orientation=horizontal]{display:flex;width:400px;height:20px;position:relative}[role=slider]{display:block;width:16px;height:16px}</style><script type="module" src="/@id/virtual:slider-test"></script>');
      });
    },
    resolveId(id) { if (id === 'virtual:slider-test') return id },
    load(id) { if (id === 'virtual:slider-test') return process.env.SLIDER_FIXTURE }
  }]
});
await server.listen();
console.log('PORT=' + server.httpServer.address().port);
"""
FIXTURE = """
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Slider } from '/src/components/ui/slider.jsx';
import AdvancedFilters from '/src/components/hunt/AdvancedFilters.jsx';
const mode = location.hash.slice(1);
const root = createRoot(document.querySelector('main'));
function Example() {
  const initial = mode.endsWith('range') ? [20, 80] : [20];
  const [value, setValue] = React.useState(initial);
  const props = mode.startsWith('uncontrolled') ? {defaultValue: initial}
    : mode === 'implicit' ? {} : {value, onValueChange: setValue};
  return React.createElement(Slider, props);
}
root.render(mode === 'risk' ? React.createElement(AdvancedFilters, {
  onApplyFilters: value => document.querySelector('output').textContent = JSON.stringify(value)
}) : React.createElement(Example));
document.body.append(document.createElement('output'));
"""


class SliderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = subprocess.Popen(
            ['node', '--input-type=module', '-e', SERVER], stdout=subprocess.PIPE,
            text=True, env={**os.environ, 'SLIDER_FIXTURE': FIXTURE})
        cls.addClassCleanup(server.stdout.close)
        cls.addClassCleanup(server.wait)
        cls.addClassCleanup(server.terminate)
        for line in server.stdout:
            if line.startswith('PORT='):
                cls.url = 'http://127.0.0.1:' + line.strip().split('=')[1] + '/slider-test'
                break
        else:
            raise RuntimeError('Vite failed to start')
        driver = sync_playwright().start()
        cls.addClassCleanup(driver.stop)
        cls.browser = driver.chromium.launch(executable_path=os.getenv('CHROMIUM_BIN'))
        cls.addClassCleanup(cls.browser.close)

    def open_fixture(self, mode):
        page = self.browser.new_page()
        self.addCleanup(page.close)
        page.goto(self.url + '#' + mode)
        return page, page.get_by_role('slider')

    def test_value_modes(self):
        for mode in ['controlled-single', 'uncontrolled-single', 'controlled-range',
                     'uncontrolled-range', 'implicit']:
            with self.subTest(mode=mode):
                page, thumbs = self.open_fixture(mode)
                expect(thumbs).to_have_count(2 if mode.endswith('range') else 1)
                page.keyboard.press('Tab')
                expect(thumbs.first).to_be_focused()
                page.keyboard.press('ArrowRight')
                expect(thumbs.first).to_have_attribute('aria-valuenow', '1' if mode == 'implicit' else '21')
                if mode.endswith('range'):
                    page.keyboard.press('Tab')
                    expect(thumbs.last).to_be_focused()
                    page.keyboard.press('ArrowLeft')
                    expect(thumbs.last).to_have_attribute('aria-valuenow', '79')

    def test_risk_filter(self):
        page, thumbs = self.open_fixture('risk')
        expect(thumbs).to_have_count(2)
        lower, upper = thumbs.first, thumbs.last
        page.get_by_placeholder('Search findings...').focus()
        for thumb, key, value in [(lower, 'ArrowRight', '5'), (upper, 'ArrowLeft', '95')]:
            page.keyboard.press('Tab')
            expect(thumb).to_be_focused()
            page.keyboard.press(key)
            expect(thumb).to_have_attribute('aria-valuenow', value)
        def applied(lo, hi):
            page.get_by_role('button', name='Apply Filters').click()
            result = json.loads(page.locator('output').text_content())
            self.assertEqual((result['minRiskScore'], result['maxRiskScore']), (lo, hi))
        applied(5, 95)
        for thumb, move, expected in [(lower, 80, '25'), (upper, -80, '75')]:
            box = thumb.bounding_box()
            x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + move, y, steps=10)
            page.mouse.up()
            expect(thumb).to_have_attribute('aria-valuenow', expected)
        applied(25, 75)
        lower.press('Home')
        lower.press('ArrowLeft')
        upper.press('End')
        upper.press('ArrowRight')
        applied(0, 100)


if __name__ == '__main__':
    unittest.main()
