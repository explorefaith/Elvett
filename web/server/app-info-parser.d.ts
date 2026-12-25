declare module 'app-info-parser' {
  export type ApkInfo = {
    package?: string;
    versionName?: string;
    versionCode?: number;
    icon?: string;
    usesSdk?: { minSdkVersion?: number; targetSdkVersion?: number };
    usesPermissions?: Array<{ name?: string }>;
  };

  export default class AppInfoParser {
    constructor(file: string);
    parse(): Promise<ApkInfo>;
  }
}
