# Resume AI 简历筛选分析网站设计文档

- 日期：2026-03-23
- 项目目录：`G:\resume`
- 部署目标：Vercel
- 首版语言：中文
- 用户角色：单管理员后台，无登录系统

## 1. 项目目标

构建一个面向 HR / 招聘专员的 AI 简历筛选分析网站。用户手动粘贴岗位 JD，批量上传 PDF / DOCX 简历，系统自动完成简历文本抽取、结构化分析、岗位匹配评分、风险提示、面试建议，并对候选人进行统一排名。系统需保存历史筛选任务与结果，方便后续回看。

## 2. 首版范围

### 包含

1. 手动粘贴 JD
2. 批量上传 PDF / DOCX 简历
3. 简历文本抽取
4. 基于 Codex 模型的结构化分析
5. 总分排名与匹配等级
6. 风险提示
7. 面试建议
8. 历史任务保存与回看

### 不包含

1. 登录与权限系统
2. 职位管理系统
3. 候选人人才库
4. 邮件通知与自动邀约
5. OCR 增强识别
6. Excel / PDF 报告导出
7. 多模型切换
8. 大屏数据看板

## 3. 技术架构

### 总体方案

- 前端：Next.js App Router
- UI：Tailwind CSS + 可控组件体系
- 服务端：Next.js Route Handlers / Server Actions
- 数据库：Supabase Postgres
- ORM：Prisma
- 文件存储：Tencent Cloud COS
- AI 分析：OpenAI API
- 模型：`gpt-5.3-codex`
- 接口形态：Responses API + Structured Output
- 部署：Vercel

### 架构约束

1. 前端不直接调用 OpenAI，所有分析请求均在服务端发起。
2. 鉴权仅使用 `OPENAI_API_KEY`，不引入其他模型供应商。
3. 由于部署在 Vercel，不能依赖本地磁盘保存长期文件，原始简历必须存入对象存储。
4. 批量任务按异步批处理设计，不走长时间同步阻塞请求。

## 4. 核心业务流程

1. HR 新建筛选任务，粘贴 JD。
2. HR 批量上传多份 PDF / DOCX 简历。
3. 服务端创建 `screening_job` 记录。
4. 原始文件上传到 Tencent Cloud COS。
5. 服务端逐份抽取文本，写入 `resumes.raw_text`。
6. 服务端调用 `gpt-5.3-codex` 进行结构化分析。
7. 保存评分、风险提示、面试建议和维度得分。
8. 根据总分生成排名结果。
9. 前端展示任务进度、结果页和历史任务页。

## 5. 数据模型

### `screening_jobs`

表示一次筛选任务。

建议字段：

- `id`
- `title`
- `jd_text`
- `status`
- `total_resumes`
- `processed_resumes`
- `failed_resumes`
- `created_at`
- `updated_at`

### `resumes`

表示某次任务下的一份上传简历。

建议字段：

- `id`
- `screening_job_id`
- `file_name`
- `file_url`
- `file_type`
- `raw_text`
- `parse_status`
- `candidate_name`
- `candidate_email`
- `candidate_phone`
- `created_at`

### `resume_analyses`

表示某份简历的一次结构化分析结果。

建议字段：

- `id`
- `resume_id`
- `overall_score`
- `match_level`
- `summary`
- `strengths`
- `risks`
- `interview_questions`
- `recommendation`
- `analysis_model`
- `created_at`

### `analysis_dimensions`

表示细分维度得分，便于解释排序依据。

建议字段：

- `id`
- `resume_analysis_id`
- `dimension_key`
- `dimension_name`
- `score`
- `reason`

## 6. 状态机设计

### 任务状态 `screening_jobs.status`

- `pending`
- `processing`
- `completed`
- `completed_with_errors`
- `failed`

### 简历处理状态 `resumes.parse_status`

- `uploaded`
- `extracting`
- `extracted`
- `analyzing`
- `analyzed`
- `parse_failed`
- `analysis_failed`

### 设计原则

1. 单份失败不能拖垮整批任务。
2. 任务完成允许部分失败。
3. 进度必须可观测，前端需要准确知道每份文件卡在哪一步。
4. 后续应支持按失败项重试，而不是整批重跑。

## 7. AI 输出结构

服务端要求 Codex 返回固定 JSON，不依赖自然语言二次解析。

```json
{
  "candidate_profile": {
    "name": "张三",
    "email": "zhangsan@example.com",
    "phone": "13800000000",
    "years_of_experience": 5,
    "education": "本科",
    "skills": ["Python", "SQL", "数据分析"]
  },
  "scoring": {
    "overall_score": 82,
    "match_level": "较高匹配",
    "dimensions": [
      {
        "key": "skill_match",
        "name": "技能匹配",
        "score": 32,
        "reason": "核心技能覆盖较全"
      }
    ]
  },
  "summary": "候选人与岗位整体匹配度较高。",
  "strengths": ["有直接相关项目经验"],
  "risks": ["管理经验较弱"],
  "interview_questions": ["请描述你上一份工作中的关键贡献。"],
  "recommendation": "建议进入一面"
}
```

## 8. 页面信息架构

### 8.1 新建筛选页

模块：

1. 页面标题与说明
2. JD 输入卡片
3. 简历批量上传卡片
4. 启动分析操作条

交互要求：

1. JD 不能为空。
2. 至少上传 1 份简历。
3. 上传后展示文件列表、文件数和删除操作。
4. 提交后按钮进入 loading 态。

### 8.2 处理中页面

模块：

1. 任务概要卡
2. 进度总览区
3. 文件处理列表

交互要求：

1. 显示总进度和各状态数量。
2. 单文件失败时展示原因。
3. 页面离开后再次进入可继续查看状态。

### 8.3 任务结果页

模块：

1. 顶部任务概览
2. 候选人排名主表格
3. 候选人详情侧栏 / 抽屉
4. 失败文件区

交互要求：

1. 支持按总分排序。
2. 支持筛选高分、高风险、已推荐候选人。
3. 详情使用右侧抽屉，保持当前排名上下文。

### 8.4 历史任务页

模块：

1. 搜索与筛选工具栏
2. 任务列表
3. 空状态引导

## 9. UI / UX 设计系统

### 视觉方向

采用 `Trust Dashboard` 方向：

- 风格：Minimalism + Swiss
- 产品气质：专业、可信、数据可读、适合长时间后台使用
- 场景定位：招聘决策工作台，而非展示型官网

### 配色

- 主色：`#0369A1`
- 次级蓝：`#0EA5E9`
- 成功绿：`#16A34A`
- 背景：`#F0F9FF`
- 主文本：`#0C4A6E`
- 辅助灰：`#64748B`
- 危险红：`#DC2626`

使用规则：

1. 页面底色为极浅冷白蓝，不用纯白铺满。
2. 卡片保持白底，确保层级清晰。
3. 主按钮统一蓝色。
4. 风险和失败状态使用红 / 橙，但必须配文字标签和图标，不靠颜色单独表达。

### 字体

- UI 主字体：`Noto Sans SC`
- 数据字体：`JetBrains Mono`

### 组件约束

1. 卡片圆角：`12px`
2. 输入框圆角：`10px`
3. 按钮圆角：`10-12px`
4. 仅使用极轻阴影分层
5. 图标统一使用线性 SVG 图标
6. 所有主操作点击区域高度不低于 `44px`

### 布局

- 桌面端：左侧固定导航 + 右侧内容区
- 顶部：轻量任务栏，承载标题、面包屑、快速新建
- 移动端：侧栏折叠为抽屉

## 10. 关键交互规则

1. 所有交互元素必须保留明显 focus ring。
2. 加载超过 300ms 时显示 skeleton 或进度反馈。
3. 表格在小屏下不得硬挤，使用横向滚动容器或卡片化布局。
4. 错误信息就近展示，不能只在页面顶部统一提示。
5. 状态类信息必须同时使用颜色和文字。
6. 页面过渡和微交互控制在 150ms 到 250ms，尊重 `prefers-reduced-motion`。

## 11. 异常处理

首版至少覆盖以下异常：

1. 文件类型不支持
2. 文件损坏或无法抽取文本
3. 模型返回的结构化 JSON 不合法
4. 单份简历分析超时
5. 部分文件失败但整批任务仍需生成可用结果

处理原则：

1. 单份失败单独标记。
2. 错误原因写入数据库。
3. 整批任务允许 `completed_with_errors`。
4. 结果页底部集中显示失败文件及原因。

## 12. 测试策略

### 核心流程测试

1. 创建任务
2. 上传多份简历
3. 成功生成分析结果
4. 历史页回看任务详情

### 异常测试

1. 空 JD 提交
2. 非法文件类型
3. 损坏文件
4. 模型异常输出
5. 部分失败的批量任务

### UI / UX 测试

1. 375px 小屏可用
2. 桌面宽屏表格可读
3. 键盘导航可用
4. Focus 状态可见
5. Loading / Empty / Error 状态完整

### 部署验证

1. Vercel 环境变量配置正确
2. Supabase 连接池配置正确
3. Storage 上传权限正常
4. 生产环境不暴露 API Key
5. 批量任务处理时长可接受

## 13. 已知限制

1. `gpt-5.3-codex` 并非专门的招聘分析模型，但首版必须遵循“只走 Codex 模式”的要求。
2. PDF / DOCX 文本抽取质量会直接影响评分质量，扫描版 PDF 风险更高。
3. Vercel 环境不适合超重同步长任务，因此任务必须按异步批处理实现。

## 14. 后续实施建议

实施阶段建议优先顺序：

1. 初始化 Next.js 项目与基础设计系统
2. 建立 Prisma schema 与 Supabase 数据模型
3. 完成文件上传与任务创建
4. 完成文本抽取与状态流转
5. 完成 Codex 分析与结构化结果落库
6. 完成结果页与历史页
7. 补齐异常处理与测试
