# Каталоги метро

## Тайвань

Снимок проверен 21 октября 2026 года: шесть линий BR/R/G/O/BL/Y,
136 станционных кодов (пересадочные станции имеют отдельные коды линий).
Девять записей направлений: две ветки O, отдельно Xinbeitou и Xiaobitan.
Красная линия включает открытую в 2026 году R01 Guangci/Fengtian Temple.
Airport MRT, Danhai, Ankeng и Sanying — отдельные сети операторов и сюда не входят.

## Источники

- Актуальные коды и английские имена: [официальная интерактивная схема](https://web.metro.taipei/pages/en/roadmap/station), [страница оператора](https://english.metro.taipei/cp.aspx?n=1BE0AF76C79F9A38).
- Координаты пяти основных линий: [открытый GeoJSON справочник](https://github.com/3cmFatHome/taipei-metro-stations/blob/master/taipei.json), основанный на данных Taipei Metro. Список старый; названия/полнота сверены с текущей официальной схемой, R01 добавлена отдельно.
- Координаты Circular: [GIS муниципального бюро метро](https://data.taipei/dataset/detail?id=758e5ae0-e6ee-448b-81f5-316eb68a5ba7), [JSON](https://data.taipei/api/frontstage/tpeod/dataset/resource.download?rid=a63e3278-9d10-4916-9f24-e5a4d78afb31). Преобразованы из EPSG:3826 (TWD97 / TM2 zone 121, GRS80) в WGS84; точность до шести знаков. Это точки станций, не выходов.
- R01: код/название из текущей официальной схемы, [координаты](https://zh.wikipedia.org/zh-hant/廣慈/奉天宮站) 25.03747, 121.58188.
- Цвета BR #C48C31, R #E3002C, G #008659, O #F8B61C, BL #0070BD, Y #FFDB00; маршрут соединяет станции отрезками, геометрию тоннелей не воспроизводит.

Файл `data/taipei.json` — готовый запрос существующего `/metro/import`.
ID стабильны и имеют префикс `tw-taipei-`; повторная загрузка обновляет каталог.

## Загрузка

Из корня репозитория:

```bash
bun tools/metro-import/import.ts
```

## Проверка скрипта

```bash
bun --filter @injurka/metro-import lint
bun --filter @injurka/metro-import typecheck
```

Для записи задайте переменные `METRO_API_URL`, `METRO_EMAIL`, `METRO_PASSWORD`
и выполните `bun tools/metro-import/import.ts --apply`. Пароль/токен скрипт не выводит.
URL — корень API, без `/trpc`.

Скрипт входит, загружает каталог и читает его обратно, проверяя линии и порядок
станций. Старый API примет названия/цвета/порядок, но отбросит координаты;
скрипт явно сообщит об этом.

Для карты разверните новый сервер и клиент. Сервер при старте автоматически
применяет миграции, включая `0011_funny_sunset_bain.sql` с nullable-координатами.
Затем повторите импорт той же командой: старые города совместимы, но карта
доступна только для линий с координатами всех станций. В блоке активности
выберите «По городу» → «Тайбэй» → «Просмотр на карте».

Автоматического обновления расписаний, расчёта тарифов, оптимального поиска
пересадок или проверки оперативных закрытий здесь нет. Направление определяется
по конечной выбранной ветки; фактический поезд может выполнять укороченный рейс.

## Москва

Снимок проверен 30 октября 2026 года: 17 маршрутных записей метро (ветви 8 и 8A
разнесены; в каталог входит МЦК, №14) и отдельно действующий монорельс, №13.
Всего 315 станционных кодов с координатами: 309 в 17 записях метро/МЦК и 6 на
монорельсе. Пересадки имеют отдельный код в каждой линии, поэтому число кодов
не равно числу уникальных станционных комплексов. МЦД сюда не включены.
Названия линий и станций в каталоге указаны по-русски.

| Код | Линия / направление           | Станционных кодов |
| --- | ----------------------------- | ----------------: |
| 1   | Сокольническая                |                27 |
| 2   | Замоскворецкая                |                24 |
| 3   | Арбатско-Покровская           |                22 |
| 4   | Филёвская                     |                13 |
| 5   | Кольцевая                     |                12 |
| 6   | Калужско-Рижская              |                24 |
| 7   | Таганско-Краснопресненская    |                23 |
| 8   | Калининская                   |                 8 |
| 8A  | Солнцевская                   |                14 |
| 9   | Серпуховско-Тимирязевская     |                25 |
| 10  | Люблинско-Дмитровская         |                26 |
| 11  | Большая кольцевая             |                29 |
| 12  | Бутовская                     |                 7 |
| 13  | Московский монорельс          |                 6 |
| 14  | Московское центральное кольцо |                31 |
| 15  | Некрасовская                  |                 8 |
| 16  | Троицкая                      |                11 |
| 17  | Рублёво-Архангельская         |                 5 |

Кольцевые линии 5, 11 и 14 отмечены `isCircular: true`. Линия 17 содержит
действующий участок до «Бульвара Генерала Карбышева»; пять станций продления,
запланированного на IV квартал 2027 года, не добавлены.

### Источники

- Состав сети и действующий участок линии 17 сверены по [схеме метро на 5 сентября 2026 года](https://news.metro.ru/sc_lat.html) и [сообщению мэра Москвы об открытии линии](https://www.mos.ru/mayor/themes/15792050/). Графитовый цвет линии 17 указан в [сообщении города о схеме](https://www.mos.ru/news/item/175543073/). Активный статус монорельса подтверждает [официальная транспортная справка](https://transport.mos.ru/en/faq).
- Порядок, названия и координаты станций: [список станций Московского метро](https://en.wikipedia.org/wiki/List_of_Moscow_Metro_stations), контент под [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Для строк без координат и монорельса использован [открытый набор metro-ru](https://github.com/ARyaskov/metro-ru/blob/main/src/data/moscow.json), основанный на данных data.mos.ru под [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); цвета линий также сверены с ним. Цвета БКЛ, Троицкой и Рублёво-Архангельской линий — по [таблице цветов схемы](https://en.wikipedia.org/wiki/Module:Adjacent_stations/Moscow_Metro).
- Для [«Дубровки» на МЦК](<https://en.wikipedia.org/wiki/Dubrovka_(Moscow_Central_Circle)>) координаты уточнены по статье станции, чтобы отличать её от [«Угрешской»](https://en.wikipedia.org/wiki/Ugreshskaya).
- Координаты трёх новых станций линии 17: [Звенигородская](https://www.openstreetmap.org/node/14157457955), [Народное Ополчение](https://www.openstreetmap.org/node/14157457962), [Бульвар Генерала Карбышева](https://www.openstreetmap.org/node/14157457959). © OpenStreetMap contributors, лицензия [ODbL](https://www.openstreetmap.org/copyright).

Файл `data/moscow.json` готов для существующего `/metro/import`; стабильные
идентификаторы имеют префикс `ru-moscow-`.

### Загрузка

```bash
bun tools/metro-import/import.ts --city moscow
```

Для записи на сервер добавьте `--apply` и задайте переменные окружения из
инструкции выше.

## Гуанчжоу

Каталог `data/guangzhou.json` обновляет существующую сеть Гуанчжоу в API по
стабильному ID; второй город не создаётся. Снимок OpenMetro собран 24 сентября
2026 года: 17 нумерованных линий (1–14, 18, 21, 22), Гуанфо и APM. Линии 3, 12
и 14 разделены на маршрутные записи, чтобы сохранить ответвления и два пока не
соединённых участка линии 12. Пересадки используют общий ID станции: в каталоге
317 физических станций и 400 остановок в 22 маршрутных записях. Линия 11
отмечена как кольцевая.

Станции подписаны одним английским/латинским именем из источника без
дублирующей кириллической версии. Маршрут линии 3 проходит от Gaozeng к
Airport North (T2): Airport South (T1) временно не обслуживается и в
операционной последовательности отсутствует. Участки линии 12 показаны
отдельно, пока центральная часть не открыта. Линии Фошаня F2/F3, трамваи и
междугородние линии в каталог не входят; Гуанфо включена, как и в прежней сети.

Исходные координаты OpenMetro заданы в GCJ-02; перед импортом они преобразованы
в WGS84 для географической карты. Точки станций соединяются прямыми отрезками,
поэтому карта показывает расположение и порядок станций, не геометрию тоннелей.

### Источники

- Состав линий, порядок станций, имена и координаты: [OpenMetro — Guangzhou](https://github.com/Naptie/openmetro/tree/main/data/cn-guangzhou), снимок `generated_at: 2026-09-24`. Проект описывает официальные данные Guangzhou Metro и геокодирование через AMap с резервными OSM/Photon точками в [методике проекта](https://github.com/Naptie/openmetro#coordinates-names--enrichment).
- Временное прекращение остановки Airport South с 7 мая 2026 года и проезд без остановки подтверждены [сообщением Guangzhou Metro](https://news.dayoo.com/guangzhou/202605/03/139995_54955522.htm).

### Загрузка

```bash
bun tools/metro-import/import.ts --city guangzhou
```

Для записи на сервер добавьте `--apply` и задайте переменные окружения из
инструкции выше.

## Чэнду

Каталог `data/chengdu.json` содержит 364 станционных комплекса с координатами WGS84
на 16 линиях метро и пригородной линии S3. Ветка линии 1 до Wugensong хранится
отдельным направлением, а линия 7 замкнута. Пересадки используют общий ID
станции. Названия даны на английском и китайском. Трамвай Rong 2 и
строящиеся участки в этот каталог не входят.

- Данные [Zouzou, v2026-12-13](https://zouzou.app/en/data) основаны на
  [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
  с отдельными названиями из Wikidata (CC0). Адаптированный
  [каталог Чэнду](data/chengdu.json) распространяется по [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Состав сети сверён с [отчётом Chengdu Rail Transit](https://static.sse.com.cn/disclosure/bond/announcement/company/c/new/2026-12-14/246572_20261214_W526.pdf#page=57).
  Порядок [линии 1](https://www.metroman.cn/en/cities/chengdu/lines/line-1)
  и [линии 18](https://www.metroman.cn/en/cities/chengdu/lines/line-18)
  проверен 16 декабря 2026 года. Gaoshengqiao восстановлена в сквозном маршруте
  [линии 10](https://www.metroman.cn/en/cities/chengdu/lines/line-10) из обратного
  направления исходных данных.

```bash
bun tools/metro-import/import.ts --city chengdu
```

Для записи на сервер добавьте `--apply`. Префикс ID `cn-chengdu`.

## Сингапур

Каталог `data/singapore.json` отражает сеть на 30 декабря 2026 года.
В него входят шесть линий MRT, аэропортовая ветка CG и три сети LRT. Всего
187 станционных комплексов в 14 маршрутных записях. У пересадочных станций
общий ID и пассажирские коды обслуживающих линий. Названия указаны по-английски.

Circle Line замкнута через HarbourFront, Keppel, Cantonment и Prince Edward Road
к Marina Bay. Участок Dhoby Ghaut — Promenade выделен отдельно. У Bukit Panjang
LRT отдельно представлены участок до Bukit Panjang и кольцо. У Sengkang и
Punggol LRT по два кольца. С 26 декабря 2026 года линии DT и TE заканчиваются на общей станции
Sungei Bedok (DT37 / TE31) через Xilin (DT36) и Bedok South (TE30) соответственно.

### Источники

- Станции, порядок, цвета и коды: [схема LTA SM-26-01-EN](https://www.lta.gov.sg/content/dam/ltagov/getting_around/public_transport/rail_network/pdf/SM_EN_%28Ver210726%29_CCL6.pdf), [сообщение LTA о замыкании Circle Line](https://www.lta.gov.sg/content/ltagov/en/who_we_are/statistics_and_publications/Connect/circle-line-completed.html) и [дата открытия продлений TE и DT](https://www.lta.gov.sg/content/ltagov/en/newsroom/2026/11/news-releases/tel5-dtl3e-passenger-service-26-dec-2026.html).
- Для Xilin, Bedok South и Sungei Bedok взяты центроиды станционных полигонов (WGS84) из [Master Plan 2025 Rail Station Layer, Urban Redevelopment Authority](https://data.gov.sg/datasets/d_2c06c9fe8ae724b5d33efa1f203e2c38/view), OBJECTID 110, 215 и 44 соответственно. [Singapore Open Data Licence](https://data.gov.sg/open-data-licence).
- Остальные координаты: [Train Station, LTA DataMall](https://datamall.lta.gov.sg/content/datamall/en/static-data.html), снимок `TrainStation_Sep2026`, получен 14 декабря 2026 года по [Singapore Open Data Licence 1.0](https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html). Использован центр крупнейшего полигона станционного комплекса, преобразованный из SVY21 (EPSG:3414) в WGS84.

### Загрузка

```bash
bun tools/metro-import/import.ts --city singapore
```

Для записи на сервер добавьте `--apply` и задайте переменные окружения из
инструкции выше. Префикс ID `sg-singapore`.

## Куала-Лумпур

Каталог `data/kuala-lumpur.json` содержит 158 станций на семи действующих
линиях Rapid Rail по состоянию на 14 декабря 2026 года. Включены Ampang (3),
Sri Petaling (4), Kelana Jaya (5), KL Monorail (8), Kajang (9), Shah Alam (11)
и Putrajaya (12). На Shah Alam 20 открытых станций. В каталог входят LRT, MRT
и монорельс. KTM Komuter, аэропортовые экспрессы и BRT обслуживаются отдельно.

Общие станции используют один ID и содержат коды всех обслуживающих линий.
Физически отдельные станции с переходами сохраняют собственные координаты
и ID. Например, у MRT и монорельса Bukit Bintang раздельные точки. Импортёр
Obsidian распознаёт номера линий и буквенные коды, например `9` и `KG`.

### Источники

- Координаты, последовательности остановок, коды и цвета взяты из [GTFS Prasarana Rapid Rail KL](https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl), полученного 14 декабря 2026 года через [Malaysia's Official Open API](https://developer.data.gov.my/realtime-api/gtfs-static) по лицензии [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Станционные названия приведены к пассажирскому написанию, координаты сохранены в WGS84.
- Номера линий и пересадки сверены по [схеме Klang Valley за июль 2026 года](https://www.kliaekspres.com/media/uznlush5/erl_kv-integrated-transit-map_updated-0726.pdf). Для линии 11 выбран голубой цвет по [схеме Rapid KL](https://sunwayuniversity.edu.my/sites/default/files/Orientation/PGT%20SBS%20Orientation%20Schedule%20Sep-26.pdf#page=8) и проверен действующий участок [Bandar Utama — Johan Setia](https://www.prasarana.com.my/mobiliti/d-y-m-m-sultan-selangor-berkenan-mencemar-duli-menaiki-lrt3-laluan-shah-alam/).

### Загрузка

```bash
bun tools/metro-import/import.ts --city kuala-lumpur
```

Для записи на сервер добавьте `--apply` и задайте переменные окружения из
инструкции выше. Префикс ID `my-kuala-lumpur`.

## Южная Корея

На 28 декабря 2026 года в шести каталогах 955 станций и 47 маршрутных записей.
Станции внутри одной сети имеют общий ID на всех пересекающихся линиях.
Например, по кодам `119` и `219` импортёр находит Seomyeon в Пусане.

| Город   | Файл              | Линии и направления | Станции |
| ------- | ----------------- | ------------------: | ------: |
| Сеул    | `kr-seoul.json`   |                  32 |     604 |
| Инчхон  | `kr-incheon.json` |                   3 |      65 |
| Пусан   | `kr-busan.json`   |                   6 |     147 |
| Тэгу    | `kr-daegu.json`   |                   4 |      97 |
| Тэджон  | `kr-daejeon.json` |                   1 |      22 |
| Кванджу | `kr-gwangju.json` |                   1 |      20 |

В Сеул входят линии 1–9, AREX, пригородные линии, лёгкое метро Кимпхо, Йонина
и Ыйджонбу. Участки GTX-A до Seoul Station и от Suseo разделены. На линии 2
кольцо отделено от двух веток. На линии 6 односторонняя петля Eungam выделена
в отдельную запись. В Инчхоне доступны местные линии 1 и 2 и аэропортовый
маглев. Сквозные линии Сеула в Инчхон выбираются в каталоге Сеула.
Для пересадки между двумя каталогами нужны отдельные блоки `transport`.

Пусан включает линии 1–4, Busan–Gimhae Light Rail (`BGL`) до Кимхэ и Donghae
(`DH`) до Ульсана. Тэгу включает линии 1–3 и Daegyeong (`DG`) от Куми до Кёнсана.
На дату снимка продления [в Янсане](https://www.yangsan.go.kr/portal/saeol/news/view.do?mid=0105010000&newsEpctNo=28844)
и [до Bukulsan](https://www.news1.kr/local/ulsan/6400504) ещё не открыты.

### Источники

- Названия на корейском и английском, координаты и пересадки взяты из
  [национального реестра станций](https://www.data.go.kr/data/15013205/standard.do),
  [Korea National Railway, файл за 30 июня 2026 года](https://data.kric.go.kr/rips/M_01_01/detail.do?id=32).
  На портале указан свободный режим использования. Для общих станций взят
  центр по координатам платформ. Для [Dongnae на Donghae](https://en.wikipedia.org/wiki/Dongnae_station_%28Korail%29)
  исправлена привязка к одноимённой станции линий 1 и 4.
- Пассажирские коды, порядок и цвета сверены по [схеме Сеула](https://english.seoul.go.kr/wp-content/uploads/2025/09/route-map.pdf),
  [схеме Пусана](https://www2.humetro.busan.kr/homepage/cyberstation/mapeng.do),
  [Korea Subway Guide](https://subway.bebop81.com/en/lines/),
  [Donghae](https://k-raildex.com/services/svc-busan-donghae/),
  [Daegyeong](https://k-raildex.com/lines/line-daegyeong/) и
  [аэропорту Инчхона](https://www.airport.kr/ap_en/1513/subview.do).
- Дополнения к реестру включают [платформу депо Ыйджонбу](https://www.ulrt.co.kr/doc/contents/information/stations.php)
  и [два действующих участка GTX-A](https://mediahub.seoul.go.kr/archives/2020438).
  Дополнительные точки для карты взяты со страниц
  [депо](https://ko.wikipedia.org/wiki/의정부_경전철_차량기지_임시승강장),
  [Unjeongjungang](https://ko.wikipedia.org/wiki/운정중앙역),
  [KINTEX](https://annyeongkpop.com/culture/seoul-airport-and-regional-rail/station-9001/)
  и [Dongtan](https://en.wikipedia.org/wiki/Dongtan_station).

### Проверка и загрузка

```bash
bun tools/metro-import/import.ts --city kr-busan
bun tools/metro-import/import.ts --korea
bun tools/metro-import/import.ts --korea --apply
```

Для записи задайте `METRO_API_URL`, `METRO_EMAIL`, `METRO_PASSWORD`.
Сопоставление блоков поездки с загруженными каталогами можно проверить
командой `bun run import:obsidian --check-metro -d "<папка поездки>"`.

## Япония

Каталоги проверены 25 декабря 2026 года. В 11 городах 52 маршрутные записи
и 720 станционных записей. Состав сети взят из обзора публичных и частных
систем Ассоциации метро Японии. К ним добавлены Yurikamome в Токио, New Tram
и сквозной участок Kita-Osaka Kyuko в Осаке.
[Ассоциация метро Японии](https://www.jametro.or.jp/worldplaza/en/japan/).

| Город    | Файл                | Линии и направления | Станции |
| -------- | ------------------- | ------------------: | ------: |
| Саппоро  | `jp-sapporo.json`   |                   3 |      46 |
| Сэндай   | `jp-sendai.json`    |                   2 |      29 |
| Токио    | `jp-tokyo.json`     |                  20 |     275 |
| Сайтама  | `jp-saitama.json`   |                   1 |       8 |
| Иокогама | `jp-yokohama.json`  |                   3 |      45 |
| Нагоя    | `jp-nagoya.json`    |                   6 |      87 |
| Киото    | `jp-kyoto.json`     |                   2 |      31 |
| Осака    | `jp-osaka.json`     |                   9 |     115 |
| Кобе     | `jp-kobe.json`      |                   2 |      26 |
| Хиросима | `jp-hiroshima.json` |                   1 |      22 |
| Фукуока  | `jp-fukuoka.json`   |                   3 |      36 |

Маршруты содержат все остановки в пассажирском порядке. Названия даны
латиницей и по-японски. Станционные комплексы внутри города используют общий
ID и пассажирские коды обслуживающих линий. Asakusa у Tsukuba Express и Imazato
у Imazatosuji хранятся отдельно от одноимённых станций в других частях
района. На карте линии соединяют центры станций. Раздельные станции с
пешеходной пересадкой выбираются вручную.

- В Токио добавлены девять линий Tokyo Metro, четыре линии Toei и Rinkai,
  Hokuso, Toyo Rapid, Tsukuba Express и Yurikamome. Ветка Honancho (`Mb`)
  продолжается по Marunouchi до Ikebukuro. У Oedo общий участок E01–E38
  и замыкающий отрезок E28–E01 записаны отдельно, чтобы сохранить порядок
  станций при повторном проходе через Tochomae.
  [Tokyo Metro](https://www.tokyometro.jp/en/route_station/index.html),
  [коды Mb](https://www.tokyometro.jp/news/images_h/metroNews20161104_1.pdf),
  [Toei](https://www.kotsu.metro.tokyo.jp/toei-guide/guide2026.pdf#page=5),
  [Rinkai](https://www.twr.co.jp/Default.aspx?TabId=237),
  [Hokuso](https://www.hokuso-railway.co.jp/en/railway/route_map.html),
  [Toyo Rapid](https://www.toyokosoku.co.jp/en),
  [Tsukuba Express](https://www.mir.co.jp/en/howto/route_map/index.html),
  [Yurikamome](https://www.yurikamome.co.jp/en/).
- Сайтама включает всю Saitama Stadium Line, а Иокогама включает Blue, Green и
  Minatomirai. Akabane-iwabuchi служит границей между Saitama Stadium и Namboku.
  [Сайтама](https://www.s-rail.co.jp/english/),
  [муниципальное метро Иокогамы](https://www.city.yokohama.lg.jp/lang/residents/en/bus-subway/default20200310.html),
  [Minatomirai](https://www.mm21railway.co.jp/global/english/info/route_map.html).
- В Нагое Meijo замкнута через M28–M01, а Meiko начинается в общем комплексе
  Kanayama. В Осаке Chuo начинается в Yumeshima (C09), Midosuji включает
  остановки M06–M10 Kita-Osaka Kyuko. В Кобе маршрут S включает Hokushin и
  Seishin-Yamate от Tanigami до Seishin-chuo.
  [Нагоя](https://map.kotsu.city.nagoya.jp/rp/subway/),
  [Osaka Metro](https://subway.osakametro.co.jp/en/station_guide/index.php),
  [Kita-Osaka Kyuko](https://www.kita-kyu.co.jp/wp/wp-content/uploads/2024/10/226.pdf#page=2),
  [Кобе](https://kotsu.city.kobe.lg.jp/subway/timetable/).
- Остальные сети сверены по схемам операторов. У Astram Line в Хиросиме
  станции подписаны именами, поскольку оператор использует их на пассажирской
  схеме. В Фукуоке Nanakuma включает Kushida Shrine и продлена до Hakata.
  [Саппоро](https://www.city.sapporo.jp/st/s107/77432.html),
  [Сэндай](https://www.kotsu.city.sendai.jp/images/sbway/route_map.pdf),
  [Киото](https://www2.city.kyoto.lg.jp/kotsu/webguide/en/tika/tika_route_info.html),
  [Хиросима](https://www.astramline.co.jp/qa/),
  [Фукуока](https://subway.city.fukuoka.lg.jp/eng/route/).

Координаты взяты из набора Минтранса Японии «国土数値情報（鉄道データ）», N02-25
на 31 декабря 2025 года. Для карты используются центры станционных сегментов JGD2011.
Для общих комплексов взято среднее по центрам платформ. Номера станций,
латинские подписи и цвета дополнительно сверены по StationAPI.
[Данные MLIT](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
[StationAPI](https://github.com/TrainLCD/StationAPI/tree/fe830720440ea986545c5273c54f1abd46bb5187/data),
[палитра Tokyo Metro](https://www.colordic.org/m).

<details>
<summary>Лицензия StationAPI</summary>

```text
MIT License

Copyright (c) 2019 TinyKitten

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

Проверка всех японских каталогов и загрузка одного города или всей группы
из корня репозитория.

```bash
bun tools/metro-import/import.ts --japan
bun tools/metro-import/import.ts --city jp-tokyo --apply
bun tools/metro-import/import.ts --japan --apply
```

Для записи используются `METRO_API_URL`, `METRO_EMAIL` и `METRO_PASSWORD`.
`--japan --apply` записывает и проверяет города по одному в порядке таблицы.
Повторная загрузка обновляет записи по тем же ID.

## Гаосюн и Тайчжун

Проверено 21 октября 2026 года:

| Каталог                   | Линии                                            | Станционные коды  |
| ------------------------- | ------------------------------------------------ | ----------------- |
| `kaohsiung.json` — Гаосюн | R Red Line, O Orange Line, C Circular Light Rail | 25 + 14 + 38 = 77 |
| `taichung.json` — Тайчжун | G Green Line                                     | 18                |

Пересадочная Formosa Boulevard имеет два кода R10/O5. В Гаосюн включена
действующая станция RK1 Gangshan; строящиеся продления не включены. O1 имеет
актуальное имя Hamasen и прежний вариант Sizihwan для совместимости заметок.
Нумерация оранжевой линии пропускает O3: O1 → O5 означает 3, а не 4 остановки.

В Тайчжуне основные коды — пассажирские `103a`, `103`–`119`, сверенные с
официальной схемой. В названия добавлены также коды исходного CSV (`G0`, `G3`,
`G8a` и др.). Исходный CSV дважды использует G17, для Wuri и HSR Taichung. Этот
неоднозначный псевдоним исключён из каталога; используйте пассажирские 118 и 119.

### Источники новых каталогов

- Гаосюн, состав сети/порядок/английские имена: [официальный список KRTC](https://www.krtc.com.tw/eng/Guide/timetable).
- Гаосюн R/O, китайские имена и координаты, включая RK1: [национальный GIS станций метро](https://data.gov.tw/en/datasets/73233), файл `MARK_捷運車站_1150409`, апрель 2026. Выбраны именно станционные точки с кодами, не выходы. EPSG:3826/TWD97[2020] TM2 zone 121 преобразован в широту/долготу WGS84 (GRS80). Лицензия Government Open Data License 1.0.
- Гаосюн C: английские имена и порядок KRTC; координаты и китайские имена — [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), база по [ODbL](https://opendatacommons.org/licenses/odbl/). Снимок 2026-10-21: узлы `railway=station` с кодами C1–C37 и C21A в bbox `120.2,22.5,120.4,22.75`. Все 38 кодов однозначны. Муниципальные [данные координат LRT](https://data.gov.tw/dataset/102183) были недоступны при подготовке; координаты не интерполированы.
- Тайчжун: [официальная пассажирская схема](https://www.tmrt.com.tw/eng/metro-life/map) и [открытые станционные данные TMRT](https://data.gov.tw/dataset/144164), [CSV](https://newdatacenter.taichung.gov.tw/api/v1/no-auth/resource.download?rid=f9511cc5-4799-4df9-98b7-0b0f89fc2be9), обновление записей 2025-11-11, лицензия Government Open Data License 1.0.

### Загрузка выбранного города

```bash
bun tools/metro-import/import.ts --city kaohsiung
bun tools/metro-import/import.ts --city taichung
bun tools/metro-import/import.ts --city moscow
bun tools/metro-import/import.ts --city guangzhou
bun tools/metro-import/import.ts --city chengdu
bun tools/metro-import/import.ts --city singapore
bun tools/metro-import/import.ts --city kuala-lumpur
# Все каталоги:
bun tools/metro-import/import.ts --all
```

Добавьте `--apply` и переменные окружения из инструкции выше для записи на сервер.
Без `--city` сохранено прежнее поведение: выбирается Тайбэй.
Скрипт проверяет порядок/цвета линий и сообщает, сколько координат сервер
действительно сохранил, а также сохранился ли признак кольцевой линии.

Для C добавлено поле `isCircular` и миграция `0012_sticky_professor_monster.sql`.
Новый клиент замыкает линию на карте и выбирает кратчайшую дугу между станциями;
importer считает остановки так же. После обновления сервера требуется повторить
импорт каталога, чтобы записать `isCircular: true`. Это не расписание. Если в исходном блоке уже задано направление движения
по кольцу, importer сохраняет ручной ввод, чтобы не заменить выбранную дугу кратчайшей.

Importer распознаёт Гаосюн/Kaohsiung/高雄 и Тайчжун/Taichung/台中/臺中,
поддерживает числовые пассажирские коды. При конфликте названия и кода
(например, `Daqing (110)` вместо 115 или `Nantun (110)` вместо 113) блок
остаётся ручным: importer не подменяет пункт назначения на Taichung City Hall.

## Путь метро в трекере

Трекер ищет подходящие станции в локальных каталогах `data`. Для остальных городов без детальной геометрии он соединяет станции по порядку на линии. Такой путь на карте помечается «По станциям». Сырые GPS-точки хранятся отдельно от подтверждённого расчётного пути.

Для двух городов подготовлены линии с изгибами. Снимок от 1 января 2027 года включает следующие данные.

- Тайбэй, `shapes/taipei.json` — 141 перегон из 9 направлений. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Производная база данных о геометрии Тайбэя распространяется по [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Пути из отношений маршрутов собраны по общим узлам и разделены в проекциях станций.
- Куала-Лумпур, `shapes/kuala-lumpur.json` — 173 перегона из 7 направлений. [Prasarana Malaysia, GTFS Static, data.gov.my](https://developer.data.gov.my/realtime-api/gtfs-static), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Выбраны формы линий из `shapes.txt`, проверен порядок станций, координаты разделены на перегоны и округлены до шести знаков.

### Обновление геометрии

Скрипт берёт только публичные схемы. Данные путешествий для его работы не нужны. Для воспроизводимой сборки из корня репозитория подготовьте каталог с файлами отношений и распакованным `shapes.txt`.

```bash
directory="$(mktemp -d)"
for id in 447449 5633242 2665129 4250357 4250381 4250355 4250354 9437776 3322093
do
  curl --fail --location --user-agent 'trip-scheduler/metro-import' \
    "https://api.openstreetmap.org/api/0.6/relation/$id/full.json" \
    --output "$directory/$id.json"
done
curl --fail --location 'https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl' \
  --output "$directory/rapid-kl.zip"
unzip -p "$directory/rapid-kl.zip" shapes.txt > "$directory/shapes.txt"
bun tools/metro-import/build-track-shapes.ts "$directory"
bun run --cwd packages/track-processing test
```

При обновлении проверьте число перегонов по каждой линии. Неоднозначное соединение путей OSM останавливает импорт. Если станция отстоит от пути более чем на 200 м или нарушен порядок, скрипт пропускает перегон с предупреждением. При просмотре такого маршрута приложение указывает источник «По станциям».

Новая версия каталога используется для новых предложений. Уже подтверждённые варианты содержат сохранённую геометрию. Синхронизация дополнительных GPS-точек внутри паузы отключает утратившую актуальность оценку.
