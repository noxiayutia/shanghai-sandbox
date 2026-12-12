# 上海外滩 3D 建模参考图索引（INDEX）

本参考图库为 **上海外滩 3D 建模** 整理，遵循 **“总布局图 + 每栋建筑/地标模块 3 张核心图”** 的组织原则。当前已完成第一阶段 **浦西万国建筑博览群（24 栋）+ 亲水平台沿江节点（6 组）**，并已预留第二阶段 **浦东陆家嘴天际线** 扩展目录。

## 目录结构概览

- `00_master_layout/` — 外滩全局总布局参考图（高空俯瞰 + 全段立面展开全景 + 建筑分布图例，共 3 张）
- `01_puxi_bund_buildings/` — 浦西万国建筑群 24 栋核心历史建筑（按南→北门牌号排序，每栋严格 3 张：`01_front_facade.jpg`、`02_perspective_3quarter.jpg`、`03_detail_or_alt_view.jpg`）
- `02_waterfront_promenade/` — 浦西亲水平台与沿江标志构筑物 6 组（按南→北排序，每组严格 3 张：`01_overview.jpg`、`02_perspective.jpg`、`03_detail.jpg`）
- `03_pudong_lujiazui_skyline/` — 第二阶段陆家嘴天际线预留目录（含 5 个地标子目录及 `README.md`）
- `manifest.json` — 全量图片元数据清单（分辨率、原始文件名、作者、开放许可与来源页）

## 3D 建模使用建议

1. **先定体块与相对尺度**：结合 `00_master_layout/` 的俯瞰图与全段全景图，在场景中先搭建中山东一路弧形岸线、防汛墙高差与 24 栋白模体块（推荐对照 `03_bund_building_legend.jpg` 校准每栋楼的相对高度比与间距）。
2. **单体建筑三图分工**：`01_front_facade.jpg` 用于正交对齐门窗开间比例与层数；`02_perspective_3quarter.jpg` 用于把控转角体块退台、山墙/屋顶透视与相邻建筑衔接；`03_detail_or_alt_view.jpg` 用于补充穹顶、钟楼、入口柱式浮雕及夜间灯光贴图参考。
3. **亲水平台与滨江过渡**：使用 `02_waterfront_promenade/` 的信号台、金融牛、观景大道防汛墙花坛、陈毅广场、人民英雄纪念塔与外白渡桥完善江岸前景细节。

---

## 一、总布局参考图（`00_master_layout/`）

| 文件名 | 分辨率 | 用途说明 | 来源页 |
| --- | --- | --- | --- |
| [01_bund_master_layout_aerial.jpg](00_master_layout/01_bund_master_layout_aerial.jpg) | 3840x2560 | 东方明珠高空俯瞰外滩大拐弯全段、建筑群纵深、道路与亲水平台关系 | [Wikimedia](https://commons.wikimedia.org/wiki/File%3A2010_Shanghai_Bund%2C_Viewed_from_Oriental_Pearl_Tower_07.jpg) |
| [02_bund_master_layout_panorama.jpg](00_master_layout/02_bund_master_layout_panorama.jpg) | 3840x733 | 浦东望向浦西的万国建筑群全段立面展开全景（校准天际线高差与序列） | [Wikimedia](https://commons.wikimedia.org/wiki/File%3A003shanghai_waitan_edit.jpg) |
| [03_bund_building_legend.jpg](00_master_layout/03_bund_building_legend.jpg) | 2044x712 | 外滩核心建筑名称分布图例（快速对照中山东一路楼宇位置） | [Wikimedia](https://commons.wikimedia.org/wiki/File%3AShanghai-Bund-Legend.jpg) |

---

## 二、浦西万国建筑群（`01_puxi_bund_buildings/`，南→北共 24 栋）

| # | 门牌号 | 建筑名称（中文 / 英文） | 建筑风格与年代 | 01 正立面 | 02 斜角透视 | 03 细部/补充 |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 中山东一路1号 | **亚细亚大楼**<br>Asia Building | 新古典主义与巴洛克折衷主义（1916年） | [01](01_puxi_bund_buildings/01_亚细亚大楼_Asia_Building/01_front_facade.jpg) (3840x2560) | [02](01_puxi_bund_buildings/01_亚细亚大楼_Asia_Building/02_perspective_3quarter.jpg) (3000x2003) | [03](01_puxi_bund_buildings/01_亚细亚大楼_Asia_Building/03_detail_or_alt_view.jpg) (3840x2560) |
| 02 | 中山东一路2号 | **上海总会大楼（外滩华尔道夫）**<br>Shanghai Club | 英式新古典主义（1911年） | [01](01_puxi_bund_buildings/02_上海总会大楼_Shanghai_Club/01_front_facade.jpg) (3840x2444) | [02](01_puxi_bund_buildings/02_上海总会大楼_Shanghai_Club/02_perspective_3quarter.jpg) (2048x1536) | [03](01_puxi_bund_buildings/02_上海总会大楼_Shanghai_Club/03_detail_or_alt_view.jpg) (3840x2560) |
| 03 | 中山东一路3号 | **有利大楼（外滩三号）**<br>Union Building | 文艺复兴与早期现代折衷主义（1916年） | [01](01_puxi_bund_buildings/03_有利大楼_Union_Building/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/03_有利大楼_Union_Building/02_perspective_3quarter.jpg) (3840x2880) | [03](01_puxi_bund_buildings/03_有利大楼_Union_Building/03_detail_or_alt_view.jpg) (3456x5184) |
| 04 | 中山东一路5号 | **日清大楼**<br>Nissin Building | 日本近代西洋风格与古典主义结合（1925年） | [01](01_puxi_bund_buildings/05_日清大楼_Nissin_Building/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/05_日清大楼_Nissin_Building/02_perspective_3quarter.jpg) (2304x3072) | [03](01_puxi_bund_buildings/05_日清大楼_Nissin_Building/03_detail_or_alt_view.jpg) (2336x3504) |
| 05 | 中山东一路6号 | **中国通商银行大楼**<br>Commercial Bank of China Building | 哥特复兴式（1897年/1906年改建） | [01](01_puxi_bund_buildings/06_中国通商银行大楼_Commercial_Bank/01_front_facade.jpg) (3840x2560) | [02](01_puxi_bund_buildings/06_中国通商银行大楼_Commercial_Bank/02_perspective_3quarter.jpg) (3840x2552) | [03](01_puxi_bund_buildings/06_中国通商银行大楼_Commercial_Bank/03_detail_or_alt_view.jpg) (3840x2560) |
| 06 | 中山东一路7号 | **大北电报公司大楼**<br>Great Northern Telegraph Building | 文艺复兴式（1907年） | [01](01_puxi_bund_buildings/07_大北电报大楼_Great_Northern_Telegraph/01_front_facade.jpg) (3840x2880) | [02](01_puxi_bund_buildings/07_大北电报大楼_Great_Northern_Telegraph/02_perspective_3quarter.jpg) (3840x2560) | [03](01_puxi_bund_buildings/07_大北电报大楼_Great_Northern_Telegraph/03_detail_or_alt_view.jpg) (3000x2003) |
| 07 | 中山东一路9号 | **轮船招商局大楼**<br>China Merchants Building | 维多利亚后期新古典主义外廊式（1901年） | [01](01_puxi_bund_buildings/09_招商局大楼_China_Merchants_Building/01_front_facade.jpg) (3840x2560) | [02](01_puxi_bund_buildings/09_招商局大楼_China_Merchants_Building/02_perspective_3quarter.jpg) (3504x2336) | [03](01_puxi_bund_buildings/09_招商局大楼_China_Merchants_Building/03_detail_or_alt_view.jpg) (3000x2300) |
| 08 | 中山东一路10-12号 | **汇丰银行大楼（浦发银行）**<br>HSBC Building | 新古典主义穹顶建筑（1923年） | [01](01_puxi_bund_buildings/12_汇丰银行大楼_HSBC_Building/01_front_facade.jpg) (3840x2171) | [02](01_puxi_bund_buildings/12_汇丰银行大楼_HSBC_Building/02_perspective_3quarter.jpg) (3840x2560) | [03](01_puxi_bund_buildings/12_汇丰银行大楼_HSBC_Building/03_detail_or_alt_view.jpg) (3840x2552) |
| 09 | 中山东一路13号 | **上海海关大楼**<br>Customs House | 新古典主义与装饰艺术结合钟楼（1927年） | [01](01_puxi_bund_buildings/13_海关大楼_Customs_House/01_front_facade.jpg) (2721x3881) | [02](01_puxi_bund_buildings/13_海关大楼_Customs_House/02_perspective_3quarter.jpg) (1920x2880) | [03](01_puxi_bund_buildings/13_海关大楼_Customs_House/03_detail_or_alt_view.jpg) (2736x1824) |
| 10 | 中山东一路14号 | **交通银行上海分行大楼**<br>Bank of Communications Building | 装饰艺术派（Art Deco，1948年） | [01](01_puxi_bund_buildings/14_交通银行大楼_Bank_of_Communications/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/14_交通银行大楼_Bank_of_Communications/02_perspective_3quarter.jpg) (3840x2880) | [03](01_puxi_bund_buildings/14_交通银行大楼_Bank_of_Communications/03_detail_or_alt_view.jpg) (2080x3376) |
| 11 | 中山东一路15号 | **华俄道胜银行大楼**<br>Former Russo-Chinese Bank Building | 法国文艺复兴式（1902年） | [01](01_puxi_bund_buildings/15_华俄道胜银行大楼_Russo_Chinese_Bank/01_front_facade.jpg) (3840x2560) | [02](01_puxi_bund_buildings/15_华俄道胜银行大楼_Russo_Chinese_Bank/02_perspective_3quarter.jpg) (3840x2552) | [03](01_puxi_bund_buildings/15_华俄道胜银行大楼_Russo_Chinese_Bank/03_detail_or_alt_view.jpg) (3840x2560) |
| 12 | 中山东一路16号 | **台湾银行大楼**<br>Bank of Taiwan Building | 日本近代西洋古典柱式（1926年） | [01](01_puxi_bund_buildings/16_台湾银行大楼_Bank_of_Taiwan/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/16_台湾银行大楼_Bank_of_Taiwan/02_perspective_3quarter.jpg) (3840x2552) | [03](01_puxi_bund_buildings/16_台湾银行大楼_Bank_of_Taiwan/03_detail_or_alt_view.jpg) (2304x1728) |
| 13 | 中山东一路17号 | **字林西报大楼（友邦大厦）**<br>North China Daily News Building | 新古典主义与巴洛克塔楼（1924年） | [01](01_puxi_bund_buildings/17_字林大楼_North_China_Daily_News/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/17_字林大楼_North_China_Daily_News/02_perspective_3quarter.jpg) (3072x2304) | [03](01_puxi_bund_buildings/17_字林大楼_North_China_Daily_News/03_detail_or_alt_view.jpg) (2336x3504) |
| 14 | 中山东一路18号 | **麦加利银行大楼（外滩十八号）**<br>Chartered Bank Building | 文艺复兴重现风格（1923年） | [01](01_puxi_bund_buildings/18_麦加利银行大楼_Chartered_Bank/01_front_facade.jpg) (3840x2560) | [02](01_puxi_bund_buildings/18_麦加利银行大楼_Chartered_Bank/02_perspective_3quarter.jpg) (3840x2738) | [03](01_puxi_bund_buildings/18_麦加利银行大楼_Chartered_Bank/03_detail_or_alt_view.jpg) (3694x3264) |
| 15 | 中山东一路19号 | **汇中饭店（和平饭店南楼）**<br>Palace Hotel (Swatch Art Peace Hotel) | 文艺复兴式红砖砌体（1908年） | [01](01_puxi_bund_buildings/19_汇中饭店_Palace_Hotel/01_front_facade.jpg) (1920x2560) | [02](01_puxi_bund_buildings/19_汇中饭店_Palace_Hotel/02_perspective_3quarter.jpg) (1920x2880) | [03](01_puxi_bund_buildings/19_汇中饭店_Palace_Hotel/03_detail_or_alt_view.jpg) (3840x2880) |
| 16 | 中山东一路20号 | **沙逊大厦（和平饭店北楼）**<br>Sassoon House (Fairmont Peace Hotel) | 装饰艺术派芝加哥学派绿金字塔顶（1929年） | [01](01_puxi_bund_buildings/20_沙逊大厦_Peace_Hotel_Sassoon_House/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/20_沙逊大厦_Peace_Hotel_Sassoon_House/02_perspective_3quarter.jpg) (1920x2880) | [03](01_puxi_bund_buildings/20_沙逊大厦_Peace_Hotel_Sassoon_House/03_detail_or_alt_view.jpg) (1921x2560) |
| 17 | 中山东一路23号 | **中国银行大楼**<br>Bank of China Building | 装饰艺术派融合中国传统四角攒尖顶（1937年） | [01](01_puxi_bund_buildings/23_中国银行大楼_Bank_of_China/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/23_中国银行大楼_Bank_of_China/02_perspective_3quarter.jpg) (3147x5595) | [03](01_puxi_bund_buildings/23_中国银行大楼_Bank_of_China/03_detail_or_alt_view.jpg) (2592x3872) |
| 18 | 中山东一路24号 | **横滨正金银行大楼**<br>Former Yokohama Specie Bank Building | 日本近代西洋新古典主义（1924年） | [01](01_puxi_bund_buildings/24_横滨正金银行大楼_Yokohama_Specie_Bank/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/24_横滨正金银行大楼_Yokohama_Specie_Bank/02_perspective_3quarter.jpg) (3840x6503) | [03](01_puxi_bund_buildings/24_横滨正金银行大楼_Yokohama_Specie_Bank/03_detail_or_alt_view.jpg) (3840x2552) |
| 19 | 中山东一路26号 | **扬子大楼**<br>Yangtze Insurance Building | 新古典主义折衷式（1920年） | [01](01_puxi_bund_buildings/26_扬子大楼_Yangtze_Insurance/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/26_扬子大楼_Yangtze_Insurance/02_perspective_3quarter.jpg) (2200x4186) | [03](01_puxi_bund_buildings/26_扬子大楼_Yangtze_Insurance/03_detail_or_alt_view.jpg) (3840x2560) |
| 20 | 中山东一路27号 | **怡和洋行大楼**<br>Jardine Matheson Building | 复古主义仿文艺复兴式（1922年） | [01](01_puxi_bund_buildings/27_怡和洋行大楼_Jardine_Matheson/01_front_facade.jpg) (3840x2560) | [02](01_puxi_bund_buildings/27_怡和洋行大楼_Jardine_Matheson/02_perspective_3quarter.jpg) (3840x2740) | [03](01_puxi_bund_buildings/27_怡和洋行大楼_Jardine_Matheson/03_detail_or_alt_view.jpg) (3264x4912) |
| 21 | 中山东一路28号 | **格林邮船大楼**<br>Glen Line Building | 英国文艺复兴式（1922年） | [01](01_puxi_bund_buildings/28_格林邮船大楼_Glen_Line_Building/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/28_格林邮船大楼_Glen_Line_Building/02_perspective_3quarter.jpg) (1920x2560) | [03](01_puxi_bund_buildings/28_格林邮船大楼_Glen_Line_Building/03_detail_or_alt_view.jpg) (3840x2743) |
| 22 | 中山东一路29号 | **东方汇理银行大楼**<br>Banque de l'Indochine Building | 法国巴洛克与古典主义结合（1914年） | [01](01_puxi_bund_buildings/29_东方汇理银行大楼_Banque_de_lIndochine/01_front_facade.jpg) (1920x2880) | [02](01_puxi_bund_buildings/29_东方汇理银行大楼_Banque_de_lIndochine/02_perspective_3quarter.jpg) (2304x3456) | [03](01_puxi_bund_buildings/29_东方汇理银行大楼_Banque_de_lIndochine/03_detail_or_alt_view.jpg) (3840x2451) |
| 23 | 中山东一路32号 | **上海半岛酒店**<br>The Peninsula Shanghai | 新装饰艺术派（2009年，风貌协调建筑） | [01](01_puxi_bund_buildings/32_上海半岛酒店_Peninsula_Shanghai/01_front_facade.jpg) (1024x617) | [02](01_puxi_bund_buildings/32_上海半岛酒店_Peninsula_Shanghai/02_perspective_3quarter.jpg) (3840x2552) | [03](01_puxi_bund_buildings/32_上海半岛酒店_Peninsula_Shanghai/03_detail_or_alt_view.jpg) (768x1024) |
| 24 | 中山东一路33号 | **原英国驻沪总领事馆**<br>Former British Consulate-General | 维多利亚时期文艺复兴外廊式（1873年） | [01](01_puxi_bund_buildings/33_原英国总领事馆_Former_British_Consulate/01_front_facade.jpg) (3152x1926) | [02](01_puxi_bund_buildings/33_原英国总领事馆_Former_British_Consulate/02_perspective_3quarter.jpg) (3000x1992) | [03](01_puxi_bund_buildings/33_原英国总领事馆_Former_British_Consulate/03_detail_or_alt_view.jpg) (3840x2367) |

---

## 三、亲水平台与沿江地标（`02_waterfront_promenade/`，南→北共 6 组）

| # | 地标名称（中文 / 英文） | 特征与建模重点 | 01 全景 | 02 透视 | 03 细部/远景 |
| --- | --- | --- | --- | --- | --- |
| 01 | **外滩气象信号台（阿鹊信号台）**<br>Gutzlaff Signal Tower | 早期现代主义融合地中海风情塔楼（1907年） | [01](02_waterfront_promenade/01_外滩气象信号台_Gutzlaff_Signal_Tower/01_overview.jpg) (1920x2560) | [02](02_waterfront_promenade/01_外滩气象信号台_Gutzlaff_Signal_Tower/02_perspective.jpg) (3840x2880) | [03](02_waterfront_promenade/01_外滩气象信号台_Gutzlaff_Signal_Tower/03_detail.jpg) (3840x2636) |
| 02 | **外滩金融牛雕塑**<br>Bund Bull | 青铜雕塑（2010年，金融广场亲水节点） | [01](02_waterfront_promenade/02_外滩金融牛_Bund_Bull/01_overview.jpg) (3840x2560) | [02](02_waterfront_promenade/02_外滩金融牛_Bund_Bull/02_perspective.jpg) (3000x2003) | [03](02_waterfront_promenade/02_外滩金融牛_Bund_Bull/03_detail.jpg) (2592x3872) |
| 03 | **外滩滨水观景大道（情人墙/亲水平台）**<br>Bund Sightseeing Avenue / Promenade | 沿江防汛墙、观景步道、栏杆与花坛铺装 | [01](02_waterfront_promenade/03_外滩亲水观景平台_Bund_Promenade/01_overview.jpg) (3000x2003) | [02](02_waterfront_promenade/03_外滩亲水观景平台_Bund_Promenade/02_perspective.jpg) (3840x2560) | [03](02_waterfront_promenade/03_外滩亲水观景平台_Bund_Promenade/03_detail.jpg) (3264x2448) |
| 04 | **陈毅广场与陈毅市长铜像**<br>Chen Yi Square | 中心下沉/抬升广场、喷泉与青铜塑像（1993年） | [01](02_waterfront_promenade/04_陈毅广场_Chen_Yi_Square/01_overview.jpg) (3840x2880) | [02](02_waterfront_promenade/04_陈毅广场_Chen_Yi_Square/02_perspective.jpg) (1920x2560) | [03](02_waterfront_promenade/04_陈毅广场_Chen_Yi_Square/03_detail.jpg) (3840x2560) |
| 05 | **上海市人民英雄纪念塔（外滩黄浦公园）**<br>Monument to the People's Heroes | 三柱聚拢花岗岩纪念塔与浮雕基座（1993年） | [01](02_waterfront_promenade/05_人民英雄纪念塔_Monument_Peoples_Heroes/01_overview.jpg) (3000x2003) | [02](02_waterfront_promenade/05_人民英雄纪念塔_Monument_Peoples_Heroes/02_perspective.jpg) (1920x2560) | [03](02_waterfront_promenade/05_人民英雄纪念塔_Monument_Peoples_Heroes/03_detail.jpg) (3264x2448) |
| 06 | **外白渡桥**<br>Waibaidu Bridge (Garden Bridge) | 两跨简支下承式钢桁架桥（1907年） | [01](02_waterfront_promenade/06_外白渡桥_Waibaidu_Bridge/01_overview.jpg) (3840x2560) | [02](02_waterfront_promenade/06_外白渡桥_Waibaidu_Bridge/02_perspective.jpg) (3264x2448) | [03](02_waterfront_promenade/06_外白渡桥_Waibaidu_Bridge/03_detail.jpg) (3840x2163) |

---

## 四、图片来源与开放许可声明

本目录所有参考图均采集自 **Wikimedia Commons** 及 **Openverse / Flickr 开放许可（CC BY / CC BY-SA / Public Domain）** 图源，仅用于本地 3D 建模参考。每张图片的具体原始文件名、拍摄作者、许可协议与来源页面均已完整记录在 [manifest.json](manifest.json) 中。
