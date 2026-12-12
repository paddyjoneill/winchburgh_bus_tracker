import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PMTiles } from 'pmtiles'

const [archivePath, assetsPath, outputPath] = process.argv.slice(2)
if (!archivePath || !assetsPath || !outputPath) {
  throw new Error('Usage: node scripts/export-basemap.mjs <regional.pmtiles> <basemaps-assets-folder> <new-output-folder>')
}

const archive = await readFile(archivePath)
const basemap = new PMTiles({
  getKey: () => archivePath,
  async getBytes(offset, length) {
    const start = archive.byteOffset + offset
    return { data: archive.buffer.slice(start, start + length) }
  },
})
const header = await basemap.getHeader()
if (header.tileType !== 1) throw new Error('Expected a vector MVT basemap archive')

function tileColumn(longitude, zoom) {
  return Math.floor((longitude + 180) / 360 * 2 ** zoom)
}

function tileRow(latitude, zoom) {
  const radians = latitude * Math.PI / 180
  return Math.floor((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * 2 ** zoom)
}

const fonts = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic']
const sprites = ['light.json', 'light.png', 'light@2x.json', 'light@2x.png']
await mkdir(outputPath)
await mkdir(join(outputPath, 'fonts'))
await mkdir(join(outputPath, 'sprites'))

await Promise.all([
  ...fonts.map(font => cp(join(assetsPath, 'fonts', font), join(outputPath, 'fonts', font), { recursive: true })),
  copyFile(join(assetsPath, 'fonts', 'OFL.txt'), join(outputPath, 'fonts', 'OFL.txt')),
  ...sprites.map(sprite => copyFile(join(assetsPath, 'sprites', 'v4', sprite), join(outputPath, 'sprites', sprite))),
])

let count = 0
for (let zoom = Math.max(header.minZoom, 8); zoom <= header.maxZoom; zoom++) {
  const west = tileColumn(header.minLon, zoom)
  const east = tileColumn(header.maxLon, zoom)
  const north = tileRow(header.maxLat, zoom)
  const south = tileRow(header.minLat, zoom)

  for (let x = west; x <= east; x++) {
    const column = join(outputPath, 'tiles', String(zoom), String(x))
    await mkdir(column, { recursive: true })

    for (let y = north; y <= south; y++) {
      const tile = await basemap.getZxy(zoom, x, y)
      await writeFile(join(column, `${y}.mvt`), new Uint8Array(tile?.data ?? 0))
      count++
    }
  }
}

console.log(`Exported ${count} vector tiles to ${outputPath}.`)
