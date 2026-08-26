# 望望晓晓酥

望望和晓晓共同使用的 iPhone 网页 App。前端为 React PWA，后端运行在 Cloudflare Workers，并使用 D1 保存双人内容、R2 保存照片。

## 已实现

- 情侣邀请码与望望/晓晓身份选择
- 双人恋爱日记
- 每日心情与一句话
- 想你了、抱抱等互动与 Web Push 通知
- 生活动态和照片
- 日历、纪念日与见面倒计时
- 回忆时间线与愿望清单
- iPhone 添加到主屏幕

## Cloudflare 资源

- Worker：`wangwang-xiaoxiao-su`
- D1：`wangwang-xiaoxiao-db`
- R2：`wangwang-xiaoxiao-photos`
- Secrets：`COUPLE_INVITE_CODE`、`APP_SECRET`、`VAPID_PRIVATE_KEY`
- Variables：`VAPID_PUBLIC_KEY`、`VAPID_SUBJECT`

`wrangler.jsonc` 中的 D1 `database_id` 会在创建远程数据库后替换。不要把真实邀请码、API Token 或私钥提交到仓库。

## 本地命令

```bash
npm install
npm run build
npm run db:local
npm run cf:dev
```

本地环境变量复制 `.dev.vars.example` 为 `.dev.vars` 后填写。生产变量使用 Cloudflare Secret/Variables 管理。

## Windows 一键部署

1. 安装 Node.js LTS。
2. 解压源码包。
3. 双击 `deploy-windows.cmd`。
4. 在自动打开的 Cloudflare 官方页面完成登录授权。
5. 等待窗口显示部署完成，并复制最后出现的 `workers.dev` 地址。

脚本会自动创建 D1、R2、通知密钥和生产 Secrets。邀请码通过 Cloudflare Secret 配置，不会把 Cloudflare 密码或 Token 写入源码。
