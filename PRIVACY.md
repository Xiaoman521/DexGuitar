# DexGuitar Studio data and privacy

## English

Studio uses Firebase Authentication for accounts. Email registration sends your email and password directly to Firebase Authentication. Google and GitHub sign-in share your account identity and email with Firebase. Studio does not request repository access. The app uses a session in this browser tab and stores your language choice locally.

**Generate & save** uploads a lesson to Cloud Firestore under your account ID. It contains your title, timed score, fingerings, techniques, audio synthesis events, tone, tempo, creation time, rendering mode and contact counts when available. These parameters let Studio regenerate audio without uploading a WAV. This application does not upload reference video, raw recording audio, passwords to Firestore or hand meshes. There is no analytics or model-training pipeline in Studio.

Firestore rules restrict library access to the signed-in owner. Cloud infrastructure operators with administrative permissions can access project data. This is not end-to-end encryption. The hosted project uses the US central Firestore region. Hosting and identity providers may retain service or security logs under their own policies.

Use **Delete** on a lesson to remove its cloud record. Saved records persist until deleted. An exported copy remains on the computer that downloaded it. Sign out on shared devices. Do not put private information in public GitHub issues. Your agent's handling of attachments is governed separately by the service you choose.

## 简体中文

应用通过 Firebase Authentication 管理账号。邮箱密码直接交给身份认证服务。使用 Google 或 GitHub 登录时，相应平台会向 Firebase 提供账号身份资料和邮箱。练习室不会申请代码仓库访问权限。登录会话保留在当前浏览器标签页，语言偏好保存在本机。

点击「生成并保存」会将标题、带时间的乐谱、指法、技法、音色、速度、生成时间、运行模式、音频合成参数及可用的接触统计存入本人账号下的 Cloud Firestore。原视频、原始音频和模型网格不会上传，密码不会写入曲库。应用没有内置用户分析或模型训练流程。

曲库限制为账号本人访问。有相应权限的云项目管理员也可以访问这些数据。数据没有做端到端加密。官方项目的 Firestore 数据库位于美国中部。托管和认证服务可能按各自政策保留运行或安全日志。

课程会保留到你从曲库中删除为止。已导出的文件不随云端删除。请在共用电脑上退出账号。不要在公开的 GitHub Issue 里提交个人信息。你主动上传给 Agent 的附件由相应的服务处理。
