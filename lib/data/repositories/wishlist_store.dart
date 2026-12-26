import 'package:flutter/foundation.dart';

class WishlistStore extends ChangeNotifier {
  final Map<String, Set<String>> _ids = {'saved': {}, 'wishlist': {}};

  Set<String> ids(String kind) => _ids[kind] ?? <String>{};

  bool contains(String kind, String applicationId) => ids(kind).contains(applicationId);

  void setIds(String kind, Iterable<String> values) {
    _ids[kind] = values.toSet();
    notifyListeners();
  }

  void add(String kind, String applicationId) {
    (_ids[kind] ??= <String>{}).add(applicationId);
    notifyListeners();
  }

  void remove(String kind, String applicationId) {
    _ids[kind]?.remove(applicationId);
    notifyListeners();
  }

  void clear() {
    _ids['saved']?.clear();
    _ids['wishlist']?.clear();
    notifyListeners();
  }
}
