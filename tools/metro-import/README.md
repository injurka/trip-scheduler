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

Каталог `data/singapore.json` отражает действующую сеть на 14 декабря 2026 года.
В него входят шесть линий MRT, аэропортовая ветка CG и три сети LRT. Всего
184 станционных комплекса в 14 маршрутных записях. У пересадочных станций
общий ID и пассажирские коды обслуживающих линий. Названия указаны по-английски.

Circle Line замкнута через HarbourFront, Keppel, Cantonment и Prince Edward Road
к Marina Bay. Участок Dhoby Ghaut — Promenade выделен отдельно. У Bukit Panjang
LRT отдельно представлены участок до Bukit Panjang и кольцо. У Sengkang и
Punggol LRT по два кольца. Xilin, Bedok South и Sungei Bedok откроются 26 декабря.

### Источники

- Станции, порядок, цвета и коды: [схема LTA SM-26-01-EN](https://www.lta.gov.sg/content/dam/ltagov/getting_around/public_transport/rail_network/pdf/SM_EN_%28Ver210726%29_CCL6.pdf), [сообщение LTA о замыкании Circle Line](https://www.lta.gov.sg/content/ltagov/en/who_we_are/statistics_and_publications/Connect/circle-line-completed.html) и [дата открытия продлений TE и DT](https://www.lta.gov.sg/content/ltagov/en/newsroom/2026/11/news-releases/tel5-dtl3e-passenger-service-26-dec-2026.html).
- Координаты: [Train Station, LTA DataMall](https://datamall.lta.gov.sg/content/datamall/en/static-data.html), снимок `TrainStation_Sep2026`, получен 14 декабря 2026 года по [Singapore Open Data Licence 1.0](https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html). Использован центр крупнейшего полигона станционного комплекса, преобразованный из SVY21 (EPSG:3414) в WGS84.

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
