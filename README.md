# AI 康复评估 · 运动训练 · 守护模式

单页三语（中/英/韩）康复工具。摄像头视频只在本机浏览器处理；只有「守护模式」检测到跌倒时，才会向自己的后端发一次请求，用于自动通知家属（短信 + 电话，本人无需操作）。

## 文件

- `index.html` — 全部前端（评估 / 运动训练 / 守护模式）
- `netlify.toml` — Netlify 配置（函数目录 + Node 18）
- `netlify/functions/alert.js` — 跌倒后自动发短信 + 打电话的后端函数（自动选服务商，无 npm 依赖）

## 部署（必须用 CLI 或 Git，不能用拖拽 Drop）

拖拽 Drop 部署**不支持**后端函数。二选一：

**方式 A — Netlify CLI**
```bash
cd wq-rehab
npm i -g netlify-cli     # 已装可跳过
netlify login
netlify deploy --prod
```

**方式 B — Git**
把整个 `wq-rehab` 文件夹推到一个 GitHub 仓库，在 Netlify 里「Import from Git」。

---

## 短信 / 电话服务配置（二选一）

### 方案 A：阿里云（国内推荐）

**短信（必须）**
1. 注册并登录 [阿里云](https://www.aliyun.com)，完成**实名认证**。
2. 开通**短信服务**。
3. 创建 **AccessKey**：右上角头像 → AccessKey 管理 → 创建（拿到 `AccessKey ID` 和 `AccessKey Secret`）。建议用 RAM 子账号。
4. 添加**短信签名**：短信服务控制台 → 国内消息 → 签名管理 → 添加签名（个人需上传身份证明，审核约 1–2 小时）。
5. 添加**短信模板**：模板管理 → 添加模板，内容例如：`检测到家人可能摔倒，请尽快联系确认。`（审核几小时到 1 天，通过后得到**模板 CODE**，形如 `SMS_123456789`）。
6. 记下**签名名称**和**模板 CODE**。

**语音电话（可选）**
1. 开通**语音服务**（语音通知）。
2. 购买一个**语音号码**（主叫号码）。
3. 创建**文本转语音模板**（TTS 模板），审核通过后得到 **TTS 模板 CODE**。

在 Netlify：**Site settings → Environment variables** 添加：

| 变量 | 值 |
|---|---|
| `ALIYUN_ACCESS_KEY_ID` | 你的 AccessKey ID |
| `ALIYUN_ACCESS_KEY_SECRET` | 你的 AccessKey Secret |
| `ALIYUN_SMS_SIGN` | 签名名称，如 `安护` |
| `ALIYUN_SMS_TEMPLATE` | 模板 CODE，如 `SMS_123456789` |
| `ALIYUN_VOICE_TTS_CODE` | （可选）语音模板 CODE |
| `ALIYUN_VOICE_NUMBER` | （可选）语音主叫号码 |

> 短信约 0.045 元/条。语音服务开通门槛更高，可先只配短信，电话提示先靠短信 + 页面本地报警。

### 方案 B：Twilio（国外 / 备用）

1. 注册 [twilio.com](https://www.twilio.com)，拿 `Account SID` 和 `Auth Token`。
2. 买一个 Twilio 号码。
3. Netlify 环境变量：`TWILIO_SID`、`TWILIO_AUTH_TOKEN`、`TWILIO_FROM`。
4. 试用账号只能给「已验证号码」发送。

---

## 测试

1. 打开页面 → 开启摄像头 → 守护模式标签。
2. 填家属号码（国内 11 位即可，可带 +86），勾选「自动通知」。
3. 点「测试自动通知」→ 家属手机收到短信（配了语音则还会接到电话）。
4. 点「测试警报」只响本地报警，不发送。
