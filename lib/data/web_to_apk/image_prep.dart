import 'dart:typed_data';

import 'package:image/image.dart' as img;

class StudioImageException implements Exception {
  StudioImageException(this.message);
  final String message;

  @override
  String toString() => message;
}

class PreparedStudioImage {
  const PreparedStudioImage({required this.bytes, required this.width, required this.height});
  final Uint8List bytes;
  final int width;
  final int height;
}

/// Decodes an uploaded image and produces a PNG under [maxBytes], scaling it
/// down when needed. Mirrors the browser studio's icon/splash preparation.
Future<PreparedStudioImage> prepareStudioPng({
  required Uint8List input,
  required int maxDimension,
  required int maxBytes,
  required String label,
}) async {
  if (input.isEmpty) throw StudioImageException('$label is empty.');
  if (input.length > 15 * 1024 * 1024) {
    throw StudioImageException('$label is larger than 15 MB. Choose a smaller image.');
  }
  final decoded = img.decodeImage(input);
  if (decoded == null) {
    throw StudioImageException('$label could not be opened. Choose a PNG, JPEG or WebP image.');
  }
  final oriented = img.bakeOrientation(decoded);
  for (final scale in const [1.0, 0.75, 0.55]) {
    final limit = (maxDimension * scale).round();
    final longest = oriented.width > oriented.height ? oriented.width : oriented.height;
    final ratio = longest > limit ? limit / longest : 1.0;
    final width = (oriented.width * ratio).round().clamp(1, 100000);
    final height = (oriented.height * ratio).round().clamp(1, 100000);
    final resized = ratio < 1.0
        ? img.copyResize(oriented, width: width, height: height, interpolation: img.Interpolation.average)
        : oriented;
    final bytes = Uint8List.fromList(img.encodePng(resized, level: 6));
    if (bytes.length <= maxBytes) {
      return PreparedStudioImage(bytes: bytes, width: width, height: height);
    }
  }
  throw StudioImageException(
    '$label is too large even after resizing. Use a simpler image under ${(maxBytes / 1048576).toStringAsFixed(0)} MB.',
  );
}
