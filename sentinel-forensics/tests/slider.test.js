import assert from "node:assert/strict"
import { after, test } from "node:test"
import { fileURLToPath } from "node:url"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createServer } from "vite"

const root = fileURLToPath(new URL("..", import.meta.url))
globalThis.window = { self: null, top: null }
const server = await createServer({
  configFile: false,
  root,
  resolve: { alias: { "@": `${root}/src` } },
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true },
  appType: "custom",
})
after(async () => {
  await server.close()
  delete globalThis.window
})

const { Slider } = await server.ssrLoadModule("/src/components/ui/slider.jsx")

for (const [name, props, expected] of [
  ["controlled range", { value: [0, 100] }, 2],
  ["default range", { defaultValue: [20, 80] }, 2],
  ["controlled value takes precedence", { value: [50], defaultValue: [20, 80] }, 1],
  ["single value", { value: [50] }, 1],
  ["implicit default", { min: 10 }, 1],
  ["three values", { value: [10, 50, 90] }, 3],
]) {
  test(`renders slider roles and tab stops for ${name}`, () => {
    const markup = renderToStaticMarkup(React.createElement(Slider, props))
    assert.equal((markup.match(/role="slider"/g) ?? []).length, expected)
    assert.equal((markup.match(/tabindex="0"/g) ?? []).length, expected)
  })
}
