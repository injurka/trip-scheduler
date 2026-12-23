import type { Plugin } from 'vite'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { zipSync } from 'fflate'

const source = resolve(import.meta.dirname, '../../../../tools/skills-installer/source/skills')
const fileName = 'travel-skills.zip'

export function travelSkillsArchive() {
  const files: Record<string, Uint8Array> = {}

  for (const path of readdirSync(source, { recursive: true, encoding: 'utf8' })) {
    const name = path.split(sep).join('/')

    if (/^travel-[a-z-]+\/(?:SKILL\.md|agents\/openai\.yaml|(?:examples|references)\/[\w-]+\.md|scripts\/validate_travel_vault\.sh)$/.test(name))
      files[`skills/${name}`] = readFileSync(resolve(source, path))
  }

  if (!files['skills/travel-trip-creator/SKILL.md'])
    throw new Error('Missing travel-trip-creator skill')

  return zipSync(files, { mtime: new Date(2000, 0, 1) })
}

export function travelSkills(): Plugin {
  return {
    name: 'travel-skills',
    configureServer(server) {
      server.middlewares.use(`/${fileName}`, (_request, response) => {
        response.setHeader('Content-Type', 'application/zip')
        response.end(travelSkillsArchive())
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName, source: travelSkillsArchive() })
    },
  }
}
