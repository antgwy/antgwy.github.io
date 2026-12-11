# Evidence CV 原型

开发分支为 `dev/resume-algorithm-agent-20261212`。Monochrome v2 基于 `b4378dca`，增加页眉照片位和工作经历字块，并统一为白底灰阶。
## 主题选择

按提供的 GPT 完整回答第八节，以原创原生 HTML/CSS 实现 Evidence CV。算法线组织竞赛、证明、实现证据；Agent 线组织问题、决策、可靠性、评测证据。单列文档流便于扫读与文本提取，仅核心能力面板在宽屏双列。

GPT 对话：https://chatgpt.com/c/6b1c5221-babc-83ea-b346-0dd4415e9d4a

候选摘要依据同步的 GPT 调研，非本次重新联网核查；未复制第三方代码。

| 候选 | 可借鉴之处 | 本项目取舍 |
| --- | --- | --- |
| Evidence CV（首选） | 双主线、证据优先、两文件零构建 | 原创实现，维护成本低 |
| Awesome HTML Resume Templates（备选） | 原生 HTML/CSS、ATS 方向 | 模板质量仍需验证，双主线需定制 |
| Bartosz CV | 紧凑排版与打印 | 不引入 Next.js / Tailwind |
| Astro Minimalist CV | 零客户端 JS、系统主题、打印 | 不引入 Astro 构建 |
| JSON Resume Class | 内容结构化、自包含导出 | 当前不需要导出工具与主题改造 |
| Almeida CV / Hugo Online Resume | 数据配置、打印及语言扩展 | 单页不值得引入 Hugo |
| Universal Resume | 纸张排版 | GPT 提示许可证限制，不采用源码 |

## 内容待填

- 姓名、简短摘要、求职重点、确认后的更新时间。
- 算法专长与可核查实践；Codeforces 当前 / 最高 Rating、查询日期、比赛年份 / 排名 / 官方榜单。
- 原创题解、正确性证明、复杂度分析、代码路径与边界测试。
- Agent 项目名称、时间、本人职责、用户问题、真实技术决策、失败案例与可靠性机制。
- 项目指标：数据集规模 / 版本、基线与改进结果、硬件、运行次数、统计方法、延迟 / 成本口径；附脚本与固定提交。
- 算法 / 工程项目与仓库、演示、报告等真实链接。未知链接保持普通 TODO 文本。
- 技能矩阵只填写实际使用过且可提供证据的技术，分类词不是技能声明。
- 倒序工作 / 实习、学校 / 专业 / 学位 / 日期、研究与奖项；无相关内容时删除占位条目。
- 开源贡献与精选文章标题、日期、贡献范围、直达链接。

不填写手机号或住址；邮箱只展示 `wtyangmath[AT]gmail.com`，无 mailto。所有未知信息均为 TODO，不将求职方向写成现职。当前没有 JSON-LD；正式发布时可仅用已确认事实添加 Person 数据，不写入 TODO。审核后再处理 noindex、canonical 与 OG URL。

## 替换页眉照片

1. 先确认照片本人同意公开使用。开发分支也可能公开，真实照片须经用户确认后才可提交。`noindex, nofollow` 是搜索引擎指令，页面的私密访问需要另行配置访问控制。
2. 以 3:4 裁切为 360 × 480 px 并导出 WebP，目标 15–30 KB，硬上限 40 KB。先应用照片方向，再移除 EXIF 和其他元数据，检查导出文件的尺寸和字节数。将文件保存为 `resume/assets/portrait.webp`。
3. 在 `index.html` 中将 `.resume-photo` 的 `src` 改为 `./assets/portrait.webp`，将尺寸属性更新为 `width="360" height="480"`，填写合适的 `alt`（如“证件照”）。删除照片上的 `is-placeholder` 和页眉上的 `has-placeholder`。打印时占位照片隐藏且回收列宽，正式照片显示为 22 mm × 约 29.33 mm。替换后重新检查 A4 分页。

## 替换公司字块

- 公司确认后，把 `.company-mark` 中的 `?` 换成普通汉字或英文字母，机构名、岗位和日期继续保留为 HTML 文本。
- 用户提供授权 Logo 后，将文件放入 `resume/assets/companies/`，用英文小写文件名。用 `<img src="./assets/companies/example.svg" alt="">` 替换字块里的字符，保留外层 `.company-mark` 及其 `aria-hidden="true"`。每个图标上限 5 KB，全部图标上限 20 KB。只使用本地文件，避免热链、自动下载和第三方 Logo API。打印会隐藏图标并回收左侧列。
- 阿里巴巴（“阿”）和美团（“美”）仅用于展示字块样式，`alibaba.svg` 和 `meituan.svg` 仅为命名示例。示例与实际任职无关。

### 图片来源与授权

| 文件 | 来源与使用记录 |
| --- | --- |
| `assets/photo-placeholder.svg` | 本项目原创中性人形，以基本 SVG 图形绘制 |
| `assets/portrait.webp` | 待提供。提交前记录来源、肖像使用确认及公开范围 |
| `assets/companies/*` | 待提供。逐个记录来源、权利方、许可依据及使用范围 |

原型加载 HTML、CSS 和占位 SVG。HTML 与 CSS 合计建议不超过 35 KB，硬上限 40 KB。占位 SVG 上限 1 KB，正式版全部页面资源上限 100 KB。

## 本地预览与外部验收

在仓库根目录运行：

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

访问 `http://127.0.0.1:8000/resume/`。无需安装依赖或构建。页面始终使用浅色配色，仅加载本地 CSS 和占位 SVG。用浏览器的打印菜单，选择 A4、100% 缩放并关闭浏览器页眉页脚。

验收覆盖 1440×900、390px、320px、系统深浅色、200% 缩放、键盘跳转、横向溢出、禁用 JS、请求数、A4 分页与 PDF 文本提取。截图与 PDF 存放于仓库外。新增正式照片或补齐履历后应重新检查分页。

已知链接：GitHub、Codeforces 与站内 `/`、`/wiki/`、`/blog/`、`/note/`。当前克隆未包含后三个目录，本地预览这些路径可能返回 404；保留用户指定路径，正式验收需核查目标站点路由。外部链接可达性未联网实测。

未来双语：增加独立 `/resume/en/index.html`，复用 CSS 和稳定条目 ID；当前不创建切换按钮、无效链接或 hreflang。

## 以后合并到 home（仅说明，本次不执行）

外部验收通过后，由外部流程提交并推送当前开发分支。再在经授权的发布阶段操作：

```sh
git fetch origin
git switch home
git pull --ff-only origin home
git merge --no-ff origin/dev/resume-algorithm-agent-20261212
# 检查合并结果并完成发布前审批；仅获发布授权后：
git push origin home
```

上述步骤可能触发 home 的线上发布，当前任务不授权执行。只新增 `resume/`，预期零冲突；如果期间 home 新增同名路径，可能出现 add/add 冲突，必须检查后解决，不能覆盖他人内容。

TODO：合并后另开独立变更，在主页增加 `/resume/` 入口链接；本原型不修改主页或共享导航。
