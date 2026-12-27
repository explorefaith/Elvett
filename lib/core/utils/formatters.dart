String formatCount(int value) {
  if (value >= 1000000) {
    final scaled = value / 1000000;
    return '${scaled.toStringAsFixed(scaled >= 10 ? 0 : 1)}M';
  }
  if (value >= 1000) {
    final scaled = value / 1000;
    return '${scaled.toStringAsFixed(scaled >= 10 ? 0 : 1)}k';
  }
  return '$value';
}

String formatSize(int bytes) {
  if (bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  double value = bytes.toDouble();
  int unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  final decimals = unit == 0 ? 0 : (value >= 10 ? 0 : 1);
  return '${value.toStringAsFixed(decimals)} ${units[unit]}';
}

String formatDate(DateTime? date) {
  if (date == null) return '—';
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  final local = date.toLocal();
  return '${months[local.month - 1]} ${local.day}, ${local.year}';
}

String formatRelative(DateTime? date) {
  if (date == null) return '';
  final now = DateTime.now();
  final diff = now.difference(date);
  if (diff.inMinutes < 1) return 'Just now';
  if (diff.inHours < 1) return '${diff.inMinutes}m ago';
  if (diff.inDays < 1) return '${diff.inHours}h ago';
  if (diff.inDays < 2) return 'Yesterday';
  if (diff.inDays < 7) return '${diff.inDays}d ago';
  return formatDate(date);
}

/// The Android release a minimum SDK level refers to ("8.0 Oreo").
String androidVersionName(int sdk) {
  const names = {
    21: '5.0 Lollipop', 22: '5.1 Lollipop', 23: '6.0 Marshmallow', 24: '7.0 Nougat', 25: '7.1 Nougat',
    26: '8.0 Oreo', 27: '8.1 Oreo', 28: '9 Pie', 29: '10', 30: '11', 31: '12', 32: '12L', 33: '13', 34: '14',
    35: '15', 36: '16',
  };
  return names[sdk] ?? 'API level $sdk';
}

/// "arm64-v8a" and friends as people write them.
String abiLabel(String abi) {
  const labels = {
    'arm64-v8a': 'arm64', 'armeabi-v7a': 'armv7', 'armeabi': 'armv5', 'x86_64': 'x86-64', 'x86': 'x86',
  };
  return labels[abi] ?? abi;
}

/// A checksum short enough to show, with enough of both ends to compare by eye.
String shortHash(String hash) {
  if (hash.length <= 18) return hash;
  return '${hash.substring(0, 10)}…${hash.substring(hash.length - 8)}';
}
