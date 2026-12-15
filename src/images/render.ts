import { readdirSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { logger } from '#root/logger.js'
// SVG to PNG, with the bot's own fonts so an image looks the same on every machine
import { Resvg } from '@resvg/resvg-js'

const FONTS = path.resolve(process.cwd(), 'assets/fonts')
const fontFiles = readdirSync(FONTS).filter(file => file.endsWith('.ttf')).map(file => path.join(FONTS, file))

export function png(svg: string) {
  return new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Hanken Grotesk' } }).render().asPng()
}

// A message still goes out when its picture cannot be drawn
export async function tryImage(draw: () => string | Promise<string>) {
  try {
    return png(await draw())
  }
  catch (error) {
    logger.warn({ msg: 'Could not draw an image', err: error })
    return null
  }
}
