# DexGuitar Studio data and privacy

## English

Studio uses Firebase Authentication for accounts. Email registration sends your email and password directly to Firebase Authentication. Google and GitHub sign-in share your account identity and email with Firebase. Studio does not request repository access. The app uses a session in this browser tab and stores your language choice locally.

On Mac, Google and GitHub sign-in opens the system authentication browser. A page on the official Firebase domain encrypts the sign-in credential for the initiating app session. The app uses it with Firebase Authentication to sign in. The private key stays in memory for that attempt. The desktop app does not save provider tokens to disk. Your browser may remember your Google or GitHub account.

### Mac updates

On launch and when you choose **Check for Updates…**, the Mac app requests the latest public DexGuitar release from GitHub. GitHub receives your IP address and standard request headers. The app compares versions locally and stores a skipped version on this Mac. The check sends no account, lesson, video or prompt. Choosing **Update Now** opens the GitHub download in your browser.

### Private library

**Refresh recovery in Web Studio.** When you select a file, Studio can keep an encrypted temporary copy of the original, separated tracks and pending lesson in this browser's IndexedDB. The signed-in tab holds the key, filename, selection, settings, progress, temporary pairing code and build ID in session storage. These recovery copies stay on this device. Remove the file, sign out or finish saving to clear the recovery entry. Recovery expires after two hours. Leftover encrypted files from a closed tab are cleared on a subsequent visit after expiry. Keep the tab open if storage is unavailable or a copy is still being written. Studio checks the site's public version file without sending your recording or task details.

**Guitar detection.** Selecting a lesson video in automatic mode may download a verified classifier from Apple to `~/Library/Caches/DexGuitar`. The Mac app checks frames locally and removes the temporary copy. The model download sends no media. You can select a guitar type manually. The choice and how it was determined may be stored in the lesson. Submitting a clip to Astra requires a separate confirmation.

**Backing tracks.** Selecting a video starts guitar separation automatically on your device. The browser downloads the separation model and runtime from the Studio site and can cache them on this device. It checks the model before use. The Mac app downloads its model from Hugging Face to `~/.cache/demucs-mlx` by default and removes temporary media and output files after processing. Neither download sends your recording. Choosing a recording for practice alone does not upload audio.

When you save a private lesson in Web Studio, Studio automatically syncs the compressed backing and isolated guitar for the selected range to your Cloud Firestore library, together with the tempo, beat offset and click settings. The tracks may contain voices and other sounds. Together they can reproduce the performance. The original video file stays out of your private library.

For older lessons, **Add backing** uploads the selected backing WAV or both available tracks from an offline lesson. **Add guitar stem** adds just the missing guitar from a matching WAV, offline lesson or locally processed video. Reopening a synced lesson retrieves its tracks. Deleting it removes both. Private tracks are excluded from community submissions, research samples and the Codex handoff.

Offline HTML exports include the backing by default. You can uncheck **Include backing**. The guitar stem requires a separate selection. Included audio can be extracted. The guitar stem contains your playing, and both stems together can reconstruct the original mix. Generating a lesson with Astra and sharing the original clip are separate actions. Some official demos include a prepared backing stored with the community lesson.

Generating or importing a lesson saves the title, timed score, fingering, techniques, suggested keywords, playback and synthesis controls, tempo, tone, creation time, rendering mode, simulated joint motion, contact counts and a review of uncertain passages. Desktop lessons may include estimated fret markers and a coarse loudness envelope. This data is stored to Cloud Firestore under your account. The private library excludes the source media file, passwords and agent conversations. The player's reference video stays on your device.

The official database is in the US central region. Firestore rules restrict private library access to the owner. Authorized project administrators can access stored data. It is not end-to-end encrypted. Hosting and identity providers may retain operational and security logs.

### Your agent

In the Mac app you select a video and confirm submission. For a multi-section lesson, one confirmation covers the selected range, with up to ten separate Astra requests. Studio keeps the completed sections in memory for retries until you close the window, remove the file or sign out. The app runs the local Codex CLI under your own account. The model can process the selected video, sampled frames and audio measurements. Your provider's quota and data terms apply. The app removes its temporary working directory after processing. The source video is excluded from private cloud saves. An offline export with **Include video** contains a recoverable copy.

In the browser, **Continue in Codex** creates a text draft with lesson settings and a temporary random pairing key. Keep that request private. Opening or copying the request starts local connection checks. When you send it, the Skill on this computer receives the complete selected video in encrypted chunks via loopback, even for a shorter lesson. The provider processes the media used by your Codex session under its terms and quota. The temporary local copy is removed on completion, failure, disconnection by the user or expiry (up to two hours after transfer). The signed-in tab receives progress and the lesson. You confirm before the lesson is saved. If disconnected, import the .dglesson or use the offline HTML. Keywords-only requests share only tempo, duration, tone, fret range and techniques. DexGuitar never asks for agent credentials.

### Community sharing

Community bookmarks store public lesson IDs on this device, grouped by account. The browser uses local storage and the Mac app also keeps these preferences across launches. Grid or list view and language are local preferences. Recent practice history resets on sign-out or reload. Opening Saved checks which bookmarked lessons are still available. Removing a bookmark does not affect the shared lesson.

Choose **Submit for review** to upload a private submission. The project owner can review the listing, lesson and any included media. Only approved versions appear in search or open through a community link. **Withdraw submission** removes a pending copy. Returning a submission deletes the submitted content, including the clip and cover, and retains the decision and optional note for the author. Resubmission requires another review. Your private lesson stays in your library.

**My account → My submissions** lists your own submissions and review feedback. You can read your pending listing and cover. Only reviewers can browse the pending queue. Withdrawing or unpublishing removes the item from this list and leaves research permissions unchanged.

After approval, signed-in members can search, view and copy the public title, chosen alias, keywords, 3D lesson, TAB, synthesis settings, simulated joint motion, review and optional video. **Include original video and sound** starts checked. If the source is still available, Studio prepares a preview and picks a cover on your device. Otherwise, select the video again or uncheck the box. Submitting with this option enabled uploads the compressed clip with sound (up to 30 seconds, possibly the entire performance) and its JPEG cover when available (up to 48 KiB). Unchecking clears both and shares only the lesson. Studio remembers this choice for that lesson during this session. Check for faces, voices and identifying details before submitting. Your account ID is stored separately for ownership checks. Your email and private score document are not part of the post.

**Unpublish** removes the community entry, playback data, cover and optional video. Your private lesson stays. **Delete** in your library removes the saved lesson, its community post and any research permission. Copies saved by you or other members are independent. Records persist until removed. Sign out on shared devices.

### Research permission · research-v1

Permission is optional, off by default and per saved lesson. It is independent of publication. If you opt in, Studio stores the policy version, purpose and time alongside your lesson. This permits DexGuitar to use timing, pitch, string, fret, finger, technique and simulated contact counts to train and evaluate guitar fingering models. Research samples exclude your account, title, keywords, media and prompts. This version records permission only. It has no automatic research export or training job.

Withdraw through **Research permission** at any time. This removes the permission record and stops future use. It cannot undo completed training or published findings.

## 简体中文

应用通过 Firebase Authentication 管理账号。邮箱密码直接交给身份认证服务。使用 Google 或 GitHub 登录时，相应平台会向 Firebase 提供账号身份资料和邮箱。练习室不会申请代码仓库访问权限。登录会话保留在当前浏览器标签页，语言偏好保存在本机。

Mac 版通过系统浏览器完成 Google 和 GitHub 授权。官方 Firebase 域名下的页面会为本次登录加密凭据，应用收到后通过 Firebase Authentication 登录。解密私钥只在本次操作期间保留在内存中。客户端不会把第三方登录令牌写入磁盘。浏览器可能记住你的 Google 或 GitHub 账号。

### Mac 更新

Mac 应用启动或你选择「检查更新…」时，会向 GitHub 查询 DexGuitar 最新公开正式版。GitHub 会收到 IP 地址和常规请求头。版本比较在本机完成，跳过的版本号也只保存在这台 Mac 上。检查时不会发送账号、课程、视频或提示词。选择「立即更新」后，浏览器会打开 GitHub 下载链接。

### 私人曲库

**网页版刷新恢复。** 选取文件后，练习室可将原片、分离的音轨及待确认的课程加密暂存在本浏览器的 IndexedDB 中。当前登录标签页的会话存储保留密钥、文件名、选段、设置、制作进度、临时配对码和网页版本号。恢复副本仅留在本机。移除文件、退出登录或成功保存课程后清除本次暂存。恢复有效期为两小时，若提前关闭标签页，遗留的加密数据会在到期后再次进入练习室时清理。若浏览器无法暂存或仍在写入，请保留本页。检查网站版本时只读取公开的版本信息，不发送录音或任务详情。

**琴型识别。** 在自动识别模式下选择课程视频时，Mac 版可能从 Apple 下载并校验模型，缓存于 `~/Library/Caches/DexGuitar`。客户端在本机检查画面，随后删除临时副本。下载模型时不会发送视频。你也可以手动选择琴型。选用的琴型及其判断方式可能随课程保存。提交视频给 Astra 仍需单独确认。

**伴奏。** 选择视频后，练习室会自动在本机提取伴奏。浏览器从练习室本站下载分离模型和运行库，可在本机缓存这些文件。每次使用前会校验模型。Mac 客户端从 Hugging Face 下载模型，默认缓存到 `~/.cache/demucs-mlx`，处理结束后清理临时媒体和输出文件。下载模型时不会发送录音。只选文件进行练习不会上传音频。

在网页端确认保存私人教程后，所选范围的伴奏和吉他独轨会压缩并自动同步到本人账号的 Cloud Firestore 曲库，同时保存速度、拍点偏移和节拍器设置。音轨可能保留人声和环境声，两轨合起来可以重现原演奏。私人曲库不保存原视频文件。

旧教程可通过「补传伴奏」上传所选伴奏 WAV 或离线教程 HTML 中的伴奏和吉他独轨。「补传吉他独轨」只会从对应的独轨 WAV、离线教程或在本机处理的视频中补充缺失的吉他独轨。再次打开课程时会自动加载，删除私人教程会同时移除云端两轨。私人音轨不随社区投稿公开，也不进入研究样本或交给 Codex。

离线 HTML 默认勾选「包含伴奏」，可取消。吉他独轨需单独勾选。音频可被提取，吉他独轨包含你的演奏，两轨一起可还原原声合奏。调用 Astra 生成课程和分享原片需另行操作。部分官方示范附有预制伴奏，随社区课程一起存储。

生成或导入仿真课程时，练习室会将标题、带时间的乐谱、指法、技法、建议关键词、音色、速度、生成时间、运行模式、声音合成参数、仿真关节轨迹、接触统计和核对报告（桌面版可能还包含指板估计点位与粗略音量包络）存入本人账号下的 Cloud Firestore。私人曲库不保存原音视频文件、密码或 Agent 对话。播放器里的本地参考视频留在设备上。

数据库位于美国中部。应用通过规则限制私人曲库仅供账号本人访问。具有相应权限的云项目管理员可访问数据，数据没有做端到端加密。托管和身份认证服务可能按各自政策保留运行及安全日志。

### 个人 Agent

Mac 版在你选择视频并确认后，通过本机已登录的 Codex 调用 Astra。分段时一次确认涵盖所选范围，最多分别请求 10 次。已完成的分段结果暂存于内存，便于重试。关闭窗口、移除文件或退出登录会清除未完成的进度。模型可处理所选视频、采样画面和音频测量值，使用你自己的额度，适用相应服务的数据条款。处理后应用会清理临时工作目录。勾选「包含视频」导出的离线 HTML 内含可提取的原片。

网页版「在 Codex 中继续」准备一段含制作要求和临时随机配对密钥的文字草稿，请勿转发。打开或复制请求后网页尝试连接本机。发送请求后，技能在本机通过加密的回环连接分块接收完整原视频，即便你只选取了部分片段。Codex 对话使用的媒体由所选服务按其条款与额度处理。制作完成、报告失败、主动断开或到期（接收后最长两小时）时，接收程序清除临时副本。原标签页接收进度和教程，确认后才存入账号。断开后仍可导入 .dglesson 或使用离线 HTML。仅补关键词时只提供速度、时长、音色、品位范围和技法。DexGuitar 不要求提供模型账号凭据。

### 社区分享

收藏按账号在本机保存公开作品编号。网页使用浏览器的本地存储，Mac 客户端还会在应用偏好中保留这些设置。网格或列表视图和语言也只在本机保存。「最近练习」在退出或刷新时清空。打开「我的收藏」会查询作品是否仍可查看。取消收藏不会下架作品。

公开的互动课程包含仿真轨迹和核对报告。发布前会移除私人指板标记和音量包络。

点击「提交审核」会把投稿上传至私有待审区，项目所有者可核对作品信息、课程及所附媒体。仅审核通过的版本可被社区搜索或通过分享链接打开。「撤回投稿」会删除待审副本。退回时会删除送审内容（包括视频和封面），保留审核结果和给作者的简短意见。重新提交需要再次审核。私人课程始终保留在你的曲库中。

「个人中心 → 我的投稿」仅列出当前账号的投稿和审核意见。作者可以查看本人待审的作品信息和封面，只有审核员可以浏览整个待审队列。撤回或下架后，该条目会从列表中移除，研究授权设置保持不变。

通过后，登录用户可以搜索、查看或保存公开标题、自选昵称、关键词、3D 课程、六线谱、声音合成参数及可选视频。发布框默认勾选「附上原片和原声」。原片仍可用时，应用会在本机生成预览并选取封面。找不到原片时，可重新选择视频或取消勾选。保留勾选并提交审核时，系统会上传带原声的压缩视频（最长 30 秒，可能包含完整演奏）和可用的 JPEG 封面（最大 48 KiB）。取消勾选会清除待发布的视频和封面，只分享课程。本次会话会记住这节课的选择。提交前请检查画面、声音和个人信息。作品归属记录单独保存账号标识，社区作品不含账号邮箱或私人乐谱文档。

「下架作品」移除社区记录、播放数据、封面和所附视频，私人课程会保留。从私人曲库「删除」课程时，社区作品和研究授权也会一起移除。已下载的副本不受影响。记录保留到你主动移除为止。在共用设备上请退出账号。

### 研究授权 · research-v1

研究授权按课选择，默认关闭，与社区分享相互独立。开启后系统会记录授权版本、用途和时间。你允许 DexGuitar 使用音符时间、音高、弦号、品位、指号、技法和仿真接触统计，用于吉他指法模型的训练与评估。研究样本不包含账号、标题、关键词、视频、音频或提示词。当前版本仅记录授权，没有自动导出研究数据或训练模型的任务。

可随时在「研究授权」里撤回。撤回会删除授权记录并停止后续使用，已完成的训练和已发表的成果无法追溯撤销。
