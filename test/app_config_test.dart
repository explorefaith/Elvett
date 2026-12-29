import 'package:meowpack/core/app_config.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('release build ships a working Supabase configuration', () {
    expect(AppConfig.isConfigured, isTrue);
    expect(AppConfig.supabaseUrl, startsWith('https://'));
    expect(AppConfig.supabaseUrl, isNot(contains('placeholder')));
    expect(AppConfig.supabaseAnonKey.length, greaterThan(20));
  });
}
