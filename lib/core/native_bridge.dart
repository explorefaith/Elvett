import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

class DeviceInfo {
  const DeviceInfo({required this.sdkInt, required this.abis, required this.versionName});
  final int sdkInt;
  final List<String> abis;
  final String versionName;
}

class NativeBridge {
  const NativeBridge();

  static const MethodChannel _channel = MethodChannel('com.elvett.app/native');

  Future<DeviceInfo> deviceInfo() async {
    try {
      final result = await _channel.invokeMethod<Map>('deviceInfo');
      final map = Map<String, dynamic>.from(result ?? {});
      return DeviceInfo(
        sdkInt: (map['sdkInt'] as num?)?.toInt() ?? 35,
        abis: (map['abis'] as List?)?.map((e) => e.toString()).toList() ?? [],
        versionName: map['versionName']?.toString() ?? '0.3.0',
      );
    } catch (_) {
      return const DeviceInfo(sdkInt: 35, abis: ['arm64-v8a'], versionName: '0.3.0');
    }
  }

  Future<String> downloadDirectory() async {
    try {
      final result = await _channel.invokeMethod<String>('downloadDirectory');
      if (result != null && result.isNotEmpty) return result;
    } catch (_) {}
    final base = await getApplicationSupportDirectory();
    final directory = Directory('${base.path}/downloads');
    await directory.create(recursive: true);
    return directory.path;
  }

  Future<String> installApk(String path) async {
    try {
      final result = await _channel.invokeMethod<String>('installApk', {'path': path});
      return result ?? 'opened';
    } catch (error) {
      return 'error:${error.toString()}';
    }
  }

  Future<bool> openInstalled(String packageName) async {
    try {
      final result = await _channel.invokeMethod<bool>('openInstalled', {'packageName': packageName});
      return result ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<int?> installedVersionCode(String packageName) async {
    try {
      final result = await _channel.invokeMethod<int>('installedVersionCode', {'packageName': packageName});
      return result;
    } catch (_) {
      return null;
    }
  }

  Future<Set<String>> installedPackages(Set<String> packages) async {
    try {
      final result = await _channel.invokeMethod<List>('installedPackages', {'packages': packages.toList()});
      return (result ?? const []).map((e) => e.toString()).toSet();
    } catch (_) {
      return const {};
    }
  }

  Future<void> shareText({required String text, String subject = ''}) async {
    try {
      await _channel.invokeMethod('shareText', {'text': text, 'subject': subject});
    } catch (_) {}
  }

  static bool get isAndroid => !kIsWeb && Platform.isAndroid;
}
