// 应用配置模块：定义应用名称、版本号、Android 包名、更新清单地址与主页默认最近显示天数；不包含界面与存储逻辑。

export const APP_NAME = '生命力药水';
export const APP_VERSION = '0.30.0';
export const ANDROID_PACKAGE_NAME = 'com.qoder.weightrecord';

// 更新清单默认托管在 GitHub Releases 的最新版本资源中，清单内 urls 可按顺序配置备用镜像
export const UPDATE_MANIFEST_URL =
  'https://github.com/joah9806/qoder-weight-record/releases/latest/download/latest.json';

// 主页默认展示最近 RECENT_DAYS 天（含今天），可在主页底部日期范围中调整
export const RECENT_DAYS = 30;
