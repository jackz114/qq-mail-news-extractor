# QQ邮箱新闻链接提取器

从QQ邮箱指定文件夹中提取有效新闻链接，过滤推广/追踪链接。

## 配置

1. 复制配置文件:
   ```bash
   cp config.json.example config.json
   ```

2. 编辑 `config.json`:
   - `email.user`: 你的QQ邮箱地址
   - `email.password`: IMAP授权码（不是QQ密码！）
     - 获取方式: QQ邮箱设置 → 账户 → IMAP/SMTP服务 → 生成授权码
   - `filter.senders`: 要监控的发件人列表
   - `filter.days`: 获取最近几天的邮件
   - `filter.startDate` / `filter.endDate`: 精确日期范围（可选）
   - `outputFormat`: `text`(默认) | `json` | `n8n`

## 使用

```bash
npm install
npm run dev
```

## 获取IMAP授权码

1. 登录 QQ 邮箱网页版
2. 设置 → 账户
3. 向下滚动找到 "IMAP/SMTP服务"
4. 开启 IMAP/SMTP 服务
5. 点击"生成授权码"
6. 把授权码填入 config.json 的 password 字段

## 输出格式

- `text`: 每行一个链接（默认，便于复制粘贴到n8n）
- `json`: 完整JSON格式（含邮件来源信息）
- `n8n`: 适合发送到n8n webhook的JSON格式

## 链接过滤规则

自动过滤:
- 带 `utm_medium=paid` 的链接
- 推广类链接（如 advertise.tldr、tldrnewsletter.com/web-version）
- 过多追踪参数的链接
- 短链接重定向

保留: 新闻、博客、技术文章等有效链接
