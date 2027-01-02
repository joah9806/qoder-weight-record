// 应用配置一致性测试：确保界面显示的应用名称与版本号同 package.json、app.json 保持一致。
import { describe, expect, it } from 'vitest';
import appJson from '../app.json';
import packageJson from '../package.json';
import { APP_NAME, APP_VERSION } from './config';

describe('应用配置', () => {
  it('应用名称与 app.json 一致', () => {
    expect(APP_NAME).toBe(appJson.expo.name);
  });

  it('版本号与 package.json、app.json 一致', () => {
    expect(packageJson.version).toBe(APP_VERSION);
    expect(appJson.expo.version).toBe(APP_VERSION);
  });
});
