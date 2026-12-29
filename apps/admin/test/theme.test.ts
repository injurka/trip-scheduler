import { expect, test } from 'bun:test'
import { themePresets } from '../../client/src/components/02.shared/theme-manager/constants/color-presets'
import { palettes, themeNames } from '../src/01.shared/theme'

for (const mode of ['light', 'dark'] as const) {
  test(`${themeNames[mode]} matches the client palette and swatch order`, () => {
    const preset = themePresets.find(item => item.name === themeNames[mode])!
    const colors = Object.entries(preset.palette).map(([name, value]) => [
      name,
      name === 'bg-header-color' ? `rgb(${value})` : value,
    ])
    expect(Object.entries(palettes[mode])).toEqual(colors)
  })
}
