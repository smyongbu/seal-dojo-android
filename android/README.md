# 结印道场 Android

安装后，把下列文件从电脑复制到手机的「下载」目录。在 App 中选择对应的识别模型，再点「导入模型」选择文件。

| App 选项 | 项目中的文件 |
| --- | --- |
| YOLOX-Nano | `model-benchmark/yolox_nano.onnx` |
| YOLOv8n | `model-benchmark/yolov8n-android.onnx`（从现有 `best.pt` 导出） |

模型导入到应用私有存储后，后续启动直接加载。应用通过 Android 本机 ONNX Runtime 推理。APK 的资源清单只包含练习界面和图片。

工程使用 JDK 17 或更高版本、Android SDK 36 和 Gradle 9.5.1。项目根目录运行 `gradle -p android :app:assembleRelease` 可验证无签名构建。
