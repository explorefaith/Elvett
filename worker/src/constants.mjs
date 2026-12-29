export const LIMITS = {
  MAX_PROJECT_ZIP_BYTES: 50 * 1024 * 1024,
  MAX_PROJECT_UNCOMPRESSED_BYTES: 250 * 1024 * 1024,
  MAX_PROJECT_FILES: 5000,
  MAX_SINGLE_FILE_BYTES: 25 * 1024 * 1024,
  MAX_COMPRESSION_RATIO: 200,
  MAX_ICON_BYTES: 2 * 1024 * 1024,
  MAX_SPLASH_BYTES: 6 * 1024 * 1024,
  MAX_APK_BYTES: 100 * 1024 * 1024,
  MAX_PATH_DEPTH: 24,
  MAX_LOG_ENTRIES: 400,
  MAX_LOG_MESSAGE_LENGTH: 2000,
};

export const STAGES = [
  { key: 'uploading', label: 'Uploading project', progress: 5 },
  { key: 'extracting', label: 'Extracting files', progress: 12 },
  { key: 'analyzing', label: 'Analyzing project', progress: 22 },
  { key: 'preparing', label: 'Preparing Android environment', progress: 34 },
  { key: 'resources', label: 'Compiling resources', progress: 50 },
  { key: 'building', label: 'Building APK', progress: 74 },
  { key: 'signing', label: 'Signing APK', progress: 88 },
  { key: 'validating', label: 'Validating APK', progress: 95 },
  { key: 'completed', label: 'Build completed', progress: 100 },
];

export const COMPILE_SDK = 35;
export const TARGET_SDK = 34;
export const MIN_SDK = 24;

export const BUILD_BUCKETS = {
  uploads: 'apk-build-uploads',
  artifacts: 'apk-build-artifacts',
};

export class BuildError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'BuildError';
    this.stage = options.stage ?? null;
  }
}
