import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

class PreferencesRepository extends ChangeNotifier {
  PreferencesRepository(this._prefs);

  final SharedPreferences _prefs;
  static const _onboardingKey = 'elvett_onboarding_completed';
  static const _recentKey = 'elvett_recently_viewed';
  static const _searchKey = 'elvett_search_history';

  bool _onboardingCompleted = false;
  List<String> _recentlyViewedIds = const [];
  List<String> _searchHistory = const [];

  bool get onboardingCompleted => _onboardingCompleted;
  List<String> get recentlyViewedIds => _recentlyViewedIds;
  List<String> get searchHistory => _searchHistory;

  Future<void> load() async {
    _onboardingCompleted = _prefs.getBool(_onboardingKey) ?? false;
    _recentlyViewedIds = _prefs.getStringList(_recentKey) ?? const [];
    _searchHistory = _prefs.getStringList(_searchKey) ?? const [];
    notifyListeners();
  }

  Future<void> completeOnboarding() async {
    _onboardingCompleted = true;
    await _prefs.setBool(_onboardingKey, true);
    notifyListeners();
  }

  Future<void> addRecentlyViewed(String id) async {
    final next = [id, ..._recentlyViewedIds.where((e) => e != id)].take(24).toList();
    _recentlyViewedIds = next;
    await _prefs.setStringList(_recentKey, next);
    notifyListeners();
  }

  Future<void> clearRecentlyViewed() async {
    _recentlyViewedIds = const [];
    await _prefs.remove(_recentKey);
    notifyListeners();
  }

  Future<void> addSearchTerm(String term) async {
    final normalized = term.trim();
    if (normalized.isEmpty) return;
    final next = [
      normalized,
      ..._searchHistory.where((e) => e.toLowerCase() != normalized.toLowerCase()),
    ].take(12).toList();
    _searchHistory = next;
    await _prefs.setStringList(_searchKey, next);
    notifyListeners();
  }

  Future<void> clearSearchHistory() async {
    _searchHistory = const [];
    await _prefs.remove(_searchKey);
    notifyListeners();
  }
}
