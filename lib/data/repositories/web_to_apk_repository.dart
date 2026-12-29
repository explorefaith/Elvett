import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/app_config.dart';
import '../models/studio_models.dart';

class StudioApiException implements Exception {
  StudioApiException(this.message, {this.statusCode});
  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

class WebToApkRepository {
  WebToApkRepository(this._client, {http.Client? httpClient, String apiUrl = AppConfig.studioApiUrl})
      : _http = httpClient ?? http.Client(),
        _apiUrl = apiUrl;

  final SupabaseClient? _client;
  final http.Client _http;
  final String _apiUrl;

  Future<String> _accessToken() async {
    final client = _client;
    if (client == null) throw StudioApiException('Studio API is not configured in this build.');
    var session = client.auth.currentSession;
    if (session == null || session.isExpired) {
      try {
        final refreshed = await client.auth.refreshSession();
        session = refreshed.session ?? client.auth.currentSession;
      } catch (_) {
        session = client.auth.currentSession;
      }
    }
    final token = session?.accessToken;
    if (token == null || token.isEmpty) {
      throw StudioApiException('Sign in again to use the Web-to-APK Studio.', statusCode: 401);
    }
    return token;
  }

  Future<Map<String, dynamic>> _call(String action, [Map<String, dynamic> payload = const {}]) async {
    final token = await _accessToken();
    http.Response response;
    try {
      response = await _http
          .post(
            Uri.parse(_apiUrl),
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $token',
            },
            body: jsonEncode({'action': action, ...payload}),
          )
          .timeout(const Duration(seconds: 45));
    } catch (error) {
      if (error is TimeoutException) {
        throw StudioApiException('The studio service took too long to respond. Try again.');
      }
      throw StudioApiException('Could not reach the Web-to-APK Studio service. Check your connection.');
    }

    Map<String, dynamic> body = {};
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) body = decoded;
      if (decoded is Map) body = Map<String, dynamic>.from(decoded);
    } catch (_) {
      body = {};
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      final message = body['error']?.toString();
      if (message != null && message.isNotEmpty) {
        throw StudioApiException(message, statusCode: response.statusCode);
      }
      if (response.statusCode == 404) {
        throw StudioApiException('The Web-to-APK Studio service is not available on this deployment yet.');
      }
      throw StudioApiException('The studio request failed (${response.statusCode}).', statusCode: response.statusCode);
    }
    return body;
  }

  Future<StudioPrepareResponse> prepareBuild({
    required String filename,
    required int size,
    int? iconSize,
    int? splashSize,
  }) async {
    final json = await _call('prepare-build', {
      'project': {'filename': filename, 'size': size},
      'icon': iconSize == null ? null : {'filename': 'icon.png', 'size': iconSize},
      'splash': splashSize == null ? null : {'filename': 'splash.png', 'size': splashSize},
    });
    return StudioPrepareResponse.fromJson(json);
  }

  Future<void> uploadToSignedTarget(StudioUploadTarget target, Uint8List bytes, String contentType) async {
    final client = _client;
    if (client == null) throw StudioApiException('Supabase storage is not configured.');
    try {
      await client.storage.from(target.bucket).uploadBinaryToSignedUrl(
            target.path,
            target.token,
            bytes,
            FileOptions(contentType: contentType, upsert: false, cacheControl: '0'),
          );
    } catch (error) {
      throw StudioApiException('Upload failed: ${_friendlyStorageError(error)}');
    }
  }

  Future<StudioBuildJob> startBuild({
    required String jobId,
    required StudioConfig config,
    required String entryPath,
  }) async {
    final json = await _call('start-build', {
      'job_id': jobId,
      'entry_path': entryPath,
      'config': config.copyWith(entryPath: entryPath).toJson(),
    });
    return StudioBuildJob.fromJson(Map<String, dynamic>.from(json['job'] as Map));
  }

  Future<StudioBuildDetail> getBuild(String jobId) async {
    final json = await _call('get-build', {'job_id': jobId});
    return StudioBuildDetail.fromJson(json);
  }

  Future<List<StudioBuildSummary>> listBuilds() async {
    final json = await _call('list-builds');
    final raw = json['builds'];
    if (raw is! List) return const [];
    return raw.map((item) => StudioBuildSummary.fromJson(Map<String, dynamic>.from(item as Map))).toList();
  }

  Future<StudioBuildJob> retryBuild(String jobId) async {
    final json = await _call('retry-build', {'job_id': jobId});
    return StudioBuildJob.fromJson(Map<String, dynamic>.from(json['job'] as Map));
  }

  Future<String> deleteBuild(String jobId) async {
    final json = await _call('delete-build', {'job_id': jobId});
    return json['message']?.toString() ?? 'Build deleted.';
  }

  Future<StudioDownloadInfo> getDownloadUrl(String jobId) async {
    final json = await _call('download-url', {'job_id': jobId});
    return StudioDownloadInfo.fromJson(json);
  }

  String _friendlyStorageError(Object error) {
    final text = error.toString();
    if (text.toLowerCase().contains('socket') || text.toLowerCase().contains('network')) {
      return 'network error. Check your connection and try again.';
    }
    if (text.toLowerCase().contains('bucket')) return 'storage is not ready yet. Try again in a moment.';
    return text.replaceFirst('StorageException: ', '').trim();
  }
}
