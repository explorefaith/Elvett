import 'package:flutter/material.dart';

import 'app_colors.dart';

class AppText {
  const AppText._();

  static TextStyle serif(double size, {FontWeight weight = FontWeight.w500, Color color = AppColors.textPrimary, double? height, double? letterSpacing}) {
    return TextStyle(
      fontFamily: 'Newsreader',
      fontSize: size,
      fontWeight: weight,
      height: height ?? 1.08,
      letterSpacing: letterSpacing ?? -0.4,
      color: color,
      fontVariations: [FontVariation('wght', weight.value.toDouble())],
    );
  }

  static TextStyle sans(double size, {FontWeight weight = FontWeight.w400, Color color = AppColors.textPrimary, double? height, double? letterSpacing}) {
    return TextStyle(
      fontFamily: 'Manrope',
      fontSize: size,
      fontWeight: weight,
      height: height ?? 1.35,
      letterSpacing: letterSpacing ?? -0.1,
      color: color,
      fontVariations: [FontVariation('wght', weight.value.toDouble())],
    );
  }

  static TextStyle label(double size, {Color color = AppColors.textMuted}) => sans(size, weight: FontWeight.w600, color: color, letterSpacing: 0.2, height: 1.2);
  static TextStyle caption(double size, {Color color = AppColors.textMuted}) => sans(size, weight: FontWeight.w500, color: color, height: 1.3);
}
