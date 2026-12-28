import 'package:flutter/material.dart';

/// Shortcuts to MediaQuery data
double screenWidth(BuildContext context) => MediaQuery.of(context).size.width;
double screenHeight(BuildContext context) => MediaQuery.of(context).size.height;
double pixelRatio(BuildContext context) => MediaQuery.of(context).devicePixelRatio;
double textScale(BuildContext context) => MediaQuery.textScalerOf(context).scale(1.0);

/// Pixel width to decode a network image at for a display box of [logicalWidth].
///
/// Decoding at the size actually shown keeps memory and raster work small on
/// long scrolling lists of icons and covers.
int decodeWidth(BuildContext context, double logicalWidth, {int max = 1280}) {
  final pixelWidth = (logicalWidth * MediaQuery.devicePixelRatioOf(context)).round();
  return pixelWidth.clamp(1, max);
}

/// Layout breakpoints
double breakpoint(BuildContext context, {required double small, required double medium, required double large}) {
  final w = screenWidth(context);
  if (w < 560) return small;
  if (w < 860) return medium;
  return large;
}

/// Device classification
String deviceType(BuildContext context) {
  final w = screenWidth(context);
  if (w < 560) return 'small_phone';
  if (w < 860) return 'phone';
  if (w < 1200) return 'tablet';
  return 'large_screen';
}

/// Edge safe helpers
double safeBottom(BuildContext context) => MediaQuery.of(context).viewInsets.bottom;
double safeTop(BuildContext context) => MediaQuery.of(context).padding.top;

/// Gesture-aware padding
EdgeInsets screenPadding(BuildContext context) {
  final media = MediaQuery.of(context);
  return EdgeInsets.only(
    left: media.padding.left,
    right: media.padding.right,
    top: media.padding.top,
    bottom: media.viewInsets.bottom,
  );
}

/// Adaptive text size clamp
TextStyle adaptiveTextStyle({
  required TextStyle base,
  required BuildContext context,
  double minScale = 0.9,
  double maxScale = 1.1,
}) {
  final scale = textScale(context).clamp(minScale, maxScale);
  return base.copyWith(fontSize: (base.fontSize ?? 14) * scale);
}

/// Checks if keyboard is visible
bool isKeyboardVisible(BuildContext context) => MediaQuery.of(context).viewInsets.bottom > 0;

/// Visible keyboard height
double keyboardHeight(BuildContext context) => MediaQuery.of(context).viewInsets.bottom;
