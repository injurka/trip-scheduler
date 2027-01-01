import type { MetroNetwork, MetroShapes } from './metro-matching'
import chengdu from '../../../tools/metro-import/data/chengdu.json'
import guangzhou from '../../../tools/metro-import/data/guangzhou.json'
import jp_fukuoka from '../../../tools/metro-import/data/jp-fukuoka.json'
import jp_hiroshima from '../../../tools/metro-import/data/jp-hiroshima.json'
import jp_kobe from '../../../tools/metro-import/data/jp-kobe.json'
import jp_kyoto from '../../../tools/metro-import/data/jp-kyoto.json'
import jp_nagoya from '../../../tools/metro-import/data/jp-nagoya.json'
import jp_osaka from '../../../tools/metro-import/data/jp-osaka.json'
import jp_saitama from '../../../tools/metro-import/data/jp-saitama.json'
import jp_sapporo from '../../../tools/metro-import/data/jp-sapporo.json'
import jp_sendai from '../../../tools/metro-import/data/jp-sendai.json'
import jp_tokyo from '../../../tools/metro-import/data/jp-tokyo.json'
import jp_yokohama from '../../../tools/metro-import/data/jp-yokohama.json'
import kaohsiung from '../../../tools/metro-import/data/kaohsiung.json'
import kr_busan from '../../../tools/metro-import/data/kr-busan.json'
import kr_daegu from '../../../tools/metro-import/data/kr-daegu.json'
import kr_daejeon from '../../../tools/metro-import/data/kr-daejeon.json'
import kr_gwangju from '../../../tools/metro-import/data/kr-gwangju.json'
import kr_incheon from '../../../tools/metro-import/data/kr-incheon.json'
import kr_seoul from '../../../tools/metro-import/data/kr-seoul.json'
import kuala_lumpur from '../../../tools/metro-import/data/kuala-lumpur.json'
import moscow from '../../../tools/metro-import/data/moscow.json'
import singapore from '../../../tools/metro-import/data/singapore.json'
import taichung from '../../../tools/metro-import/data/taichung.json'
import taipei from '../../../tools/metro-import/data/taipei.json'
import klShapes from '../../../tools/metro-import/shapes/kuala-lumpur.json'
import taipeiShapes from '../../../tools/metro-import/shapes/taipei.json'
import { createMetroMatcher } from './metro-matching'

// A separate, lazily loaded chunk. A GPS review never sends a device location to a map provider.
const networks: MetroNetwork[] = [
  chengdu,
  guangzhou,
  jp_fukuoka,
  jp_hiroshima,
  jp_kobe,
  jp_kyoto,
  jp_nagoya,
  jp_osaka,
  jp_saitama,
  jp_sapporo,
  jp_sendai,
  jp_tokyo,
  jp_yokohama,
  kaohsiung,
  kr_busan,
  kr_daegu,
  kr_daejeon,
  kr_gwangju,
  kr_incheon,
  kr_seoul,
  kuala_lumpur,
  moscow,
  singapore,
  taichung,
  taipei,
]
const shapes: MetroShapes = {
  ...Object.fromEntries(Object.entries(taipeiShapes).map(([id, edges]) => [id, { source: 'osm' as const, edges }])),
  ...Object.fromEntries(Object.entries(klShapes).map(([id, edges]) => [id, { source: 'gtfs' as const, edges }])),
}

export const matchMetroGap = createMetroMatcher(networks, shapes)
